import {
  COMPANY_KEYS,
  FIRST_NAME_KEYS,
  FULL_NAME_KEYS,
  LAST_NAME_KEYS,
  POSITION_KEYS,
  getField,
  normalizeKey,
  toText,
} from './connectionFields.ts';

type Row = Record<string, unknown>;

/** First usable value across every accepted header, including after a blank alias. */
export function presentField(row: Row, keys: readonly string[]): string {
  const accepted = new Set(keys.map(normalizeKey));
  for (const [key, raw] of Object.entries(row)) {
    if (!accepted.has(normalizeKey(key))) continue;
    const value = toText(raw).trim();
    // Match the importer's placeholder-only cells, plus exports using dash sentinels.
    if (value && value !== '-' && value !== '--' && !/^\[[a-z0-9]+\](?:\s+\[[a-z0-9]+\])*$/i.test(value))
      return value;
  }
  return '';
}

export const hasMissingJobTitle = (row: Row): boolean => !presentField(row, POSITION_KEYS);

const nameOf = (row: Row): string =>
  getField(row, FULL_NAME_KEYS).trim() ||
  `${getField(row, FIRST_NAME_KEYS).trim()} ${getField(row, LAST_NAME_KEYS).trim()}`.trim();

/**
 * Search results retain the original imported row objects, even after semantic
 * ranking, AI reorder and votes. Exclude those exact rows from both shown groups,
 * without merging distinct connections who happen to share a name or profile URL.
 * Counts describe the remaining rows; neither the inputs nor ranking are changed.
 */
export function incompleteRows<T extends Row>(
  rows: readonly T[],
  shownRows: readonly Row[],
  opts: { irrelevantRows?: readonly Row[] } = {},
): { rows: T[]; missingTitle: number; missingTitleAndCompany: number } {
  const shown = new Set([...shownRows, ...(opts.irrelevantRows ?? [])]);
  const missing = rows.filter((row) => hasMissingJobTitle(row) && !shown.has(row));
  missing.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en'));
  return {
    rows: missing,
    missingTitle: missing.length,
    missingTitleAndCompany: missing.filter((row) => !presentField(row, COMPANY_KEYS)).length,
  };
}
