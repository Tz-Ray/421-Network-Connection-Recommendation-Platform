import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { toNetworkContext } from '../../lib/connectionFields.ts';
import { buildAiContext } from '../../lib/relationship.ts';
import { rankConnections as lexicalRank } from '../../lib/search.ts';
import type { RankedRow } from '../../lib/search.ts';
import { rankConnections as cachedRank } from '../rankers/gemini-rerank.ts';
import { buildRerankRequest, recommendedRows } from './candidates.ts';
import { cacheStats, isComplete, latestAttempt, readCache, saveCache, sha256 } from './cache.ts';
import { cli, printStatus, runLift } from './lift.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const rows = JSON.parse(readFileSync(path.join(ROOT, 'bench/devtest/connections.json'), 'utf8')) as Record<string, unknown>[];
const ctx = toNetworkContext(JSON.parse(readFileSync(path.join(ROOT, 'bench/devtest/context.json'), 'utf8')));
const queries = JSON.parse(readFileSync(path.join(ROOT, 'bench/devtest/dev/queries.json'), 'utf8')) as
  { id: string; text: string; strict?: boolean }[];
const quiet = () => {};
const envKeys = ['GEMINI_MOCK', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_MODEL', 'GEMINI_THINKING_BUDGET', 'RERANK_CACHE'];
const savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const realFetch = globalThis.fetch;
const RealDate = Date;
let networkAttempts = 0;
let temp: string;

before(() => {
  temp = mkdtempSync(path.join(tmpdir(), 'rerank-lift-'));
  globalThis.fetch = async () => { networkAttempts++; throw new Error('Network is forbidden in rerank tests'); };
});
beforeEach(() => {
  process.env.GEMINI_MOCK = '1';
  process.env.GEMINI_API_KEY = '';
  process.env.GEMINI_MODEL = '';
  process.env.GEMINI_FALLBACK_MODEL = 'must-not-be-used';
  process.env.GEMINI_THINKING_BUDGET = '0';
  delete process.env.RERANK_CACHE;
});
after(() => {
  globalThis.fetch = realFetch;
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(temp, { recursive: true, force: true });
  assert.equal(networkAttempts, 0, 'no test may attempt a network request');
});

function atBenchDate<T>(fn: () => T): T {
  const previous = Date;
  class FixedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (!args.length) super('2026-10-15T12:00:00.000Z');
      else super(...(args as [string | number]));
    }
    static now() { return RealDate.parse('2026-10-15T12:00:00.000Z'); }
  }
  globalThis.Date = FixedDate as DateConstructor;
  try { return fn(); } finally { globalThis.Date = previous; }
}

function ranked(row: Record<string, unknown>, aiSummary = ''): RankedRow {
  return { row, relevance: 1, terms: 1, matchedTokens: [], reasons: [], score: 1, chips: [], aiSummary };
}

async function runCli(args: string[], env: NodeJS.ProcessEnv = {}) {
  const changes = { GEMINI_API_KEY: '', GEMINI_MOCK: '1', ...env };
  const previous = Object.fromEntries(Object.keys(changes).map((key) => [key, process.env[key]]));
  const stdout: string[] = [];
  const stderr: string[] = [];
  const log = console.log;
  console.log = (...parts: unknown[]) => { stdout.push(parts.map(String).join(' ')); };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    // This return value is assigned directly to process.exitCode by lift.ts.
    const status = await cli(args, (line) => stderr.push(line));
    return { status, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  } finally {
    console.log = log;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('candidate mirror uses real dev rows, name fallbacks, optional facts, and the first 50', () => {
  // Every dev fixture has Full Name, so remove it on a copy to exercise the
  // screen's fallback without changing the benchmark data.
  const withoutFullName = { ...rows[1] };
  delete withoutFullName['Full Name'];
  const withoutName = { ...rows[2] };
  for (const key of ['Full Name', 'First Name', 'Last Name']) delete withoutName[key];
  const noSummary = ranked(withoutFullName);
  delete (noSummary as Partial<RankedRow>).aiSummary;
  const input = [ranked(rows[0], 'You exchanged messages.'), noSummary, ranked(withoutName), ...rows.map((r) => ranked(r))];
  const { pool, body } = buildRerankRequest(input, 'expanded criteria', ctx);
  assert.equal(pool.length, 50);
  assert.strictEqual(pool[0], input[0]);
  assert.deepEqual(body.candidates[0], {
    id: 'c0', name: rows[0]['Full Name'], position: rows[0].Position, company: rows[0].Company,
    email: '', url: rows[0].URL, connectedOn: rows[0]['Connected On'], relationship: 'You exchanged messages.',
  });
  assert.equal(body.candidates[1].name, `${rows[1]['First Name']} ${rows[1]['Last Name']}`);
  assert.equal(body.candidates[2].name, '(no name)');
  assert.equal('relationship' in body.candidates[1], false);
  assert.equal('relationship' in body.candidates[2], false);
  assert.equal(body.candidates.at(-1).id, 'c49');
  assert.equal(body.criteria, 'expanded criteria');
  assert.equal(body.context, buildAiContext(ctx));
  assert.equal('context' in buildRerankRequest(input, 'query', null).body, false);
  assert.equal('Note' in body.candidates[0], false);

  const aliases = { first_name: 'Ada', last_name: 'Lovelace', role: 'Engineer', org: 'Example', 'Email Address': 'ada@example.test' };
  assert.deepEqual(buildRerankRequest([ranked(aliases)], 'q', null).body.candidates[0], {
    id: 'c0', name: 'Ada Lovelace', position: 'Engineer', company: 'Example', email: 'ada@example.test', url: '', connectedOn: '',
  });
});

test('the Worker mock completes all 24 dev queries without charges or network', async () => {
  const lines: string[] = [];
  const result = await runLift({ set: 'dev' }, { mockCacheDir: path.join(temp, 'complete'), log: (line) => lines.push(line) });
  assert.equal(result.measured, 24);
  assert.equal(result.callsThisRun, 0);
  assert.equal(result.cache.mock, true);
  assert.equal(result.cache.model, 'mock');
  assert.equal(result.cache.now, '2026-10-15');
  assert.equal(result.cache.workerHash, sha256(readFileSync(path.join(ROOT, 'worker/src/gemini.js'))));
  assert.match(lines.at(-1), /24 of 24 queries measured; calls this run 0; complete/);
  assert.deepEqual(readCache(result.file), result.cache);
  assert.deepEqual(readdirSync(path.dirname(result.file)), ['dev.json']);
  for (const entry of Object.values(result.cache.entries)) {
    assert.equal(entry.attempts.length, 1);
    const attempt = latestAttempt(entry);
    assert.equal(isComplete(attempt), true);
    assert.match(attempt.bodyHash, /^[a-f0-9]{64}$/);
    assert.equal(attempt.workerHash, result.cache.workerHash);
    assert.equal(attempt.callsUsed, 0);
    assert.ok(Math.abs(RealDate.now() - RealDate.parse(attempt.time)) < 60_000);
  }
  assert.strictEqual(Date, RealDate);
});

test('charged mock calls stop at the cap and resume without repeating completed queries', async () => {
  const seen: string[] = [];
  const hooks = {
    mockCacheDir: path.join(temp, 'resume'), log: quiet,
    rerank: async (cfg, body) => {
      assert.equal(cfg.mock, true);
      assert.equal(cfg.apiKey, '');
      assert.equal(cfg.fallbackModel, '');
      cfg.chargeCall(); // Mock normally makes zero calls; simulate one upstream attempt.
      seen.push(body.criteria);
      return { recommendations: [{ id: body.candidates[0].id, reason: 'charged mock' }] };
    },
  };
  const first = await runLift({ set: 'dev', maxCalls: 5 }, hooks);
  assert.equal(first.callsThisRun, 5);
  assert.equal(first.measured, 5);
  assert.equal(first.stopped, 'cap');
  const originalEntries = structuredClone(first.cache.entries);
  const second = await runLift({ set: 'dev', maxCalls: 50, maxCallsPerDay: 0 }, hooks);
  assert.equal(second.measured, 24);
  assert.equal(second.calls, 24);
  assert.equal(second.callsThisRun, 19);
  assert.equal(seen.length, 24);
  for (const [id, entry] of Object.entries(originalEntries)) assert.deepEqual(second.cache.entries[id], entry);
});

test('a cap during a multi-call query saves the incomplete attempt and every permitted charge', async () => {
  const mockCacheDir = path.join(temp, 'multi-call');
  const rerank = async (cfg, body) => {
    cfg.chargeCall();
    cfg.chargeCall(); // Simulate a retry or strict pass, each charged independently.
    return { recommendations: [{ id: body.candidates[0].id }] };
  };
  const first = await runLift({ set: 'dev', maxCalls: 3 }, { mockCacheDir, rerank, log: quiet });
  assert.equal(first.measured, 1);
  assert.equal(first.callsThisRun, 3);
  const incomplete = latestAttempt(first.cache.entries[queries[1].id]);
  assert.equal(incomplete.outcome, 'error');
  assert.equal(incomplete.callsUsed, 1);
  assert.equal(incomplete.error.status, 503); // Prevents the Worker retrying a cap error.
  assert.match(incomplete.error.message, /per-run call cap reached/);
  assert.equal(latestAttempt(first.cache.entries[queries[0].id]).additionalCalls, 1);
  const second = await runLift({ set: 'dev', maxCalls: 50 }, { mockCacheDir, rerank, log: quiet });
  assert.equal(second.measured, 24);
  assert.equal(second.calls, 49);
  assert.equal(second.failed, 1);
  assert.equal(second.cache.entries[queries[0].id].attempts.length, 1);
  assert.equal(second.cache.entries[queries[1].id].attempts.length, 2);
});

test('debug baseline fallback stays incomplete and is retried on the next run', async () => {
  const mockCacheDir = path.join(temp, 'fallback');
  let answers = 0;
  const first = await runLift({ set: 'dev' }, {
    mockCacheDir, log: quiet,
    rerank: async (_cfg, body) => ({
      recommendations: [{ id: body.candidates[0].id }],
      ...(answers++ === 0 ? { debug: { note: 'baseline fallback' } } : {}),
    }),
  });
  assert.equal(first.measured, 23);
  assert.equal(first.fallback, 1);
  assert.equal(isComplete(latestAttempt(first.cache.entries[queries[0].id])), false);
  const second = await runLift({ set: 'dev' }, { mockCacheDir, log: quiet });
  assert.equal(second.measured, 24);
  assert.equal(second.cache.entries[queries[0].id].attempts.length, 2);
  assert.equal(second.fallback, 1);
  assert.equal(second.cache.entries[queries[1].id].attempts.length, 1);
});

test('HTTP/quota errors and swallowed strict-pass errors stop with aggregate-only output', async () => {
  for (const swallowed of [false, true]) {
    const lines: string[] = [];
    const result = await runLift({ set: 'dev' }, {
      mockCacheDir: path.join(temp, `error-${swallowed}`), log: (line) => lines.push(line),
      rerank: async (cfg, body) => {
        cfg.chargeCall();
        if (!swallowed) throw Object.assign(new Error('HTTP 429 quota failure with query details'), { status: 429 });
        console.warn('Strict JSON pass failed: HTTP 503 quota failure with query details');
        return { recommendations: [{ id: body.candidates[0].id }], debug: { note: 'baseline fallback' } };
      },
    });
    assert.equal(result.measured, 0);
    assert.equal(result.callsThisRun, 1);
    assert.equal(result.stopped, 'error');
    assert.equal(Object.keys(result.cache.entries).length, 1);
    assert.doesNotMatch(lines.join('\n'), /query details/);
    assert.match(lines.at(-1), /0 of 24 queries measured; calls this run 1; resume after midnight Pacific with the same command/);
    assert.equal(result.failed + result.fallback, 1);
    assert.match(lines[0], /calls today 0 \(Pacific, model mock\); daily budget exempt \(mock\)/);
  }
});

test('unusable AI recommendations are recorded as measured empty results', async () => {
  const result = await runLift({ set: 'dev' }, {
    mockCacheDir: path.join(temp, 'empty'), log: quiet,
    rerank: async () => ({ recommendations: [{ id: 'unknown' }] }),
  });
  assert.equal(result.measured, 24);
  assert.equal(result.empty, 24);
  assert.equal(latestAttempt(result.cache.entries[queries[0].id]).emptyReason, 'no-usable-recommendations');
  process.env.RERANK_CACHE = result.file;
  const q = queries[0];
  assert.deepEqual(atBenchDate(() => cachedRank(rows, q.text, !!q.strict, ctx).ranked), []);
});

test('cache-only ranker preserves lexical pool rows in AI order and rejects missing or mismatched data', async () => {
  const result = await runLift({ set: 'dev' }, { mockCacheDir: path.join(temp, 'ranker'), log: quiet });
  const q = queries[0];
  const lexical = atBenchDate(() => lexicalRank(rows, q.text, !!q.strict, ctx));
  assert.ok(lexical.ranked.length >= 12);
  const recs = [{ id: 'unknown' }, { id: 'c2' }, { id: 'c0' }, { id: 'c2' },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `c${i}` }))];
  const attempt = latestAttempt(result.cache.entries[q.id]);
  attempt.recommendations = recs;
  saveCache(result.file, result.cache);
  assert.throws(() => cachedRank(rows, q.text, !!q.strict, ctx), /RERANK_CACHE is required.*node bench\/rerank\/lift\.ts/);
  process.env.RERANK_CACHE = result.file;
  const ranked = atBenchDate(() => cachedRank(rows, q.text, !!q.strict, ctx).ranked);
  assert.deepEqual(ranked, [2, 0, 1, 3, 4, 5, 6, 7, 8, 9].map((i) => lexical.ranked[i]));
  assert.strictEqual(ranked[0].row, lexical.ranked[2].row);
  assert.deepEqual(recommendedRows(lexical.ranked.slice(0, 50), [{ id: 'c50' }]), []);
  assert.throws(() => atBenchDate(() => cachedRank(rows, 'not a cached query', false, ctx)), /lacks a completed query.*node bench\/rerank\/lift\.ts/);
  const changedRows = rows.map((row) => ({ ...row, 'Full Name': `${row['Full Name']} changed` }));
  assert.throws(() => atBenchDate(() => cachedRank(changedRows, q.text, !!q.strict, ctx)), /body hash differs.*node bench\/rerank\/lift\.ts/);
  attempt.debug = { note: 'fallback' };
  attempt.outcome = 'fallback';
  saveCache(result.file, result.cache);
  assert.throws(() => atBenchDate(() => cachedRank(rows, q.text, !!q.strict, ctx)), /lacks a completed query/);
  process.env.RERANK_CACHE = path.join(temp, 'missing.json');
  assert.throws(() => cachedRank(rows, q.text, !!q.strict, ctx), /cache is missing.*node bench\/rerank\/lift\.ts/);
});

test('resume rejects changed fingerprints before spending quota', async () => {
  const mockCacheDir = path.join(temp, 'stale');
  const result = await runLift({ set: 'dev' }, { mockCacheDir, log: quiet });
  latestAttempt(result.cache.entries[queries[0].id]).bodyHash = 'stale';
  saveCache(result.file, result.cache);
  await assert.rejects(runLift({ set: 'dev' }, {
    mockCacheDir, log: quiet, rerank: async () => { assert.fail('stale cache must fail before any call'); },
  }), /request hash differs/);
  assert.strictEqual(Date, RealDate);
  assert.equal(existsSync(`${result.file}.lock`), false);
});

test('evaluation rejects stale Worker hashes, dates, and recorded thinking budgets even with an unchanged body', async () => {
  const result = await runLift({ set: 'dev' }, { mockCacheDir: path.join(temp, 'metadata'), log: quiet });
  process.env.RERANK_CACHE = result.file;
  const q = queries[0];
  const rank = () => atBenchDate(() => cachedRank(rows, q.text, !!q.strict, ctx));
  for (const patch of [{ workerHash: 'outdated-worker' }, { now: '2026-10-14' }, { thinkingBudget: 128 }]) {
    saveCache(result.file, { ...result.cache, ...patch });
    assert.throws(rank, new RegExp(`${Object.keys(patch)[0]} differs.*node bench/rerank/lift\\.ts.*--now 2026-10-15`));
  }
  saveCache(result.file, result.cache);
  process.env.GEMINI_THINKING_BUDGET = '128';
  assert.throws(rank, /thinkingBudget differs/);
  saveCache(result.file, { ...result.cache, thinkingBudget: 128 });
  assert.doesNotThrow(rank);
  const legacy = { ...result.cache };
  delete legacy.thinkingBudget;
  saveCache(result.file, legacy);
  assert.doesNotThrow(rank, 'older caches without a recorded budget remain usable');
});

test('evaluation announces its cache once on stderr and labels mock answers explicitly', async () => {
  const result = await runLift({ set: 'dev' }, { mockCacheDir: path.join(temp, 'announced'), log: quiet });
  const lines: string[] = [];
  const report = console.error;
  console.error = (...parts: unknown[]) => { lines.push(parts.map(String).join(' ')); };
  try {
    process.env.RERANK_CACHE = result.file;
    for (const q of queries.slice(0, 2)) atBenchDate(() => cachedRank(rows, q.text, !!q.strict, ctx));
    assert.deepEqual(lines, [
      `gemini-rerank: cache ${result.file}, model mock, 24/24 measured`,
      'MOCK answers: these numbers say nothing about Gemini',
    ]);
    const realFile = path.join(temp, 'announced-real.json');
    saveCache(realFile, { ...result.cache, mock: false, model: 'synthetic-model' });
    process.env.RERANK_CACHE = realFile;
    lines.length = 0;
    for (const q of queries.slice(0, 2)) atBenchDate(() => cachedRank(rows, q.text, !!q.strict, ctx));
    assert.deepEqual(lines, [`gemini-rerank: cache ${realFile}, model synthetic-model, 24/24 measured`]);
  } finally {
    console.error = report;
  }
});

test('one runner owns a cache lock; contention preserves it and completion or errors remove it', async () => {
  const mockCacheDir = path.join(temp, 'locked');
  const file = path.join(mockCacheDir, 'dev.json');
  const listeners = ['exit', 'SIGINT', 'SIGTERM'].map((event) => process.listenerCount(event));
  let checked = false;
  await runLift({ set: 'dev' }, {
    mockCacheDir, log: quiet,
    rerank: async (_cfg, body) => {
      assert.equal(existsSync(`${file}.lock`), true);
      if (!checked) {
        checked = true;
        const lock = readFileSync(`${file}.lock`, 'utf8');
        await assert.rejects(runLift({ set: 'dev' }, { mockCacheDir, log: quiet }), (error: Error) => {
          assert.ok(error.message.includes(`${file}.lock`));
          assert.match(error.message, /no runner is active.*remove.*stale lock/);
          return true;
        });
        assert.equal(readFileSync(`${file}.lock`, 'utf8'), lock, 'a contender must not remove the owned lock');
      }
      return { recommendations: [{ id: body.candidates[0].id }] };
    },
  });
  assert.equal(checked, true);
  assert.equal(existsSync(`${file}.lock`), false);
  await assert.rejects(runLift({ set: 'dev', now: 'invalid' }, { mockCacheDir, log: quiet }), /--now/);
  assert.equal(existsSync(`${file}.lock`), false);
  assert.deepEqual(['exit', 'SIGINT', 'SIGTERM'].map((event) => process.listenerCount(event)), listeners);
});

test('SIGINT removes the active runner lock and preserves charges already made', { timeout: 30_000 }, async (t) => {
  const mockCacheDir = path.join(temp, 'sigint');
  const file = path.join(mockCacheDir, 'dev.json');
  const script = `
    import { runLift } from ${JSON.stringify(pathToFileURL(path.join(import.meta.dirname, 'lift.ts')).href)};
    setInterval(() => {}, 1000);
    await runLift({ set: 'dev' }, {
      mockCacheDir: ${JSON.stringify(mockCacheDir)}, log() {},
      async rerank(cfg) {
        cfg.chargeCall();
        process.send('ready');
        return await new Promise(() => {});
      },
    });
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    // This is an application subprocess, not another Node test-runner worker.
    env: { ...process.env, NODE_OPTIONS: '', NODE_TEST_CONTEXT: '', GEMINI_MOCK: '1', GEMINI_API_KEY: '', GEMINI_THINKING_BUDGET: '0' },
  });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  const exited = once(child, 'exit');
  let errors = '';
  child.stderr.on('data', (data) => { errors += String(data); });
  const ready = await Promise.race([
    once(child, 'message'),
    exited.then(() => { throw new Error(`Runner exited before locking: ${errors}`); }),
  ]);
  assert.equal(ready[0], 'ready');
  assert.equal(existsSync(`${file}.lock`), true);
  assert.equal(cacheStats(readCache(file)).calls, 1);
  child.kill('SIGINT');
  assert.deepEqual(await exited, [130, null]);
  assert.equal(existsSync(`${file}.lock`), false);
  assert.equal(cacheStats(readCache(file)).calls, 1);
});

test('CLI guards holdout5, per-query flags, quota consent, model, key, and invalid caps', async () => {
  const sealed = await runCli(['--set', 'holdout5']);
  assert.notEqual(sealed.status, 0);
  assert.match(sealed.stderr, /--unseal-holdout5/);
  assert.equal(sealed.stdout, '');
  for (const option of ['--detail', '--json']) {
    const result = await runCli(['--set', 'holdout5', '--unseal-holdout5', option]);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  }
  const noConsent = await runCli(['--set', 'dev'], { GEMINI_MOCK: '' });
  assert.notEqual(noConsent.status, 0);
  assert.match(noConsent.stderr, /--yes-quota/);
  const noModel = await runCli(['--set', 'dev', '--yes-quota'], { GEMINI_MOCK: '', GEMINI_MODEL: '' });
  assert.notEqual(noModel.status, 0);
  assert.match(noModel.stderr, /GEMINI_MODEL is required/);
  const noKey = await runCli(['--set', 'dev', '--yes-quota'], { GEMINI_MOCK: '', GEMINI_MODEL: 'gemini-test' });
  assert.notEqual(noKey.status, 0);
  assert.match(noKey.stderr, /GEMINI_API_KEY is required/);
  const badCap = await runCli(['--set', 'dev', '--max-calls', '-1']);
  assert.notEqual(badCap.status, 0);
  assert.match(badCap.stderr, /--max-calls/);
  for (const cap of ['-1', '1.5', '19', 'NaN']) {
    const badDailyCap = await runCli(['--set', 'dev', `--max-calls-per-day=${cap}`]);
    assert.notEqual(badDailyCap.status, 0);
    assert.match(badDailyCap.stderr, /--max-calls-per-day.*18/);
  }
});

test('status includes the model total for today across sets even when only dev is selected', async () => {
  const dirs = { real: path.join(temp, 'status-real'), mock: path.join(temp, 'status-mock') };
  const result = await runLift({ set: 'dev' }, { mockCacheDir: dirs.mock, log: quiet });
  const cache = structuredClone(result.cache);
  cache.mock = false;
  cache.model = 'synthetic-model';
  cache.entries = { [queries[0].id]: cache.entries[queries[0].id] };
  cache.entries[queries[0].id].attempts[0].callsUsed = 4;
  saveCache(path.join(dirs.real, cache.model, 'dev.json'), cache);
  cache.set = 'holdout5';
  cache.totalQueries = 35;
  cache.entries[queries[0].id].attempts[0].callsUsed = 6;
  saveCache(path.join(dirs.real, cache.model, 'holdout5.json'), cache);
  const lines: string[] = [];
  atBenchDate(() => printStatus('dev', (line) => lines.push(line), dirs));
  assert.equal(lines.length, 2);
  assert.match(lines[0], /daily budget exempt \(mock\)/);
  assert.match(lines[1], /set=dev model=synthetic-model: 1\/24 measured; calls today 10 \(Pacific, all sets\); calls used in total 4/);
});

test('status reports per-set aggregate counts and never unseals holdout5', async () => {
  const lines: string[] = [];
  printStatus(undefined, (line) => lines.push(line));
  assert.ok(lines.some((line) => /set=dev model=mock \(mock\): \d+\/24 measured/.test(line)));
  assert.ok(lines.some((line) => /set=holdout5 model=mock \(mock\): \d+\/35 measured/.test(line)));
  assert.ok(lines.every((line) => /calls used in total \d+; failed\/fallback attempts \d+\/\d+; empty results \d+$/.test(line)));
  const status = await runCli(['--status']);
  assert.equal(status.status, 0);
  assert.equal(status.stderr, '');
  assert.deepEqual(cacheStats(undefined), { measured: 0, calls: 0, failed: 0, fallback: 0, empty: 0 });
});

test('runner has no environment-file loader; evaluation imports no runner or Worker', () => {
  const source = readFileSync(path.join(import.meta.dirname, 'lift.ts'), 'utf8');
  assert.doesNotMatch(source, /dotenv|loadEnvFile|--env-file/);
  assert.doesNotMatch(source, /readFile(?:Sync)?\s*\([^)]*['"`][^'"`]*\.env/);
  const ranker = readFileSync(path.join(ROOT, 'bench/rankers/gemini-rerank.ts'), 'utf8');
  assert.doesNotMatch(ranker, /\bimport\b(?!\.)[^;]*(?:worker\/|lift\.ts)|handleRerank|\bfetch\s*\(/);
});
