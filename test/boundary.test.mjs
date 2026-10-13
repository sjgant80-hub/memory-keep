import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowding, salience, decideOne, decide } from '../src/field.mjs';

// Boundary tests that pin the exact thresholds — these kill the mutants a "does-not-throw" fuzz leaves alive.

test('MERGE boundary: redundancy exactly at the merge threshold (650) merges', () => {
  const d = decideOne({ id: 'm', crowns: 0, redundancy: 650, dupOf: 'big', coverCount: 3, ageDays: 1000 }, 100);
  assert.equal(d.verdict, 'MERGE');     // kills `red >= 650` → `red > 650`
});

test('MERGE needs a STRING twin: a non-string dupOf never merges (falls through to prune)', () => {
  const d = decideOne({ id: 'm', crowns: 0, redundancy: 700, dupOf: 42, coverCount: 3, ageDays: 1000 }, 100);
  assert.equal(d.verdict, 'PRUNE');     // kills the dupOf `&&` guard going slack
});

test('STRENGTHEN boundary: g exactly at tauStrong (2600) with a recall promotes', () => {
  // salience 520 = crowns1 (320) + recalls2 (180) + recency at age60 (20); g = 520*5 = 2600
  const d = decideOne({ id: 's', crowns: 1, recalls: 2, links: 0, coverCount: 3, ageDays: 60 }, 100);
  assert.equal(d.salience, 520);
  assert.equal(d.g, 2600);
  assert.equal(d.verdict, 'STRENGTHEN'); // kills `g >= tauStrong` → `g > tauStrong`
});

test('STRENGTHEN needs a real recall: high g with recalls 0 is KEEP, not STRENGTHEN', () => {
  const d = decideOne({ id: 'k', crowns: 2, recalls: 0, coverCount: 3, ageDays: 1000 }, 100);
  assert.equal(d.verdict, 'KEEP');       // g=3200 ≥ tauStrong but recalls 0 — kills `recalls>0`→`>=0` and the `&&`→`||`
});

test('STRENGTHEN needs an INTEGER recall: a non-integer recall count does not promote', () => {
  const d = decideOne({ id: 'k', crowns: 2, recalls: 2.5, coverCount: 3, ageDays: 1000 }, 100);
  assert.equal(d.verdict, 'KEEP');       // kills both `&&`→`||` on `m && isInt(m.recalls) && m.recalls>0`
});

test('KEEP boundary: g exactly at τ is kept', () => {
  // salience 240 = links6 (240); g = 1200 = τ at low crowding
  const d = decideOne({ id: 'k', crowns: 0, links: 6, recalls: 0, coverCount: 3, ageDays: 1000 }, 100);
  assert.equal(d.g, 1200);
  assert.equal(d.verdict, 'KEEP');       // kills `g >= τ` → `g > τ`
});

test('PRUNE boundary: g exactly at tauPrune (700) DECAYS, is not pruned', () => {
  // salience 140 (recency at ageDays 45: 500 − 360); g = 700 = tauPrune exactly
  const d = decideOne({ id: 'd', crowns: 0, recalls: 0, links: 0, coverCount: 3, ageDays: 45 }, 100);
  assert.equal(d.g, 700);
  assert.equal(d.verdict, 'DECAY');      // kills `g < tauPrune` → `g <= tauPrune`
});

test('non-integer crowns is NOT a crown (the isInt guard holds)', () => {
  const d = decideOne({ id: 'x', crowns: 3.9, coverCount: 3, ageDays: 1000 }, 100);
  assert.notEqual(d.verdict, 'CROWN');
  assert.equal(d.verdict, 'PRUNE');      // kills the crowns `&&`→`||` guard (3.9 would read as ≥3)
});

test('an unreadable store entry DECAYS (never silently kept or pruned)', () => {
  assert.equal(decideOne(null, 100).verdict, 'DECAY');   // kills the `!m || typeof!=='object'` guard flip
  assert.equal(decideOne(5, 100).verdict, 'DECAY');
});

test('a toxic coverCount getter is treated as a SOLE cover (kept), not pruned', () => {
  const d = decideOne({ id: 't', crowns: 0, ageDays: 1000, get coverCount() { throw new Error('x'); } }, 100);
  assert.equal(d.verdict, 'KEEP');       // kills soleCover's `catch { return true }` → `return false`
  assert.match(d.reason, /keep-one/);
});

test('a memory with no coverCount is a SOLE cover (unknown ⇒ protect)', () => {
  const d = decideOne({ id: 'n', crowns: 0, ageDays: 1000 }, 100);
  assert.equal(d.verdict, 'KEEP');       // kills soleCover's `||`→`&&`
  assert.match(d.reason, /keep-one/);
});

test('crowding uses the default budget when a custom budget is 0 (no divide-by-zero)', () => {
  assert.equal(crowding([{ bytes: 1000 }], { budgetBytes: 0 }), 41); // kills `budgetBytes > 0` → `>= 0`
});

test('crowding does not count negative bytes as negative crowding', () => {
  assert.equal(crowding([{ bytes: -24000 }]), 0);        // kills nn `&&`→`||` (would pass −24000 through)
});

test('custom params actually take effect (P applies them)', () => {
  assert.equal(salience({ crowns: 1, ageDays: 1000 }, { crownWeight: 100 }), 100); // kills P `===`→`!==`
});

test('decide labels each decision by the memory id, positional when there is none', () => {
  const r = decide([{ id: 'abc', coverCount: 3, bytes: 100 }, { coverCount: 3, bytes: 100 }]);
  assert.equal(r.decisions[0].id, 'abc');   // kills the id `===`→`!==`
  assert.equal(r.decisions[1].id, 'mem#1'); // kills the two id `&&`→`||`
});
