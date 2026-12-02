export const SIGNALS = ['open_to_work', 'hiring', 'job_change', 'role_match'] as const;
export type Signal = typeof SIGNALS[number];
export const LABELS: Record<Signal, string> = {
  open_to_work: 'Open to work', hiring: 'Hiring', job_change: 'New role', role_match: 'Role match',
};
export const SIGNAL_LIMIT = 500;
// The map key is the personKey; never duplicate its 64 bytes in the value.
export type Person = { firstName: string; lastName: string; title: string; company: string };
export type ImportMeta = { imported: number; skipped: number; duplicates: number; rows: number; importedAt: string; durationMs: number };
export type Network = { people: Record<string, Person>; revision: string; meta: ImportMeta };
export type StoredSignal = { personKey: string; signal: Signal; date: string; name: string };
export type State = { network?: Network; targetRoles?: string[]; signals?: StoredSignal[] };
export const displayName = (p: Person): string => `${p.firstName} ${p.lastName}`.trim() || 'Unnamed connection';

export function targetRolesFrom(value: string): string[] {
  return [...new Set(value.split(',').map(role => role.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80)).filter(Boolean))].slice(0, 20);
}

/** Only the worker supplies the day and the name, never text scraped from a page. */
export function mergeSignals(previous: StoredSignal[], incoming: { personKey: string; signal: Signal }[], network: Network,
  day = new Date().toISOString().slice(0, 10)): StoredSignal[] {
  const unique = new Map<string, StoredSignal>();
  for (const entry of [...incoming.map(item => ({ ...item, date: day })), ...previous]) {
    const person = network.people[entry.personKey];
    if (!person || !SIGNALS.includes(entry.signal) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) continue;
    const key = `${entry.personKey}:${entry.signal}:${entry.date}`;
    if (!unique.has(key)) unique.set(key, { personKey: entry.personKey, signal: entry.signal, date: entry.date, name: displayName(person) });
  }
  return [...unique.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, SIGNAL_LIMIT);
}
