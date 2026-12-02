import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectSignals, matchingRoles, badgeText } from '../src/detection.ts';
import { TARGET_ROLES } from '../fixtures/cases.ts';

const fixtures = JSON.parse(readFileSync(new URL('../fixtures/expected.json', import.meta.url), 'utf8'));
for (const item of fixtures.posts.filter((item: any) => item.connection)) {
  test(`exact fixture detection ${item.id}`, () => {
    const result = detectSignals(item.text, item.storedTitle ? item.importedTitle : item.title, TARGET_ROLES, item.frame, item.importedTitle);
    assert.deepEqual(result, { signals: item.expected, roles: item.roles });
    assert.equal(badgeText(result), item.badge);
  });
}
const positives: [string, string][] = [
  ['Looking for a new role as a product manager.', 'open_to_work'], ['Seeking a new role as a data engineer.', 'open_to_work'],
  ["We're hiring a teammate for our data team.", 'hiring'], ["I can't wait to begin my new role as a designer", 'job_change'],
  ['My friend referred me and I am starting a new position', 'job_change'],
  ['#OpenToWork', 'open_to_work'], ['Open to work', 'open_to_work'], ['I am open to new opportunities.', 'open_to_work'],
  ['Looking for my next role.', 'open_to_work'], ['Seeking a new role.', 'open_to_work'], ['Seeking new opportunities.', 'open_to_work'],
  ["We're hiring!", 'hiring'], ['We’re hiring', 'hiring'], ['#hiring', 'hiring'], ['Join my team.', 'hiring'],
  ['Our group is hiring.', 'hiring'], ['We are actively hiring.', 'hiring'], ['I am hiring.', 'hiring'],
  ['Starting a new position.', 'job_change'], ["Excited to share that I've joined the group.", 'job_change'],
  ['My new role as a designer.', 'job_change'], ["Thrilled to announce I have joined the team.", 'job_change'],
];
for (const [text, signal] of positives) test(`positive ${signal}: ${text}`, () => assert.deepEqual(detectSignals(text, '', []).signals, [signal]));
for (const text of [
  'I am not open to work.', 'I am no longer open to work.', "We aren't hiring.", 'We are not hiring.', 'We are not currently hiring.',
  'We have a hiring freeze.', 'I am not starting a new position.', 'Congratulations on your new role as a lead!',
  'My friend is open to work.', 'Advice about #hiring.', 'A guide to open to work badges.', 'I am open to working together.',
  'The group is hiring.', 'Are you open to work?', 'Are you open to work', 'You are open to work.', 'Is anyone hiring?',
  'Does anyone know who is hiring data engineers?', 'So many AI teams are hiring', 'My colleague is starting a new position.',
  'I am hoping for a new role as a designer.', 'I want a new role as a designer.',
  'The hiring process takes time.', 'I joined the reading group.', 'An ordinary update.', 'Our colleague is looking for my next role.',
]) test(`negative: ${text}`, () => assert.deepEqual(detectSignals(text, '', []).signals, []));
test('negation in another clause does not hide a valid signal', () => assert.deepEqual(detectSignals('We are not hiring, but I am open to work.', '', []).signals, ['open_to_work']));
test('newlines separate a negated status from a valid status', () => assert.deepEqual(detectSignals('We are not hiring\nOpen to work', '', []).signals, ['open_to_work']));
test('an author frame gives open_to_work without reading an image', () => assert.deepEqual(detectSignals('', '', [], true).signals, ['open_to_work']));
for (const title of ['Senior Data Engineer', 'data engineering lead', 'Data Engineer', 'Head of Data Engineering']) {
  test(`data title match: ${title}`, () => assert.deepEqual(matchingRoles(title, TARGET_ROLES), ['data engineer']));
}
for (const title of ['Product Marketing Manager', 'Data Scientist', 'Recruiter for data engineers', 'Data Engineer Recruiter', 'Sales Director', 'Software Engineer']) {
  test(`no title match: ${title}`, () => assert.deepEqual(matchingRoles(title, TARGET_ROLES), []));
}
test('body mentions never supply a role match', () => assert.deepEqual(detectSignals('We need a data engineer.', 'Designer', TARGET_ROLES).signals, []));
test('unknown taxonomy title falls back to a whole phrase', () => {
  assert.deepEqual(matchingRoles('Senior Quantum Curator', ['quantum curator']), ['quantum curator']);
  assert.deepEqual(matchingRoles('Partner', ['art']), []);
});

test('headline prefixes and stored-title fallback preserve role evidence', () => {
  assert.deepEqual(matchingRoles('Ex-Amazon | Senior Data Engineer', TARGET_ROLES), ['data engineer']);
  assert.deepEqual(matchingRoles('Designer | at Data Engineer Studio', TARGET_ROLES), []);
  assert.deepEqual(detectSignals('', 'Builder', TARGET_ROLES, false, 'Senior Data Engineer').roles, ['data engineer']);
});
test('profile headline status supplies open_to_work separately from stored-title role evidence', () => {
  assert.deepEqual(detectSignals('', 'Open to work', TARGET_ROLES, false, 'Data Engineer', true).signals, ['open_to_work', 'role_match']);
  assert.deepEqual(detectSignals('', 'Are you open to work?', [], false, '', true).signals, []);
});

test('a recruitment question does not hide a separate self announcement', () => {
  assert.deepEqual(detectSignals("Are you open to work? We're hiring!", '', []).signals, ['hiring']);
});
