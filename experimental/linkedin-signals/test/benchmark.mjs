import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { prepareImport } from '../src/importer.ts';
import { personKeyForUrl } from '../src/identity.ts';
import { detectSignals, badgeText } from '../src/detection.ts';
import { ROOT, REPO, N01, readJSON, saveJSON, timing, fingerprint } from './harness.mjs';

export async function benchmark() {
  const dir = path.join(REPO, 'testdata/networks/full');
  const imports = [];
  let n01;
  for (const file of (await readdir(dir)).filter(file => file.endsWith('.zip')).sort()) {
    const bytes = new Uint8Array(await readFile(path.join(dir, file)));
    const network = await prepareImport(bytes, file);
    imports.push({ file, bytes: bytes.length, ...network.meta });
    if (path.join(dir, file) === N01) n01 = network;
  }
  assert.ok(n01);
  const fixtures = await readJSON('fixtures/expected.json');
  const counts = Object.fromEntries(['open_to_work', 'hiring', 'job_change', 'role_match'].map(signal => [signal, { TP: 0, FP: 0, FN: 0, TN: 0 }]));
  const table = [];
  const samples = [];
  for (const item of fixtures.posts) {
    const start = performance.now();
    const key = await personKeyForUrl(item.url);
    const person = key ? n01.people[key] : undefined;
    const detection = person ? detectSignals(item.text, item.storedTitle ? person.title : item.title, fixtures.targetRoles, item.frame, person.title) : { signals: [], roles: [] };
    const actualBadge = person ? badgeText(detection) : null;
    const ms = performance.now() - start;
    samples.push(ms);
    assert.equal(!!person, item.connection, item.id);
    assert.equal(actualBadge, item.badge, item.id);
    for (const signal of Object.keys(counts)) {
      const expected = item.expected.includes(signal); const actual = detection.signals.includes(signal);
      counts[signal][actual ? expected ? 'TP' : 'FP' : expected ? 'FN' : 'TN']++;
    }
    table.push({ id: item.id, connection: item.connection, expected: item.badge, actual: actualBadge, processingMs: ms });
  }
  const result = { environment: `Node ${process.version}; offline pure-module benchmark, not browser timing`,
    imports, largestByBytes: [...imports].sort((a, b) => b.bytes - a.bytes)[0], largestByRows: [...imports].sort((a, b) => b.rows - a.rows)[0],
    detection: counts, processingMs: timing(samples), postTable: table, finishedAt: new Date().toISOString(), fingerprint: await fingerprint() };
  await saveJSON('artifacts/benchmark.json', result);
  return result;
}
