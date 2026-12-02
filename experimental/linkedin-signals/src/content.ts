import { personKeyForUrl } from './identity.ts';
import { detectSignals, badgeText } from './detection.ts';
import { SELECTORS, safeAll, identityIn, textIn, qualifies, affectsEvidence } from './selectors.ts';
import type { Network, Signal } from './model.ts';

type Badge = { host: HTMLElement; label: HTMLElement; anchor: Element; url: string; signature: string };
async function start(): Promise<void> {
  if (typeof IntersectionObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
  let network: Network | undefined;
  let targetRoles: string[] = [];
  let epoch = 0;
  let stopped = false;
  const changedKeys = new Set<string>();
  const visible = new Set<Element>();
  const tracked = new Set<Element>();
  const badges = new Map<Element, Badge>();
  const jobs = new WeakMap<Element, number>();
  const entered = new WeakMap<Element, number>();
  const hashes = new Map<string, Promise<string | null>>();
  const pending = new Map<string, { personKey: string; signal: Signal }>();
  const sent = new Set<string>();
  let sentDay = '';
  let flushTimer: ReturnType<typeof setTimeout> | undefined;

  function removeBadge(container: Element): void {
    badges.get(container)?.host.remove();
    badges.delete(container);
  }
  function stop(): void {
    if (stopped) return;
    stopped = true; epoch++;
    observer.disconnect(); mutations.disconnect();
    try { chrome.storage.onChanged.removeListener(onStorage); } catch { /* invalidated context */ }
    if (flushTimer) clearTimeout(flushTimer);
    pending.clear(); sent.clear(); hashes.clear();
    for (const container of badges.keys()) removeBadge(container);
    visible.clear(); tracked.clear(); network = undefined;
  }
  function alive(): boolean {
    if (stopped) return false;
    try { if (chrome.runtime?.id) return true; } catch { /* invalidated context */ }
    stop(); return false;
  }
  function flush(): void {
    flushTimer = undefined;
    if (!alive()) return;
    const entries = [...pending.values()]; pending.clear();
    if (!entries.length || !network) return;
    for (let offset = 0; offset < entries.length; offset += 100) {
      try {
        // Both synchronous invalidation and rejected promises shut down quietly.
        void chrome.runtime.sendMessage({ type: 'record', revision: network.revision, entries: entries.slice(offset, offset + 100) }).catch(stop);
      } catch { stop(); return; }
    }
  }
  function drop(container: Element): void {
    jobs.set(container, (jobs.get(container) || 0) + 1);
    removeBadge(container); tracked.delete(container); visible.delete(container); observer.unobserve(container);
  }
  async function processContainer(container: Element): Promise<void> {
    if (!alive()) return;
    const job = (jobs.get(container) || 0) + 1; jobs.set(container, job);
    const version = epoch;
    const current = () => !stopped && version === epoch && jobs.get(container) === job && visible.has(container) && qualifies(container);
    try {
      if (!qualifies(container)) { drop(container); return; }
      if (!network || !visible.has(container)) { removeBadge(container); return; }
      const startTime = performance.now();
      const identity = identityIn(container);
      if (!identity) { removeBadge(container); return; }
      if (badges.get(container)?.url !== identity.url) removeBadge(container);
      let keyTask = hashes.get(identity.url);
      if (!keyTask) {
        keyTask = personKeyForUrl(identity.url);
        if (hashes.size >= 5000) hashes.clear();
        hashes.set(identity.url, keyTask);
      }
      const key = await keyTask;
      if (!alive() || !current()) return;
      const person = key ? network.people[key] : undefined;
      if (!person || !key) { removeBadge(container); return; }
      // No body/headline inspection occurs before membership validation.
      const evidence = textIn(container, identity.header);
      if (!evidence) { removeBadge(container); return; }
      const day = new Date().toISOString().slice(0, 10);
      if (sentDay !== day) { sentDay = day; sent.clear(); }
      // Retain a digest, never the post text. Unrelated mutations skip detection,
      // DOM writes and recording; the daily component permits tomorrow's signal.
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([epoch, key, evidence, day])));
      const signature = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      if (!alive() || !current()) return;
      let badge = badges.get(container);
      if (badge?.signature === signature && badge.anchor === identity.anchor && badge.host.isConnected) return;
      const detection = detectSignals(evidence.text, evidence.title, targetRoles, evidence.openFrame, person.title, evidence.profile);
      const label = badgeText(detection);
      if (badge && (!badge.host.isConnected || badge.anchor !== identity.anchor)) { removeBadge(container); badge = undefined; }
      if (!badge) {
        const host = document.createElement('span');
        host.setAttribute('data-network-signals-badge', '');
        const shadow = host.attachShadow({ mode: 'closed' });
        const style = document.createElement('style');
        style.textContent = ':host{display:inline-block;vertical-align:middle;margin:5px 0 4px 9px;max-width:100%}span{all:initial;display:inline-block;box-sizing:border-box;padding:4px 8px;border:1px solid #a7c4a8;border-radius:7px;background:#e7f2e2;color:#254d39;font:500 11px/1.5 system-ui,sans-serif;white-space:normal}';
        const inner = document.createElement('span'); inner.setAttribute('role', 'status');
        shadow.append(style, inner);
        badge = { host, label: inner, anchor: identity.anchor, url: identity.url, signature };
        badges.set(container, badge);
        if (__DEMO__) {
          // Synchronous DOM bridge for Playwright only; esbuild removes it from dist/.
          host.addEventListener('network-signals-test-read', () => { host.dataset.testBadgeText = inner.textContent || ''; });
        }
        identity.anchor.insertAdjacentElement('afterend', host);
      }
      badge.signature = signature;
      if (badge.label.textContent !== label) badge.label.textContent = label;
      badge.label.title = [person.title, person.company].filter(Boolean).join(' · ');
      if (__DEMO__) {
        badge.host.dataset.processingMs = String(performance.now() - startTime);
        badge.host.dataset.observedAt = String(entered.get(container) || startTime);
        badge.host.dataset.badgedAt = String(performance.now());
        badge.host.dataset.signals = detection.signals.join(',');
      }
      for (const signal of detection.signals) {
        const id = `${key}:${signal}`;
        if (!sent.has(id)) { sent.add(id); pending.set(id, { personKey: key, signal }); }
      }
      if (!flushTimer && pending.size) flushTimer = setTimeout(flush, 20);
    } catch { if (alive()) removeBadge(container); }
  }

  const observer = new IntersectionObserver(entries => {
    if (!alive()) return;
    for (const entry of entries) {
      if (!tracked.has(entry.target)) continue;
      if (entry.isIntersecting && entry.intersectionRatio > 0) {
        visible.add(entry.target); entered.set(entry.target, entry.time); void processContainer(entry.target);
      } else {
        visible.delete(entry.target); jobs.set(entry.target, (jobs.get(entry.target) || 0) + 1);
      }
    }
  }, { threshold: [0, 0.001], rootMargin: '0px' });

  function walk(root: Element, visit: (node: Element) => void): void {
    visit(root); for (const child of root.children) walk(child, visit);
  }
  function track(container: Element): void {
    if (tracked.has(container) || !qualifies(container)) return;
    // A newly recognized outer boundary supersedes any tracked descendants.
    for (const child of container.children) walk(child, node => { if (tracked.has(node)) drop(node); });
    tracked.add(container); observer.observe(container);
  }
  function discover(root: ParentNode): void {
    if (root instanceof Element && root.matches(SELECTORS.containers)) track(root);
    for (const container of safeAll(root, SELECTORS.containers)) track(container);
  }
  function trackedContainer(target: Element | null): Element | null {
    // Class removal must not make a previously tracked element invisible to cleanup.
    for (let node = target; node; node = node.parentElement) if (tracked.has(node)) return node;
    return null;
  }
  const mutations = new MutationObserver(records => {
    if (!alive()) return;
    const changed = new Set<Element>();
    const additions = new Set<Element>();
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.closest(SELECTORS.badge)) continue;
      const nodes = [...record.addedNodes, ...record.removedNodes];
      if (record.type === 'childList' && nodes.length && nodes.every(node => node instanceof Element && node.matches(SELECTORS.badge))) continue;
      const container = trackedContainer(target);
      if (container && affectsEvidence(record, target, container)) changed.add(container);
      for (const node of record.removedNodes) if (node instanceof Element) {
        walk(node, child => { if (tracked.has(child) && !qualifies(child)) drop(child); });
      }
      for (const node of record.addedNodes) if (node instanceof Element) additions.add(node);
      // Attribute changes never discover an entire subtree.
      if (record.type === 'attributes' && target?.matches(SELECTORS.containers)) track(target);
      else if (record.type === 'attributes' && target?.matches(SELECTORS.boundaries)) {
        walk(target, child => { if (tracked.has(child) && !qualifies(child)) drop(child); });
      }
    }
    if (!changed.size && !additions.size) return;
    for (const root of additions) discover(root);
    for (const container of changed) {
      if (!qualifies(container)) { drop(container); continue; }
      jobs.set(container, (jobs.get(container) || 0) + 1);
      if (visible.has(container)) void processContainer(container);
      else removeBadge(container);
    }
  });

  function onStorage(changes: Record<string, { newValue?: any }>, area: string): void {
    if (area !== 'local' || !alive()) return;
    if (changes.network) { changedKeys.add('network'); network = changes.network.newValue; sent.clear(); }
    if (changes.targetRoles) { changedKeys.add('targetRoles'); targetRoles = changes.targetRoles.newValue || []; }
    if (!changes.network && !changes.targetRoles) return;
    epoch++; pending.clear();
    for (const container of badges.keys()) if (!network || !visible.has(container)) removeBadge(container);
    for (const container of visible) void processContainer(container);
  }
  chrome.storage.onChanged.addListener(onStorage);
  const stored = await chrome.storage.local.get(['network', 'targetRoles']);
  if (!alive()) return;
  if (!changedKeys.has('network')) network = stored.network;
  if (!changedKeys.has('targetRoles')) targetRoles = stored.targetRoles || [];
  discover(document);
  mutations.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: SELECTORS.attributes });
}
void start().catch(() => undefined);
