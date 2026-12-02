import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { prepareImport } from '../src/importer.ts';
import { createStore } from '../src/storage.ts';
import { mergeSignals, targetRolesFrom, SIGNAL_LIMIT } from '../src/model.ts';
import { zipSync, strToU8 } from 'fflate';
import { CSV_LIMIT, ENTRY_LIMIT, NETWORK_LIMIT, DISPLAY_BYTES, jsonBytes } from '../src/limits.ts';
import type { Network, StoredSignal } from '../src/model.ts';

const csv = new TextEncoder().encode('Notes:\nFictional fixture\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Note\nAda,Fixture,https://www.linkedin.com/in/ada-fixture,private@example.org,Example,Data Engineer,DO_NOT_STORE\nAda,Fixture,https://www.linkedin.com/in/ADA-fixture/?trk=duplicate,,Example,Data Engineer,\nNo,Url,,,Example,Designer,\nInvalid,Url,https://example.org/person,,Example,Designer,');
const network = await prepareImport(csv, 'Connections.csv');
const personKey = Object.keys(network.people)[0];
function port() {
  let data: Record<string, any> = {};
  return { async get() { return structuredClone(data); }, async set(values: Record<string, unknown>) { data = { ...data, ...structuredClone(values) }; }, async clear() { data = {}; } };
}
test('CSV counts unique profiles, duplicates and invalid URLs', () => {
  assert.equal(network.meta.imported, 1); assert.equal(network.meta.skipped, 2); assert.equal(network.meta.duplicates, 1); assert.equal(network.meta.rows, 4);
});
test('only allowed display fields and a hash survive import', () => {
  assert.deepEqual(Object.keys(network.people[personKey]).sort(), ['company', 'firstName', 'lastName', 'title']);
  assert.doesNotMatch(JSON.stringify(network), /DO_NOT_STORE|private@|linkedin\.com|Email Address|Notes:/);
  assert.match(personKey, /^[a-f0-9]{64}$/);
});
test('N01 full ZIP uses the shared importer and keeps only allowed fields', async () => {
  const bytes = new Uint8Array(readFileSync(new URL('../../../testdata/networks/full/N01_kavita-raghavan.zip', import.meta.url)));
  const result = await prepareImport(bytes, 'N01.zip');
  assert.equal(result.meta.rows, 1450);
  assert.equal(result.meta.imported + result.meta.skipped + result.meta.duplicates, 1450);
  assert.ok(result.meta.imported > 1300);
  for (const person of Object.values(result.people)) assert.deepEqual(Object.keys(person).sort(), ['company', 'firstName', 'lastName', 'title']);
  assert.doesNotMatch(JSON.stringify(result), /linkedin\.com\/in\/|@example\.|Messages Sent|Last Messaged|Note"|source"/);
});
for (const [bytes, name] of [[new Uint8Array([1, 2, 3]), 'bad.zip'], [new Uint8Array(), 'empty.csv'], [csv, 'file.json']] as const) {
  test(`bad import rejected: ${name}`, async () => assert.rejects(prepareImport(bytes, name)));
}
test('all-invalid CSV rejected to preserve a previous network', async () => {
  await assert.rejects(prepareImport(new TextEncoder().encode('First Name,Last Name,URL\nA,B,'), 'Connections.csv'), /No valid profile/);
});
test('target roles normalize, dedupe and cap', () => {
  assert.deepEqual(targetRolesFrom('Data Engineer, product manager, DATA   ENGINEER, ,'), ['data engineer', 'product manager']);
  assert.equal(targetRolesFrom(Array.from({ length: 30 }, (_, i) => `Role ${i}`).join(',')).length, 20);
});
test('signals dedupe per person + signal + UTC day with imported display names only', () => {
  const previous: StoredSignal[] = [{ personKey, signal: 'hiring', date: '2026-10-31', name: 'UNTRUSTED NAME' }];
  const result = mergeSignals(previous, [{ personKey, signal: 'hiring' }, { personKey, signal: 'hiring' }, { personKey: 'stranger', signal: 'hiring' }], network, '2026-11-01');
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(row => row.date), ['2026-11-01', '2026-10-31']);
  for (const row of result) { assert.equal(row.name, 'Ada Fixture'); assert.deepEqual(Object.keys(row).sort(), ['date', 'name', 'personKey', 'signal']); }
});
test('cap is 500 newest signal days', () => {
  const rows: StoredSignal[] = Array.from({ length: 600 }, (_, i) => ({ personKey, signal: 'hiring', date: new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10), name: 'discarded' }));
  const result = mergeSignals(rows, [], network);
  assert.equal(result.length, SIGNAL_LIMIT);
  assert.equal(result[0].date, rows.at(-1)!.date);
  assert.equal(result.at(-1)!.date, rows[100].date);
});
test('concurrent tabs cannot overwrite each other’s signals', async () => {
  const local = port(); const store = createStore(local); await store.import(network);
  await Promise.all([store.record(network.revision, [{ personKey, signal: 'hiring' }]), store.record(network.revision, [{ personKey, signal: 'open_to_work' }]), store.record(network.revision, [{ personKey, signal: 'hiring' }])]);
  assert.equal((await local.get()).signals.length, 2);
});
test('clear removes everything and rejects late detections', async () => {
  const local = port(); const store = createStore(local); await store.import(network); await store.roles('data engineer');
  await store.record(network.revision, [{ personKey, signal: 'hiring' }]);
  await store.clear(); await store.record(network.revision, [{ personKey, signal: 'hiring' }]);
  assert.deepEqual(await local.get(), {});
});
test('clear ordered after an in-progress import cannot be undone by its completion', async () => {
  const local = port(); const store = createStore(local);
  await Promise.all([store.import(async () => { await new Promise(resolve => setTimeout(resolve, 5)); return network; }), store.clear()]);
  assert.deepEqual(await local.get(), {});
});
test('reimport clears signals and rejects previous revision', async () => {
  const local = port(); const store = createStore(local); await store.import(network);
  await store.record(network.revision, [{ personKey, signal: 'hiring' }]);
  await store.import({ ...network, revision: 'new' } as Network);
  await store.record(network.revision, [{ personKey, signal: 'hiring' }]);
  assert.deepEqual((await local.get()).signals, []);
});
test('failed storage operation does not poison subsequent work', async () => {
  const local = port(); let fail = true;
  const store = createStore({ ...local, async set(values) { if (fail) { fail = false; throw new Error('quota'); } await local.set(values); } });
  await assert.rejects(store.import(network), /quota/);
  await store.import(network);
  assert.equal((await local.get()).network.revision, network.revision);
});

test('largest testdata full export imports successfully within the local budget', async () => {
  const directory = new URL('../../../testdata/networks/full/', import.meta.url);
  const largest = readdirSync(directory).filter(name => name.endsWith('.zip')).sort((a, b) => statSync(new URL(b, directory)).size - statSync(new URL(a, directory)).size)[0];
  const result = await prepareImport(new Uint8Array(readFileSync(new URL(largest, directory))), largest);
  assert.ok(result.meta.imported > 1000); assert.ok(jsonBytes(result) < NETWORK_LIMIT);
});
test('30,000 connections with long display fields fit with 500 signals and roles', async () => {
  const rows = ['First Name,Last Name,URL,Company,Position'];
  for (let i = 0; i < 30000; i++) rows.push(`${'A'.repeat(40)},${'B'.repeat(40)},https://www.linkedin.com/in/synthetic-${i},${'C'.repeat(60)},${'D'.repeat(110)}`);
  const result = await prepareImport(new TextEncoder().encode(rows.join('\n')), 'Connections.csv');
  assert.equal(result.meta.imported, 30000);
  assert.ok(jsonBytes(result) < NETWORK_LIMIT, String(jsonBytes(result)));
  for (const person of Object.values(result.people)) for (const [field, max] of Object.entries(DISPLAY_BYTES)) assert.equal(jsonBytes(person[field as keyof typeof person]) - 2, max);
  const local = port(); const store = createStore(local); await store.import(result); await store.roles('data engineer, product manager');
  const keys = Object.keys(result.people);
  for (let offset = 0; offset < 500; offset += 100) await store.record(result.revision, keys.slice(offset, offset + 100).map(personKey => ({ personKey, signal: 'hiring' })));
  const stored = await local.get(); assert.equal(stored.signals.length, 500); assert.ok(jsonBytes(stored) < 10 * 1024 * 1024);
});
test('display limits count escaped Unicode bytes without splitting code points', async () => {
  const source = `First Name,Last Name,URL,Company,Position\n${'界'.repeat(100)},${'😀'.repeat(100)},https://www.linkedin.com/in/unicode,${'界'.repeat(100)},${'😀'.repeat(100)}`;
  const result = await prepareImport(strToU8(source), 'Connections.csv');
  for (const [field, max] of Object.entries(DISPLAY_BYTES)) {
    const value = Object.values(result.people)[0][field as keyof typeof DISPLAY_BYTES];
    assert.ok(jsonBytes(value) - 2 <= max); assert.doesNotMatch(value, /\uFFFD/);
  }
});
function withDeclaredSizes(zip: Uint8Array, sizes: Record<string, number>, local = false) {
  const bytes = zip.slice(); const view = new DataView(bytes.buffer); const decoder = new TextDecoder();
  for (let i = 0; i < bytes.length - 46; i++) if (view.getUint32(i, true) === 0x02014b50) {
    const name = decoder.decode(bytes.subarray(i + 46, i + 46 + view.getUint16(i + 28, true)));
    if (sizes[name] !== undefined) {
      view.setUint32(i + 24, sizes[name], true);
      if (local) view.setUint32(view.getUint32(i + 42, true) + 22, sizes[name], true);
    }
  }
  return bytes;
}
test('ZIP size guards reject enormous whitelisted entries before inflation', async () => {
  for (const name of ['Connections.csv', 'messages.csv']) {
    const zip = zipSync({ 'Connections.csv': csv, [name]: csv });
    await assert.rejects(prepareImport(withDeclaredSizes(zip, { [name]: ENTRY_LIMIT + 1 }), 'bomb.zip'), /safe import limit/);
  }
});
test('ZIP total expanded-size guard runs across whitelisted entries', async () => {
  const zip = zipSync({ 'Connections.csv': csv, 'messages.csv': csv, 'notes.csv': csv, 'invitations.csv': csv });
  await assert.rejects(prepareImport(withDeclaredSizes(zip, { 'messages.csv': 50 * 1024 * 1024, 'notes.csv': 50 * 1024 * 1024, 'invitations.csv': 50 * 1024 * 1024 }), 'bomb.zip'), /safe import limit/);
});
test('forged ZIP sizes cannot bypass the bounded streaming inflater', async () => {
  const zip = zipSync({ 'Connections.csv': new Uint8Array(2 * 1024 * 1024).fill(65) });
  await assert.rejects(prepareImport(withDeclaredSizes(zip, { 'Connections.csv': 128 }, true), 'forged.zip'), /safe import limit/);
});
test('oversized CSV and excessive column counts are rejected before parsing', async () => {
  await assert.rejects(prepareImport(new Uint8Array(CSV_LIMIT + 1), 'Connections.csv'), /safe import limit/);
  await assert.rejects(prepareImport(strToU8(','.repeat(200)), 'Connections.csv'), /safe parsing limits/);
  await assert.rejects(prepareImport(strToU8((','.repeat(127) + '\n').repeat(8000)), 'Connections.csv'), /safe parsing limits/);
});
test('a realistic 24 MiB full export ignores message contents', async () => {
  const zip = zipSync({ 'Connections.csv': csv, 'messages.csv': new Uint8Array(24 * 1024 * 1024).fill(65) }, { level: 0 });
  const result = await prepareImport(zip, 'full.zip'); assert.equal(result.meta.imported, 1); assert.ok(jsonBytes(result) < 1000);
});
test('worker loads the network once after restart, then caches records and revisions', async () => {
  const local = port(); await local.set({ network, signals: [] }); let reads = 0;
  const store = createStore({ ...local, async get(keys) { reads++; return local.get(); } });
  await store.record(network.revision, [{ personKey, signal: 'hiring' }]);
  await store.record(network.revision, [{ personKey, signal: 'open_to_work' }]);
  await store.record(network.revision, [{ personKey, signal: 'hiring' }]);
  assert.equal(reads, 1);
  await store.import({ ...network, revision: 'r2' });
  await store.record(network.revision, [{ personKey, signal: 'hiring' }]);
  await store.record('r2', [{ personKey, signal: 'job_change' }]);
  assert.equal(reads, 1); assert.deepEqual((await local.get()).signals.map((row: any) => row.signal), ['job_change']);
});
