# Experimental features

Free features the team built next to the main app between Sprint 4 and Sprint 6. The rule for all of them: they must
never get in the way of the working app. Sprint 6 is the team's last sprint, so the features still marked
experimental below stay **as they are: finished or tested, documented, and not wired into the hosted site**. Each
entry says where the code is, how to run it, what was measured and what wiring it in would take.

| Feature | Where | State (2026-12-02) |
|---|---|---|
| AI proxy on Cloudflare Workers (free plan) | [`worker/`](../worker/README.md) | **Graduated:** deployed 2026-10-15; the hosted site's "Reorder with AI" and Assistant use it, for approved accounts only |
| Meaning-based search (on-device embeddings) | `lib/semantic/`, [`bench/`](../bench/README.md) | **Graduated:** on the hosted site since 2026-10-27, off until the user turns it on |
| Continuous integration | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | **In use:** runs on every push and pull request |
| Docker for local development | [`compose.yaml`](../compose.yaml), [`docker/`](../docker/README.md) | **In use, local only:** never deployed |
| Insights page (SQL in the browser) | [`experimental/sql-insights/`](sql-insights/README.md) | **Experimental:** only in a `VITE_EXPERIMENTAL=on` build |
| Gemini reorder benchmark | [`bench/rerank/`](../bench/README.md#gemini-reorder-lift) | **Experimental:** harness tested; the real measurement was never run |
| Network Signals Chrome extension | [`experimental/linkedin-signals/`](linkedin-signals/README.md) | **Experimental:** phase 1 tested on fictional pages; never published |

## The five not yet part of the product

**Continuous integration.** Four jobs: type check plus the AI-off production build (which fails if any experimental
marker or `.wasm` file reaches `dist/`), unit tests (test data importer, meaning-based search, Insights, the reorder
benchmark harness, the Chrome extension), Firestore rules on the emulator (62 tests), and the AI proxy integration
tests (24). Check runs with `gh run list -L 3`.

**Docker.** `docker compose up -d --build` starts the AI proxy with canned Gemini replies (no API key is ever passed
to it) and the Firebase Auth + Firestore emulators on 127.0.0.1;
`docker compose --profile test run --rm --build rules-tests` runs the 62 rules tests against them (62/62 in 149 s on
2026-12-02). Details in [`docker/README.md`](../docker/README.md).

**Insights page.** SQLite in a Web Worker over the user's own saved connections: seven ready-made cards and a
read-only SQL editor; nothing leaves the browser. 62 tests. To wire it in: remove the `VITE_EXPERIMENTAL` checks in
`App.tsx` and `components/AppShell.tsx` and the matching markers in CI (see its README).

**Gemini reorder benchmark.** Measures how much "Reorder with AI" improves the ranking benchmark (NDCG@10) by running
the Worker's own `worker/src/gemini.js` on the benchmark queries, with a per-run cap and a daily call budget. 22
offline tests pass and a mock dry run completes, but the real run was not done: it spends the free Gemini quota
(about 20 requests per model per day) that the live demo shares, and needs several days. Until it is run, the project
makes no claim about the AI's lift.

**Network Signals Chrome extension.** Marks LinkedIn posts and profiles from people in your own imported network
that show open to work, hiring, a new role or a match with your target roles; everything stays in the extension.
Tested only on fictional fixture pages (223 unit tests, 102/102 browser checks). It carries an account risk under
LinkedIn's User Agreement and must not be published; phase 2 (sending signals to the platform) was never built.

## Rules these features follow

- The hosted site is built with `VITE_AI_PROXY_URL=off` or the Worker URL and **without** `VITE_EXPERIMENTAL`;
  `vite.config.ts` refuses a production build when that flag comes from an env file, and CI refuses experimental
  markers in `dist/`.
- No paid services: everything runs on free plans or locally.
- Tests and benchmarks use only the repository's synthetic people (`testdata/`); no real personal data.
