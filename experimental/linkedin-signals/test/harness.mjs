import http from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveBrowser } from './playwright.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = path.resolve(ROOT, '../..');
export const N01 = path.join(REPO, 'testdata/networks/full/N01_kavita-raghavan.zip');
// Full Chromium (extensions do not load in the headless shell): PLAYWRIGHT_CHROMIUM_PATH, else the newest cached build
// from `npx playwright install chromium`.
export const CHROME = resolveBrowser(true).executablePath;
export const readJSON = async file => JSON.parse(await readFile(path.join(ROOT, file), 'utf8'));
export const saveJSON = async (file, data) => { await mkdir(path.dirname(path.join(ROOT, file)), { recursive: true }); await writeFile(path.join(ROOT, file), `${JSON.stringify(data, null, 2)}\n`); };
export const percentile = (values, q) => values.length ? [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * q) - 1)] : null;
export const timing = values => ({ n: values.length, p50: percentile(values, .50), p95: percentile(values, .95), max: values.length ? Math.max(...values) : null });

export async function fingerprint() {
  const files = ['build.mjs', 'package.json', 'tsconfig.json', 'demo.mjs'];
  for (const dir of ['src', 'public', 'fixtures', 'test', 'dist', 'dist-demo']) {
    for (const name of (await readdir(path.join(ROOT, dir))).sort()) if (/\.(ts|mjs|js|html|css|json)$/.test(name)) files.push(`${dir}/${name}`);
  }
  const digest = createHash('sha256');
  for (const file of files.sort()) digest.update(file).update(await readFile(path.join(ROOT, file)));
  for (const file of ['linkedinExport.ts', 'connectionFields.ts', 'search.ts', 'searchTaxonomy.ts', 'relationship.ts']) digest.update(await readFile(path.join(REPO, 'lib', file)));
  return digest.digest('hex');
}

export async function largestExport() {
  const dir = path.join(REPO, 'testdata/networks/full');
  const files = await Promise.all((await readdir(dir)).filter(name => name.endsWith('.zip')).map(async name => ({ name, path: path.join(dir, name), bytes: (await stat(path.join(dir, name))).size })));
  return files.sort((a, b) => b.bytes - a.bytes)[0];
}

export async function fixtureServer() {
  const allowed = new Set(['feed.html', 'profile.html', 'data.js', 'fixture.js', 'fixture.css']);
  const requests = [];
  const server = http.createServer(async (request, response) => {
    const name = (request.url || '/').split('?')[0].replace(/^\//, '') || 'feed.html';
    requests.push({ method: request.method, path: request.url });
    if (request.method !== 'GET' || !allowed.has(name)) { response.writeHead(404); response.end(); return; }
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
    try {
      const bytes = await readFile(path.join(ROOT, 'fixtures', name));
      response.writeHead(200, { 'Content-Type': `${types[path.extname(name)]}; charset=utf-8`, 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'" });
      response.end(bytes);
    } catch { response.writeHead(500); response.end(); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { origin: `http://127.0.0.1:${server.address().port}`, requests, close: () => new Promise(resolve => server.close(resolve)) };
}

export async function launchBrowser({ headed = false, video = false, label = 'e2e' } = {}) {
  const { chromium, version } = await loadPlaywright(ROOT);
  const runDir = path.join(ROOT, 'artifacts', `${label}-${Date.now()}`);
  await mkdir(runDir, { recursive: true });
  // Chromium's singleton socket lives under TMPDIR and Unix socket paths max out at 108 bytes, so keep it short.
  const tmp = await mkdtemp(path.join('/tmp', 'lsx-'));
  const extension = path.join(ROOT, 'dist-demo');
  const context = await chromium.launchPersistentContext(path.join(runDir, 'profile'), {
    executablePath: CHROME, headless: !headed, viewport: { width: 1280, height: 800 },
    ignoreDefaultArgs: ['--disable-extensions'], acceptDownloads: true,
    env: { ...process.env, TMPDIR: tmp, XDG_CONFIG_HOME: path.join(runDir, 'config'), XDG_CACHE_HOME: path.join(runDir, 'cache') },
    ...(video ? { recordVideo: { dir: path.join(runDir, 'video'), size: { width: 1280, height: 800 } } } : {}),
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-domain-reliability',
      '--no-first-run', '--no-default-browser-check', '--no-pings', '--safebrowsing-disable-auto-update',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      `--crash-dumps-dir=${tmp}`],
  });
  return { context, version, runDir };
}

/** HTTP activity after launch is allowlisted before navigating any test page.
 * Browser startup precedes this attachment; never report that interval as audited.
 * worker.test.ts separately arms offline network sentinels before bundle evaluation.
 */
export async function guardNetwork(context, fixtureOrigin) {
  const audit = { scope: 'After browser launch; initial extension worker startup is not observed by this browser audit.', httpRequests: [], blocked: [], extensionHttpRequests: [], pageErrors: [], sockets: [] };
  const pending = [];
  function isFixture(url) { try { return new URL(url).origin === fixtureOrigin; } catch { return false; } }
  await context.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !isFixture(url)) { audit.blocked.push(url); return route.abort('blockedbyclient'); }
    return route.continue();
  });
  if (context.routeWebSocket) await context.routeWebSocket(/.*/, socket => { audit.sockets.push(socket.url()); socket.close(); });
  context.on('request', request => {
    if (!/^https?:/.test(request.url())) return;
    audit.httpRequests.push(request.url());
    if (request.serviceWorker()) audit.extensionHttpRequests.push(request.url());
  });
  async function observe(page) {
    page.on('pageerror', error => audit.pageErrors.push(error.message));
    const session = await context.newCDPSession(page);
    await session.send('Network.enable');
    session.on('Network.requestWillBeSent', event => {
      if (!/^https?:/.test(event.request.url)) return;
      const initiator = JSON.stringify(event.initiator);
      if (initiator.includes('chrome-extension://')) audit.extensionHttpRequests.push(event.request.url);
    });
  }
  context.on('page', page => { const task = observe(page); pending.push(task); void task.catch(() => undefined); });
  for (const page of context.pages()) await observe(page);
  return { audit, ready: () => Promise.all(pending) };
}

export async function extensionId(context) {
  const worker = context.serviceWorkers().find(worker => worker.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 10000 });
  return new URL(worker.url()).host;
}

export async function waitFor(page, condition, message, timeout = 5000) {
  try { await page.waitForFunction(condition, null, { timeout }); }
  catch (error) { throw new Error(`${message}: ${error.message}`); }
}
export async function importOn(page, file = N01) {
  await page.locator('#import-file').setInputFiles(file);
  await waitFor(page, () => ['success', 'error'].includes(document.getElementById('status').dataset.state), 'Import did not finish', 30000);
  const status = await page.locator('#status').getAttribute('data-state');
  if (status !== 'success') throw new Error(await page.locator('#status').textContent());
  return page.evaluate(async () => ({ meta: (await chrome.storage.local.get('network')).network.meta, wallMs: Number(document.getElementById('status').dataset.elapsedMs) }));
}

export async function setRolesOn(page, value = 'data engineer, product manager') {
  await page.locator('#target-roles').fill(value);
  await page.locator('#roles-form button').click();
  await waitFor(page, () => document.getElementById('roles-status').dataset.state === 'success', 'Target roles did not save');
}

/** Only dist-demo implements this DOM event; production has no badge read bridge. */
export async function readBadge(badge) {
  return badge.evaluate(host => {
    host.dispatchEvent(new Event('network-signals-test-read'));
    return host.getAttribute('data-test-badge-text');
  });
}

export async function scrollFeed(page, data, onPost = async () => {}) {
  for (const item of data.posts) {
    const post = page.locator(`#${item.id}`);
    if (!(await post.count())) {
      await page.locator('#sentinel').scrollIntoViewIfNeeded();
      await post.waitFor({ state: 'attached', timeout: 5000 });
    }
    await post.scrollIntoViewIfNeeded();
    await page.waitForFunction(id => window.fixtureMetrics.entered[id] !== undefined, item.id);
    await onPost(post, item);
  }
}
