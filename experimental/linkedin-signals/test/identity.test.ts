import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { getField, URL_KEYS } from '../../../lib/connectionFields.ts';
import { personKeyForUrl, normalizeProfileUrl } from '../src/identity.ts';

const hash = '9fa2748d68133b54ae2d4c10641b327d6fec657f9b8784401d6a4c40dc9a73b7';
for (const url of ['https://www.linkedin.com/in/Kavita-Raghavan/', 'linkedin.com/in/kavita-raghavan', 'https://uk.linkedin.com/in/kavita-raghavan/?trk=fixture#top', '//www.linkedin.com/in/kavita-raghavan/details/experience/', '  HTTP://LINKEDIN.COM/in/KAVITA-RAGHAVAN  ']) {
  test(`graph-compatible SHA-256: ${url}`, async () => assert.equal(await personKeyForUrl(url), hash));
}
test('encoded Unicode uses the graph normalizer before hashing', async () => {
  assert.equal(await personKeyForUrl('https://www.linkedin.com/in/Jos%C3%A9'), 'b604fb099f921d6ace3f5d75592f61db9c10ed4e2e4d50e88f956d373713be78');
});
// Read, never import, networkGraph.ts: evaluating only its two pure functions
// avoids Firebase and makes changes to the actual graph algorithm break these pins.
const graphSource = readFileSync(new URL('../../../lib/networkGraph.ts', import.meta.url), 'utf8');
const start = graphSource.indexOf('async function sha256Hex(');
const end = graphSource.indexOf('/** 1..80 chars', start);
assert.ok(start >= 0 && end > start);
const graphFunctions = stripTypeScriptTypes(graphSource.slice(start, end).replace('export async', 'async'));
const graphPersonKey = runInNewContext(`${graphFunctions}\npersonKeyFor`, { crypto, TextEncoder, normalizeProfileUrl, getField, URL_KEYS });
const graphPins = [
  ['https://www.linkedin.com/in/Kavita-Raghavan/', '9fa2748d68133b54ae2d4c10641b327d6fec657f9b8784401d6a4c40dc9a73b7'],
  ['https://www.linkedin.com/in/Jos%C3%A9', 'b604fb099f921d6ace3f5d75592f61db9c10ed4e2e4d50e88f956d373713be78'],
  ['https://www.linkedin.com/in/senior-person/?tracking=discard', 'c51addea61c1c1060769c0bc046dbd180e0b836a8747dd86e354443733de3f09'],
];
for (const [url, expected] of graphPins) test(`literal personKey from the graph source: ${url}`, async () => {
  assert.equal(await graphPersonKey({ URL: url }), expected);
  assert.equal(await personKeyForUrl(url), expected);
});
for (const url of ['', '[placeholder]', 'https://example.org/in/somebody', 'https://linkedin.com/company/example', 'https://linkedin.com/in/', 'https://linkedin.com.evil.test/in/person', '/in/person']) {
  test(`invalid profile is skipped: ${url || '(empty)'}`, async () => assert.equal(await personKeyForUrl(url), null));
}
