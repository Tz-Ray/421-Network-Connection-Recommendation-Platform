import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { personKeyForUrl } from '../src/identity.ts';
import { SELECTORS, safeQuery, safeAll, textIn } from '../src/selectors.ts';

// A small DOM/Chrome boundary double exercises the shipped bundle's control flow.
// It is NOT a browser or a latency measurement; the Playwright check stays separate.
const closedRoots = new WeakMap<ElementDouble, ElementDouble>();
class ElementDouble {
  tagName: string;
  attrs = new Map<string, string>();
  children: ElementDouble[] = [];
  parentElement: ElementDouble | null = null;
  ownText = '';
  reads = 0;
  title = '';
  root = false;
  listeners = new Map<string, Function[]>();
  queries = 0;
  connections = 0;
  get shadowRoot() { return null; }
  attachShadow(options: { mode: string }) { assert.equal(options.mode, 'closed'); const shadow = new ElementDouble('shadow'); closedRoots.set(this, shadow); return shadow; }
  addEventListener(name: string, callback: Function) { this.listeners.set(name, [...(this.listeners.get(name) || []), callback]); }
  dispatchEvent(event: { type: string }) { for (const callback of this.listeners.get(event.type) || []) callback(event); }
  get childNodes(): any[] { return [...(this.ownText ? [{ nodeType: 3, textContent: this.ownText }] : []), ...this.children]; }
  dataset: Record<string, string>;
  constructor(tag: string, attrs: Record<string, string> = {}, text = '') {
    this.tagName = tag; this.ownText = text;
    for (const [key, value] of Object.entries(attrs)) this.attrs.set(key, value);
    this.dataset = new Proxy({}, { get: (_, key: string) => this.getAttribute(`data-${key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`), set: (_, key: string, value) => { this.setAttribute(`data-${key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`, String(value)); return true; } });
  }
  get textContent(): string { this.reads++; return this.ownText + this.children.map(node => node.textContent).join(''); }
  set textContent(value: string) { this.ownText = value; this.children = []; }
  get isConnected(): boolean { this.connections++; return this.root || !!this.parentElement?.isConnected; }
  append(...nodes: ElementDouble[]) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  matches(selectors: string): boolean {
    return selectors.split(',').some(raw => {
      const selector = raw.trim();
      const tag = selector.match(/^[a-z][a-z-]*/i)?.[0];
      if (tag && this.tagName !== tag) return false;
      for (const match of selector.replace(/\[[^\]]+\]/g, '').matchAll(/\.([\w-]+)/g)) if (!(this.attrs.get('class') || '').split(' ').includes(match[1])) return false;
      for (const match of selector.matchAll(/\[([\w-]+)(?:(\*?=)"([^"]*)")?\]/g)) {
        const value = this.getAttribute(match[1]);
        if (value === null || (match[2] === '=' && value !== match[3]) || (match[2] === '*=' && !value.includes(match[3]))) return false;
      }
      return !!selector;
    });
  }
  closest(selector: string): ElementDouble | null { return this.matches(selector) ? this : this.parentElement?.closest(selector) || null; }
  querySelectorAll(selector: string): ElementDouble[] { this.queries++; return this.children.flatMap(node => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]); }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] || null; }
  insertAdjacentElement(position: string, node: ElementDouble) {
    assert.equal(position, 'afterend');
    const parent = this.parentElement!; node.parentElement = parent; parent.children.splice(parent.children.indexOf(this) + 1, 0, node);
  }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this); this.parentElement = null; }
}
for (const build of ['dist', 'dist-demo']) {
const bundle = readFileSync(new URL(`../${build}/content.js`, import.meta.url), 'utf8');
const suiteTest: typeof test = ((name: string, action: any) => test(`${build}: ${name}`, action)) as typeof test;
const fixture = JSON.parse(readFileSync(new URL('../fixtures/expected.json', import.meta.url), 'utf8'));
const url = 'https://www.linkedin.com/in/ada-fixture';
const key = (await personKeyForUrl(url))!;
const delay = (ms = 35) => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition: () => boolean) { for (let i = 0; i < 200; i++) { if (condition()) return; await delay(5); } assert.fail('Content-script condition timed out'); }
function makePost(item: any = { url, title: 'Data Engineer', text: 'We are hiring.' }) {
  const post = new ElementDouble('article', item.variant ? { class: 'feed-shared-update-v2' } : { 'data-signal-post': '' });
  const header = new ElementDouble('header', item.variant ? { class: 'update-components-actor' } : { 'data-signal-header': '' });
  const anchor = new ElementDouble('a', item.variant ? { class: 'update-components-actor__meta-link', href: item.url } : { 'data-signal-author': '', href: item.url }, item.name || 'Displayed untrusted name');
  header.append(anchor);
  if (!item.storedTitle) header.append(new ElementDouble('div', item.variant ? { class: 'update-components-actor__description' } : { 'data-signal-headline': '' }, item.title));
  if (item.frame) header.append(new ElementDouble('div', { 'aria-label': '#OpenToWork frame' }));
  const body = new ElementDouble('p', item.variant ? { class: 'update-components-text' } : { 'data-signal-text': '' }, item.text);
  post.append(header, body); return { post, anchor, body };
}
async function environment(posts: ReturnType<typeof makePost>[], people = { [key]: { firstName: 'Ada', lastName: 'Fixture', title: 'Data Engineer', company: 'Example' } }, setup: { startupChanges?: any; send?: (message: any) => any; crypto?: any } = {}) {
  const html = new ElementDouble('html'); html.root = true; html.append(...posts.map(item => item.post));
  const listeners: Function[] = []; const calls: any[] = []; const intersections: any[] = []; const mutations: any[] = [];
  const observed = new Set<ElementDouble>();
  const network = { revision: 'r1', people };
  const document = { documentElement: html, createElement: (tag: string) => new ElementDouble(tag), querySelectorAll: (selector: string) => html.querySelectorAll(selector), querySelector: (selector: string) => html.querySelector(selector) };
  class IO {
    callback: Function;
    constructor(callback: Function) { this.callback = callback; intersections.push(this); }
    observe(node: ElementDouble) { observed.add(node); }
    unobserve(node: ElementDouble) { observed.delete(node); }
    disconnect() { observed.clear(); }
  }
  let disconnected = false;
  class MO { constructor(callback: Function) { mutations.push(callback); } observe() {} disconnect() { disconnected = true; } }
  const chrome = { storage: { local: { get: async () => { if (setup.startupChanges) listeners.forEach(listener => listener(setup.startupChanges, 'local')); return { network, targetRoles: ['data engineer', 'product manager'] }; } }, onChanged: { addListener: (listener: Function) => listeners.push(listener), removeListener: (listener: Function) => listeners.splice(listeners.indexOf(listener), 1) } }, runtime: { id: 'extension-id', sendMessage: (message: any) => { calls.push(message); return setup.send ? setup.send(message) : Promise.resolve({ ok: true }); } } };
  runInNewContext(bundle, { Element: ElementDouble, document, chrome, IntersectionObserver: IO, MutationObserver: MO, crypto: setup.crypto || crypto, TextEncoder, TextDecoder, URL, performance, setTimeout, clearTimeout, console,
    fetch: () => assert.fail('No fetch allowed'), XMLHttpRequest: () => assert.fail('No XHR allowed'), WebSocket: () => assert.fail('No WebSocket allowed') });
  await until(() => observed.size === posts.filter(item => !item.post.parentElement?.closest(SELECTORS.containers)).length);
  const enter = (node: ElementDouble, isIntersecting = true) => intersections[0].callback([{ target: node, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0, time: performance.now() }]);
  const change = (changes: any) => listeners.forEach(listener => listener(changes, 'local'));
  const mutate = (target: ElementDouble, addedNodes: ElementDouble[] = [], type = 'childList', removedNodes: ElementDouble[] = []) => mutations.forEach(callback => callback([{ target, addedNodes, removedNodes, type }]));
  return { html, calls, observed, enter, change, mutate, network, chrome, disconnected: () => disconnected };
}
const badge = (post: ElementDouble) => post.querySelector(SELECTORS.badge);
const label = (post: ElementDouble) => { const host = badge(post); return host ? closedRoots.get(host)?.children.at(-1)?.textContent : undefined; };
suiteTest('shipped content bundle gives exact badges on all fixtures; strangers’ bodies are never read', async () => {
  const posts = fixture.posts.map(makePost);
  const people = Object.fromEntries(fixture.posts.filter((item: any) => item.connection).map((item: any) => [item.personKey, { firstName: 'Imported', lastName: 'Name', title: item.importedTitle, company: item.company }]));
  const env = await environment(posts, people);
  for (const { post, body } of posts) { assert.equal(body.reads, 0); assert.equal(badge(post), null); env.enter(post); }
  await until(() => posts.filter(({ post }: any) => badge(post)).length === fixture.posts.filter((item: any) => item.connection).length);
  for (const [index, { post, body }] of posts.entries()) {
    assert.equal(label(post) || null, fixture.posts[index].badge, fixture.posts[index].id);
    if (!fixture.posts[index].connection) assert.equal(body.reads, 0, 'non-connection post text was inspected');
  }
  await delay();
  for (const call of env.calls) for (const item of call.entries) assert.deepEqual(Object.keys(item).sort(), ['personKey', 'signal']);
});
suiteTest('offscreen posts are observed without reading their text or adding a badge', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post, false); await delay();
  assert.equal(item.body.reads, 0); assert.equal(badge(item.post), null); assert.equal(env.calls.length, 0);
});
suiteTest('lazily added containers attach and process only after entering', async () => {
  const first = makePost(); const env = await environment([first]); const lazy = makePost();
  env.html.append(lazy.post); env.mutate(env.html, [lazy.post]); assert.ok(env.observed.has(lazy.post)); assert.equal(lazy.body.reads, 0);
  env.enter(lazy.post); await until(() => !!badge(lazy.post));
  assert.equal(label(lazy.post), 'In your network · Hiring · Matches: data engineer');
});
suiteTest('changed author invalidates the old badge without reading a stranger’s body', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post));
  const reads = item.body.reads; item.anchor.setAttribute('href', 'https://www.linkedin.com/in/unknown'); env.mutate(item.anchor, [], 'attributes'); await delay();
  assert.equal(badge(item.post), null); assert.equal(item.body.reads, reads);
});
suiteTest('headline and text mutation refreshes the badge', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post));
  item.body.textContent = 'An ordinary update.'; env.mutate(item.body); await until(() => label(item.post) === 'In your network · Matches: data engineer');
});
suiteTest('storage changes update badges and clear removes them immediately', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post));
  env.change({ targetRoles: { newValue: [] } }); await until(() => label(item.post) === 'In your network · Hiring');
  env.change({ network: { newValue: undefined } }); assert.equal(badge(item.post), null);
  const before = env.calls.length; env.enter(item.post); await delay(); assert.equal(env.calls.length, before);
});
suiteTest('an in-flight identity lookup cannot restore a badge after clear', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); env.change({ network: { newValue: undefined } }); await delay();
  assert.equal(badge(item.post), null); assert.equal(item.body.reads, 0);
});
suiteTest('own badge mutations do not cause an observer feedback loop', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post));
  const reads = item.body.reads; env.mutate(badge(item.post)!); env.mutate(item.anchor.parentElement!, [badge(item.post)!]); await delay(); assert.equal(item.body.reads, reads);
});
suiteTest('disconnected posts are unobserved and a missing author fails quietly', async () => {
  const item = makePost(); item.anchor.remove(); const env = await environment([item]); env.enter(item.post); await delay();
  assert.equal(badge(item.post), null); assert.equal(item.body.reads, 0); item.post.remove(); env.mutate(env.html, [], 'childList', [item.post]); assert.equal(env.observed.size, 0);
});
suiteTest('invalid host selectors fail quietly', () => {
  const root = { querySelector() { throw new Error('bad selector'); }, querySelectorAll() { throw new Error('bad selector'); } } as unknown as ParentNode;
  assert.equal(safeQuery(root, '['), null); assert.deepEqual(safeAll(root, '['), []);
});
suiteTest('a body mention is never mistaken for the author when the header is unknown', async () => {
  const item = makePost(); item.anchor.remove(); item.post.children[0].attrs.clear();
  item.body.append(new ElementDouble('a', { href: url }, 'Mentioned connection'));
  const env = await environment([item]); env.enter(item.post); await delay();
  assert.equal(badge(item.post), null); assert.equal(item.body.reads, 0);
});
suiteTest('an unrecognized outer header never borrows an embedded author', async () => {
  const item = makePost(); const outer = new ElementDouble('article', { class: 'occludable-update' });
  outer.append(new ElementDouble('p', { 'data-signal-text': '' }, 'We are hiring.'), item.post);
  const env = await environment([{ ...item, post: outer }]); env.enter(outer); await delay();
  assert.equal(badge(outer), null); assert.equal(item.body.reads, 0); assert.equal(env.calls.length, 0);
});
suiteTest('the extension’s own accessible badge is never treated as a frame marker', () => {
  const item = makePost();
  item.anchor.insertAdjacentElement('afterend', new ElementDouble('span', { 'data-network-signals-badge': '', 'aria-label': 'In your network · Open to work' }));
  assert.equal(textIn(item.post as unknown as Element, item.anchor.parentElement as unknown as Element)?.openFrame, false);
});
suiteTest('profile headers use the same identity gate and exact expected badges', async () => {
  const posts = fixture.profiles.map((item: any) => { const result = makePost(item); result.post.attrs.delete('data-signal-post'); result.post.attrs.set('data-signal-profile', ''); return result; });
  const item = fixture.profiles[0];
  const env = await environment(posts, { [item.personKey]: { firstName: 'Imported', lastName: 'Name', title: item.importedTitle, company: item.company } });
  for (const { post } of posts) env.enter(post);
  await until(() => !!badge(posts[0].post)); await delay();
  assert.equal(label(posts[0].post), item.badge); assert.equal(badge(posts[1].post), null); assert.equal(posts[1].body.reads, 0);
});

suiteTest('reshare without commentary never borrows embedded body or headline', async () => {
  const outer = makePost({ url, storedTitle: true, text: '' }); outer.body.remove();
  const embedded = makePost({ url: 'https://www.linkedin.com/in/stranger', title: 'Product Manager', text: '#OpenToWork. We are hiring.' });
  outer.post.append(embedded.post);
  const env = await environment([outer]); env.enter(outer.post); await until(() => !!badge(outer.post)); await delay();
  assert.equal(label(outer.post), 'In your network · Matches: data engineer');
  assert.equal(embedded.body.reads, 0);
  assert.deepEqual(env.calls.flatMap(call => call.entries.map((entry: any) => entry.signal)), ['role_match']);
});
suiteTest('embedded content inside an outer text wrapper cannot supply evidence', async () => {
  const outer = makePost({ url, title: 'Data Engineer', text: 'An ordinary update.' });
  const embedded = makePost({ url, title: 'Product Manager', text: '#OpenToWork. We are hiring.' });
  outer.body.append(embedded.post);
  const env = await environment([outer]); env.enter(outer.post); await until(() => !!badge(outer.post));
  assert.equal(label(outer.post), 'In your network · Matches: data engineer'); assert.equal(embedded.body.reads, 0);
});
suiteTest('article previews are excluded even without a post marker', async () => {
  const outer = makePost({ url, title: 'Data Engineer', text: '' }); outer.body.remove();
  const embedded = makePost(); embedded.post.attrs.clear(); embedded.post.setAttribute('class', 'update-components-article'); outer.post.append(embedded.post);
  const env = await environment([outer]); env.enter(outer.post); await until(() => !!badge(outer.post));
  assert.equal(label(outer.post), 'In your network · Matches: data engineer'); assert.equal(embedded.body.reads, 0);
});
suiteTest('ambiguous outer authors or bodies fail quietly', async () => {
  for (const ambiguity of ['author', 'body', 'header']) {
    const item = makePost();
    if (ambiguity === 'author') item.anchor.parentElement!.append(new ElementDouble('a', { 'data-signal-author': '', href: 'https://www.linkedin.com/in/another' }));
    if (ambiguity === 'body') item.post.append(new ElementDouble('p', { 'data-signal-text': '' }, 'Open to work'));
    if (ambiguity === 'header') item.post.append(new ElementDouble('header', { 'data-signal-header': '' }));
    const env = await environment([item]); env.enter(item.post); await delay();
    assert.equal(badge(item.post), null, ambiguity); assert.equal(env.calls.length, 0);
  }
});
suiteTest('startup network changes preserve initial roles', async () => {
  const item = makePost();
  const people = { [key]: { firstName: 'Ada', lastName: 'Fixture', title: 'Data Engineer', company: 'Example' } };
  const env = await environment([item], people, { startupChanges: { network: { newValue: { revision: 'r2', people } } } });
  env.enter(item.post); await until(() => !!badge(item.post)); await delay();
  assert.equal(label(item.post), 'In your network · Hiring · Matches: data engineer'); assert.equal(env.calls[0].revision, 'r2');
});
suiteTest('startup role changes preserve the initial network', async () => {
  const item = makePost();
  const env = await environment([item], undefined, { startupChanges: { targetRoles: { newValue: ['designer'] } } });
  env.enter(item.post); await until(() => !!badge(item.post));
  assert.equal(label(item.post), 'In your network · Hiring');
});
suiteTest('startup clear cannot resurrect the initial network', async () => {
  const item = makePost(); const env = await environment([item], undefined, { startupChanges: { network: { newValue: undefined }, targetRoles: { newValue: undefined } } });
  env.enter(item.post); await delay(); assert.equal(badge(item.post), null); assert.equal(item.body.reads, 0);
});
suiteTest('class removal and disconnected subtree cleanup remove badges and observations', async () => {
  const item = makePost({ url, title: 'Data Engineer', text: 'We are hiring.', variant: 'fallback' });
  const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post));
  item.post.setAttribute('class', 'recycled'); env.mutate(item.post, [], 'attributes'); await delay();
  assert.equal(badge(item.post), null); assert.equal(env.observed.has(item.post), false);
  item.post.setAttribute('class', 'feed-shared-update-v2'); env.mutate(item.post, [], 'attributes'); assert.ok(env.observed.has(item.post));
  env.enter(item.post); await until(() => !!badge(item.post));
  item.post.remove(); env.mutate(env.html, [], 'childList', [item.post]);
  assert.equal(badge(item.post), null); assert.equal(env.observed.size, 0);
});
suiteTest('unrelated changes preserve the same badge and record each daily signal once per tab', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post)); await delay();
  const host = badge(item.post); const calls = env.calls.length;
  const comment = new ElementDouble('input'); item.post.append(comment);
  const reads = item.body.reads;
  env.mutate(comment); await delay(); assert.equal(item.body.reads, reads, 'comment typing must not inspect post evidence');
  for (let i = 0; i < 15; i++) { env.mutate(comment); env.mutate(item.anchor.parentElement!, [], 'attributes'); }
  await delay(); assert.equal(badge(item.post), host); assert.equal(env.calls.length, calls);
  item.body.textContent = 'We are currently hiring!'; env.mutate(item.body); await delay();
  assert.equal(badge(item.post), host); assert.equal(env.calls.length, calls);
  env.change({ targetRoles: { newValue: ['data engineer'] } }); await delay(); assert.equal(env.calls.length, calls);
});
suiteTest('one widget mutation and own-only callbacks never scan the accumulated tracked set', async () => {
  const posts = Array.from({ length: 1000 }, () => makePost()); const env = await environment(posts);
  env.enter(posts[0].post); await until(() => !!badge(posts[0].post));
  const counts = () => posts.slice(1).reduce((sum, item) => sum + item.post.connections + item.post.queries, 0);
  const before = counts(); const widget = new ElementDouble('div'); env.html.append(widget);
  env.mutate(widget, [], 'attributes'); env.mutate(badge(posts[0].post)!); env.mutate(posts[0].anchor.parentElement!, [badge(posts[0].post)!]);
  await delay(); assert.equal(counts(), before);
});
suiteTest('private badge details stay in a closed shadow; only demo has a read hook', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post));
  const host = badge(item.post)!;
  assert.equal(host.shadowRoot, null); assert.equal(host.textContent, ''); assert.equal(host.title, ''); assert.equal(host.getAttribute('aria-label'), null);
  assert.equal(host.children.length, 0); assert.equal(host.getAttribute('data-test-badge-text'), null);
  host.dispatchEvent({ type: 'network-signals-test-read' });
  assert.equal(host.getAttribute('data-test-badge-text'), build === 'dist-demo' ? label(item.post) : null);
});
for (const failure of ['missing-id', 'sync', 'async']) suiteTest(`orphaned context stops quietly: ${failure}`, async () => {
  const item = makePost(); const env = await environment([item], undefined, { send: () => {
    if (failure === 'sync') throw new Error('Extension context invalidated');
    if (failure === 'async') return Promise.reject(new Error('Extension context invalidated'));
    return Promise.resolve({ ok: true });
  } });
  env.enter(item.post); await until(() => !!badge(item.post));
  if (failure === 'missing-id') { env.chrome.runtime.id = ''; env.mutate(item.body); }
  await delay(); assert.equal(badge(item.post), null); assert.equal(env.observed.size, 0); assert.equal(env.disconnected(), true);
  const before = item.body.reads; env.mutate(item.body); env.enter(item.post); await delay(); assert.equal(item.body.reads, before);
});
suiteTest('recycling to another connection changes the exact badge after asynchronous work settles', async () => {
  const secondUrl = 'https://www.linkedin.com/in/second-fixture'; const secondKey = (await personKeyForUrl(secondUrl))!;
  const people = { [key]: { firstName: 'Ada', lastName: 'Fixture', title: 'Data Engineer', company: 'Example' },
    [secondKey]: { firstName: 'Second', lastName: 'Fixture', title: 'Product Manager', company: 'Other' } };
  const item = makePost({ url, storedTitle: true, text: 'We are hiring.' }); const env = await environment([item], people);
  env.enter(item.post); await until(() => !!badge(item.post));
  item.anchor.setAttribute('href', secondUrl); item.body.textContent = 'Looking for my next role.'; env.mutate(item.anchor, [], 'attributes');
  await delay(80); assert.equal(label(item.post), 'In your network · Open to work · Matches: product manager');
});
suiteTest('delayed hashing cannot restore an old identity after recycling', async () => {
  let release: (() => void) | undefined;
  let calls = 0;
  const digest = (algorithm: string, bytes: Uint8Array) => {
    if (++calls === 1) return new Promise<ArrayBuffer>(resolve => { release = () => { void crypto.subtle.digest(algorithm, bytes).then(resolve); }; });
    return crypto.subtle.digest(algorithm, bytes);
  };
  const item = makePost(); const env = await environment([item], undefined, { crypto: { subtle: { digest } } });
  env.enter(item.post); await until(() => !!release);
  item.anchor.setAttribute('href', 'https://www.linkedin.com/in/stranger'); env.mutate(item.anchor, [], 'attributes');
  await delay(); release!(); await delay();
  assert.equal(badge(item.post), null); assert.equal(item.body.reads, 0); assert.equal(env.calls.length, 0);
});
suiteTest('a new embedded boundary around a tracked post removes its badge', async () => {
  const item = makePost(); const env = await environment([item]); env.enter(item.post); await until(() => !!badge(item.post));
  const wrapper = new ElementDouble('div'); item.post.remove(); wrapper.append(item.post); env.html.append(wrapper);
  wrapper.setAttribute('data-signal-embedded', ''); env.mutate(wrapper, [], 'attributes'); await delay();
  assert.equal(badge(item.post), null); assert.equal(env.observed.size, 0);
});

}
