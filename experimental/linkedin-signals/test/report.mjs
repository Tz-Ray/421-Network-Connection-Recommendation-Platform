import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, readJSON, fingerprint } from './harness.mjs';
import { renderResults } from './report-data.ts';
const maybe = file => readJSON(file).catch(() => null);
export async function writeResults() {
  const [check, bench, e2e, demo, fixtures] = await Promise.all(['artifacts/check.json', 'artifacts/benchmark.json', 'artifacts/e2e.json', 'artifacts/demo.json', 'fixtures/expected.json'].map(maybe));
  const current = await fingerprint();
  const fresh = value => value?.fingerprint === current ? value : null;
  await writeFile(path.join(ROOT, 'RESULTS.md'), renderResults({ check: fresh(check), bench: fresh(bench), e2e: fresh(e2e), demo: fresh(demo), fixtures }));
}
