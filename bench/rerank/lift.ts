// Measure the screen's lexical pool + the hosted Worker's reorder. This is the
// only benchmark module allowed to call Gemini; eval uses saved answers only.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { toNetworkContext } from '../../lib/connectionFields.ts';
import { geminiConfig, handleRerank } from '../../worker/src/gemini.js';
import { cacheStats, isComplete, latestAttempt, lockCache, queryHash, readCache, saveCache, sha256 } from './cache.ts';
import type { Attempt, LiftCache, SetName } from './cache.ts';
import type { Recommendation, RerankBody } from './candidates.ts';
import { callsToday, createCallBudget } from './budget.ts';

const BENCH = path.resolve(import.meta.dirname, '..');
const REAL_CACHE = path.join(BENCH, 'results', 'rerank-lift');
const MOCK_CACHE = path.join(import.meta.dirname, '.mock-cache');
const WORKER = path.resolve(BENCH, '..', 'worker', 'src', 'gemini.js');
const SETS = {
  dev: { data: 'devtest', queries: 'devtest/dev', total: 24 },
  holdout5: { data: 'holdout5', queries: 'holdout5', total: 35 },
} as const;
const RealDate = Date; // Attempt timestamps use wall time, not the benchmark clock.

export type RunOptions = {
  set: SetName;
  unsealHoldout5?: boolean;
  now?: string;
  maxCalls?: number;
  maxCallsPerDay?: number;
  yesQuota?: boolean;
};
type Config = ReturnType<typeof geminiConfig> & { chargeCall: () => void };
type Rerank = (cfg: Config, body: RerankBody) => Promise<{ recommendations: Recommendation[]; debug?: unknown }>;
type Hooks = {
  // Offline tests can simulate charges / failures, but only in mock mode.
  rerank?: Rerank;
  mockCacheDir?: string;
  log?: (line: string) => void;
};

function checkSet(set: string): asserts set is SetName {
  if (set !== 'dev' && set !== 'holdout5') throw new Error('--set must be dev|holdout5.');
}

function checkModel(model: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(model)) {
    throw new Error('GEMINI_MODEL must be a model name (an optional models/ prefix is accepted).');
  }
}

function pinClock(now: string): () => void {
  const fixed = RealDate.parse(`${now}T12:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(now) || !Number.isFinite(fixed) ||
      new RealDate(fixed).toISOString().slice(0, 10) !== now) {
    throw new Error('--now must be a valid YYYY-MM-DD.');
  }
  const previous = globalThis.Date;
  // Same noon-UTC pin as eval.ts, installed before importing the local ranker.
  class FixedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(fixed);
      else super(...(args as [string | number]));
    }
    static now() { return fixed; }
  }
  globalThis.Date = FixedDate as DateConstructor;
  return () => { globalThis.Date = previous; };
}

function configForRun(yesQuota: boolean): ReturnType<typeof geminiConfig> {
  const cfg = geminiConfig({
    GEMINI_MOCK: process.env.GEMINI_MOCK,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    GEMINI_THINKING_BUDGET: process.env.GEMINI_THINKING_BUDGET,
    GEMINI_FALLBACK_MODEL: '', // One named model, even if the shell specifies a fallback.
  });
  if (cfg.mock) {
    cfg.model = 'mock';
    return cfg; // Never even copy a real key into a mock configuration.
  }
  if (!yesQuota) throw new Error('Real runs require --yes-quota; use GEMINI_MOCK=1 for an offline dry run.');
  if (!process.env.GEMINI_MODEL?.trim()) throw new Error('GEMINI_MODEL is required for a real run.');
  checkModel(cfg.model);
  cfg.apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!cfg.apiKey) throw new Error('GEMINI_API_KEY is required for a real run.');
  return cfg;
}

export async function runLift(options: RunOptions, hooks: Hooks = {}) {
  checkSet(options.set);
  if (options.set === 'holdout5' && !options.unsealHoldout5) {
    throw new Error('holdout5 is blind: use --unseal-holdout5 only for its one honest reorder measurement (see bench/README.md).');
  }
  const now = options.now ?? '2026-10-15';
  const baseConfig = configForRun(!!options.yesQuota);
  if (!baseConfig.mock && (hooks.rerank || hooks.mockCacheDir)) throw new Error('Test hooks require GEMINI_MOCK=1.');
  const budget = createCallBudget({
    cacheDir: REAL_CACHE, model: baseConfig.model, mock: baseConfig.mock,
    maxCalls: options.maxCalls, maxCallsPerDay: options.maxCallsPerDay,
  });
  const file = baseConfig.mock
    ? path.join(hooks.mockCacheDir ?? MOCK_CACHE, `${options.set}.json`)
    : path.join(REAL_CACHE, baseConfig.model, `${options.set}.json`);
  const log = hooks.log ?? console.log;
  const releaseLock = lockCache(file);
  let restoreClock: (() => void) | undefined;
  try {
    restoreClock = pinClock(now);
    const { rankConnections } = await import('../../lib/search.ts');
    const { buildRerankRequest, recommendedRows } = await import('./candidates.ts');
    const set = SETS[options.set];
    const rows = JSON.parse(readFileSync(path.join(BENCH, set.data, 'connections.json'), 'utf8'));
    const ctx = toNetworkContext(JSON.parse(readFileSync(path.join(BENCH, set.data, 'context.json'), 'utf8')));
    const queries = JSON.parse(readFileSync(path.join(BENCH, set.queries, 'queries.json'), 'utf8')) as
      { id: string; text: string; strict?: boolean }[];
    const workerHash = sha256(readFileSync(WORKER));
    const metadata = {
      version: 1 as const, set: options.set, model: baseConfig.model, mock: baseConfig.mock,
      now, thinkingBudget: baseConfig.thinkingBudget, workerHash, totalQueries: queries.length,
    };
    const cache: LiftCache = readCache(file) ?? { ...metadata, entries: {} };
    for (const key of Object.keys(metadata) as (keyof typeof metadata)[]) {
      if (cache[key] !== metadata[key]) {
        throw new Error(`Rerank cache ${key} differs; move the stale cache aside before starting a new measurement.`);
      }
    }

    // Check all fingerprints before spending quota, including already completed
    // queries. A changed network / ranker must never silently mix with old data.
    const requests = queries.map((q) => {
      const lexical = rankConnections(rows, q.text, !!q.strict, ctx);
      const request = buildRerankRequest(lexical.ranked, lexical.expanded, ctx);
      const key = queryHash(q.text, !!q.strict);
      const bodyHash = sha256(JSON.stringify(request.body));
      const entry = cache.entries[q.id];
      if (entry && (entry.queryHash !== key || latestAttempt(entry)?.bodyHash !== bodyHash)) {
        throw new Error('Rerank cache request hash differs (data or ranker changed); move the stale cache aside before rerunning.');
      }
      return { id: q.id, key, bodyHash, ...request };
    });
    if (Object.keys(cache.entries).some((id) => !queries.some((q) => q.id === id))) {
      throw new Error('Rerank cache query set differs; move the stale cache aside before rerunning.');
    }

    let activeAttempt: Attempt;
    let stopped: 'cap' | 'error' | undefined;
    const cfg: Config = {
      ...baseConfig,
      chargeCall() {
        budget.chargeCall();
        activeAttempt.callsUsed++;
        activeAttempt.additionalCalls = Math.max(0, activeAttempt.callsUsed - 1);
        // Persist the charge before fetching, so retries and interrupted runs
        // are included when this or another run checks today's saved usage.
        try {
          saveCache(file, cache);
        } catch (error) {
          throw Object.assign(new Error('Could not save call accounting; stopping before the request.', { cause: error }), { status: 503 });
        }
      },
    };
    const rerank = hooks.rerank ?? handleRerank;
    for (const request of requests) {
      if (isComplete(latestAttempt(cache.entries[request.id]))) continue;
      if (budget.check().cap) { stopped = 'cap'; break; }
      const attempt: Attempt = {
        outcome: 'error', recommendations: [], callsUsed: 0, additionalCalls: 0,
        retriesObserved: 0, warnings: [], model: cfg.model, time: new RealDate().toISOString(),
        workerHash, bodyHash: request.bodyHash,
      };
      const entry = cache.entries[request.id] ??= { queryHash: request.key, attempts: [] };
      entry.attempts.push(attempt);
      activeAttempt = attempt;
      // The Worker logs strict-pass failures that it deliberately swallows.
      // Retain those warnings in the cache, never print per-query blind output.
      const warn = console.warn;
      console.warn = (...parts: unknown[]) => { attempt.warnings.push(parts.map(String).join(' ')); };
      try {
        if (!request.pool.length) {
          attempt.outcome = 'empty';
          attempt.emptyReason = 'no-candidates'; // The screen makes no AI request.
        } else {
          const answer = await rerank(cfg, request.body);
          attempt.recommendations = Array.isArray(answer.recommendations) ? answer.recommendations : [];
          if (answer.debug !== undefined) {
            attempt.debug = answer.debug;
            attempt.outcome = 'fallback';
          } else if (recommendedRows(request.pool, attempt.recommendations).length) {
            attempt.outcome = 'measured';
          } else {
            attempt.outcome = 'empty';
            attempt.emptyReason = 'no-usable-recommendations';
          }
        }
      } catch (error) {
        const e = error as { message?: string; status?: number };
        attempt.error = { message: e?.message ?? String(error), ...(e?.status ? { status: e.status } : {}) };
        stopped = budget.capReached ? 'cap' : 'error';
      } finally {
        console.warn = warn;
      }
      attempt.retriesObserved = attempt.warnings.filter((line) => /; retry \d|; retrying without it\./.test(line)).length;
      saveCache(file, cache);
      if (budget.capReached) stopped = 'cap';
      else if (attempt.warnings.some((line) => line.startsWith('Strict JSON pass failed:'))) stopped = 'error';
      if (stopped) break;
    }
    const stats = cacheStats(cache);
    const { today } = budget.check();
    if (stopped) {
      const reason = stopped === 'error' ? 'upstream error; attempt saved for retry'
        : budget.capReached === 'day' ? `daily call cap reached (--max-calls-per-day ${options.maxCallsPerDay ?? 15})`
          : `per-run call cap reached (--max-calls ${options.maxCalls ?? 15})`;
      log(`Stopped: ${reason}; calls today ${today} (Pacific, model ${cache.model})${cache.mock ? '; daily budget exempt (mock)' : ''}.`);
    }
    log(`set=${cache.set} model=${cache.model}${cache.mock ? ' (mock)' : ''}; cache=${path.relative(process.cwd(), file)}`);
    log(`${stats.measured} of ${queries.length} queries measured; calls this run ${budget.callsThisRun}; ` +
      (stats.measured < queries.length ? 'resume after midnight Pacific with the same command' : 'complete'));
    return { cache, file, callsThisRun: budget.callsThisRun, callsToday: today, stopped, ...stats };
  } finally {
    restoreClock?.();
    releaseLock();
  }
}

export function printStatus(
  selectedSet?: SetName,
  log: (line: string) => void = console.log,
  dirs = { real: REAL_CACHE, mock: MOCK_CACHE },
) {
  if (selectedSet) checkSet(selectedSet);
  const models = new Set<string>();
  if (existsSync(dirs.real)) {
    for (const item of readdirSync(dirs.real, { withFileTypes: true })) if (item.isDirectory()) models.add(item.name);
  }
  if (process.env.GEMINI_MODEL?.trim()) {
    const model = geminiConfig({ GEMINI_MODEL: process.env.GEMINI_MODEL }).model;
    checkModel(model);
    models.add(model);
  }
  const locations = [
    { model: 'mock', dir: dirs.mock, mock: true },
    ...[...models].sort().map((model) => ({ model, dir: path.join(dirs.real, model), mock: false })),
  ];
  for (const location of locations) {
    const daily = location.mock ? 'daily budget exempt (mock)'
      : `calls today ${callsToday(dirs.real, location.model)} (Pacific, all sets)`;
    for (const set of selectedSet ? [selectedSet] : Object.keys(SETS) as SetName[]) {
      const cache = readCache(path.join(location.dir, `${set}.json`));
      const stats = cacheStats(cache);
      log(`set=${set} model=${location.model}${location.mock ? ' (mock)' : ''}: ` +
        `${stats.measured}/${cache?.totalQueries ?? SETS[set].total} measured; ${daily}; calls used in total ${stats.calls}; ` +
        `failed/fallback attempts ${stats.failed}/${stats.fallback}; empty results ${stats.empty}`);
    }
  }
}

export async function main(argv = process.argv.slice(2)) {
  const { values: args } = parseArgs({ args: argv, options: {
    set: { type: 'string' }, now: { type: 'string' }, 'max-calls': { type: 'string' },
    'max-calls-per-day': { type: 'string' },
    'unseal-holdout5': { type: 'boolean' }, 'yes-quota': { type: 'boolean' }, status: { type: 'boolean' },
  } });
  const set = args.set ?? 'dev';
  checkSet(set);
  if (args.status) { printStatus(args.set ? set : undefined); return; }
  if (args['max-calls'] !== undefined && !/^\d+$/.test(args['max-calls'])) {
    throw new Error('--max-calls must be a non-negative integer.');
  }
  if (args['max-calls-per-day'] !== undefined && !/^\d+$/.test(args['max-calls-per-day'])) {
    throw new Error('--max-calls-per-day must be an integer from 0 to 18 (hard ceiling 18).');
  }
  await runLift({
    set, now: args.now, maxCalls: args['max-calls'] === undefined ? 15 : Number(args['max-calls']),
    maxCallsPerDay: args['max-calls-per-day'] === undefined ? 15 : Number(args['max-calls-per-day']),
    unsealHoldout5: args['unseal-holdout5'], yesQuota: args['yes-quota'],
  });
}

// Return the CLI exit code so offline tests exercise the actual entry point
// even in sandboxes that cannot launch nested Node processes.
export async function cli(argv = process.argv.slice(2), reportError: (message: string) => void = console.error) {
  try {
    await main(argv);
    return 0;
  } catch (error) {
    reportError(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await cli();
}
