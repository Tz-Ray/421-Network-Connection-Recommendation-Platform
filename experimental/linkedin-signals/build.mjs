import { build } from 'esbuild';
import { mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export function manifest(demo = false) {
  const matches = ['https://www.linkedin.com/*', ...(demo ? ['http://127.0.0.1/*', 'http://localhost/*'] : [])];
  return {
    manifest_version: 3, name: `Network Signals${demo ? ' · Fixture Demo' : ' · Local'}`, version: '0.1.0',
    description: 'Local signals from your imported connections, only while you browse.',
    permissions: ['storage'], host_permissions: matches,
    action: { default_popup: 'popup.html', default_title: 'Network signals' },
    options_page: 'options.html', background: { service_worker: 'background.js' },
    content_scripts: [{ matches, js: ['content.js'], css: ['content.css'], run_at: 'document_idle' }],
    content_security_policy: { extension_pages: "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'" },
  };
}
export async function buildAll() {
  for (const demo of [false, true]) {
    const outdir = path.join(ROOT, demo ? 'dist-demo' : 'dist');
    await rm(outdir, { recursive: true, force: true });
    await mkdir(outdir, { recursive: true });
    const result = await build({ absWorkingDir: ROOT, entryPoints: ['src/background.ts', 'src/content.ts', 'src/options.ts', 'src/popup.ts'], outdir,
      bundle: true, format: 'iife', platform: 'browser', target: 'chrome120', minify: true,
      define: { __DEMO__: JSON.stringify(demo) }, legalComments: 'none', metafile: true, logLevel: 'silent' });
    const forbidden = Object.keys(result.metafile.inputs).filter(name => /firebase|networkGraph|proxyClient|AuthContext/i.test(name));
    if (forbidden.length) throw new Error(`Forbidden dependencies: ${forbidden.join(', ')}`);
    for (const name of ['options.html', 'popup.html', 'ui.css', 'content.css']) await copyFile(path.join(ROOT, 'public', name), path.join(outdir, name));
    await writeFile(path.join(outdir, 'manifest.json'), `${JSON.stringify(manifest(demo), null, 2)}\n`);
    await mkdir(path.join(ROOT, 'artifacts'), { recursive: true });
    await writeFile(path.join(ROOT, 'artifacts', demo ? 'build-demo.json' : 'build-production.json'), `${JSON.stringify(result.metafile, null, 2)}\n`);
    console.log(`Built ${path.basename(outdir)}/ (${Object.values(result.metafile.outputs).reduce((sum, output) => sum + output.bytes, 0).toLocaleString()} JS bytes)`);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildAll();
