import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatLastSignIn,
  formatMemberSince,
  hasPasswordProvider,
  signInMethodLabel,
} from './accountInfo.ts';

test('password provider uses the email and password label', () => {
  assert.equal(signInMethodLabel(['password']), 'Email and password');
});

test('Google provider uses its display label', () => {
  assert.equal(signInMethodLabel(['google.com']), 'Google');
});

test('linked providers are joined in their original order', () => {
  assert.equal(signInMethodLabel(['password', 'google.com']), 'Email and password and Google');
  assert.equal(signInMethodLabel(['google.com', 'password']), 'Google and Email and password');
});

test('unknown provider ids are displayed as-is', () => {
  assert.equal(signInMethodLabel(['github.com']), 'github.com');
  assert.equal(signInMethodLabel(['oidc.example']), 'oidc.example');
  assert.equal(signInMethodLabel(['constructor']), 'constructor');
});

test('known and unknown providers can be combined', () => {
  assert.equal(
    signInMethodLabel(['google.com', 'github.com', 'password']),
    'Google and github.com and Email and password',
  );
});

test('an empty provider list has an Unknown label', () => {
  assert.equal(signInMethodLabel([]), 'Unknown');
});

test('password detection includes linked accounts', () => {
  assert.equal(hasPasswordProvider(['password']), true);
  assert.equal(hasPasswordProvider(['google.com', 'password']), true);
  assert.equal(hasPasswordProvider(['password', 'github.com']), true);
});

test('password detection rejects other ids and empty lists', () => {
  assert.equal(hasPasswordProvider(['google.com']), false);
  assert.equal(hasPasswordProvider(['github.com']), false);
  assert.equal(hasPasswordProvider(['passwordless']), false);
  assert.equal(hasPasswordProvider([]), false);
});

// Firebase metadata uses UTC strings. Build the fixture from local time so the
// expected local date and time stay deterministic in any test runner timezone.
const metadata = new Date(2026, 1, 23, 15, 45).toUTCString();

test('member since formats Firebase metadata as a date', () => {
  assert.equal(formatMemberSince(metadata, 'en-US'), 'Feb 23, 2026');
});

test('member since accepts a locale for date ordering', () => {
  assert.equal(formatMemberSince(metadata, 'en-GB'), '23 Feb 2026');
});

test('last sign-in formats Firebase metadata as a date and time', () => {
  assert.equal(formatLastSignIn(metadata, 'en-US'), 'Feb 23, 2026, 3:45 PM');
});

test('last sign-in accepts a locale for date and time formatting', () => {
  assert.equal(formatLastSignIn(metadata, 'en-GB'), '23 Feb 2026, 15:45');
});

test('date formatters also accept ISO timestamps', () => {
  const iso = new Date(2026, 1, 23, 15, 45).toISOString();
  assert.equal(formatMemberSince(iso, 'en-US'), 'Feb 23, 2026');
  assert.equal(formatLastSignIn(iso, 'en-US'), 'Feb 23, 2026, 3:45 PM');
});

test('omitted metadata displays an em dash', () => {
  assert.equal(formatMemberSince(), '—');
  assert.equal(formatLastSignIn(), '—');
});

for (const raw of [undefined, null, '', '   ', 'not-a-date', '2026-99-99T25:00:00Z']) {
  test(`missing or invalid metadata (${JSON.stringify(raw)}) displays an em dash`, () => {
    assert.equal(formatMemberSince(raw, 'en-US'), '—');
    assert.equal(formatLastSignIn(raw, 'en-US'), '—');
  });
}
