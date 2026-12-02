// Locates a Playwright install and a Chromium binary without touching the
// repo's package.json (copied from the team's local test driver). The cached npx Playwright expects a newer browser build
// than the one on disk, so an explicit executablePath is always resolved.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function listDirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
}

function compareVersions(a, b) {
  const pa = String(a).split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  const pb = String(b).split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Returns { chromium, version, from } or throws with install instructions. */
export async function loadPlaywright(localDir) {
  const candidates = [];

  const localPkg = path.join(localDir, 'node_modules', 'playwright');
  if (fs.existsSync(path.join(localPkg, 'index.mjs'))) {
    candidates.push({ dir: localPkg, version: readJson(path.join(localPkg, 'package.json'))?.version ?? '0', local: true });
  }

  if (!candidates.length) {
    const npxRoot = path.join(os.homedir(), '.npm', '_npx');
    for (const d of listDirs(npxRoot)) {
      const dir = path.join(npxRoot, d, 'node_modules', 'playwright');
      if (!fs.existsSync(path.join(dir, 'index.mjs'))) continue;
      const version = readJson(path.join(dir, 'package.json'))?.version ?? '0';
      let mtime = 0;
      try {
        mtime = fs.statSync(dir).mtimeMs;
      } catch {}
      candidates.push({ dir, version, mtime });
    }
    candidates.sort((a, b) => compareVersions(b.version, a.version) || b.mtime - a.mtime);
  }

  if (!candidates.length) {
    throw new Error(
      'Playwright not found (neither ./node_modules/playwright nor ~/.npm/_npx/*/node_modules/playwright).\n' +
        '  Install it here:  npm i --no-save playwright && npx playwright install chromium'
    );
  }

  const pick = candidates[0];
  const mod = await import(pathToFileURL(path.join(pick.dir, 'index.mjs')).href);
  const chromium = mod.chromium ?? mod.default?.chromium;
  if (!chromium) throw new Error(`${pick.dir} does not export chromium.`);
  return { chromium, version: pick.version, from: pick.dir };
}

function newestBuild(root, prefix, rel) {
  const builds = listDirs(root)
    .filter((d) => d.startsWith(prefix))
    .map((d) => ({ d, n: Number.parseInt(d.slice(prefix.length), 10) || 0 }))
    .sort((a, b) => b.n - a.n);
  for (const { d } of builds) {
    const exe = path.join(root, d, ...rel);
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}

/**
 * Picks a Chromium executable: PLAYWRIGHT_CHROMIUM_PATH, else the newest cached
 * full Chromium (headed) or headless shell (headless), else the other kind.
 * Returns { executablePath, kind, headed } — headed is forced off when only a
 * headless shell exists.
 */
export function resolveBrowser(headed, env = process.env) {
  if (env.PLAYWRIGHT_CHROMIUM_PATH) {
    const p = env.PLAYWRIGHT_CHROMIUM_PATH;
    if (!fs.existsSync(p)) throw new Error(`PLAYWRIGHT_CHROMIUM_PATH does not exist: ${p}`);
    return { executablePath: p, kind: 'env', headed, note: null };
  }

  const root = env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  const full = newestBuild(root, 'chromium-', ['chrome-linux64', 'chrome']);
  const shell = newestBuild(root, 'chromium_headless_shell-', ['chrome-headless-shell-linux64', 'chrome-headless-shell']);

  if (headed) {
    if (full) return { executablePath: full, kind: 'chromium', headed: true, note: null };
    if (shell) {
      return {
        executablePath: shell,
        kind: 'headless-shell',
        headed: false,
        note: 'only chrome-headless-shell is cached; running headless',
      };
    }
  } else {
    if (shell) return { executablePath: shell, kind: 'headless-shell', headed: false, note: null };
    if (full) return { executablePath: full, kind: 'chromium', headed: false, note: null };
  }
  throw new Error(
    `No cached Chromium under ${root}.\n` +
      '  Set PLAYWRIGHT_CHROMIUM_PATH=/path/to/chrome, or run: npx playwright install chromium'
  );
}
