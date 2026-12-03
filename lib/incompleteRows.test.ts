import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPANY_KEYS, POSITION_KEYS } from './connectionFields.ts';
import { hasMissingJobTitle, incompleteRows, presentField } from './incompleteRows.ts';
import { rankConnections } from './search.ts';

type Row = Record<string, unknown>;
const person = (first: string, position: unknown = '', company: unknown = 'Fableworks'): Row => ({
  'First Name': first,
  'Last Name': 'Example',
  'Full Name': `${first} Example`,
  Company: company,
  Position: position,
  URL: `https://www.linkedin.com/in/fictional-${first.toLowerCase()}`,
});

for (const [label, value] of [
  ['blank', ''],
  ['whitespace', ' \t\n '],
  ['double dash', ' -- '],
  ['single dash', ' - '],
  ['placeholder', '[position]'],
  ['multiple placeholders', ' [title] [role] '],
  ['null', null],
  ['undefined', undefined],
] as const) {
  test(`${label} title is missing`, () => {
    const row = person('Tavi', value);
    assert.deepEqual(incompleteRows([row], []), {
      rows: [row],
      missingTitle: 1,
      missingTitleAndCompany: 0,
    });
  });
}

test('a row without any accepted title header is missing a title', () => {
  const row = person('Tavi');
  delete row.Position;
  assert.equal(hasMissingJobTitle(row), true);
});

test('a populated title stays out of the incomplete group', () => {
  assert.deepEqual(incompleteRows([person('Tavi', ' Software Engineer ')], []), {
    rows: [],
    missingTitle: 0,
    missingTitleAndCompany: 0,
  });
});

test('every accepted title header is checked, even after a blank or placeholder alias', () => {
  for (const key of POSITION_KEYS) {
    const row = { ...person('Tavi', '--'), [key]: ' Designer ' };
    assert.equal(hasMissingJobTitle(row), false, key);
    assert.deepEqual(incompleteRows([row], []).rows, [], key);
  }
  assert.equal(hasMissingJobTitle({ ...person('Tavi', '[title]'), ' ROLE ': 'Architect' }), false);
  assert.equal(presentField({ ...person('Tavi'), title: '  Designer  ' }, POSITION_KEYS), 'Designer');
});

test('rows already shown in ranked results are excluded from rows and counts', () => {
  const shown = person('Tavi', '', '');
  const unseen = person('Nori');
  assert.deepEqual(incompleteRows([shown, unseen], [shown]), {
    rows: [unseen],
    missingTitle: 1,
    missingTitleAndCompany: 0,
  });
});

test('voted-irrelevant rows are excluded along with ranked results', () => {
  const shown = person('Tavi');
  const irrelevant = person('Nori', '', '');
  const unseen = person('Zela');
  assert.deepEqual(incompleteRows([shown, irrelevant, unseen], [shown], { irrelevantRows: [irrelevant] }), {
    rows: [unseen],
    missingTitle: 1,
    missingTitleAndCompany: 0,
  });
});

test('both-missing count uses every company alias and ignores empty sentinels', () => {
  const rows = [
    person('Tavi', '', ''),
    person('Nori', '', '  '),
    person('Zela', '', '--'),
    person('Aro', '', '-'),
    person('Lumi', '', '[company]'),
    person('Bexa'),
    { ...person('Miro', '', ''), Organization: ' Paper Moon Labs ' },
    person('Wren', 'Designer', ''),
  ];
  const result = incompleteRows(rows, []);
  assert.equal(result.missingTitle, 7);
  assert.equal(result.missingTitleAndCompany, 5);
  assert.equal(presentField(rows[6], COMPANY_KEYS), 'Paper Moon Labs');
});

test('name ordering uses full name, then first and last name, without mutating input', () => {
  const zela = person('Zela');
  const aro = { ...person('Aro'), 'Full Name': '   ' };
  const nori = { ...person('Nori'), 'Full Name': ' Mira Example ' };
  const rows = Object.freeze([Object.freeze(zela), Object.freeze(nori), Object.freeze(aro)]);
  const result = incompleteRows(rows, []);
  assert.deepEqual(result.rows, [aro, nori, zela]);
  assert.deepEqual(rows, [zela, nori, aro]);
  assert.equal(result.rows[0], aro);
  assert.deepEqual(incompleteRows(rows, []).rows, result.rows);
});

test('equal names retain input order and separate imported rows retain their identity', () => {
  const first = person('Nori');
  const second = { ...first };
  const third = { ...first, URL: 'https://www.linkedin.com/in/fictional-other-nori' };
  assert.deepEqual(incompleteRows([first, second, third], []).rows, [first, second, third]);
  const result = incompleteRows([first, second, third], [first]);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0], second);
  assert.equal(result.rows[1], third);
});

test('empty input returns empty rows and zero counts', () => {
  assert.deepEqual(incompleteRows([], [], { irrelevantRows: [person('Tavi')] }), {
    rows: [],
    missingTitle: 0,
    missingTitleAndCompany: 0,
  });
});

test('a role search leaves a zero-relevance missing-title row available in the separate group', () => {
  const engineer = person('Tavi', 'Software Engineer');
  const noTitle = person('Nori');
  const rows = [engineer, noTitle];
  const ranked = rankConnections(rows, 'software engineer', true, null);
  assert.equal(ranked.roleQuery, true);
  assert.deepEqual(
    ranked.ranked.map((item) => item.row),
    [engineer],
  );
  assert.deepEqual(
    incompleteRows(
      rows,
      ranked.ranked.map((item) => item.row),
    ).rows,
    [noTitle],
  );
});

test('all missing-title rows are returned so the UI can cap its preview without losing the count', () => {
  const rows = Array.from({ length: 55 }, (_, i) => person(`Fable${String(i).padStart(2, '0')}`));
  const result = incompleteRows(rows, []);
  assert.equal(result.rows.length, 55);
  assert.equal(result.missingTitle, 55);
  assert.equal(result.missingTitleAndCompany, 0);
});
