import type { Network } from './model.ts';

export const FILE_LIMIT = 50 * 1024 * 1024;
export const CSV_LIMIT = 16 * 1024 * 1024;
export const ENTRY_LIMIT = 64 * 1024 * 1024;
export const EXPANDED_LIMIT = 128 * 1024 * 1024;
export const CONNECTION_LIMIT = 30000;
// Leave 512 KiB of Chrome's 10 MiB storage quota for signals, roles and metadata.
export const NETWORK_LIMIT = 9.5 * 1024 * 1024;
export const DISPLAY_BYTES = { firstName: 32, lastName: 32, title: 96, company: 48 } as const;
const encoder = new TextEncoder();
export const jsonBytes = (value: unknown): number => encoder.encode(JSON.stringify(value)).byteLength;

/** Bound serialized UTF-8, including escaping, without splitting a code point. */
export function displayField(value: string, limit: number): string {
  let result = ''; let size = 0;
  for (const character of value.trim()) {
    const length = jsonBytes(character) - 2;
    if (size + length > limit) break;
    result += character; size += length;
  }
  return result;
}

/** Only the options page can send this schema; still enforce the storage budget. */
export function validateNetwork(value: Network): Network {
  if (!value || typeof value !== 'object' || !value.people || Array.isArray(value.people) ||
      typeof value.revision !== 'string' || value.revision.length > 80 || !value.meta ||
      Object.keys(value).sort().join(',') !== 'meta,people,revision') throw new Error('Invalid prepared network. Import the export again.');
  const people = Object.entries(value.people);
  if (!people.length || people.length > CONNECTION_LIMIT) throw new Error('An import supports up to 30,000 connections.');
  for (const [key, person] of people) {
    if (!/^[a-f0-9]{64}$/.test(key) || !person || Object.keys(person).sort().join(',') !== 'company,firstName,lastName,title' ||
        Object.entries(DISPLAY_BYTES).some(([field, max]) => typeof person[field as keyof typeof person] !== 'string' || jsonBytes(person[field as keyof typeof person]) - 2 > max)) {
      throw new Error('Invalid prepared connection fields. Import the export again.');
    }
  }
  const meta = value.meta;
  if (Object.keys(meta).sort().join(',') !== 'duplicates,durationMs,imported,importedAt,rows,skipped' || meta.imported !== people.length ||
      ![meta.imported, meta.skipped, meta.duplicates, meta.rows].every(n => Number.isSafeInteger(n) && n >= 0) ||
      meta.rows !== meta.imported + meta.skipped + meta.duplicates || !Number.isFinite(meta.durationMs) || meta.durationMs < 0 ||
      typeof meta.importedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(meta.importedAt)) throw new Error('Invalid import summary. Import the export again.');
  if (jsonBytes(value) > NETWORK_LIMIT) throw new Error('This import exceeds the 9.5 MiB local network limit. Your previous import has been kept.');
  return value;
}
