/* Generic markup written for this task. Never captured from LinkedIn. */
(() => {
  const data = window.fixtureData;
  window.fixtureMetrics = { entered: {}, badged: {}, processing: {}, errors: [] };
  window.addEventListener('error', event => window.fixtureMetrics.errors.push(event.message));
  const measure = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting && entry.intersectionRatio > 0 && window.fixtureMetrics.entered[entry.target.id] === undefined) {
      window.fixtureMetrics.entered[entry.target.id] = entry.time;
    }
  }, { threshold: [0, 0.001] });
  function recordBadges() {
    for (const badge of document.querySelectorAll('[data-network-signals-badge]')) {
      const post = badge.closest('[data-fixture-id]');
      if (post && window.fixtureMetrics.badged[post.id] === undefined) {
        window.fixtureMetrics.badged[post.id] = performance.now();
        window.fixtureMetrics.processing[post.id] = Number(badge.dataset.processingMs);
      }
    }
  }
  new MutationObserver(recordBadges).observe(document.documentElement, { childList: true, subtree: true });
  const node = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text) el.textContent = text; return el; };
  function card(item, profile = false) {
    const el = node(profile ? 'section' : 'article', profile ? 'profile-card' : 'post');
    el.id = item.id;
    el.dataset.fixtureId = item.id;
    if (item.variant === 'fallback') el.classList.add('feed-shared-update-v2');
    else el.setAttribute(profile ? 'data-signal-profile' : 'data-signal-post', '');
    if (profile) el.append(node('div', 'cover'));
    const header = node('header', item.variant === 'fallback' ? 'post-header update-components-actor' : 'post-header');
    if (!item.variant) header.dataset.signalHeader = '';
    const initials = item.name.split(' ').map(part => part[0]).slice(0, 2).join('');
    const avatar = node('div', `avatar${item.frame ? ' open-frame' : ''}`, initials);
    if (item.frame) avatar.setAttribute('aria-label', '#OpenToWork frame');
    const who = node('div', 'author');
    const anchor = node('a', item.variant === 'fallback' ? 'update-components-actor__meta-link' : '', item.name);
    if (!item.variant) anchor.dataset.signalAuthor = '';
    anchor.href = item.url;
    who.append(anchor);
    if (!item.storedTitle) {
      const title = node('div', item.variant === 'fallback' ? 'headline update-components-actor__description' : 'headline', item.title);
      if (!item.variant) title.dataset.signalHeadline = '';
      who.append(title);
    }
    who.append(node('div', 'company', `${item.company} · fictional update`));
    header.append(avatar, who);
    const text = node('p', item.variant === 'fallback' ? 'post-text update-components-text' : 'post-text', item.text);
    if (!item.variant) text.dataset.signalText = '';
    el.append(header, text);
    if (!profile) el.append(node('footer', 'post-footer', `${item.id.toUpperCase()} · Synthetic scenario`));
    return el;
  }
  // Fixture links are author identities, never a way to navigate to a real service.
  document.addEventListener('click', event => { if (event.target.closest('a[href*="linkedin.com"]')) event.preventDefault(); });
  const feed = document.getElementById('feed');
  if (feed) {
    let count = 0;
    function append(size) {
      for (const item of data.posts.slice(count, count + size)) { const el = card(item); feed.append(el); measure.observe(el); }
      count = Math.min(data.posts.length, count + size);
      document.getElementById('sentinel').textContent = count === data.posts.length ? 'You’re all caught up.' : 'Scroll to see more updates';
    }
    append(data.initialCount);
    const lazy = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) append(4); }, { rootMargin: '120px' });
    lazy.observe(document.getElementById('sentinel'));
  }
  const profiles = document.getElementById('profiles');
  if (profiles) for (const item of data.profiles) { const el = card(item, true); profiles.append(el); measure.observe(el); }
})();
