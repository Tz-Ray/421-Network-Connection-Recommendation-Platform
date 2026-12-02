// Shared cache helpers only: no Worker imports or network-capable dependencies.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Recommendation } from './candidates.ts';

export type SetName = 'dev' | 'holdout5';
export type Attempt = {
  outcome: 'measured' | 'empty' | 'fallback' | 'error';
  recommendations: Recommendation[];
  debug?: unknown;
  error?: { message: string; status?: number };
  emptyReason?: 'no-candidates' | 'no-usable-recommendations';
  callsUsed: number;
  // The charge hook cannot distinguish a retry from a strict second pass.
  additionalCalls: number;
  retriesObserved: number;
  warnings: string[];
  model: string;
  time: string;
  workerHash: string;
  bodyHash: string;
};
export type CacheEntry = { queryHash: string; attempts: Attempt[] };
export type LiftCache = {
  version: 1;
  set: SetName;
  model: string;
  mock: boolean;
  now: string;
  thinkingBudget?: number;
  workerHash: string;
  totalQueries: number;
  entries: Record<string, CacheEntry>;
};

export function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

export function queryHash(criteria: string, strictTitleOnly: boolean): string {
  return sha256(JSON.stringify([criteria, strictTitleOnly]));
}

export function latestAttempt(entry: CacheEntry | undefined): Attempt | undefined {
  return entry?.attempts.at(-1);
}

export function isComplete(attempt: Attempt | undefined): boolean {
  return !!attempt && attempt.debug === undefined && !attempt.error &&
    (attempt.outcome === 'measured' || attempt.outcome === 'empty');
}

export function readCache(file: string): LiftCache | undefined {
  if (!existsSync(file)) return undefined;
  const cache = JSON.parse(readFileSync(file, 'utf8')) as LiftCache;
  if (cache.version !== 1 || !['dev', 'holdout5'].includes(cache.set) ||
      typeof cache.model !== 'string' || typeof cache.mock !== 'boolean' ||
      !cache.entries || typeof cache.entries !== 'object' || Array.isArray(cache.entries) ||
      !Object.values(cache.entries).every((entry) =>
        entry && typeof entry.queryHash === 'string' && Array.isArray(entry.attempts) &&
        entry.attempts.every((attempt) => attempt && Array.isArray(attempt.recommendations) &&
          Number.isSafeInteger(attempt.callsUsed) && attempt.callsUsed >= 0))) {
    throw new Error('Invalid rerank cache; use a cache written by bench/rerank/lift.ts.');
  }
  return cache;
}

export function saveCache(file: string, cache: LiftCache) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(cache, null, 2) + '\n', { mode: 0o600 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function lockCache(file: string): () => void {
  const lock = `${file}.lock`;
  mkdirSync(path.dirname(lock), { recursive: true });
  let fd: number;
  try {
    fd = openSync(lock, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`Rerank cache lock exists: ${lock}. After confirming no runner is active, remove ${lock} to clear a stale lock left by a crash.`);
    }
    throw error;
  }
  try {
    try {
      writeFileSync(fd, `${process.pid}\n`);
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    rmSync(lock, { force: true });
    throw error;
  }
  let released = false;
  const interrupt = () => { process.exit(130); };
  const terminate = () => { process.exit(143); };
  function release() {
    if (released) return;
    released = true;
    process.removeListener('exit', release);
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
    rmSync(lock, { force: true });
  }
  process.once('exit', release);
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', terminate);
  return release;
}

export function cacheStats(cache: LiftCache | undefined) {
  const entries = Object.values(cache?.entries ?? {});
  const attempts = entries.flatMap((entry) => entry.attempts);
  return {
    measured: entries.filter((entry) => isComplete(latestAttempt(entry))).length,
    calls: attempts.reduce((sum, attempt) => sum + attempt.callsUsed, 0),
    failed: attempts.filter((attempt) => attempt.outcome === 'error').length,
    fallback: attempts.filter((attempt) => attempt.outcome === 'fallback').length,
    empty: entries.filter((entry) => isComplete(latestAttempt(entry)) && latestAttempt(entry)?.outcome === 'empty').length,
  };
}

export function runnerCommand(cache?: LiftCache): string {
  const set = cache?.set ?? 'dev';
  return `${cache?.mock ? 'GEMINI_MOCK=1 ' : ''}node bench/rerank/lift.ts --set ${set}` +
    `${set === 'holdout5' ? ' --unseal-holdout5' : ''} --now ${cache?.now ?? '2026-10-15'}` +
    `${cache?.mock ? '' : ' --yes-quota (with GEMINI_API_KEY and GEMINI_MODEL set)'}`;
}
