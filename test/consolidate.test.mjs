import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consolidate, receipt, receiptText, canonical } from '../src/consolidate.mjs';

const STORE = [
  { id: 'crown', crowns: 3, coverCount: 5, bytes: 1200 },
  { id: 'hot', crowns: 2, recalls: 5, coverCount: 3, ageDays: 1, bytes: 1200, redundancy: 0 },
  { id: 'dead', crowns: 0, coverCount: 3, ageDays: 1000, bytes: 1200, redundancy: 0 },
  { id: 'dup', crowns: 0, redundancy: 700, dupOf: 'hot', coverCount: 3, ageDays: 1000, bytes: 1200 },
];

test('consolidate: produces a field reading, a plan, and a gate verdict', () => {
  const r = consolidate(STORE, []);
  assert.ok(Number.isInteger(r.crowding));
  assert.equal(r.decisions.length, 4);
  assert.equal(typeof r.gate.accept, 'boolean');
  assert.equal(r.applied, r.gate.accept);
});

test('applied is true when recall holds (empty probes)', () => {
  const r = consolidate(STORE, []);
  assert.equal(r.applied, true);
});

test('applied is FALSE when a prune would cost recall — the gate overrides WIPER', () => {
  // 'dead' is pruned by the field, but a probe depends on it ⇒ the gate refuses the whole plan
  const r = consolidate(STORE, [{ q: 'needs-dead', hits: ['dead'] }]);
  const deadDecision = r.decisions.find((d) => d.id === 'dead');
  assert.equal(deadDecision.verdict, 'PRUNE');
  assert.equal(r.gate.accept, false);
  assert.equal(r.applied, false);
});

test('receipt: shape, and the gate verdict is carried', () => {
  const rc = receipt(STORE, []);
  assert.equal(rc.kind, 'memory-keep-receipt');
  assert.equal(rc.store.memories, 4);
  assert.equal(rc.decisions.length, 4);
  assert.ok('accept' in rc.gate);
});

test('receiptText is byte-reproducible: same store+probes ⇒ identical text', () => {
  assert.equal(receiptText(STORE, []), receiptText(STORE, []));
});

test('custom params flow through to the field (a tighter budget reads as more crowded)', () => {
  // STORE is 4×1200 = 4800 bytes; default budget 24000 ⇒ 200‰; a 4800 budget ⇒ 1000‰
  assert.equal(consolidate(STORE, [], { budgetBytes: 24000 }).crowding, 200);
  assert.equal(consolidate(STORE, [], { budgetBytes: 4800 }).crowding, 1000);
});

test('canonical sorts object keys deterministically', () => {
  assert.equal(canonical({ b: 1, a: 2 }), '{"a":2,"b":1}');
  assert.equal(canonical([3, { y: 1, x: 2 }]), '[3,{"x":2,"y":1}]');
  assert.equal(canonical(null), 'null');
});
