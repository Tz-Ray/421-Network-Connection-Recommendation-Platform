import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { zipSync, strToU8 } from 'fflate';
import { validateNetwork } from '../src/limits.ts';

for (const build of ['dist', 'dist-demo']) test(`${build}: options parse a 24 MiB export and send only its compact network`, async () => {
  const code = readFileSync(new URL(`../${build}/options.js`, import.meta.url), 'utf8');
  const data = zipSync({
    'Connections.csv': strToU8('First Name,Last Name,URL,Company,Position\nTest,Fixture,https://www.linkedin.com/in/test-fixture,Example,Designer'),
    'messages.csv': new Uint8Array(24 * 1024 * 1024).fill(65),
  }, { level: 0 });
  const nodes = new Map<string, any>();
  const node = (id: string) => {
    if (!nodes.has(id)) nodes.set(id, { textContent: '', value: '', disabled: false, dataset: {}, handlers: new Map(), addEventListener(event: string, handler: Function) { this.handlers.set(event, handler); } });
    return nodes.get(id);
  };
  const input = node('import-file'); input.files = [{ name: 'full.zip', size: data.length, arrayBuffer: async () => data.buffer }];
  const messages: any[] = [];
  const chrome = {
    storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } },
    runtime: { sendMessage: async (payload: any) => { messages.push(payload); return { ok: true, value: validateNetwork(payload.network).meta }; } },
  };
  runInNewContext(code, { chrome, document: { getElementById: node, querySelectorAll: () => [input], activeElement: null },
    crypto, performance, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, setTimeout, clearTimeout });
  await input.handlers.get('change')();
  assert.equal(node('status').dataset.state, 'success', node('status').textContent);
  assert.equal(messages.length, 1); assert.deepEqual(Object.keys(messages[0]).sort(), ['network', 'type']);
  assert.equal(messages[0].network.meta.imported, 1); assert.ok(JSON.stringify(messages[0]).length < 1000);
  assert.equal(input.disabled, false); assert.equal(input.value, '');
});
