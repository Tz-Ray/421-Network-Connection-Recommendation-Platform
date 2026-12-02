import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { prepareImport } from '../src/importer.ts';
for (const build of ['dist', 'dist-demo']) {
const code = readFileSync(new URL(`../${build}/background.js`, import.meta.url), 'utf8');
const bytes = new TextEncoder().encode('First Name,Last Name,URL,Company,Position\nTest,Fixture,https://www.linkedin.com/in/test-fixture,Example,Designer');
const network = await prepareImport(bytes, 'Connections.csv');
function worker(source = code) {
  const attempts: string[] = [];
  const blocked = (api: string) => function () { attempts.push(api); throw new Error(`Network attempt during startup: ${api}`); };
  let listener: any; let stored: any = {};
  const chrome = { runtime: { id: 'test-id', getURL: (file: string) => `chrome-extension://test-id/${file}`, onMessage: { addListener(callback: any) { listener = callback; } } },
    storage: { local: { async get() { return structuredClone(stored); }, async set(items: any) { stored = { ...stored, ...structuredClone(items) }; }, async clear() { stored = {}; } } } };
  runInNewContext(source, { chrome, crypto, performance, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, setTimeout, clearTimeout,
    fetch: blocked('fetch'), XMLHttpRequest: blocked('XHR'), WebSocket: blocked('WebSocket'), EventSource: blocked('EventSource'),
    importScripts: blocked('importScripts'), navigator: { sendBeacon: blocked('beacon') } });
  assert.deepEqual(attempts, [], 'Worker startup attempted networking');
  return { state: () => stored, send: (message: any, sender = { id: 'test-id', url: 'chrome-extension://test-id/options.html' }) => new Promise<any>(resolve => { if (!listener(message, sender, resolve)) resolve(null); }) };
}
test(`${build}: worker rejects imports, settings and clear from content scripts and other extensions`, async () => {
  const w = worker();
  for (const message of [{ type: 'import', network }, { type: 'roles', value: 'data engineer' }, { type: 'clear' }]) {
    assert.equal(await w.send(message, { id: 'test-id', url: 'https://www.linkedin.com/feed/' }), null);
    assert.equal(await w.send(message, { id: 'other-id', url: 'chrome-extension://test-id/options.html' }), null);
  }
  assert.deepEqual(w.state(), {});
});
test(`${build}: worker imports locally, records only trusted fields and clears all data`, async () => {
  const w = worker(); const imported = await w.send({ type: 'import', network });
  assert.equal(imported.ok, true); assert.equal(imported.value.imported, 1);
  const { revision, people } = w.state().network; const personKey = Object.keys(people)[0];
  await w.send({ type: 'record', revision, entries: [{ personKey, signal: 'hiring', name: 'PAGE NAME', text: 'PAGE TEXT', date: '1900-01-01' }, { personKey: 'unknown', signal: 'hiring' }, { personKey, signal: 'not_a_signal' }] }, { id: 'test-id', url: 'https://www.linkedin.com/feed/' });
  const rows = w.state().signals;
  assert.equal(rows.length, 1); assert.equal(rows[0].name, 'Test Fixture'); assert.equal(rows[0].date, new Date().toISOString().slice(0, 10));
  assert.deepEqual(Object.keys(rows[0]).sort(), ['date', 'name', 'personKey', 'signal']);
  await w.send({ type: 'clear' }); assert.deepEqual(w.state(), {});
});
test(`${build}: worker returns a useful import error and can still process the next command`, async () => {
  const w = worker(); const bad = await w.send({ type: 'import', network: { people: {} } });
  assert.equal(bad.ok, false); assert.match(bad.error, /Invalid prepared network/);
  const good = await w.send({ type: 'roles', value: 'Data Engineer' }); assert.equal(good.ok, true);
  assert.deepEqual(Array.from(w.state().targetRoles), ['data engineer']);
});

test(`${build}: startup network audit is armed before evaluation and catches a canary`, () => {
  worker();
  assert.throws(() => worker(`try { fetch('http://127.0.0.1/startup-canary'); } catch {} ${code}`), /Worker startup attempted networking/);
});
}
