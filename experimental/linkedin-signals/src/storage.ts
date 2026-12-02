import { mergeSignals, SIGNALS, targetRolesFrom } from './model.ts';
import type { Network, State, Signal } from './model.ts';
import { validateNetwork } from './limits.ts';

export type StoragePort = { get(keys?: string | string[] | null): Promise<Record<string, any>>; set(items: Record<string, unknown>): Promise<void>; clear(): Promise<void> };

/** One worker owns writes across tabs. A failed operation cannot poison the queue. */
export function createStore(port: StoragePort) {
  let queue: Promise<unknown> = Promise.resolve();
  let cache: State | undefined;
  async function state(): Promise<State> {
    return cache ||= await port.get(['network', 'signals']) as State;
  }
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.then(work);
    queue = next.catch(() => undefined);
    return next;
  }
  return {
    import(source: Network | (() => Promise<Network>)) {
      return enqueue(async () => {
        const network = validateNetwork(typeof source === 'function' ? await source() : source);
        await port.set({ network, signals: [] });
        cache = { network, signals: [] };
        return network.meta;
      });
    },
    roles(raw: string) {
      return enqueue(async () => { const roles = targetRolesFrom(raw); await port.set({ targetRoles: roles }); return roles; });
    },
    record(revision: string, entries: { personKey: string; signal: Signal }[]) {
      return enqueue(async () => {
        const current = await state();
        if (!current.network || current.network.revision !== revision) return 0;
        const safe = entries.slice(0, 100).filter(e => e && typeof e.personKey === 'string' && /^[a-f0-9]{64}$/.test(e.personKey) && SIGNALS.includes(e.signal));
        const signals = mergeSignals(current.signals || [], safe, current.network);
        const previous = current.signals || [];
        if (signals.length !== previous.length || signals.some((row, i) => Object.keys(row).some(field => row[field as keyof typeof row] !== previous[i]?.[field as keyof typeof row]))) {
          await port.set({ signals });
          cache = { network: current.network, signals };
        }
        return signals.length;
      });
    },
    clear() { return enqueue(async () => { await port.clear(); cache = {}; return true; }); },
    settled() { return queue; },
  };
}
