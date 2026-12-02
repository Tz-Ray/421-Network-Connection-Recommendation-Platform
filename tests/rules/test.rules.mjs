// tests/rules/test.rules.mjs
//
// Security-rule tests for the repo's firestore.rules (users, connections, rankingFeedback,
// ranking_telemetry, savedSearches, favorites), run against the Firestore emulator via
// @firebase/rules-unit-testing. Reads ../../firestore.rules directly (no copy step).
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
  Timestamp,
} from 'firebase/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RULES_PATH = path.join(__dirname, '..', '..', 'firestore.rules');
const rulesLF = fs.readFileSync(RULES_PATH, 'utf8');
const rulesCRLF = rulesLF.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');

const PROJECT_ID = 'demo-rules-test';
const HOST = '127.0.0.1';
const PORT = 8181; // must match tests/rules/firebase.json

const UID_A = 'user-a';
const UID_B = 'user-b';

const HEX_A = 'a'.repeat(64); // queryKey in most tests
const HEX_B = 'b'.repeat(64); // candidateId in most tests
const HEX_C = 'c'.repeat(64); // a second, distinct candidateId

let testEnv;

async function makeEnv(rules) {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules, host: HOST, port: PORT },
  });
}

describe('firestore.rules (rankingFeedback / ranking_telemetry)', () => {
  before(async () => {
    testEnv = await makeEnv(rulesLF);
  });

  after(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  // ---------------------------------------------------------------------
  // Line-ending sanity check: the live ruleset was deployed from a Windows
  // machine (CRLF). Confirm both the repo's as-committed LF file and a
  // CRLF-converted copy compile in the emulator.
  // ---------------------------------------------------------------------
  test('repo firestore.rules (LF, as committed) loads in the emulator', async () => {
    const env = await makeEnv(rulesLF);
    await env.cleanup();
  });

  test('CRLF-converted copy of firestore.rules also loads in the emulator', async () => {
    const env = await makeEnv(rulesCRLF);
    await env.cleanup();
  });

  // ---------------------------------------------------------------------
  // users/{uid}/rankingFeedback/{voteId}
  // ---------------------------------------------------------------------

  test('owner can create a valid rankingFeedback doc with correct id', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertSucceeds(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('owner can update (overwrite) their own rankingFeedback doc', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    const ref = doc(db, 'users', UID_A, 'rankingFeedback', voteId);
    await assertSucceeds(
      setDoc(ref, { candidateId: HEX_B, queryKey: HEX_A, feedback: 'relevant', updatedAt: serverTimestamp() })
    );
    await assertSucceeds(
      setDoc(ref, { candidateId: HEX_B, queryKey: HEX_A, feedback: 'irrelevant', updatedAt: serverTimestamp() })
    );
  });

  test('owner can read their own rankingFeedback doc', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    const ref = doc(db, 'users', UID_A, 'rankingFeedback', voteId);
    await assertSucceeds(
      setDoc(ref, { candidateId: HEX_B, queryKey: HEX_A, feedback: 'relevant', updatedAt: serverTimestamp() })
    );
    const snap = await assertSucceeds(getDoc(ref));
    assert.equal(snap.data().feedback, 'relevant');
  });

  test('owner can query their own rankingFeedback by queryKey', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertSucceeds(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
    const snap = await assertSucceeds(
      getDocs(query(collection(db, 'users', UID_A, 'rankingFeedback'), where('queryKey', '==', HEX_A)))
    );
    assert.equal(snap.size, 1);
  });

  test('denied: another signed-in user cannot read rankingFeedback for a different uid', async () => {
    const dbA = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertSucceeds(
      setDoc(doc(dbA, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
    const dbB = testEnv.authenticatedContext(UID_B).firestore();
    await assertFails(getDoc(doc(dbB, 'users', UID_A, 'rankingFeedback', voteId)));
  });

  test('denied: another signed-in user cannot write rankingFeedback for a different uid', async () => {
    const dbB = testEnv.authenticatedContext(UID_B).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertFails(
      setDoc(doc(dbB, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('denied: unauthenticated read/write of rankingFeedback', async () => {
    const dbAnon = testEnv.unauthenticatedContext().firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertFails(
      setDoc(doc(dbAnon, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(getDoc(doc(dbAnon, 'users', UID_A, 'rankingFeedback', voteId)));
  });

  test('denied: wrong doc id (does not equal queryKey_candidateId)', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const wrongId = `${HEX_A}_${HEX_C}`; // candidateId in the data is HEX_B, not HEX_C
    await assertFails(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', wrongId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('denied: extra field on rankingFeedback', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertFails(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
        extra: 'nope',
      })
    );
  });

  test('denied: missing field on rankingFeedback', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertFails(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        // feedback missing
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('denied: uppercase hex candidateId', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const upperC = 'B'.repeat(64);
    const voteId = `${HEX_A}_${upperC}`;
    await assertFails(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: upperC,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('denied: short hex candidateId (63 chars)', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const shortC = 'b'.repeat(63);
    const voteId = `${HEX_A}_${shortC}`;
    await assertFails(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: shortC,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: serverTimestamp(),
      })
    );
  });

  test("denied: feedback value 'meh'", async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertFails(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'meh',
        updatedAt: serverTimestamp(),
      })
    );
  });

  test('denied: client-supplied updatedAt timestamp (not serverTimestamp)', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    await assertFails(
      setDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
        candidateId: HEX_B,
        queryKey: HEX_A,
        feedback: 'relevant',
        updatedAt: Timestamp.now(),
      })
    );
  });

  test('denied: owner cannot delete their own rankingFeedback doc', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    const ref = doc(db, 'users', UID_A, 'rankingFeedback', voteId);
    await assertSucceeds(
      setDoc(ref, { candidateId: HEX_B, queryKey: HEX_A, feedback: 'relevant', updatedAt: serverTimestamp() })
    );
    await assertFails(deleteDoc(ref));
  });

  // ---------------------------------------------------------------------
  // ranking_telemetry/{eventId}
  // ---------------------------------------------------------------------

  test('signed-in user can create a valid ranking_telemetry doc', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    await assertSucceeds(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_A,
        candidateId: HEX_B,
        queryText: 'software engineer',
        feedback: 'relevant',
        timestamp: serverTimestamp(),
      })
    );
  });

  test('denied: ranking_telemetry userId of another user', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    await assertFails(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_B,
        candidateId: HEX_B,
        queryText: 'software engineer',
        feedback: 'relevant',
        timestamp: serverTimestamp(),
      })
    );
  });

  test('denied: ranking_telemetry queryText of 501 chars', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    await assertFails(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_A,
        candidateId: HEX_B,
        queryText: 'x'.repeat(501),
        feedback: 'relevant',
        timestamp: serverTimestamp(),
      })
    );
  });

  test('ranking_telemetry queryText of exactly 500 chars succeeds (boundary)', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    await assertSucceeds(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_A,
        candidateId: HEX_B,
        queryText: 'x'.repeat(500),
        feedback: 'relevant',
        timestamp: serverTimestamp(),
      })
    );
  });

  test('denied: ranking_telemetry extra field', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    await assertFails(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_A,
        candidateId: HEX_B,
        queryText: 'software engineer',
        feedback: 'relevant',
        timestamp: serverTimestamp(),
        extra: 'nope',
      })
    );
  });

  test('denied: ranking_telemetry missing field', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    await assertFails(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_A,
        candidateId: HEX_B,
        // queryText missing
        feedback: 'relevant',
        timestamp: serverTimestamp(),
      })
    );
  });

  test('denied: ranking_telemetry non-server timestamp', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    await assertFails(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_A,
        candidateId: HEX_B,
        queryText: 'software engineer',
        feedback: 'relevant',
        timestamp: Timestamp.now(),
      })
    );
  });

  test('denied: unauthenticated ranking_telemetry create', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(collection(db, 'ranking_telemetry')), {
        userId: UID_A,
        candidateId: HEX_B,
        queryText: 'software engineer',
        feedback: 'relevant',
        timestamp: serverTimestamp(),
      })
    );
  });

  test('denied: no read/list/get/update/delete of ranking_telemetry, even by the creating owner', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const ref = doc(collection(db, 'ranking_telemetry'));
    await assertSucceeds(
      setDoc(ref, {
        userId: UID_A,
        candidateId: HEX_B,
        queryText: 'software engineer',
        feedback: 'relevant',
        timestamp: serverTimestamp(),
      })
    );
    await assertFails(getDoc(ref));
    await assertFails(getDocs(collection(db, 'ranking_telemetry')));
    await assertFails(updateDoc(ref, { feedback: 'irrelevant' }));
    await assertFails(deleteDoc(ref));
  });

  // ---------------------------------------------------------------------
  // The exact batch lib/telemetry.ts writes (recordRankingFeedback)
  // ---------------------------------------------------------------------

  test('the exact telemetry.ts batch (telemetry doc + rankingFeedback doc) succeeds atomically', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    const batch = writeBatch(db);
    batch.set(doc(collection(db, 'ranking_telemetry')), {
      userId: UID_A,
      candidateId: HEX_B,
      queryText: 'software engineer',
      feedback: 'relevant',
      timestamp: serverTimestamp(),
    });
    batch.set(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
      candidateId: HEX_B,
      queryKey: HEX_A,
      feedback: 'relevant',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());

    const feedbackSnap = await getDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId));
    assert.equal(feedbackSnap.exists(), true);
  });

  test('a batch with one bad doc (extra field on the telemetry doc) fails atomically', async () => {
    const db = testEnv.authenticatedContext(UID_A).firestore();
    const voteId = `${HEX_A}_${HEX_B}`;
    const badBatch = writeBatch(db);
    badBatch.set(doc(collection(db, 'ranking_telemetry')), {
      userId: UID_A,
      candidateId: HEX_B,
      queryText: 'software engineer',
      feedback: 'relevant',
      timestamp: serverTimestamp(),
      extra: 'nope', // invalid: violates hasOnly() on ranking_telemetry
    });
    badBatch.set(doc(db, 'users', UID_A, 'rankingFeedback', voteId), {
      candidateId: HEX_B,
      queryKey: HEX_A,
      feedback: 'relevant',
      updatedAt: serverTimestamp(),
    });
    await assertFails(badBatch.commit());

    // Neither doc should have been written: the rankingFeedback doc must not exist.
    const feedbackSnap = await getDoc(doc(db, 'users', UID_A, 'rankingFeedback', voteId));
    assert.equal(feedbackSnap.exists(), false);
  });

  // ---------------------------------------------------------------------
  // Pre-existing rules still hold
  // ---------------------------------------------------------------------

  test('users/{uid}: owner read/write allowed, other user denied, unauthenticated denied', async () => {
    const dbA = testEnv.authenticatedContext(UID_A).firestore();
    await assertSucceeds(setDoc(doc(dbA, 'users', UID_A), { displayName: 'A' }));
    await assertSucceeds(getDoc(doc(dbA, 'users', UID_A)));

    const dbB = testEnv.authenticatedContext(UID_B).firestore();
    await assertFails(getDoc(doc(dbB, 'users', UID_A)));
    await assertFails(setDoc(doc(dbB, 'users', UID_A), { displayName: 'hacked' }));

    const dbAnon = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(dbAnon, 'users', UID_A)));
  });

  test('users/{uid}/connections: owner-only', async () => {
    const dbA = testEnv.authenticatedContext(UID_A).firestore();
    const ref = doc(collection(dbA, 'users', UID_A, 'connections'));
    await assertSucceeds(setDoc(ref, { 'First Name': 'Jane' }));
    await assertSucceeds(getDoc(ref));

    const dbB = testEnv.authenticatedContext(UID_B).firestore();
    await assertFails(getDoc(doc(dbB, 'users', UID_A, 'connections', ref.id)));

    const dbAnon = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(dbAnon, 'users', UID_A, 'connections')));
  });

  test('default deny elsewhere', async () => {
    const dbA = testEnv.authenticatedContext(UID_A).firestore();
    await assertFails(getDoc(doc(dbA, 'some_other_collection', 'doc1')));
    await assertFails(setDoc(doc(dbA, 'some_other_collection', 'doc1'), { a: 1 }));
  });
});

// -------------------------------------------------------------------------
// #53: users/{uid}/savedSearches/{autoId} and users/{uid}/favorites/{candidateId}
// (lib/savedItems.ts). Owner-only; create / read / delete, no update.
// -------------------------------------------------------------------------
describe('firestore.rules (savedSearches / favorites)', () => {
  let env;
  const search = (over = {}) => ({
    title: 'Biotech managers',
    criteria: 'manager biotech',
    strictTitleOnly: false,
    createdAt: serverTimestamp(),
    ...over,
  });
  const fav = (over = {}) => ({
    name: 'Jane Doe',
    position: 'Manager, R&D',
    company: 'Acme',
    url: 'https://www.linkedin.com/in/jane-doe',
    savedAt: serverTimestamp(),
    ...over,
  });

  before(async () => {
    env = await makeEnv(rulesLF);
  });
  after(async () => {
    if (env) await env.cleanup();
  });
  beforeEach(async () => {
    await env.clearFirestore();
  });

  // ---- savedSearches -----------------------------------------------------

  test('savedSearches: owner can create, list, get and delete', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const ref = doc(collection(db, 'users', UID_A, 'savedSearches'));
    await assertSucceeds(setDoc(ref, search()));
    await assertSucceeds(setDoc(doc(collection(db, 'users', UID_A, 'savedSearches')), search({ strictTitleOnly: true })));
    const snap = await assertSucceeds(getDocs(collection(db, 'users', UID_A, 'savedSearches')));
    assert.equal(snap.size, 2);
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(deleteDoc(ref));
  });

  test('savedSearches: title 80 / criteria 500 chars succeed (boundary)', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    await assertSucceeds(
      setDoc(doc(collection(db, 'users', UID_A, 'savedSearches')), search({ title: 't'.repeat(80), criteria: 'c'.repeat(500) }))
    );
  });

  test('denied: savedSearches title 81 chars, empty title, criteria 501 chars, empty criteria', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const col = collection(db, 'users', UID_A, 'savedSearches');
    await assertFails(setDoc(doc(col), search({ title: 't'.repeat(81) })));
    await assertFails(setDoc(doc(col), search({ title: '' })));
    await assertFails(setDoc(doc(col), search({ criteria: 'c'.repeat(501) })));
    await assertFails(setDoc(doc(col), search({ criteria: '' })));
  });

  test('denied: savedSearches wrong types (title number, strictTitleOnly string)', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const col = collection(db, 'users', UID_A, 'savedSearches');
    await assertFails(setDoc(doc(col), search({ title: 42 })));
    await assertFails(setDoc(doc(col), search({ strictTitleOnly: 'yes' })));
  });

  test('denied: savedSearches extra field / missing field', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const col = collection(db, 'users', UID_A, 'savedSearches');
    await assertFails(setDoc(doc(col), search({ extra: 'nope' })));
    const { strictTitleOnly, ...missing } = search();
    await assertFails(setDoc(doc(col), missing));
  });

  test('denied: savedSearches client-supplied createdAt', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    await assertFails(setDoc(doc(collection(db, 'users', UID_A, 'savedSearches')), search({ createdAt: Timestamp.now() })));
  });

  test('denied: savedSearches update (overwrite or partial) by the owner', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const ref = doc(collection(db, 'users', UID_A, 'savedSearches'));
    await assertSucceeds(setDoc(ref, search()));
    await assertFails(setDoc(ref, search({ title: 'Renamed' })));
    await assertFails(updateDoc(ref, { title: 'Renamed' }));
  });

  test('denied: savedSearches of another user (read, list, create, delete) and unauthenticated', async () => {
    const dbA = env.authenticatedContext(UID_A).firestore();
    const ref = doc(collection(dbA, 'users', UID_A, 'savedSearches'));
    await assertSucceeds(setDoc(ref, search()));

    const dbB = env.authenticatedContext(UID_B).firestore();
    await assertFails(getDoc(doc(dbB, 'users', UID_A, 'savedSearches', ref.id)));
    await assertFails(getDocs(collection(dbB, 'users', UID_A, 'savedSearches')));
    await assertFails(setDoc(doc(collection(dbB, 'users', UID_A, 'savedSearches')), search()));
    await assertFails(deleteDoc(doc(dbB, 'users', UID_A, 'savedSearches', ref.id)));

    const dbAnon = env.unauthenticatedContext().firestore();
    await assertFails(getDocs(collection(dbAnon, 'users', UID_A, 'savedSearches')));
    await assertFails(setDoc(doc(collection(dbAnon, 'users', UID_A, 'savedSearches')), search()));
  });

  // ---- favorites -----------------------------------------------------------

  test('favorites: owner can create (64-hex id), list, get and delete', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const ref = doc(db, 'users', UID_A, 'favorites', HEX_B);
    await assertSucceeds(setDoc(ref, fav()));
    await assertSucceeds(setDoc(doc(db, 'users', UID_A, 'favorites', HEX_C), fav({ position: '', company: '', url: '' })));
    const snap = await assertSucceeds(getDocs(collection(db, 'users', UID_A, 'favorites')));
    assert.equal(snap.size, 2);
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(deleteDoc(ref));
  });

  test('favorites: field size boundaries succeed (200 / 300 / 200 / 500)', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    await assertSucceeds(
      setDoc(
        doc(db, 'users', UID_A, 'favorites', HEX_B),
        fav({ name: 'n'.repeat(200), position: 'p'.repeat(300), company: 'c'.repeat(200), url: 'u'.repeat(500) })
      )
    );
  });

  test('denied: favorites oversize fields', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const ref = doc(db, 'users', UID_A, 'favorites', HEX_B);
    await assertFails(setDoc(ref, fav({ name: 'n'.repeat(201) })));
    await assertFails(setDoc(ref, fav({ position: 'p'.repeat(301) })));
    await assertFails(setDoc(ref, fav({ company: 'c'.repeat(201) })));
    await assertFails(setDoc(ref, fav({ url: 'u'.repeat(501) })));
  });

  test('denied: favorites doc id that is not 64 lowercase hex', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    await assertFails(setDoc(doc(db, 'users', UID_A, 'favorites', 'B'.repeat(64)), fav()));
    await assertFails(setDoc(doc(db, 'users', UID_A, 'favorites', 'b'.repeat(63)), fav()));
    await assertFails(setDoc(doc(db, 'users', UID_A, 'favorites', 'jane-doe'), fav()));
  });

  test('denied: favorites extra field / missing field / wrong type / client savedAt', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const ref = doc(db, 'users', UID_A, 'favorites', HEX_B);
    await assertFails(setDoc(ref, fav({ email: 'jane@example.com' })));
    const { url, ...missing } = fav();
    await assertFails(setDoc(ref, missing));
    await assertFails(setDoc(ref, fav({ name: null })));
    await assertFails(setDoc(ref, fav({ savedAt: Timestamp.now() })));
  });

  test('denied: favorites update by the owner', async () => {
    const db = env.authenticatedContext(UID_A).firestore();
    const ref = doc(db, 'users', UID_A, 'favorites', HEX_B);
    await assertSucceeds(setDoc(ref, fav()));
    await assertFails(setDoc(ref, fav({ name: 'Someone else' })));
    await assertFails(updateDoc(ref, { name: 'Someone else' }));
  });

  test('denied: favorites of another user (read, list, create, delete) and unauthenticated', async () => {
    const dbA = env.authenticatedContext(UID_A).firestore();
    await assertSucceeds(setDoc(doc(dbA, 'users', UID_A, 'favorites', HEX_B), fav()));

    const dbB = env.authenticatedContext(UID_B).firestore();
    await assertFails(getDoc(doc(dbB, 'users', UID_A, 'favorites', HEX_B)));
    await assertFails(getDocs(collection(dbB, 'users', UID_A, 'favorites')));
    await assertFails(setDoc(doc(dbB, 'users', UID_A, 'favorites', HEX_C), fav()));
    await assertFails(deleteDoc(doc(dbB, 'users', UID_A, 'favorites', HEX_B)));

    const dbAnon = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(dbAnon, 'users', UID_A, 'favorites', HEX_B)));
    await assertFails(setDoc(doc(dbAnon, 'users', UID_A, 'favorites', HEX_C), fav()));
  });
});
