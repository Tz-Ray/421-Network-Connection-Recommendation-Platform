// tests/rules/test.graph.rules.mjs
//
// Security-rule tests for the opt-in "common connections" graph in firestore.rules:
//   graph_people/{personKey}   { members: uid[], updatedAt }
//   graph_members/{uid}        { displayName, updatedAt }   (existence = opted in)
// Reads the repo's ../../firestore.rules directly (no copy step).
// Run from this directory: npm ci && npm test   (needs firebase-tools and Java 21+)

import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  serverTimestamp,
  writeBatch,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rules = fs.readFileSync(path.join(__dirname, '..', '..', 'firestore.rules'), 'utf8');

const PROJECT_ID = 'demo-rules-test';
const HOST = '127.0.0.1';
const PORT = 8181; // must match tests/rules/firebase.json

const UID_A = 'user-a';
const UID_B = 'user-b';
const UID_C = 'user-c';

const KEY_1 = '1'.repeat(64);
const KEY_2 = '2'.repeat(64);

let testEnv;

const dbFor = (uid) => testEnv.authenticatedContext(uid).firestore();

function join(db, uid, displayName = `Name ${uid}`) {
  return setDoc(doc(db, 'graph_members', uid), { displayName, updatedAt: serverTimestamp() });
}

function addSelf(db, uid, key) {
  return setDoc(
    doc(db, 'graph_people', key),
    { members: arrayUnion(uid), updatedAt: serverTimestamp() },
    { merge: true }
  );
}

function removeSelf(db, uid, key) {
  return updateDoc(doc(db, 'graph_people', key), {
    members: arrayRemove(uid),
    updatedAt: serverTimestamp(),
  });
}

/** Seeds docs bypassing rules. */
async function seed(fn) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
}

describe('firestore.rules (graph_people / graph_members)', () => {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules, host: HOST, port: PORT },
    });
  });

  after(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  // ---------------------------------------------------------------- reads

  test('member recorded on a node can get it; a non-member cannot', async () => {
    await seed((db) => setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A, UID_B], updatedAt: new Date() }));
    await seed((db) => join(db, UID_C));

    const snap = await assertSucceeds(getDoc(doc(dbFor(UID_A), 'graph_people', KEY_1)));
    assert.deepEqual(snap.data().members, [UID_A, UID_B]);

    // C is a graph member but not on this node.
    await assertFails(getDoc(doc(dbFor(UID_C), 'graph_people', KEY_1)));
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'graph_people', KEY_1)));
  });

  test('array-contains query on my own uid is accepted and returns only my nodes', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A, UID_B], updatedAt: new Date() });
      await setDoc(doc(db, 'graph_people', KEY_2), { members: [UID_B], updatedAt: new Date() });
    });

    const db = dbFor(UID_A);
    const snap = await assertSucceeds(
      getDocs(query(collection(db, 'graph_people'), where('members', 'array-contains', UID_A)))
    );
    assert.deepEqual(snap.docs.map((d) => d.id), [KEY_1]);
  });

  test('denied: array-contains query for someone else\'s uid, and an unfiltered list', async () => {
    const db = dbFor(UID_A);
    await assertFails(getDocs(query(collection(db, 'graph_people'), where('members', 'array-contains', UID_B))));
    await assertFails(getDocs(collection(db, 'graph_people')));
  });

  // --------------------------------------------------------------- create

  test('create requires my graph_members doc (existing or in the same batch)', async () => {
    const db = dbFor(UID_A);
    await assertFails(addSelf(db, UID_A, KEY_1));

    // Opt-in batch: member doc + node in one commit.
    const batch = writeBatch(db);
    batch.set(doc(db, 'graph_members', UID_A), { displayName: 'A', updatedAt: serverTimestamp() });
    batch.set(doc(db, 'graph_people', KEY_1), { members: arrayUnion(UID_A), updatedAt: serverTimestamp() }, { merge: true });
    await assertSucceeds(batch.commit());

    // Member doc already present.
    await assertSucceeds(addSelf(db, UID_A, KEY_2));
  });

  test('a 400-op batch of node creates passes (existsAfter on one doc stays within access limits)', async () => {
    const db = dbFor(UID_A);
    await assertSucceeds(join(db, UID_A));
    const batch = writeBatch(db);
    for (let i = 0; i < 400; i++) {
      const key = i.toString(16).padStart(64, '0');
      batch.set(doc(db, 'graph_people', key), { members: arrayUnion(UID_A), updatedAt: serverTimestamp() }, { merge: true });
    }
    await assertSucceeds(batch.commit());
  });

  test('denied create: bad key, extra field, another uid, client timestamp', async () => {
    const db = dbFor(UID_A);
    await assertSucceeds(join(db, UID_A));
    await assertFails(addSelf(db, UID_A, 'not-a-hash'));
    await assertFails(addSelf(db, UID_A, 'A'.repeat(64)));
    await assertFails(
      setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A], updatedAt: serverTimestamp(), name: 'Jane' })
    );
    await assertFails(setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_B], updatedAt: serverTimestamp() }));
    await assertFails(
      setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A, UID_B], updatedAt: serverTimestamp() })
    );
    await assertFails(setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A], updatedAt: new Date(0) }));
  });

  // --------------------------------------------------------------- update

  test('member can add themselves to an existing node and remove themselves again', async () => {
    await seed((db) => setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_B], updatedAt: new Date() }));
    const db = dbFor(UID_A);
    await assertSucceeds(join(db, UID_A));
    await assertSucceeds(addSelf(db, UID_A, KEY_1));
    await assertSucceeds(removeSelf(db, UID_A, KEY_1));
  });

  test('denied: adding myself to an existing node without a graph_members doc', async () => {
    await seed((db) => setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_B], updatedAt: new Date() }));
    await assertFails(addSelf(dbFor(UID_A), UID_A, KEY_1));
  });

  test('denied: touching updatedAt on a node I am not on (members unchanged)', async () => {
    await seed((db) => setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_B], updatedAt: new Date() }));
    const db = dbFor(UID_A);
    await assertFails(updateDoc(doc(db, 'graph_people', KEY_1), { updatedAt: serverTimestamp() }));
    await assertSucceeds(join(db, UID_A));
    await assertFails(updateDoc(doc(db, 'graph_people', KEY_1), { updatedAt: serverTimestamp() }));
  });

  test('denied: adding or removing another uid', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A, UID_B], updatedAt: new Date() });
      await join(db, UID_A);
    });
    const db = dbFor(UID_A);
    await assertFails(
      updateDoc(doc(db, 'graph_people', KEY_1), { members: arrayRemove(UID_B), updatedAt: serverTimestamp() })
    );
    await assertFails(
      updateDoc(doc(db, 'graph_people', KEY_1), { members: arrayUnion(UID_C), updatedAt: serverTimestamp() })
    );
    // Replace the whole array: removes B and adds C.
    await assertFails(
      updateDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A, UID_C], updatedAt: serverTimestamp() })
    );
    // Remove myself and B at once.
    await assertFails(updateDoc(doc(db, 'graph_people', KEY_1), { members: [], updatedAt: serverTimestamp() }));
  });

  test('denied update: extra field or client timestamp', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A], updatedAt: new Date() });
      await join(db, UID_A);
    });
    const db = dbFor(UID_A);
    await assertFails(
      updateDoc(doc(db, 'graph_people', KEY_1), { members: arrayRemove(UID_A), updatedAt: serverTimestamp(), x: 1 })
    );
    await assertFails(updateDoc(doc(db, 'graph_people', KEY_1), { members: arrayRemove(UID_A), updatedAt: new Date(0) }));
  });

  test('can remove myself after my graph_members doc is deleted (opt-out)', async () => {
    await seed((db) => setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A, UID_B], updatedAt: new Date() }));
    const db = dbFor(UID_A);
    await assertSucceeds(join(db, UID_A));
    await assertSucceeds(deleteDoc(doc(db, 'graph_members', UID_A)));
    await assertSucceeds(removeSelf(db, UID_A, KEY_1));
    // ...and can no longer read the node.
    await assertFails(getDoc(doc(db, 'graph_people', KEY_1)));
  });

  test('denied: deleting a node, even one I am alone on', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'graph_people', KEY_1), { members: [UID_A], updatedAt: new Date() });
      await join(db, UID_A);
    });
    await assertFails(deleteDoc(doc(dbFor(UID_A), 'graph_people', KEY_1)));
  });

  // -------------------------------------------------------- graph_members

  test('graph_members: owner create/update/delete with valid fields', async () => {
    const db = dbFor(UID_A);
    await assertSucceeds(join(db, UID_A, 'Alice'));
    await assertSucceeds(join(db, UID_A, 'Alice B'));
    await assertSucceeds(deleteDoc(doc(db, 'graph_members', UID_A)));
  });

  test('graph_members: denied writes for another uid or with bad fields', async () => {
    const db = dbFor(UID_A);
    await assertFails(join(db, UID_B));
    await assertFails(join(db, UID_A, ''));
    await assertFails(join(db, UID_A, 'x'.repeat(81)));
    await assertFails(setDoc(doc(db, 'graph_members', UID_A), { displayName: 'A', updatedAt: serverTimestamp(), email: 'a@x' }));
    await assertFails(setDoc(doc(db, 'graph_members', UID_A), { displayName: 'A' }));
    await assertFails(setDoc(doc(db, 'graph_members', UID_A), { displayName: 7, updatedAt: serverTimestamp() }));
    await seed((sdb) => join(sdb, UID_B));
    await assertFails(deleteDoc(doc(db, 'graph_members', UID_B)));
    await assertFails(join(testEnv.unauthenticatedContext().firestore(), UID_A));
  });

  test('graph_members read gate: owner always; others only after opting in; never list', async () => {
    await seed((db) => join(db, UID_B, 'Bob'));
    const db = dbFor(UID_A);
    // Own doc (absent) is readable, so isGraphMember works before opting in.
    const own = await assertSucceeds(getDoc(doc(db, 'graph_members', UID_A)));
    assert.equal(own.exists(), false);
    await assertFails(getDoc(doc(db, 'graph_members', UID_B)));

    await assertSucceeds(join(db, UID_A));
    const bob = await assertSucceeds(getDoc(doc(db, 'graph_members', UID_B)));
    assert.equal(bob.data().displayName, 'Bob');
    // A member who left (doc missing) reads as absent, not as an error.
    const gone = await assertSucceeds(getDoc(doc(db, 'graph_members', UID_C)));
    assert.equal(gone.exists(), false);

    await assertFails(getDocs(collection(db, 'graph_members')));
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'graph_members', UID_B)));
  });
});
