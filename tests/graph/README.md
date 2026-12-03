# Shared graph integration tests

Five tests exercise the app's unchanged `lib/connectionsStore.ts` and `lib/networkGraph.ts` against the Auth and
Firestore emulators, which load the repository's `firestore.rules`:

- Each member's "in common" counts match an independent count of distinct profile URLs in the synthetic
  `testdata/` files. The independent CSV reader, URL normalization and hashing never import app code.
- Leaving removes the member from every view and stored node; rejoining restores the counts.
- Re-syncing after removing connections removes exactly those memberships; restoring the rows restores them.
- Stored graph documents contain only hashes, seeded member IDs, owners' display names and timestamps; a scan
  checks that connection names, emails, titles, companies and URLs are absent.
- Security rules allow reading your own graph nodes and reject unrelated reads, collection listings and adding
  someone else's membership.

## Run locally

Use Node 24, Java 21+ and Firebase CLI 15.9.1 (`firebase` on PATH, matching the rules CI job). The Firebase SDK
and `fflate` resolve from the repository's root `node_modules`; this directory adds no dependencies and needs
no separate install. With the root dependencies already installed:

```bash
cd tests/graph
npm test
```

`npm test` first runs `pretest`, which copies `../../firestore.rules` into this folder as `firestore.rules` (the
Firebase CLI only loads a rules file inside the folder that holds `firebase.json`). The copy is overwritten on every
run and is gitignored, as are the emulators' `*-debug.log` files; edit the rules only in the repository root.
The command then starts fresh Auth and Firestore emulators for `demo-ncrp-graph`, runs the tests serially, and shuts
the emulators down. The Firebase CLI downloads the Firestore emulator on first use if it is not already cached.
By default it seeds the synthetic owners `N01,N02,C01,C02,C08`. `GRAPH_TEST_MEMBERS` can select a different
comma-separated subset; it must still include enough overlapping owners for the unchanged assertions.

All listeners bind to `127.0.0.1`: Auth 9299, Firestore 8282, hub 4421, logging 4422 and Firestore WebSocket 4423.
The emulator UI is disabled. These ports differ from `tests/rules` (Firestore 8181 and default auxiliary ports)
and `compose.yaml` (Auth 9199 and published Firestore 8190).

## Isolation and CI

Startup requires `GCLOUD_PROJECT` to start with `demo-` and both `FIREBASE_AUTH_EMULATOR_HOST` and
`FIRESTORE_EMULATOR_HOST` to name loopback hosts with valid ports. `firebase emulators:exec` supplies these
values. Missing or non-local hosts and non-demo projects are rejected before any SDK or admin requests.
The Node resolve hook replaces only the app modules' `../firebase` import with the emulator adapter.

These tests use only synthetic `testdata/` people and emulator accounts. They never load environment files,
sign in to a real Firebase project, call Gemini or deploy. No browser, private Vite server, database viewer or
mock AI server is needed.

Issue #63 decision: adopt the nine graph view unit tests and these five emulator integration tests into the
repository and CI. The unit job runs `node --test lib/graphView.test.ts`; the rules job installs the root
dependencies and runs this suite with the same Java 21 setup, through
`npx --yes --package firebase-tools@15.9.1 -c "npm test"`. Existing meaning-based search
tests and ranking benchmark tests remain in CI. Browser flows stay local because they sign in to a shared
account; they are deliberately excluded from this suite and CI.
