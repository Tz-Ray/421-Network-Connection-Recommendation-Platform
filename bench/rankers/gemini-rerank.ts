// Cache-only evaluation adapter. Never import the runner or the Worker here.
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { rankConnections as lexicalRank } from '../../lib/search.ts';
import type { NetworkContext } from '../../lib/connectionFields.ts';
import { buildRerankRequest, recommendedRows } from '../rerank/candidates.ts';
import { cacheStats, isComplete, latestAttempt, queryHash, readCache, runnerCommand, sha256 } from '../rerank/cache.ts';

const WORKER = path.resolve(import.meta.dirname, '../../worker/src/gemini.js');
const reportedCaches = new Set<string>();

export function rankConnections(
  rows: Record<string, unknown>[],
  criteria: string,
  strictTitleOnly: boolean,
  ctx: NetworkContext | null,
) {
  const file = process.env.RERANK_CACHE;
  if (!file) {
    throw new Error(`RERANK_CACHE is required. First run ${runnerCommand()}, then set RERANK_CACHE to its JSON file.`);
  }
  const resolvedFile = path.resolve(file);
  const cache = readCache(resolvedFile);
  if (!cache) throw new Error(`Rerank cache is missing. Run ${runnerCommand()}.`);
  const now = new Date().toISOString().slice(0, 10);
  // Match geminiConfig's parsing without importing network-capable Worker code.
  const rawBudget = Number(process.env.GEMINI_THINKING_BUDGET);
  const thinkingBudget = Number.isFinite(rawBudget) ? rawBudget : 0;
  const expected = { workerHash: sha256(readFileSync(WORKER)), now, thinkingBudget };
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    if (key === 'thinkingBudget' && cache.thinkingBudget === undefined) continue;
    if (cache[key] !== expected[key]) {
      throw new Error(`Rerank cache ${key} differs. Move the stale cache aside and run ${runnerCommand({ ...cache, now })}.`);
    }
  }
  if (!reportedCaches.has(resolvedFile)) {
    console.error(`gemini-rerank: cache ${file}, model ${cache.model}, ${cacheStats(cache).measured}/${cache.totalQueries} measured`);
    if (cache.mock) console.error('MOCK answers: these numbers say nothing about Gemini');
    reportedCaches.add(resolvedFile);
  }
  const lexical = lexicalRank(rows, criteria, strictTitleOnly, ctx);
  const { pool, body } = buildRerankRequest(lexical.ranked, lexical.expanded, ctx);
  const key = queryHash(criteria, strictTitleOnly);
  const entry = Object.values(cache.entries).find((item) => item.queryHash === key);
  const attempt = latestAttempt(entry);
  if (!isComplete(attempt)) {
    // No query text, ids, or recommendations in errors, including on blind sets.
    throw new Error(`Rerank cache lacks a completed query. Run ${runnerCommand(cache)} to finish it.`);
  }
  if (attempt.bodyHash !== sha256(JSON.stringify(body))) {
    throw new Error(`Rerank cache body hash differs (data or ranker changed). Move the stale cache aside and run ${runnerCommand(cache)}.`);
  }
  return { expanded: lexical.expanded, roleQuery: lexical.roleQuery, ranked: recommendedRows(pool, attempt.recommendations) };
}
