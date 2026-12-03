// Integration tests for the shared connection graph against the LOCAL emulators
// (Auth + Firestore, project demo-ncrp-graph, the repo's firestore.rules).
// Drives the app's real lib/connectionsStore.ts + lib/networkGraph.ts and checks
// them against counts computed independently from the testdata files.
//
// Run from this directory (starts the emulators via `firebase emulators:exec`):
//   npm test
// GRAPH_TEST_MEMBERS=N01,N02,C01,C02,C08 overrides the seeded subset.
import './lib/register.mjs';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, pickOwners, importOwner } from './lib/datasets.mjs';
import { hashOf, intersectionSize, personStrings, profileId, profileSet } from './lib/independent.mjs';
import { listAll } from './lib/admin.mjs';
import { appModules, seed, signInOwner } from './seed.mjs';

const IDS = (process.env.GRAPH_TEST_MEMBERS || 'N01,N02,C01,C02,C08').split(',');
const owners = pickOwners(IDS);
const expectedGraph = JSON.parse(fs.readFileSync(path.join(REPO, 'testdata', 'graph', 'expected_graph.json'), 'utf8'));

let mods;
let seeded; // [{ id, uid, ... }]
const uidOf = (id) => seeded.find((s) => s.id === id).uid;
const idOfUid = (uid) => seeded.find((s) => s.uid === uid)?.id;

async function as(id, fn) {
  const owner = owners.find((o) => o.id === id);
  await signInOwner(owner, mods);
  try {
    return await fn(uidOf(id));
  } finally {
    await mods.authApi.signOut(mods.fb.auth);
  }
}

/** member id -> shared count, as the app sees it for `viewer`. */
async function viewOf(viewer) {
  return as(viewer, async (uid) => {
    const c = await mods.graph.loadCommonConnections(uid);
    return new Map(c.members.map((m) => [idOfUid(m.uid), m.personKeys.length]));
  });
}

async function nodesWith(uid) {
  return new Set((await listAll('graph_people')).filter((d) => (d.fields.members ?? []).includes(uid)).map((d) => d.id));
}

before(async () => {
  mods = await appModules();
  seeded = await seed(owners, { log: () => {} });
});

after(async () => {
  // grpc keeps the process alive otherwise.
  setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref();
});

describe('shared graph vs independent counts', () => {
  test('per-pair shared count = distinct profile URLs present in both files', async (t) => {
    const sets = new Map(owners.map((o) => [o.id, profileSet(o.file)]));
    const rows = [];
    for (const a of owners) {
      const seen = await viewOf(a.id);
      for (const b of owners) {
        if (a.id === b.id) continue;
        const independent = intersectionSize(sets.get(a.id), sets.get(b.id));
        const app = seen.get(b.id) ?? 0;
        assert.equal(app, independent, `${a.id} sees ${b.id}: app ${app} vs independent ${independent}`);
        if (a.id < b.id) {
          const pair = expectedGraph.ownerPairs.find(
            (p) => (p.a === a.id && p.b === b.id) || (p.a === b.id && p.b === a.id)
          );
          rows.push({ pair: `${a.id}-${b.id}`, app, independent, expected_graph: pair?.mutualConnections ?? null, directlyConnected: pair?.directlyConnected ?? null });
        }
      }
    }
    t.diagnostic('pair comparison (app = loadCommonConnections, independent = files, expected_graph = ownerPairs.mutualConnections):');
    for (const r of rows) t.diagnostic(JSON.stringify(r));
    const out = process.env.GRAPH_TEST_REPORT;
    if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 2));
  });
});

describe('leave and rejoin', () => {
  test('a member who leaves disappears from every view and from every node; rejoin restores counts', async () => {
    const leaver = owners.find((o) => o.id === 'C02') ?? owners[owners.length - 1];
    const others = owners.filter((o) => o.id !== leaver.id);
    const before = new Map();
    for (const o of others) before.set(o.id, (await viewOf(o.id)).get(leaver.id) ?? 0);
    assert.ok([...before.values()].some((n) => n > 0), 'leaver shares people with someone');

    const left = await as(leaver.id, (uid) => mods.graph.leaveGraph(uid));
    assert.ok(left > 0);
    for (const o of others) assert.equal((await viewOf(o.id)).has(leaver.id), false, `${o.id} still sees ${leaver.id}`);
    assert.equal((await nodesWith(uidOf(leaver.id))).size, 0, 'uid still on some node');
    assert.equal((await listAll('graph_members')).some((d) => d.id === uidOf(leaver.id)), false);

    const { rows } = await importOwner(leaver);
    await as(leaver.id, async (uid) => mods.graph.joinGraph(uid, await mods.graph.resolveGraphDisplayName(uid), rows));
    for (const o of others) assert.equal((await viewOf(o.id)).get(leaver.id) ?? 0, before.get(o.id), `${o.id} after rejoin`);
  });
});

describe('re-sync', () => {
  test('re-sync after removing rows removes exactly those memberships', async () => {
    const owner = owners.find((o) => o.id === 'C01') ?? owners[0];
    const { rows } = await importOwner(owner);
    // Drop 25 rows whose profile appears exactly once in the file.
    const count = new Map();
    for (const r of rows) {
      const p = profileId(String(r.URL ?? ''));
      if (p) count.set(p, (count.get(p) ?? 0) + 1);
    }
    const dropIdx = [];
    for (let i = 0; i < rows.length && dropIdx.length < 25; i += 7) {
      const p = profileId(String(rows[i].URL ?? ''));
      if (p && count.get(p) === 1) dropIdx.push(i);
    }
    const dropped = new Set(dropIdx.map((i) => hashOf(profileId(String(rows[i].URL)))));
    const kept = rows.filter((_, i) => !dropIdx.includes(i));
    const uid = uidOf(owner.id);
    const beforeNodes = await nodesWith(uid);
    for (const k of dropped) assert.ok(beforeNodes.has(k), 'dropped key was shared before');

    const res = await as(owner.id, (u) => mods.graph.syncNetworkGraph(u, kept));
    assert.equal(res.removed, dropped.size);
    assert.equal(res.added, 0);
    const afterNodes = await nodesWith(uid);
    assert.deepEqual([...afterNodes].sort(), [...beforeNodes].filter((k) => !dropped.has(k)).sort());

    const restore = await as(owner.id, (u) => mods.graph.syncNetworkGraph(u, rows));
    assert.equal(restore.added, dropped.size);
    assert.equal(restore.removed, 0);
    assert.deepEqual([...(await nodesWith(uid))].sort(), [...beforeNodes].sort());
  });
});

describe('privacy', () => {
  test('graph_* documents hold only hashes, seeded uids, owner display names and timestamps', async () => {
    const people = await listAll('graph_people');
    const members = await listAll('graph_members');
    assert.ok(people.length > 0 && members.length === owners.length);
    const uids = new Set(seeded.map((s) => s.uid));
    const ownerNames = new Set(owners.map((o) => o.name));

    const stored = [];
    for (const d of people) {
      assert.match(d.id, /^[0-9a-f]{64}$/);
      assert.deepEqual(Object.keys(d.raw).sort(), ['members', 'updatedAt']);
      assert.ok('timestampValue' in d.raw.updatedAt);
      for (const m of d.fields.members) {
        assert.ok(uids.has(m), `unknown member entry ${m}`);
      }
    }
    for (const d of members) {
      assert.ok(uids.has(d.id));
      assert.deepEqual(Object.keys(d.raw).sort(), ['displayName', 'updatedAt']);
      assert.ok(ownerNames.has(d.fields.displayName), `displayName ${d.fields.displayName} is not an owner's own name`);
      stored.push(d.fields.displayName);
    }

    // Belt and braces: no stored string (ids, members, names) contains any
    // connection's name, email, title, company or URL. Owner names are excluded
    // (owners appear in each other's files; their own display name is shared
    // by design).
    stored.push(...people.map((d) => d.id), ...people.flatMap((d) => d.fields.members));
    const haystack = stored.map((s) => s.toLowerCase());
    let checked = 0;
    for (const o of owners) {
      for (const s of personStrings(o.file)) {
        if (ownerNames.has(s) || s.length < 6) continue;
        const needle = s.toLowerCase();
        checked++;
        const hit = haystack.find((h) => h.includes(needle));
        assert.equal(hit, undefined, `stored value contains "${s}" from ${o.id}`);
      }
    }
    assert.ok(checked > 1000, `scanned ${checked} strings`);
  });
});

describe('rules in emulator mode', () => {
  test('a member cannot read a node they are not on, nor list the collection, nor add someone else', async () => {
    const viewer = owners[0];
    const uid = uidOf(viewer.id);
    const people = await listAll('graph_people');
    const someoneElse = seeded.find((s) => s.uid !== uid).uid;
    const notMine = people.find((d) => !d.fields.members.includes(uid));
    // The other member must not be on this node already, or arrayUnion would change nothing.
    const mine = people.find((d) => d.fields.members.includes(uid) && !d.fields.members.includes(someoneElse));
    assert.ok(notMine && mine);
    const fs_ = await import('firebase/firestore');
    const { db } = mods.fb;
    await as(viewer.id, async () => {
      await fs_.getDoc(fs_.doc(db, 'graph_people', mine.id)); // allowed
      await assert.rejects(fs_.getDoc(fs_.doc(db, 'graph_people', notMine.id)), /permission/i);
      await assert.rejects(fs_.getDocs(fs_.collection(db, 'graph_people')), /permission/i);
      await assert.rejects(fs_.getDocs(fs_.collection(db, 'graph_members')), /permission/i);
      await assert.rejects(
        fs_.updateDoc(fs_.doc(db, 'graph_people', mine.id), {
          members: fs_.arrayUnion(someoneElse),
          updatedAt: fs_.serverTimestamp(),
        }),
        /permission/i
      );
    });
  });
});
