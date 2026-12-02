import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { callsToday, createCallBudget, pacificDayKey } from './budget.ts';
import { saveCache } from './cache.ts';
import type { Attempt, LiftCache } from './cache.ts';

const RealDate = Date;
const temp = mkdtempSync(path.join(tmpdir(), 'rerank-budget-'));
after(() => rmSync(temp, { recursive: true, force: true }));

function attempt(callsUsed: number, time = new RealDate().toISOString(), outcome: Attempt['outcome'] = 'error'): Attempt {
  return {
    outcome, recommendations: [], callsUsed, additionalCalls: Math.max(0, callsUsed - 1),
    retriesObserved: 0, warnings: [], model: 'test-model', time, workerHash: 'test', bodyHash: 'test',
  };
}

function cache(attempts: Attempt[], overrides: Partial<LiftCache> = {}): LiftCache {
  return {
    version: 1, set: 'dev', model: 'test-model', mock: false, now: '2026-10-15',
    thinkingBudget: 0, workerHash: 'test', totalQueries: 1,
    entries: { query: { queryHash: 'test', attempts } }, ...overrides,
  };
}

test('Pacific day keys follow winter, summer, and DST boundaries', () => {
  for (const [time, day] of [
    ['2026-12-02T07:59:59Z', '2026-12-01'], ['2026-12-02T08:00:00Z', '2026-12-02'],
    ['2026-07-02T06:59:59Z', '2026-07-01'], ['2026-07-02T07:00:00Z', '2026-07-02'],
    ['2026-03-08T09:59:59Z', '2026-03-08'], ['2026-03-08T10:00:00Z', '2026-03-08'],
    ['2026-11-01T08:59:59Z', '2026-11-01'], ['2026-11-01T09:00:00Z', '2026-11-01'],
  ]) assert.equal(pacificDayKey(RealDate.parse(time)), day);
});

test('daily accounting sums all attempts and sets, ignores other days/models and mock caches', () => {
  const dir = path.join(temp, 'all-sets');
  const now = '2026-12-02T09:00:00Z';
  saveCache(path.join(dir, 'test-model/dev.json'), cache([
    attempt(2, now, 'measured'), attempt(3, now), attempt(100, '2026-12-02T07:59:59Z'),
  ]));
  saveCache(path.join(dir, 'test-model/holdout5.json'), cache([
    attempt(4, now, 'empty'), attempt(1, now, 'fallback'), attempt(100, '2026-12-03T08:00:00Z'),
  ], { set: 'holdout5' }));
  saveCache(path.join(dir, 'test-model/archive/old-worker.json'), cache([attempt(2, now)]));
  saveCache(path.join(dir, 'other-model/dev.json'), cache([attempt(100, now)], { model: 'other-model' }));
  saveCache(path.join(dir, 'mock/dev.json'), cache([attempt(100, now)], { mock: true }));
  assert.equal(callsToday(dir, 'test-model', RealDate.parse(now)), 12);
  assert.equal(callsToday(dir, 'other-model', RealDate.parse(now)), 100);
  assert.equal(callsToday(path.join(dir, 'missing'), 'test-model', RealDate.parse(now)), 0);
});

test('the daily cap survives restarts and rechecks saved usage before retries or strict passes', () => {
  const dir = path.join(temp, 'restart');
  const devFile = path.join(dir, 'dev.json');
  const dev = cache([attempt(10)]);
  saveCache(devFile, dev);
  saveCache(path.join(dir, 'holdout5.json'), cache([attempt(4)], { set: 'holdout5' }));
  const options = { cacheDir: dir, model: 'test-model', mock: false, maxCalls: 50 };
  const budget = createCallBudget(options);
  assert.deepEqual(budget.check(), { today: 14, cap: undefined });
  budget.chargeCall();
  assert.equal(budget.callsThisRun, 1);
  // The runner saves each permitted charge before making its HTTP request.
  dev.entries.query.attempts.push(attempt(1));
  saveCache(devFile, dev);
  assert.throws(() => budget.chargeCall(), (error: Error & { status: number }) => {
    assert.equal(error.status, 503);
    assert.match(error.message, /daily call cap reached \(--max-calls-per-day 15\); calls today 15/);
    return true;
  });
  assert.equal(budget.callsThisRun, 1, 'a refused retry must not be charged');
  const resumed = createCallBudget(options);
  assert.equal(resumed.callsThisRun, 0);
  assert.throws(() => resumed.chargeCall(), /calls today 15/);
  assert.equal(resumed.capReached, 'day');

  const higherCap = createCallBudget({ ...options, maxCallsPerDay: 18 });
  assert.equal(higherCap.check().cap, undefined);
  // A different set is updated after this process started; it must be re-read.
  saveCache(path.join(dir, 'holdout5.json'), cache([attempt(7)], { set: 'holdout5' }));
  assert.throws(() => higherCap.chargeCall(), /--max-calls-per-day 18.*calls today 18/);
});

test('daily limits use wall time even while the benchmark Date is pinned', () => {
  const dir = path.join(temp, 'clock');
  saveCache(path.join(dir, 'dev.json'), cache([attempt(15)]));
  class FixedDate extends RealDate {
    constructor() { super('2000-01-01T12:00:00Z'); }
    static now() { return RealDate.parse('2000-01-01T12:00:00Z'); }
  }
  globalThis.Date = FixedDate as DateConstructor;
  try {
    const budget = createCallBudget({ cacheDir: dir, model: 'test-model', mock: false });
    assert.throws(() => budget.chargeCall(), /calls today 15/);
  } finally {
    globalThis.Date = RealDate;
  }
});

test('daily cap has a hard ceiling of 18; mock charges remain subject only to the per-run cap', () => {
  const options = { cacheDir: temp, model: 'test-model', mock: false };
  for (const maxCallsPerDay of [-1, 1.5, 19, Infinity, NaN]) {
    assert.throws(() => createCallBudget({ ...options, maxCallsPerDay }), /--max-calls-per-day.*18/);
  }
  const mock = createCallBudget({ ...options, mock: true, maxCalls: 20, maxCallsPerDay: 0 });
  for (let i = 0; i < 20; i++) mock.chargeCall();
  assert.equal(mock.callsThisRun, 20);
  assert.throws(() => mock.chargeCall(), /per-run call cap reached/);
  assert.equal(mock.capReached, 'run');
});
