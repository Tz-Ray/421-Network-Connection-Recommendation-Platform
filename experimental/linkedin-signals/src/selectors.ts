import { normalizeProfileUrl } from './identity.ts';

/** All host-page knowledge lives here. Unknown or ambiguous boundaries fail closed. */
const containers = '[data-signal-post], [data-signal-profile], .feed-shared-update-v2, .occludable-update, .pv-top-card, .artdeco-card[data-profile-header]';
export const SELECTORS = {
  containers,
  boundaries: `${containers}, [data-signal-embedded], .update-components-mini-update-v2, .feed-shared-mini-update-v2, .update-components-article`,
  profile: '[data-signal-profile], .pv-top-card, [data-profile-header]',
  header: '[data-signal-header], .update-components-actor, .feed-shared-actor, .pv-top-card__intro',
  authors: ['a[data-signal-author]', 'a.update-components-actor__meta-link', 'a.feed-shared-actor__meta-link', 'a[data-profile-link]', 'a[href*="/in/"]'],
  headlines: ['[data-signal-headline]', '.update-components-actor__description', '.feed-shared-actor__description', '.text-body-medium'],
  texts: ['[data-signal-text]', '.update-components-text', '.feed-shared-update-v2__description', '.feed-shared-text', '.pv-about-section'],
  frame: 'img[alt], [aria-label]',
  badge: '[data-network-signals-badge]',
  attributes: ['href', 'class', 'alt', 'aria-label', 'data-signal-post', 'data-signal-profile', 'data-signal-embedded', 'data-signal-header', 'data-signal-author', 'data-signal-headline', 'data-signal-text', 'data-profile-header', 'data-profile-link'],
};
export const safeQuery = (root: ParentNode, selector: string): Element | null => {
  try { return root.querySelector(selector); } catch { return null; }
};
export const safeAll = (root: ParentNode, selector: string): Element[] => {
  try { return [...root.querySelectorAll(selector)]; } catch { return []; }
};
const belongs = (node: Element, container: Element) => node.closest(SELECTORS.boundaries) === container && !node.closest(SELECTORS.badge);
const own = (root: ParentNode, selector: string, container: Element) => safeAll(root, selector).filter(node => belongs(node, container));
export const qualifies = (container: Element): boolean => container.isConnected && container.matches(SELECTORS.containers) && !container.parentElement?.closest(SELECTORS.boundaries);

/** Comment typing and counters outside evidence nodes cannot change detection. */
export function affectsEvidence(record: MutationRecord, target: Element | null, container: Element): boolean {
  if (!target) return false;
  if (record.type === 'attributes' || target === container) return true;
  const selector = [SELECTORS.header, ...SELECTORS.authors, ...SELECTORS.headlines, ...SELECTORS.texts, SELECTORS.frame, SELECTORS.boundaries].join(',');
  // The outer container itself is a boundary, so check evidence ancestors separately.
  const evidence = [SELECTORS.header, ...SELECTORS.headlines, ...SELECTORS.texts].join(',');
  if (target.closest(evidence)) return true;
  return [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element && (node.matches(selector) || !!safeQuery(node, selector)));
}

export type Identity = { anchor: Element; header: Element; url: string };
export function identityIn(container: Element): Identity | null {
  const headers = own(container, SELECTORS.header, container);
  if (headers.length > 1) return null;
  const header = headers[0] || container;
  const authors = own(header, (headers.length ? SELECTORS.authors : SELECTORS.authors.slice(0, -1)).join(','), container);
  if (!authors.length) return null;
  const urls = authors.map(anchor => {
    const href = anchor.getAttribute('href') || '';
    return normalizeProfileUrl(href.startsWith('/in/') ? `https://www.linkedin.com${href}` : href);
  });
  if (!urls[0] || urls.some(url => url !== urls[0])) return null;
  return { anchor: authors[0], header, url: urls[0] };
}

/** Skip embedded posts even inside an outer text wrapper. Never cache this text. */
function ownText(node: Element, container: Element, limit: number): string {
  if (!safeQuery(node, SELECTORS.boundaries) && !safeQuery(node, SELECTORS.badge)) return (node.textContent || '').slice(0, limit);
  let text = '';
  for (const child of node.childNodes) {
    if (text.length >= limit) break;
    if (child instanceof Element) {
      if (belongs(child, container)) text += ownText(child, container, limit - text.length);
    } else if (child.nodeType === 3) text += (child.textContent || '').slice(0, limit - text.length);
  }
  return text;
}
function topMatches(root: ParentNode, selectors: string[], container: Element): Element[] {
  const selector = selectors.join(',');
  return own(root, selector, container).filter(node => !node.parentElement?.closest(selector) || node.parentElement.closest(selector) === container);
}

/** Call only after membership validation; evidence shares the identity's boundary. */
export function textIn(container: Element, header: Element): { text: string; title: string; openFrame: boolean; profile: boolean } | null {
  const titles = topMatches(header, SELECTORS.headlines, container);
  const bodies = topMatches(container, SELECTORS.texts, container);
  if (titles.length > 1 || bodies.length > 1) return null;
  const title = titles[0] ? ownText(titles[0], container, 400).trim() : '';
  const text = bodies[0] ? ownText(bodies[0], container, 30000) : '';
  const openFrame = own(header, SELECTORS.frame, container).some(node => /#?open\s*to\s*work\b/i.test(node.getAttribute('alt') || node.getAttribute('aria-label') || ''));
  return { text, title, openFrame, profile: container.matches(SELECTORS.profile) };
}
