import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateConsolidation, applyPlan } from '../gate/recall-gate.mjs';

// Boundary/adversarial tests that pin the gate's fail-closed logic — killing the mutants a no-throw fuzz leaves alive.

test('an empty-string id is not a valid id (never becomes a survivor)', () => {
  const { survivors } = applyPlan([{ id: '', verdict: 'KEEP' }]);
  assert.equal(survivors.size, 0);          // kills str `length>0`→`>=0` and the applyPlan continue-guard
});

test('a null decision is skipped, the valid ones still apply', () => {
  const { survivors } = applyPlan([null, { id: 'a', verdict: 'KEEP' }]);
  assert.ok(survivors.has('a'));            // kills the applyPlan `!d || … || !str(d.id)` guard flip
});

test('a null entry in the store does not break the gate (it is skipped)', () => {
  const g = gateConsolidation([null, { id: 'a', coverCount: 3 }], [{ id: 'a', verdict: 'KEEP' }], [{ q: 'x', hits: ['a'] }]);
  assert.equal(g.accept, true);             // kills the byId build guard and the crownLost-loop guard going slack
});

test('a crown that is KEPT is not counted as lost (only PRUNE/MERGE lose a crown)', () => {
  // the null decision also exercises the crownLost loop's skip-guard
  const g = gateConsolidation([{ id: 'c', crowns: 3, coverCount: 3 }], [null, { id: 'c', verdict: 'KEEP' }], []);
  assert.equal(g.crownLost, 0);             // kills `verdict === 'PRUNE'` → `!==`, and the loop `!d || …` guard flip
  assert.equal(g.accept, true);
});

test('a NON-crown pruned memory costs no crown (integer-crown guard holds)', () => {
  const g0 = gateConsolidation([{ id: 'x', crowns: 0, coverCount: 3 }], [{ id: 'x', verdict: 'PRUNE' }], []);
  assert.equal(g0.crownLost, 0);            // kills the first `&&` in isCrown going slack
  const gf = gateConsolidation([{ id: 'x', crowns: 5.5, coverCount: 3 }], [{ id: 'x', verdict: 'PRUNE' }], []);
  assert.equal(gf.crownLost, 0);            // non-integer crowns is not a crown — kills the second `&&` in isCrown
});

test('a KEPT uncovered memory is not miscounted as an uncovered prune', () => {
  const g = gateConsolidation([{ id: 'k', coverCount: 1 }], [{ id: 'k', verdict: 'KEEP' }], []);
  assert.equal(g.uncoveredPruned, 0);       // kills the uncoveredPruned-loop `verdict !== 'PRUNE'` guard flip
  assert.equal(g.accept, true);
});

test('a deep but finite merge chain (32 hops) still recalls its surviving tail', () => {
  const N = 32;
  const store = [{ id: 'end', coverCount: 3 }];
  const plan = [{ id: 'end', verdict: 'KEEP' }];
  for (let i = 0; i < N; i++) { const id = 'h' + i, into = i === N - 1 ? 'end' : 'h' + (i + 1); store.push({ id, coverCount: 3 }); plan.push({ id, verdict: 'MERGE', into }); }
  const g = gateConsolidation(store, plan, [{ q: 'head', hits: ['h0'] }]);
  assert.equal(g.recallAfter, 1000);        // kills `depth > 32` → `depth >= 32` (would bail one hop early)
  assert.equal(g.accept, true);
});

test('a cyclic merge chain fails closed without throwing and loses recall (not gains it)', () => {
  const store = [{ id: 'a', coverCount: 3 }, { id: 'b', coverCount: 3 }];
  const plan = [{ id: 'a', verdict: 'MERGE', into: 'b' }, { id: 'b', verdict: 'MERGE', into: 'a' }];
  const g = gateConsolidation(store, plan, [{ q: 'needs-a', hits: ['a'] }]);
  assert.equal(g.accept, false);            // kills the depth guard `return false`→`return true` (would fake recall)
  assert.equal(g.crownLost, 0);             // kills `depth + 1`→`depth - 1` and the `||`→`&&` (both would throw ⇒ −1)
  assert.equal(g.recallAfter, 0);
});
