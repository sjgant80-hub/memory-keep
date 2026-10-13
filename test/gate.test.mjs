import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateConsolidation, applyPlan } from '../gate/recall-gate.mjs';

test('applyPlan: survivors keep/strengthen/decay/crown; merge records the target; prune is gone', () => {
  const { survivors, mergedInto } = applyPlan([
    { id: 'a', verdict: 'KEEP' },
    { id: 'b', verdict: 'DECAY' },
    { id: 'c', verdict: 'CROWN' },
    { id: 'd', verdict: 'MERGE', into: 'a' },
    { id: 'e', verdict: 'PRUNE' },
  ]);
  assert.ok(survivors.has('a') && survivors.has('b') && survivors.has('c'));
  assert.ok(!survivors.has('d') && !survivors.has('e'));
  assert.equal(mergedInto.get('d'), 'a');
});

test('applyPlan: a MERGE target can also be read from the reason string', () => {
  const { mergedInto } = applyPlan([{ id: 'd', verdict: 'MERGE', reason: 'near-duplicate — fold into big' }]);
  assert.equal(mergedInto.get('d'), 'big');
});

test('accept: recall holds, no crown lost, every pruned fact covered', () => {
  const store = [{ id: 'a', coverCount: 3 }, { id: 'b', coverCount: 3 }];
  const plan = [{ id: 'a', verdict: 'KEEP' }, { id: 'b', verdict: 'KEEP' }];
  const probes = [{ q: 'x', hits: ['a'] }, { q: 'y', hits: ['b'] }];
  const g = gateConsolidation(store, plan, probes);
  assert.equal(g.accept, true);
  assert.equal(g.recallBefore, 1000);
  assert.equal(g.recallAfter, 1000);
});

test('REFUSE: a crown fact would be pruned', () => {
  const store = [{ id: 'a', crowns: 3, coverCount: 3 }];
  const plan = [{ id: 'a', verdict: 'PRUNE' }];
  const g = gateConsolidation(store, plan, []);
  assert.equal(g.accept, false);
  assert.equal(g.crownLost, 1);
  assert.match(g.reason, /crown/);
});

test('REFUSE: a pruned fact is covered nowhere else', () => {
  const store = [{ id: 'a', coverCount: 1 }];
  const plan = [{ id: 'a', verdict: 'PRUNE' }];
  const g = gateConsolidation(store, plan, []);
  assert.equal(g.accept, false);
  assert.equal(g.uncoveredPruned, 1);
  assert.match(g.reason, /covered nowhere/);
});

test('REFUSE: recall would fall', () => {
  const store = [{ id: 'a', coverCount: 3 }, { id: 'b', coverCount: 3 }];
  const plan = [{ id: 'a', verdict: 'KEEP' }, { id: 'b', verdict: 'PRUNE' }];
  const probes = [{ q: 'only-b-answers', hits: ['b'] }];
  const g = gateConsolidation(store, plan, probes);
  assert.equal(g.accept, false);
  assert.equal(g.recallAfter, 0);
  assert.equal(g.recallBefore, 1000);
  assert.match(g.reason, /recall would fall/);
});

test('MERGE preserves recall: a question answered by the merged memory still recalls via its twin', () => {
  const store = [{ id: 'a', coverCount: 3 }, { id: 'b', coverCount: 3 }];
  const plan = [{ id: 'a', verdict: 'KEEP' }, { id: 'b', verdict: 'MERGE', into: 'a' }];
  const probes = [{ q: 'answered-by-b', hits: ['b'] }];
  const g = gateConsolidation(store, plan, probes);
  assert.equal(g.accept, true);
  assert.equal(g.recallAfter, 1000);
});

test('empty probes ⇒ recall is trivially 100% both sides', () => {
  const g = gateConsolidation([{ id: 'a', coverCount: 3 }], [{ id: 'a', verdict: 'KEEP' }], []);
  assert.equal(g.recallBefore, 1000);
  assert.equal(g.recallAfter, 1000);
  assert.equal(g.accept, true);
});

test('never throws on junk and always returns a boolean accept', () => {
  for (const args of [[null, null, null], ['x', 5, {}], [[{}], [{}], [{}]]]) {
    const g = gateConsolidation(...args);
    assert.equal(typeof g.accept, 'boolean');
  }
});
