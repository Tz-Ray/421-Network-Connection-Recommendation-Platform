type Evidence = Record<string, any> | null;
const ms = (value: number | null | undefined) => value == null ? 'not measured' : `${value.toFixed(2)} ms`;
export function renderResults({ check, bench, e2e, demo, fixtures }: { check: Evidence; bench: Evidence; e2e: Evidence; demo: Evidence; fixtures: Evidence }): string {
  const browserPassed = e2e?.status === 'passed' && !e2e?.blockers?.length && !e2e?.failures?.length;
  const complete = check?.allPassed && browserPassed && check?.build?.passed && check?.typecheck?.passed && check?.unit?.passed && check?.standardTests?.passed;
  const status = complete ? 'PASS — every Done-check item passed.' : 'INCOMPLETE — ' + (check?.error || check?.browserDeferred || 'browser checks for the current source have not passed.');
  const blocked = !!e2e?.blockers?.length;
  const posts = fixtures?.posts || [];
  const fixtureText = fixtures ? `${posts.length} feed posts (${posts.filter((p: any) => p.connection).length} connections, ${posts.filter((p: any) => !p.connection).length} non-connections); ${fixtures.initialCount} initially rendered. ${fixtures.profiles.length} profile headers.` : 'not generated';
  const completion = complete && demo?.status === 'recorded' ? '' : `
## Remaining browser work

${check?.browserDeferred || 'Run the remaining browser checks and recording in an environment where Chromium can launch.'}

\`npm run check && node demo.mjs\`

For a visible presentation, use \`npm run check -- --headed && node demo.mjs --headed\`. The recorder requires a passing Done check with the current source/build fingerprint. Previous browser or video artifacts are not counted for changed source.
`;
  return `# LinkedIn Signals results

${status}

Generated: ${new Date().toISOString()}. Measurements below are for the current source/build fingerprint only.

## Done check

| Check | Result |
| --- | --- |
| esbuild production + demo builds | ${check?.build?.passed ? 'PASS (2 builds)' : 'not run'} |
| TypeScript | ${check?.typecheck?.passed ? 'PASS (0 errors)' : 'not passed'} |
| Required Node test command | ${check?.standardTests?.passed ? `PASS (${check.standardTests.count} reported tests; see runner note)` : 'not passed'} |
| Direct test cases, isolation disabled | ${check?.unit?.passed ? `PASS (${check.unit.count} tests, ${check.unit.failed} failures, ${check.unit.skipped} skipped)` : 'not passed'} |
| Fixtures | ${fixtureText} |
| Offline exact badge table | ${bench ? `${bench.postTable.filter((p: any) => p.actual === p.expected).length}/${bench.postTable.length} correct` : 'not run'} |
| Browser E2E | ${e2e?.status || 'not yet run for current source'}; ${e2e?.passed || 0}/${e2e?.checks || 0} assertions executed |
| Browser badge latency ≤ 200 ms | ${e2e?.badgeLatencyMs ? `p50 ${ms(e2e.badgeLatencyMs.p50)}, p95 ${ms(e2e.badgeLatencyMs.p95)}, max ${ms(e2e.badgeLatencyMs.max)} (${e2e.badgeLatencyMs.n} samples)` : 'NOT MEASURED'} |
| Popup + JSON download in Chromium | ${browserPassed ? 'PASS' : 'NOT VERIFIED'} |
| Browser request audit after launch | ${e2e?.network ? `${e2e.network.blocked.length} external attempts, ${e2e.network.extensionHttpRequests.length} extension HTTP requests, ${e2e.network.sockets.length} WebSockets` : 'NOT MEASURED'} |
| Worker startup, offline audit | ${check?.unit?.passed ? 'PASS in both bundles; sentinels installed before evaluation, deliberate request canary rejected' : 'not verified'} |
| Captioned demo | ${demo?.status === 'recorded' ? `demo.webm — ${demo.seconds.toFixed(2)} seconds, ${demo.width}×${demo.height}, ${demo.bytes.toLocaleString()} bytes` : 'NOT YET RUN for current source'} |

The default sandbox Node runner can aggregate results by file. The isolation-disabled run reports individual cases. Logs: **artifacts/standard-tests.tap**, **artifacts/unit.tap**, **artifacts/typecheck.log**. Boundary doubles execute the actual production and demo bundles; they are separate from browser measurements.

## Permissions, privacy and storage

- Manifest V3, **storage** only. Production matches **https://www.linkedin.com/** only; the demo adds loopback fixture hosts. No outbound APIs or Firebase dependencies in extension bundles.
- Each connection is keyed once by its graph-compatible SHA-256. Values contain only first name, last name, title and company. Display limits are 32, 32, 96 and 48 serialized UTF-8 bytes respectively. Signals contain only personKey, signal, UTC date and the imported display name, capped at 500.
- Imports parse in the options page; the worker receives the compact network and serializes writes. It caches the network between records and reloads it once after a worker restart.
- Limits: 30,000 connections, 9.5 MiB network storage, 50 MiB input ZIP, 16 MiB expanded Connections.csv, 64 MiB per supported ZIP entry, 128 MiB total supported expansion. The ZIP directory is checked before inflation; only Connections.csv is streamed, with actual output bounded too. CSV row, column, cell and field limits precede the shared parser. Tests cover a 24 MiB export and a 30,000-person network plus 500 signals under the 10 MiB storage quota.
- Closed shadow roots hold all badge text, roles and imported title/company. The light DOM retains a stable host marker. Only dist-demo has a badge-text test bridge. Post text is discarded after detection; only an in-memory digest is retained to skip unchanged evidence.

## Import measurements

${bench ? `Offline measurements cover all ${bench.imports.length} full testdata exports. Largest by ZIP size: **${bench.largestByBytes.file}**, ${bench.largestByBytes.bytes.toLocaleString()} bytes, ${bench.largestByBytes.rows} rows, ${bench.largestByBytes.imported} imported, ${bench.largestByBytes.skipped} skipped, ${bench.largestByBytes.duplicates} duplicates; parse + hash **${ms(bench.largestByBytes.durationMs)}**. Largest by rows: ${bench.largestByRows.file} (${bench.largestByRows.rows}).` : 'Not measured for current source.'}

${e2e?.largestImport ? `Chromium import: ${e2e.largestImport.file}; parse + hash ${ms(e2e.largestImport.meta.durationMs)}, UI end-to-end ${ms(e2e.largestImport.wallMs)}.` : 'Chromium import time: NOT MEASURED for current source.'}

| Export | ZIP bytes | Rows | Imported | Skipped | Duplicates | Node parse + hash |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${bench?.imports.map((item: any) => `| ${item.file} | ${item.bytes} | ${item.rows} | ${item.imported} | ${item.skipped} | ${item.duplicates} | ${ms(item.durationMs)} |`).join('\n') || ''}

## Detection and processing

Expected labels are hand-authored. The table includes every reviewed phrasing: recruitment questions, third-party hiring, job searches, incidental negatives, friend referrals, headline prefixes and stored-title fallback. Content regressions separately cover ambiguous/nested boundaries, profile-headline status and lifecycle races in both bundles.

| Signal | Offline TP | Offline FP | Offline FN | Offline TN |
| --- | ---: | ---: | ---: | ---: |
${Object.entries(bench?.detection || {}).map(([signal, count]: [string, any]) => `| ${signal} | ${count.TP} | ${count.FP} | ${count.FN} | ${count.TN} |`).join('\n')}

Offline per-post hash + membership + detection: p50 ${ms(bench?.processingMs.p50)}, p95 ${ms(bench?.processingMs.p95)}, max ${ms(bench?.processingMs.max)} (${bench?.processingMs.n || 0} samples). Browser processing: ${e2e?.processingMs ? `p50 ${ms(e2e.processingMs.p50)}, p95 ${ms(e2e.processingMs.p95)}, max ${ms(e2e.processingMs.max)}` : 'NOT MEASURED'}. Offline timing is not badge latency.

| Post | Connection | Expected badge | Offline result |
| --- | --- | --- | --- |
${bench?.postTable.map((row: any) => `| ${row.id} | ${row.connection ? 'yes' : 'no'} | ${row.expected || '(none)'} | ${row.actual === row.expected ? 'PASS' : 'FAIL'} |`).join('\n') || ''}

## Network audit scope

Offline worker tests install rejecting network sentinels before evaluating both bundles and prove the audit with a deliberately failing startup-request fixture. The browser audit attaches after launchPersistentContext returns, so it **does not cover the initial worker startup interval**. Full startup capture or an audited CDP-controlled worker restart remains unverified. No claim of full browser startup coverage is made.
${blocked ? `
## Browser blockers

${e2e!.blockers.map((blocker: string) => `- ${blocker.replace(/\n/g, ' ')}`).join('\n')}

Full browser diagnostics: **artifacts/e2e-error.log**.
` : ''}${e2e?.failures?.length ? `
## Browser failures

${e2e.failures.map((failure: string) => `- ${failure}`).join('\n')}
` : ''}${completion}
No real LinkedIn page has been tested. The selectors and detection rules are heuristics evaluated against fictional fixtures.
`;
}
