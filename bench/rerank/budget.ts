import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { readCache } from './cache.ts';

// limiter.js imports cloudflare:workers; mirror its formatter without importing
// that runtime. Keep wall time independent of the benchmark's pinned Date.
const RealDate = Date;
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function pacificDayKey(ms: number): string {
  return dayFormatter.format(ms);
}

export function callsToday(cacheDir: string, model: string, now = RealDate.now()): number {
  const today = pacificDayKey(now);
  function count(dir: string): number {
    if (!existsSync(dir)) return 0;
    let calls = 0;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.name.startsWith('.env')) continue;
      const file = path.join(dir, item.name);
      if (item.isDirectory()) {
        calls += count(file);
      } else if (item.isFile() && item.name.endsWith('.json')) {
        const cache = readCache(file);
        if (!cache || cache.mock || cache.model !== model) continue;
        for (const entry of Object.values(cache.entries)) {
          for (const attempt of entry.attempts) {
            if (pacificDayKey(RealDate.parse(attempt.time)) === today) calls += attempt.callsUsed;
          }
        }
      }
    }
    return calls;
  }
  return count(cacheDir);
}

type BudgetOptions = {
  cacheDir: string;
  model: string;
  mock: boolean;
  maxCalls?: number;
  maxCallsPerDay?: number;
};

export function createCallBudget(options: BudgetOptions) {
  const maxCalls = options.maxCalls ?? 15;
  const maxCallsPerDay = options.maxCallsPerDay ?? 15;
  if (!Number.isSafeInteger(maxCalls) || maxCalls < 0) {
    throw new Error('--max-calls must be a non-negative integer.');
  }
  if (!Number.isSafeInteger(maxCallsPerDay) || maxCallsPerDay < 0 || maxCallsPerDay > 18) {
    throw new Error('--max-calls-per-day must be an integer from 0 to 18 (hard ceiling 18).');
  }
  let callsThisRun = 0;
  let capReached: 'run' | 'day' | undefined;
  function check() {
    const today = options.mock ? 0 : callsToday(options.cacheDir, options.model);
    const cap = !options.mock && today >= maxCallsPerDay ? 'day' : callsThisRun >= maxCalls ? 'run' : undefined;
    if (cap) capReached = cap;
    return { today, cap };
  }
  return {
    get callsThisRun() { return callsThisRun; },
    get capReached() { return capReached; },
    check,
    chargeCall() {
      const { today, cap } = check(); // Re-read every set before every HTTP attempt.
      if (cap) {
        const limit = cap === 'day' ? `daily call cap reached (--max-calls-per-day ${maxCallsPerDay})`
          : `per-run call cap reached (--max-calls ${maxCalls})`;
        // A status makes the Worker stop instead of retrying this as a network error.
        throw Object.assign(new Error(`${limit}; calls today ${today} (Pacific, model ${options.model})`), { status: 503 });
      }
      callsThisRun++;
    },
  };
}
