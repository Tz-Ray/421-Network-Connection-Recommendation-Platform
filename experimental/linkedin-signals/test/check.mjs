import { spawn } from 'node:child_process';
import { readdir, readFile, open, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { buildAll } from '../build.mjs';
import { generateFixtures } from '../fixtures/generate.mjs';
import { benchmark } from './benchmark.mjs';
import { runE2E } from './e2e.mjs';
import { ROOT, REPO, saveJSON, fingerprint } from './harness.mjs';
import { writeResults } from './report.mjs';

async function command(label, args, log, cwd = ROOT) {
  console.log(`Running ${label}…`);
  const started = performance.now();
  // Local files also work in sandboxes that deny subprocess pipe handles.
  const file = path.join(ROOT, 'artifacts', log);
  const outputFile = await open(file, 'w');
  let code;
  try {
    code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', outputFile.fd, outputFile.fd] });
      child.on('error', reject); child.on('close', resolve);
    });
  } finally { await outputFile.close(); }
  const output = await readFile(file, 'utf8');
  const count = Number(output.match(/^# tests (\d+)$/m)?.[1] || 0);
  const failed = Number(output.match(/^# fail (\d+)$/m)?.[1] || 0);
  const skipped = Number(output.match(/^# skipped (\d+)$/m)?.[1] || 0);
  const value = { passed: code === 0, exitCode: code, count, failed, skipped, durationMs: performance.now() - started };
  console.log(`${label}: ${value.passed ? 'PASS' : 'FAIL'}${count ? ` (${count} tests, ${failed} failed, ${skipped} skipped)` : ''}`);
  if (!value.passed) console.error(output.slice(-12000));
  return value;
}
const check = { allPassed: false, startedAt: new Date().toISOString() };
try {
  await mkdir(path.join(ROOT, 'artifacts'), { recursive: true });
  await buildAll(); check.build = { passed: true };
  await generateFixtures();
  check.typecheck = await command('TypeScript', [path.join(REPO, 'node_modules/typescript/bin/tsc'), '--noEmit', '-p', 'tsconfig.json'], 'typecheck.log');
  const files = (await readdir(path.join(ROOT, 'test'))).filter(name => name.endsWith('.test.ts')).sort();
  check.standardTests = await command('Required Node unit tests', ['--test', '--test-reporter=tap', ...files.map(name => `experimental/linkedin-signals/test/${name}`)], 'standard-tests.tap', REPO);
  check.unit = await command('Individual offline tests', ['--test', '--test-isolation=none', '--test-reporter=tap', ...files.map(name => `test/${name}`)], 'unit.tap');
  if (!check.typecheck.passed || !check.standardTests.passed || !check.unit.passed || check.unit.count < 100) throw new Error('Offline checks failed; inspect artifacts/*.log and *.tap.');
  console.log('Measuring all full synthetic exports and the exact fixture table…');
  await benchmark(); check.benchmark = { passed: true };
  console.log('Running the Chromium Done check…');
  const e2e = await runE2E({ headed: process.argv.includes('--headed') });
  check.e2e = { status: e2e.status, passed: e2e.status === 'passed', checks: e2e.checks, successes: e2e.passed };
  check.allPassed = e2e.status === 'passed';
  if (e2e.blockers.length) console.log(e2e.blockers.join('\n'));
  if (e2e.failures.length) console.error(e2e.failures.join('\n'));
  check.fingerprint = await fingerprint();
} catch (error) { check.error = error.message; console.error(error.stack); }
finally {
  check.finishedAt = new Date().toISOString();
  await saveJSON('artifacts/check.json', check);
  await writeResults();
  console.log(check.allPassed ? 'Done check passed. Ready to record: node demo.mjs' : 'Done check incomplete. See RESULTS.md for results and exact blockers.');
  process.exitCode = check.allPassed ? 0 : check.e2e?.status === 'blocked' ? 2 : 1;
}
