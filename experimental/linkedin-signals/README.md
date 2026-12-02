# Network Signals: experimental Chrome extension (not wired in)

**Status: experimental prototype, phase 1 only.** It is not part of the web app, not on the hosted site, not
published to the Chrome Web Store and not connected to Firebase. It was built and tested in Sprint 5 to Sprint 6 and
is kept here, documented, for a future team. Index of all experimental features: [`../README.md`](../README.md).

## What it does

While you browse LinkedIn normally, the extension puts a small badge on posts and profile headers from people in
**your own imported network**, for example `In your network · Open to work · Matches: data engineer`. It looks for
four signals: open to work, hiring, a new role, and a match with target roles you type in its settings. The popup
lists the latest signals and can export them as a JSON file.

The idea came from the client meeting of 2026-10-06: a companion tool that notices when a connection becomes
available or fits a role you are looking for. Phase 2 (sending signals to the platform so the Recommender can show
them) was never built; it would need sign-in inside the extension, a new owner-only Firestore collection and a rules
change.

## Account risk (read before loading it)

LinkedIn's User Agreement forbids browser plugins that scrape or copy data from its site, and LinkedIn has restricted
accounts for it. This extension only reads what is already on screen, never scrolls, clicks or calls LinkedIn's APIs,
and keeps only derived flags, but that does not remove the risk to the account that installs it. Do not publish it.
Every automated check here runs against fictional fixture pages (`fixtures/`, built from the repository's synthetic
`testdata/` people); no real LinkedIn page was visited or tested.

## Build and load

Node 24, run from this folder after `npm ci` at the repository root (it uses the root's `esbuild` and `fflate` and
imports `lib/linkedinExport.ts`, `lib/connectionFields.ts` and `lib/search.ts` unchanged):

```bash
cd experimental/linkedin-signals
npm run build        # -> dist/ (LinkedIn only) and dist-demo/ (adds 127.0.0.1/localhost for the fixtures)
```

In Chrome: `chrome://extensions` -> Developer mode -> **Load unpacked** -> this folder's `dist/`. Open the extension's
**Import & settings** page, choose a LinkedIn export ZIP or `Connections.csv`, and save comma-separated target roles.
A new import replaces the network and clears old signals; **Clear all data** removes everything the extension
stored. Use `dist-demo/` only with the local fixtures, and never load both builds into one profile.

## What it keeps

- **Permissions:** Manifest V3, `storage` only. `dist/` matches `https://www.linkedin.com/*` only. Extension pages
  have a CSP that denies outbound connections; there is no server, account or external request.
- **Network:** per connection, the SHA-256 of the normalized profile URL (the same key as the web app's shared
  graph), first and last name, current title and company, capped at 32/32/96/48 bytes. Raw URLs, emails, messages,
  notes and owner data from the export are discarded.
- **Signals:** `{ personKey, signal, date, name }` with the UTC day; one per person + signal + day; the latest 500.
- Post text is examined only when the author's hash is in your network, then discarded. Badge text lives in a closed
  shadow root. All LinkedIn selectors are in `src/selectors.ts`; unknown markup fails quietly (no badge).
- Import limits: 50 MiB ZIP, 16 MiB expanded `Connections.csv` (only that file is decompressed), 30,000 connections,
  9.5 MiB of the 10 MiB `chrome.storage.local` quota.

## Tests

```bash
npm run build && node --test test/*.test.ts   # offline unit tests (CI runs exactly this)
npm run check                                  # full check: builds, fixtures, types, unit tests, benchmark, browser
```

`npm run check` needs Playwright and a full Chromium (extensions do not load in the headless shell):
`npm i --no-save playwright && npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_PATH`. It writes
`RESULTS.md` and evidence under `artifacts/` (both gitignored). `node demo.mjs` records a captioned `demo.webm` after a
passing check.

**Measured on 2026-12-02** (`npm run check` from this folder, exit 0, 1 min 22 s):

| Check | Result |
|---|---|
| Builds and TypeScript | 2 builds, 0 type errors |
| Offline unit tests | 223 passed, 0 failed |
| Fixture badges (41 posts: 36 connections, 5 non-connections) | 41/41 correct; per signal 0 false positives, 0 false negatives (open to work 8, hiring 7, new role 6, role match 11) |
| Browser end-to-end (Chromium, fixtures) | 102/102 assertions |
| Badge latency after a post scrolls into view | p50 4.4 ms, p95 161.5 ms, max 161.5 ms (36 badges; target ≤ 200 ms) |
| Network audit after browser launch | 0 external attempts, 0 extension HTTP requests, 0 WebSockets |
| Largest import (N01, 1,450 connections) | 417 ms parse + hash in Node; 644 ms end to end in Chromium |

Limits of these numbers: they come from synthetic fixture pages written to imitate a feed, not from LinkedIn, whose
markup changes often; the browser audit starts after launch, so the extension worker's first startup is covered only
by the offline tests; timings vary with machine load (a run on a heavily loaded machine on the same day had 3 badges
over 200 ms).

## Files

`src/` extension code · `public/` popup and options pages · `fixtures/` fictional pages and the hand-written expected
badges (`cases.ts`, `expected.json`; `npm run fixtures` regenerates them from `testdata/`) · `test/` unit tests,
browser harness (`harness.mjs`, `playwright.mjs`), benchmark and report · `build.mjs` (esbuild) · `demo.mjs` recorder.
