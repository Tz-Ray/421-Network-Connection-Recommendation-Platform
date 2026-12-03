// Seeds the LOCAL emulators (Auth + Firestore, project demo-ncrp-graph) with
// one account per testdata owner, imports each owner's network with the app's
// own importer, saves it with the app's own lib/connectionsStore.ts and joins
// the shared graph with the app's own lib/networkGraph.ts (loaded unchanged
// through lib/hooks.mjs, which only swaps `../firebase` for the emulator-wired
// lib/firebase-node.mjs).
//
// Idempotent: an existing account is signed into, saveConnections replaces the
// connections, joinGraph rewrites the opt-in doc and syncs (unchanged keys cost
// no writes), so re-running never duplicates anything.
//
// Called by graph.integration.test.mjs after npm test starts the emulators.
// GCLOUD_PROJECT and both emulator host variables are required at startup.
import './lib/register.mjs';
import path from 'node:path';
import { DEMO_PASSWORD, REPO, importOwner } from './lib/datasets.mjs';

const lib = (f) => path.join(REPO, 'lib', f);

/** Loads the app modules (after the resolve hook is installed). */
export async function appModules() {
  const fb = await import('./lib/firebase-node.mjs');
  const store = await import(lib('connectionsStore.ts'));
  const graph = await import(lib('networkGraph.ts'));
  const authApi = await import('firebase/auth');
  return { fb, store, graph, authApi };
}

/** Signs in as an owner, creating the account (with display name) on first use. */
export async function signInOwner(owner, mods) {
  const { fb, authApi } = mods;
  let cred;
  try {
    cred = await authApi.signInWithEmailAndPassword(fb.auth, owner.email, DEMO_PASSWORD);
  } catch (e) {
    if (!['auth/user-not-found', 'auth/invalid-credential'].includes(e?.code)) throw e;
    cred = await authApi.createUserWithEmailAndPassword(fb.auth, owner.email, DEMO_PASSWORD);
  }
  if (cred.user.displayName !== owner.name) await authApi.updateProfile(cred.user, { displayName: owner.name });
  return cred.user.uid;
}

/**
 * Seeds `owners` one after another (one auth session at a time). Returns
 * [{ id, name, email, uid, rows, sync }].
 */
export async function seed(owners, { log = console.log, mods } = {}) {
  mods ??= await appModules();
  const { fb, store, graph, authApi } = mods;
  const out = [];
  for (const owner of owners) {
    const t0 = Date.now();
    const { rows, context } = await importOwner(owner);
    const uid = await signInOwner(owner, mods);
    await store.saveConnections(uid, rows);
    await store.saveNetworkContext(uid, context);
    // saveConnections already queued a sync-if-member on the graph chain;
    // joinGraph runs after it on the same chain.
    const name = await graph.resolveGraphDisplayName(uid);
    const sync = await graph.joinGraph(uid, name, rows);
    await authApi.signOut(fb.auth);
    out.push({ id: owner.id, name: owner.name, email: owner.email, uid, rows: rows.length, sync });
    log(
      `  ${owner.id} ${owner.name.padEnd(20)} ${String(rows.length).padStart(5)} rows  ` +
        `+${sync.added} -${sync.removed} =${sync.kept} noUrl ${sync.skippedNoUrl}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`
    );
  }
  return out;
}

