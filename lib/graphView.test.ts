// lib/graphView.ts: the /network page's pure view model and layout.
// Run: node --test lib/graphView.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_PEOPLE,
  NO_NAME,
  buildGraphView,
  layoutGraph,
  memberNodeId,
  personNodeId,
  type GraphRowInput,
  type GraphViewInput,
} from './graphView.ts';

type Member = { uid: string; displayName: string; personKeys: string[] };

function common(members: Member[], extra: [string, string[]][] = []) {
  const othersByPerson = new Map<string, string[]>();
  for (const m of members) {
    for (const k of m.personKeys) {
      const l = othersByPerson.get(k);
      if (l) l.push(m.uid);
      else othersByPerson.set(k, [m.uid]);
    }
  }
  for (const [k, uids] of extra) othersByPerson.set(k, [...(othersByPerson.get(k) ?? []), ...uids]);
  return { members, othersByPerson };
}

const key = (i: number) => i.toString(16).padStart(64, '0');
const row = (i: number, name: string, extra: Partial<GraphRowInput> = {}): GraphRowInput => ({
  personKey: key(i),
  name,
  position: `Title ${i}`,
  company: `Co ${i}`,
  ...extra,
});

test('not opted in: only you and the unshared aggregate', () => {
  const v = buildGraphView({ myRows: [row(1, 'Ann'), row(2, 'Bob'), { personKey: null, name: 'NoUrl' }], common: null });
  assert.deepEqual(v.nodes.map((n) => n.id), ['you', 'unshared']);
  assert.equal(v.totals.unshared, 2);
  assert.equal(v.totals.noUrl, 1);
  assert.equal(v.totals.members, 0);
  assert.deepEqual(v.edges, [{ source: 'you', target: 'unshared', kind: 'you-unshared' }]);
});

test('empty input: only the you node, no edges, all zero totals', () => {
  const v = buildGraphView({ myRows: [], common: common([]) });
  assert.deepEqual(v.nodes, [{ id: 'you', kind: 'you', label: 'You' }]);
  assert.deepEqual(v.edges, []);
  assert.deepEqual(v.memberPairs, []);
  assert.equal(v.totals.sharedPeople, 0);
  const layout = layoutGraph(v);
  assert.deepEqual(layout.positions.get('you'), { x: 0, y: 0 });
});

test('opted in with zero overlaps: members list empty, everything unshared', () => {
  const v = buildGraphView({ myRows: [row(1, 'Ann')], common: common([]) });
  assert.equal(v.members.length, 0);
  assert.equal(v.totals.unshared, 1);
  assert.equal(v.nodes.find((n) => n.kind === 'unshared')?.label, '1 not shared with anyone');
});

test('members ordered by shared count, then name, then uid; people by member count then name', () => {
  const rows = [row(1, 'Zed'), row(2, 'amy'), row(3, 'Bea'), row(4, 'Cal')];
  const v = buildGraphView({
    myRows: rows,
    common: common([
      { uid: 'u3', displayName: 'Carol', personKeys: [key(1)] },
      { uid: 'u1', displayName: 'Alice', personKeys: [key(1), key(2), key(3)] },
      { uid: 'u2', displayName: 'Bob', personKeys: [key(1)] },
      { uid: 'u0', displayName: 'Bob', personKeys: [key(3)] },
    ]),
  });
  assert.deepEqual(v.members.map((m) => m.uid), ['u1', 'u0', 'u2', 'u3']);
  // key1 has 3 members, then key2/key3: key3 has 2 (u1,u0), key2 has 1.
  assert.deepEqual(v.people.map((p) => p.label), ['Zed', 'Bea', 'amy']);
  assert.deepEqual(v.people[0].memberUids, ['u1', 'u2', 'u3']);
  assert.equal(v.totals.unshared, 1); // Cal
  // Node order: you, members, people, unshared.
  assert.deepEqual(
    v.nodes.map((n) => n.id),
    ['you', 'm:u1', 'm:u0', 'm:u2', 'm:u3', personNodeId(key(1)), personNodeId(key(3)), personNodeId(key(2)), 'unshared']
  );
  // Deterministic: same input, same output (also for shuffled member input).
  const again = buildGraphView({
    myRows: [...rows].reverse(),
    common: common([
      { uid: 'u0', displayName: 'Bob', personKeys: [key(3)] },
      { uid: 'u2', displayName: 'Bob', personKeys: [key(1)] },
      { uid: 'u1', displayName: 'Alice', personKeys: [key(3), key(2), key(1)] },
      { uid: 'u3', displayName: 'Carol', personKeys: [key(1)] },
    ]),
  });
  assert.deepEqual(again.nodes.map((n) => n.id), v.nodes.map((n) => n.id));
  assert.deepEqual(again.edges, v.edges);
});

test('names come only from own rows; unknown shared keys are counted, never named', () => {
  const v = buildGraphView({
    myRows: [row(1, 'Ann'), row(1, 'Ann B.'), row(2, '  ')],
    common: common([{ uid: 'u1', displayName: 'Alice', personKeys: [key(1), key(2), key(99)] }]),
  });
  const labels = v.people.map((p) => p.label);
  assert.deepEqual(labels.sort(), [NO_NAME, 'Ann']);
  assert.deepEqual(v.people.find((p) => p.personKey === key(1))?.names, ['Ann', 'Ann B.']);
  assert.equal(v.totals.unnamedShared, 1);
  assert.ok(!v.nodes.some((n) => n.id === personNodeId(key(99))));
  const m = v.members[0];
  assert.equal(m.sharedCount, 3);
  assert.equal(m.knownCount, 2);
  assert.equal(v.totals.distinctKeys, 2);
});

test('members who left (absent from common.members) never appear', () => {
  const v = buildGraphView({
    myRows: [row(1, 'Ann'), row(2, 'Bob')],
    common: common([{ uid: 'u1', displayName: 'Alice', personKeys: [key(1)] }], [[key(2), ['gone']], [key(1), ['gone']]]),
  });
  assert.deepEqual(v.members.map((m) => m.uid), ['u1']);
  assert.ok(!v.nodes.some((n) => n.id === memberNodeId('gone')));
  assert.ok(!v.edges.some((e) => e.source === memberNodeId('gone')));
  assert.deepEqual(v.people.map((p) => p.memberUids), [['u1']]);
  assert.equal(v.totals.unshared, 1); // key2 is known only to the departed member
});

test('member-to-member pairs count shared people both members have', () => {
  const v = buildGraphView({
    myRows: [row(1, 'A'), row(2, 'B'), row(3, 'C')],
    common: common([
      { uid: 'x', displayName: 'X', personKeys: [key(1), key(2), key(3)] },
      { uid: 'y', displayName: 'Y', personKeys: [key(1), key(2)] },
      { uid: 'z', displayName: 'Z', personKeys: [key(2)] },
    ]),
  });
  assert.deepEqual(
    v.memberPairs.map((p) => [p.a, p.b, p.count]),
    [['x', 'y', 2], ['x', 'z', 1], ['y', 'z', 1]]
  );
  assert.deepEqual(v.members.find((m) => m.uid === 'x')?.overlaps, [
    { uid: 'y', displayName: 'Y', count: 2 },
    { uid: 'z', displayName: 'Z', count: 1 },
  ]);
  assert.deepEqual(v.members.find((m) => m.uid === 'y')?.people.map((p) => p.label), ['A', 'B']);
});

test('caps: only the top K people become nodes, the rest are counted', () => {
  const rows: GraphRowInput[] = [];
  const keysA: string[] = [];
  const keysB: string[] = [];
  for (let i = 0; i < 1200; i++) {
    rows.push(row(i, `P${String(i).padStart(4, '0')}`));
    keysA.push(key(i));
    if (i % 3 === 0) keysB.push(key(i));
  }
  for (let i = 1200; i < 1400; i++) rows.push({ personKey: null, name: `N${i}` });
  const input: GraphViewInput = {
    myRows: rows,
    common: common([
      { uid: 'a', displayName: 'A', personKeys: keysA },
      { uid: 'b', displayName: 'B', personKeys: keysB },
    ]),
  };
  const t0 = performance.now();
  const v = buildGraphView(input);
  const layout = layoutGraph(v);
  const ms = performance.now() - t0;
  assert.equal(v.totals.shownPeople, DEFAULT_MAX_PEOPLE);
  assert.equal(v.totals.hiddenPeople, 1200 - DEFAULT_MAX_PEOPLE);
  assert.equal(v.totals.noUrl, 200);
  assert.equal(v.nodes.filter((n) => n.kind === 'person').length, DEFAULT_MAX_PEOPLE);
  // The shown ones are the ones with the most members (both a and b).
  assert.ok(v.nodes.every((n) => n.kind !== 'person' || n.memberUids.length === 2));
  // Edges only for shown people: you-person + member-person.
  assert.equal(v.edges.length, DEFAULT_MAX_PEOPLE * 3);
  // Member summaries still cover everyone, not just shown people.
  assert.equal(v.members[0].people.length, 1200);
  assert.ok(ms < 2000, `build + layout took ${ms.toFixed(0)} ms`);
  const small = buildGraphView({ ...input, maxPeople: 10 });
  assert.equal(small.totals.shownPeople, 10);
  assert.equal(small.totals.hiddenPeople, 1190);
});

test('layout is deterministic, finite, pins you and members, keeps people apart', () => {
  const rows = Array.from({ length: 60 }, (_, i) => row(i, `P${i}`));
  const v = buildGraphView({
    myRows: rows,
    common: common([
      { uid: 'a', displayName: 'A', personKeys: rows.slice(0, 40).map((r) => r.personKey!) },
      { uid: 'b', displayName: 'B', personKeys: rows.slice(20, 50).map((r) => r.personKey!) },
      { uid: 'c', displayName: 'C', personKeys: rows.slice(45, 55).map((r) => r.personKey!) },
    ]),
  });
  const l1 = layoutGraph(v);
  const l2 = layoutGraph(v);
  assert.deepEqual([...l1.positions], [...l2.positions]);
  assert.deepEqual(l1.positions.get('you'), { x: 0, y: 0 });
  const top = l1.positions.get('m:a')!; // most shared member at the top of the ring
  assert.ok(Math.abs(top.x) < 1e-9 && Math.abs(top.y + l1.ring.ry) < 1e-9);
  for (const n of v.nodes) {
    const p = l1.positions.get(n.id);
    assert.ok(p && Number.isFinite(p.x) && Number.isFinite(p.y), `position for ${n.id}`);
    assert.ok(l1.radius.get(n.id)! > 0);
  }
  const people = v.nodes.filter((n) => n.kind === 'person').map((n) => l1.positions.get(n.id)!);
  let close = 0;
  for (let i = 0; i < people.length; i++)
    for (let j = i + 1; j < people.length; j++)
      if (Math.hypot(people[i].x - people[j].x, people[i].y - people[j].y) < 4) close++;
  assert.equal(close, 0, 'no two person nodes on top of each other');
});
