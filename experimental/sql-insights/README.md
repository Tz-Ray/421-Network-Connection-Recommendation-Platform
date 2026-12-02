# Insights: experimental in-browser SQL page (not wired in)

**Status: experimental prototype, finished but deliberately not on the hosted site.** The page exists only in a
build made with `VITE_EXPERIMENTAL=on`; the production build contains none of it (CI checks this on every push).
Index of all experimental features: [`../README.md`](../README.md).

## What it does

An **Insights** page over the signed-in user's own saved connections. In a Web Worker it loads them into SQLite
(sql.js, WebAssembly, bundled inline: no download from another host) and shows seven ready-made cards: Top companies,
Connections added per year, Message activity, Most-messaged companies, Titles by function, People at your target
companies, Recently connected. A read-only SQL editor lets the user query the same tables. Nothing leaves the browser.

Tables: `connections` (one row per saved connection, the same fields as the app's saved connections, with
`has_note` instead of the note text), `my_positions`, `my_skills`, `target_companies` (from the owner's LinkedIn
export, when the import had them).

Safety limits: only one `SELECT`/`WITH` statement is accepted (writes such as `DELETE` are refused); at most 500 rows
are returned; `randomblob`/`zeroblob` are capped at 1 MB; a query that runs over 5 s is stopped by terminating the
worker.

## Run it

```bash
VITE_EXPERIMENTAL=on npm run dev        # set in the shell, never in .env files
```

Sign in, then open **Insights** in the sidebar, the icon rail or the command bar (`/insights`); the phone tab bar
keeps its five items. `vite.config.ts` refuses a production build when `VITE_EXPERIMENTAL=on` comes from an env file.

## Tests

```bash
node --test experimental/sql-insights/*.test.ts    # 62 tests (sql.js in Node), also run by CI
```

**Measured on 2026-12-02:** 62/62 tests; a browser run against the 42-connection sample built the database in 447 ms,
refused a `DELETE` and stopped a runaway query; the production build without the flag has no Insights code (main
script 1,045,924 bytes vs 1,045,907 before the feature: an empty placeholder), and with the flag the main script
grows by 1,017 bytes while the page itself is a separate 1.29 MB chunk loaded only when opened.

## Wiring it in later

Remove the `VITE_EXPERIMENTAL` checks around the route in `App.tsx` and the nav entry in `components/AppShell.tsx`,
and drop `sql-wasm` / `ins-page` / `data-experimental` from the forbidden-marker check in
`.github/workflows/ci.yml`. Before that, decide whether a 1.29 MB chunk is acceptable for the page.

## Files

`InsightsScreen.tsx` + `insights.css` (the page) · `insightsClient.ts` (worker client, timeouts) ·
`insights.worker.ts` + `workerCore.ts` (the worker) · `insightsDb.ts` (schema, cards, read-only guard) ·
`resultLimits.ts` · `loadSqlJs.ts` · `fixtures.ts`, `*.test.ts` (tests) · `bench.ts` (timing script).
