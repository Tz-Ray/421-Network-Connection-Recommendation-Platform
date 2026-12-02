import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, N01, fixtureServer, launchBrowser, guardNetwork, extensionId, importOn, setRolesOn, scrollFeed, readJSON, saveJSON, largestExport, timing, readBadge, fingerprint } from './harness.mjs';

export async function runE2E({ headed = false } = {}) {
  const result = { status: 'running', checks: 0, passed: 0, failures: [], blockers: [], postTable: [], profileTable: [] };
  let server, browser;
  const errors = [];
  const check = (name, action) => { result.checks++; try { action(); result.passed++; } catch (error) { result.failures.push(`${name}: ${error.message}`); } };
  try {
    // Probe both prerequisites so a sandbox report identifies both failures.
    try { server = await fixtureServer(); } catch (error) { errors.push(`Fixture server: ${error.stack}`); result.blockers.push(`Fixture server: ${error.code || ''} ${error.message}`); }
    try { browser = await launchBrowser({ headed }); } catch (error) { errors.push(`Chromium: ${error.stack}`); result.blockers.push(`Chromium: ${error.message.split('\n').filter(line => /Operation not permitted|EPERM|EACCES|Target page|Missing X|Executable doesn't exist/i.test(line)).slice(0, 3).join(' | ') || error.message.slice(0, 600)}`); }
    if (!server || !browser) { result.status = errors.some(message => /EPERM|Operation not permitted|EACCES|Missing X server|cannot open display/i.test(message)) ? 'blocked' : 'failed'; return result; }
    const { context, version } = browser;
    const guard = await guardNetwork(context, server.origin);
    const id = await extensionId(context);
    const data = await readJSON('fixtures/expected.json');
    result.playwright = version;
    result.browser = context.browser()?.version() || 'persistent Chromium';
    const options = await context.newPage();
    await guard.ready();
    await options.goto(`chrome-extension://${id}/options.html`);
    result.n01Import = await importOn(options, N01);
    check('N01 rows', () => assert.equal(result.n01Import.meta.rows, 1450));
    check('N01 counts reconcile', () => assert.equal(result.n01Import.meta.imported + result.n01Import.meta.skipped + result.n01Import.meta.duplicates, 1450));
    await setRolesOn(options);
    const state = await options.evaluate(() => chrome.storage.local.get(null));
    check('minimal stored connection fields', () => {
      for (const person of Object.values(state.network.people)) assert.deepEqual(Object.keys(person).sort(), ['company', 'firstName', 'lastName', 'title']);
      assert.doesNotMatch(JSON.stringify(state), /https?:|@example\.|Messages Sent|Last Messaged/);
      assert.deepEqual(state.targetRoles, data.targetRoles);
    });
    const feed = await context.newPage(); await guard.ready();
    await feed.goto(`${server.origin}/feed.html`);
    const initial = await feed.locator('[data-fixture-id]').count();
    check('lazy posts are not initially in the DOM', () => assert.equal(initial, data.initialCount));
    await scrollFeed(feed, data, async (post, item) => {
      const badge = post.locator('[data-network-signals-badge]');
      if (item.connection) await badge.waitFor({ state: 'visible', timeout: 5000 });
      else await feed.waitForTimeout(250);
      const actual = await badge.count() ? await readBadge(badge) : null;
      const badgeCount = await badge.count();
      check(`${item.id} exact badge`, () => { assert.equal(actual, item.badge); assert.equal(badgeCount, item.connection ? 1 : 0); });
      result.postTable.push({ id: item.id, connection: item.connection, expected: item.badge, actual, signals: await badge.count() ? (await badge.getAttribute('data-signals') || '').split(',').filter(Boolean) : [] });
    });
    const metrics = await feed.evaluate(() => window.fixtureMetrics);
    const latencies = data.posts.filter(item => item.connection).map(item => {
      const latency = metrics.badged[item.id] - metrics.entered[item.id];
      check(`${item.id} badge within 200 ms`, () => { assert.ok(Number.isFinite(latency)); assert.ok(latency >= -5 && latency <= 200, `${latency.toFixed(2)} ms`); });
      return Math.max(0, latency);
    });
    result.badgeLatencyMs = timing(latencies);
    result.processingMs = timing(Object.values(metrics.processing));
    result.detection = Object.fromEntries(['open_to_work', 'hiring', 'job_change', 'role_match'].map(signal => {
      const counts = { TP: 0, FP: 0, FN: 0, TN: 0 };
      result.postTable.forEach((row, index) => { const expected = data.posts[index].expected.includes(signal); const actual = row.signals.includes(signal); counts[actual ? expected ? 'TP' : 'FP' : expected ? 'FN' : 'TN']++; });
      return [signal, counts];
    }));
    const profiles = await context.newPage(); await guard.ready();
    await profiles.goto(`${server.origin}/profile.html`);
    for (const item of data.profiles) {
      const profile = profiles.locator(`#${item.id}`); await profile.scrollIntoViewIfNeeded();
      const badge = profile.locator('[data-network-signals-badge]');
      if (item.connection) await badge.waitFor({ state: 'visible' }); else await profiles.waitForTimeout(250);
      const actual = await badge.count() ? await readBadge(badge) : null;
      check(`${item.id} exact badge`, () => assert.equal(actual, item.badge));
      result.profileTable.push({ id: item.id, expected: item.badge, actual });
    }
    const expectedSignals = new Set(data.posts.flatMap(item => item.expected.map(signal => `${item.personKey}:${signal}`)));
    await options.waitForFunction(count => chrome.storage.local.get('signals').then(state => state.signals?.length === count), expectedSignals.size);
    const signals = await options.evaluate(async () => (await chrome.storage.local.get('signals')).signals);
    check('signals are exact, deduplicated, minimal and imported names only', () => {
      assert.equal(signals.length, expectedSignals.size);
      assert.deepEqual(new Set(signals.map(row => `${row.personKey}:${row.signal}`)), expectedSignals);
      for (const row of signals) { assert.deepEqual(Object.keys(row).sort(), ['date', 'name', 'personKey', 'signal']); assert.match(row.date, /^\d{4}-\d{2}-\d{2}$/); assert.equal(row.name, `${state.network.people[row.personKey].firstName} ${state.network.people[row.personKey].lastName}`.trim()); }
    });
    const popup = await context.newPage(); await guard.ready();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await popup.waitForFunction(count => document.querySelectorAll('#signals-list li').length === count, expectedSignals.size);
    const popupCount = await popup.locator('#signals-list li').count();
    check('popup has all recent signals', () => assert.equal(popupCount, expectedSignals.size));
    for (const signal of ['open_to_work', 'hiring', 'job_change', 'role_match']) {
      const count = Number(await popup.locator(`#count-${signal}`).textContent());
      check(`popup ${signal} count`, () => assert.equal(count, signals.filter(row => row.signal === signal).length));
    }
    const downloadTask = popup.waitForEvent('download'); await popup.locator('#export-json').click();
    const download = await downloadTask;
    const output = path.join(ROOT, 'artifacts/exported-signals.json'); await download.saveAs(output);
    const exported = JSON.parse(await readFile(output, 'utf8'));
    check('Export JSON matches storage exactly', () => assert.deepEqual(exported, signals));
    result.signalCount = signals.length;
    // A second tab reporting the same posts must not add duplicates.
    const second = await context.newPage(); await guard.ready(); await second.goto(`${server.origin}/feed.html`);
    await second.locator('#p01 [data-network-signals-badge]').waitFor(); await second.waitForTimeout(100);
    const privacy = await second.locator('#p01 [data-network-signals-badge]').evaluate(host => ({ text: host.textContent, title: host.getAttribute('title'), aria: host.getAttribute('aria-label'), shadow: host.shadowRoot }));
    check('badge details live only inside a closed shadow root', () => assert.deepEqual(privacy, { text: '', title: null, aria: null, shadow: null }));
    const afterDuplicate = await options.evaluate(async () => (await chrome.storage.local.get('signals')).signals);
    check('second tab persists no duplicate records', () => assert.equal(afterDuplicate.length, expectedSignals.size));
    // Recycled authors and removal of the import must remove stale badges.
    await second.evaluate(url => document.querySelector('#p01 a[data-signal-author]').setAttribute('href', url), data.posts[4].url);
    await second.waitForFunction(() => !document.querySelector('#p01 [data-network-signals-badge]'));
    // Absence immediately after removal alone cannot catch a wrong asynchronous re-badge.
    await second.waitForTimeout(300);
    const recycledBadges = await second.locator('#p01 [data-network-signals-badge]').count();
    check('recycled non-connection loses badge', () => assert.equal(recycledBadges, 0));
    await second.evaluate(item => {
      const post = document.getElementById('p01');
      post.querySelector('a[data-signal-author]').setAttribute('href', item.url);
      post.querySelector('[data-signal-headline]').textContent = item.title;
      post.querySelector('[data-signal-text]').textContent = item.text;
    }, data.posts[2]);
    const recycled = second.locator('#p01 [data-network-signals-badge]');
    await recycled.waitFor(); await second.waitForTimeout(300);
    const newLabel = await readBadge(recycled);
    check('recycle to another connection uses its exact new evidence', () => assert.equal(newLabel, data.posts[2].badge));
    await second.evaluate(() => document.getElementById('p01').removeAttribute('data-signal-post'));
    await second.waitForTimeout(300);
    const removedMarkerBadges = await recycled.count();
    check('removed marker stays unbadged after asynchronous work', () => assert.equal(removedMarkerBadges, 0));
    await options.locator('#clear-data').click();
    await options.waitForFunction(() => document.getElementById('status').dataset.state === 'empty');
    await feed.waitForFunction(() => !document.querySelector('[data-network-signals-badge]'));
    await popup.waitForFunction(() => !document.querySelector('#signals-list li'));
    const cleared = await options.evaluate(() => chrome.storage.local.get(null));
    check('clear storage is empty', () => assert.deepEqual(cleared, {}));
    // CSV import and a rejected import retain the previous data.
    const csv = 'First Name,Last Name,URL,Company,Position\nTest,Fixture,https://www.linkedin.com/in/test-fixture,Example,Designer';
    await options.locator('#import-file').setInputFiles({ name: 'Connections.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await options.waitForFunction(() => document.getElementById('status').dataset.state === 'success');
    const csvState = await options.evaluate(() => chrome.storage.local.get('network'));
    check('CSV import', () => assert.equal(csvState.network.meta.imported, 1));
    await options.locator('#import-file').setInputFiles({ name: 'broken.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') });
    await options.waitForFunction(() => document.getElementById('status').dataset.state === 'error');
    const afterFailure = await options.evaluate(() => chrome.storage.local.get('network'));
    check('failed import preserves data', () => assert.equal(afterFailure.network.revision, csvState.network.revision));
    const largest = await largestExport();
    result.largestImport = { file: largest.name, bytes: largest.bytes, ...await importOn(options, largest.path) };
    // Clear the measured network and stop every tab from writing before the audit.
    await options.locator('#clear-data').click();
    await options.waitForFunction(() => document.getElementById('status').dataset.state === 'empty');
    await guard.ready();
    result.network = guard.audit;
    check('no external HTTP requests', () => assert.deepEqual(guard.audit.blocked, []));
    check('no HTTP requests initiated by extension', () => assert.deepEqual(guard.audit.extensionHttpRequests, []));
    check('no WebSockets', () => assert.deepEqual(guard.audit.sockets, []));
    check('no page exceptions', () => assert.deepEqual(guard.audit.pageErrors, []));
    result.status = result.failures.length ? 'failed' : 'passed';
  } catch (error) { result.status = 'failed'; result.failures.push(error.message); errors.push(error.stack); }
  finally {
    if (browser) await browser.context.close();
    if (server) await server.close();
    result.finishedAt = new Date().toISOString();
    result.fingerprint = await fingerprint();
    await saveJSON('artifacts/e2e.json', result);
    if (errors.length) { await mkdir(path.join(ROOT, 'artifacts'), { recursive: true }); await writeFile(path.join(ROOT, 'artifacts/e2e-error.log'), errors.join('\n\n')); }
  }
  return result;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runE2E({ headed: process.argv.includes('--headed') });
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === 'passed' ? 0 : result.status === 'blocked' ? 2 : 1;
}
