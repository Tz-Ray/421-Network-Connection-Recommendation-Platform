import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
for (const dir of ['dist', 'dist-demo']) {
  test(`${dir}: MV3 with storage only and exact host allowlist`, () => {
    const manifest = JSON.parse(read(`${dir}/manifest.json`));
    const hosts = ['https://www.linkedin.com/*', ...(dir === 'dist-demo' ? ['http://127.0.0.1/*', 'http://localhost/*'] : [])];
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual(manifest.permissions, ['storage']);
    assert.deepEqual(manifest.host_permissions, hosts);
    assert.equal(manifest.content_scripts.length, 1);
    assert.deepEqual(manifest.content_scripts[0].matches, hosts);
    assert.equal(manifest.optional_permissions, undefined); assert.equal(manifest.externally_connectable, undefined);
    assert.match(manifest.content_security_policy.extension_pages, /connect-src 'none'/);
    for (const file of ['background.js', 'content.js', 'options.js', 'popup.js', 'options.html', 'popup.html', 'ui.css', 'content.css']) assert.ok(read(`${dir}/${file}`).length);
  });
  test(`${dir}: bundles contain no outbound APIs or page automation`, () => {
    for (const file of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter(file => /\.(js|html|css)$/.test(file))) {
      const code = read(`${dir}/${file}`);
      assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts\s*\(|https?:\/\/(?!www\.linkedin\.com)/i, file);
      assert.doesNotMatch(code, /eval\s*\(|new Function\s*\(/, file);
    }
    assert.doesNotMatch(read(`${dir}/content.js`), /\.click\s*\(|\.scroll(?:To|By|IntoView)\s*\(|window\.open\s*\(/);
  });
}
test('production artifacts never include localhost, fixture markers or performance hooks', () => {
  for (const file of readdirSync(new URL('../dist/', import.meta.url))) assert.doesNotMatch(read(`dist/${file}`), /127\.0\.0\.1|localhost|fixtureData|processingMs|badgedAt|observedAt|network-signals-test-read|testBadgeText/);
});
test('esbuild imports original pure modules and excludes Firebase', () => {
  for (const name of ['build-production', 'build-demo']) {
    const inputs = Object.keys(JSON.parse(read(`artifacts/${name}.json`)).inputs);
    for (const module of ['linkedinExport.ts', 'connectionFields.ts', 'search.ts', 'searchTaxonomy.ts']) assert.ok(inputs.some(file => file.endsWith(`/lib/${module}`)), module);
    assert.ok(inputs.some(file => file.includes('fflate')));
    assert.ok(!inputs.some(file => /firebase|networkGraph|proxyClient|AuthContext/i.test(file)));
  }
});
