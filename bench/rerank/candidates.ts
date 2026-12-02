import {
  COMPANY_KEYS, CONNECTED_ON_KEYS, EMAIL_KEYS, FIRST_NAME_KEYS, FULL_NAME_KEYS,
  LAST_NAME_KEYS, POSITION_KEYS, URL_KEYS, getField,
} from '../../lib/connectionFields.ts';
import type { NetworkContext } from '../../lib/connectionFields.ts';
import { buildAiContext } from '../../lib/relationship.ts';
import type { RankedRow } from '../../lib/search.ts';

export type Recommendation = { id: string; reason?: string };

// Mirror RecommenderScreen.aiRerank: the lexical top 50, c0-based ids, exactly
// these fields, and only the privacy-filtered relationship facts / owner context.
// An empty pool is handled locally by the runner, just as it is in the screen.
export function buildRerankRequest(ranked: RankedRow[], expanded: string, ctx: NetworkContext | null) {
  const pool = ranked.slice(0, 50);
  const candidates = pool.map((p, i) => {
    const row = p.row;
    const name = getField(row, FULL_NAME_KEYS) ||
      `${getField(row, FIRST_NAME_KEYS)} ${getField(row, LAST_NAME_KEYS)}`.trim() || '(no name)';
    return {
      id: `c${i}`,
      name,
      position: getField(row, POSITION_KEYS) || '',
      company: getField(row, COMPANY_KEYS) || '',
      email: getField(row, EMAIL_KEYS) || '',
      url: getField(row, URL_KEYS) || '',
      connectedOn: getField(row, CONNECTED_ON_KEYS) || '',
      ...(p.aiSummary ? { relationship: p.aiSummary } : {}),
    };
  });
  const context = buildAiContext(ctx);
  return { pool, body: { criteria: expanded, candidates, ...(context ? { context } : {}) } };
}

export type RerankBody = ReturnType<typeof buildRerankRequest>['body'];

// The screen maps ids back to the pool, drops unknowns / duplicates, then caps
// the displayed list at 10. There are no votes here; preserve the lexical rows
// themselves (including all BenchRankedRow fields) for eval.ts's validation.
export function recommendedRows(pool: RankedRow[], recommendations: Recommendation[]): RankedRow[] {
  const byId = new Map(pool.map((row, i) => [`c${i}`, row]));
  const picked = new Set<string>();
  const ranked: RankedRow[] = [];
  for (const rec of recommendations) {
    const row = byId.get(rec?.id);
    if (!row || picked.has(rec.id)) continue;
    picked.add(rec.id);
    ranked.push(row);
    if (ranked.length === 10) break;
  }
  return ranked;
}
