import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderResults } from './report-data.ts';
const check = { allPassed: true, build: { passed: true }, typecheck: { passed: true }, unit: { passed: true, count: 200, failed: 0, skipped: 0 }, standardTests: { passed: true, count: 8 } };
const evidence = { check, bench: null, demo: null, fixtures: null };
test('a passed browser report omits blocker diagnostics and keeps an unrecorded demo explicit', () => {
  const report = renderResults({ ...evidence, e2e: { status: 'passed', passed: 10, checks: 10, blockers: [], failures: [] } });
  assert.match(report, /PASS — every Done-check item passed/);
  assert.doesNotMatch(report, /Browser blockers|e2e-error\.log|sandbox operating-system restrictions/);
  assert.match(report, /NOT YET RUN for current source/);
});
test('browser blockers cannot be presented as a complete passing Done check', () => {
  const report = renderResults({ ...evidence, e2e: { status: 'blocked', blockers: ['Chromium unavailable'], failures: [] } });
  assert.match(report, /INCOMPLETE/); assert.match(report, /Browser blockers/); assert.match(report, /e2e-error\.log/);
  assert.doesNotMatch(report, /PASS — every Done-check/);
});
test('deferred browser work is not fabricated as measured blockers or a recorded demo', () => {
  const report = renderResults({ ...evidence, check: { ...check, allPassed: false, browserDeferred: 'Browser work delegated to the orchestrator.' }, e2e: null });
  assert.match(report, /Browser work delegated/); assert.match(report, /not yet run for current source/);
  assert.doesNotMatch(report, /Browser blockers|e2e-error\.log/);
});
