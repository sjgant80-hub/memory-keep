import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sigmoidInt, crowding, salience, redundancy, fieldStrength, gate, tau, decideOne, decide, DEFAULTS } from '../src/field.mjs';

test('sigmoidInt: 500 at x=0, clamps to [0,1000], linear in between', () => {
  assert.equal(sigmoidInt(0, 3), 500);
  assert.equal(sigmoidInt(100, 3), 800);
  assert.equal(sigmoidInt(200, 3), 1000);     // 500+600=1100 clamped
  assert.equal(sigmoidInt(-200, 3), 0);       // 500-600=-100 clamped
  assert.equal(sigmoidInt(50, 0), 550);       // invalid slope ⇒ slope 1
});

test('crowding: total bytes as permille of the 24000 budget', () => {
  assert.equal(crowding([{ bytes: 24000 }]), 1000);
  assert.equal(crowding([{ bytes: 12000 }]), 500);
  assert.equal(crowding([{ bytes: 1200 }, { bytes: 1200 }]), 100);
  assert.equal(crowding([]), 0);
  assert.equal(crowding(null), 0);            // non-array ⇒ empty ⇒ 0
  assert.equal(crowding([{ bytes: 48000 }]), 2000); // over budget reads > 1000
});

test('salience: crowns dominate, recall/link capped, recency decays', () => {
  assert.equal(salience({ crowns: 0, recalls: 0, links: 0, ageDays: 0 }), 500);     // recency only
  assert.equal(salience({ crowns: 0, recalls: 0, links: 0, ageDays: 1000 }), 0);    // recency decayed out
  assert.equal(salience({ crowns: 2, recalls: 0, links: 0, ageDays: 1000 }), 640);  // 2*320
  assert.equal(salience({ crowns: 4, recalls: 0, links: 0, ageDays: 1000 }), 1000); // 1280 clamped
  assert.equal(salience({ crowns: 9, recalls: 0, links: 0, ageDays: 1000 }), 1000); // min(9,4)=4 → cap holds
  assert.equal(salience({ crowns: 0, recalls: 10, links: 0, ageDays: 1000 }), 400); // min(900,400)
  assert.equal(salience({ crowns: 0, recalls: 0, links: 10, ageDays: 1000 }), 300); // min(400,300)
  assert.equal(salience({ crowns: 0, recalls: 0, links: 0, ageDays: 37 }), 204);    // 500-37*8
  assert.equal(salience(null), 0);
  assert.equal(salience('x'), 0);
});

test('redundancy: clamped non-negative integer from the record, 0 on junk', () => {
  assert.equal(redundancy({ redundancy: 700 }), 700);
  assert.equal(redundancy({ redundancy: -5 }), 0);
  assert.equal(redundancy({ redundancy: 5000 }), 1000);
  assert.equal(redundancy({}), 0);
  assert.equal(redundancy(null), 0);
});

test('fieldStrength: the field turns on as the store crowds past c=700', () => {
  assert.equal(fieldStrength(700), 500);
  assert.equal(fieldStrength(100), 0);
  assert.equal(fieldStrength(1000), 1000);
});

test('gate g = salience·5 − redundancy·3 (importance minus overlap)', () => {
  assert.equal(gate({ crowns: 2, ageDays: 1000 }, 100), 3200);              // 640*5
  assert.equal(gate({ crowns: 2, ageDays: 1000, redundancy: 100 }, 100), 2900); // 3200 − 300
  assert.equal(gate({ crowns: 0, ageDays: 1000 }, 100), 0);
});

test('tau rises with crowding past c, flat below it (the WIPER schedule)', () => {
  assert.equal(tau(100), 1200);
  assert.equal(tau(700), 1200);
  assert.equal(tau(800), 1600);     // 1200 + 100*4
  assert.equal(tau(1000), 2400);    // 1200 + 300*4
});

test('decideOne: CROWN (⚑⚑⚑) is kept regardless of a terrible g', () => {
  const d = decideOne({ id: 'c', crowns: 3, coverCount: 5, ageDays: 9999, redundancy: 999 }, 1000);
  assert.equal(d.verdict, 'CROWN');
});

test('decideOne: MERGE a near-duplicate with a stronger twin when NOT a sole cover', () => {
  const d = decideOne({ id: 'm', crowns: 0, redundancy: 700, dupOf: 'big', coverCount: 3, ageDays: 1000 }, 100);
  assert.equal(d.verdict, 'MERGE');
  assert.equal(d.into, 'big');
});

test('decideOne: keep-one — a SOLE cover is never merged away, kept even at low salience', () => {
  const d = decideOne({ id: 's', crowns: 0, redundancy: 700, dupOf: 'big', coverCount: 1, ageDays: 1000 }, 100);
  assert.equal(d.verdict, 'KEEP');
  assert.match(d.reason, /keep-one/);
});

test('decideOne: STRENGTHEN high-salience recently-recalled', () => {
  const d = decideOne({ id: 's', crowns: 2, recalls: 5, coverCount: 3, ageDays: 1000, redundancy: 0 }, 100);
  assert.equal(d.verdict, 'STRENGTHEN');
});

test('decideOne: KEEP when g ≥ τ but not strong', () => {
  const d = decideOne({ id: 'k', crowns: 1, recalls: 0, coverCount: 3, ageDays: 1000, redundancy: 0 }, 100);
  assert.equal(d.verdict, 'KEEP');       // g=1600, τ=1200, <2600
});

test('decideOne: DECAY the middle — demote, never delete', () => {
  const d = decideOne({ id: 'd', crowns: 0, recalls: 0, links: 0, coverCount: 3, ageDays: 37, redundancy: 0 }, 100);
  assert.equal(d.verdict, 'DECAY');      // g=1020, τ=1200 ⇒ below τ, above tauPrune
});

test('decideOne: PRUNE only the near-empty AND covered-elsewhere', () => {
  const d = decideOne({ id: 'p', crowns: 0, coverCount: 3, ageDays: 1000, redundancy: 0 }, 100);
  assert.equal(d.verdict, 'PRUNE');      // g=0 < tauPrune, covered
});

test('crowding raises τ: a memory KEPT in a small store DECAYS in a full one', () => {
  const m = { id: 'k', crowns: 1, recalls: 0, coverCount: 3, ageDays: 1000, redundancy: 0 };
  assert.equal(decideOne(m, 100).verdict, 'KEEP');    // τ=1200, g=1600
  assert.equal(decideOne(m, 1000).verdict, 'DECAY');  // τ=2400, g=1600 ⇒ demoted
});

test('decide: summary counts every verdict and kept/dropped tally', () => {
  const store = [
    { id: 'c', crowns: 3, coverCount: 5, bytes: 1000 },
    { id: 'p', crowns: 0, coverCount: 3, ageDays: 1000, bytes: 1000 },
    { id: 'm', crowns: 0, redundancy: 700, dupOf: 'c', coverCount: 3, ageDays: 1000, bytes: 1000 },
  ];
  const r = decide(store);
  assert.equal(r.summary.CROWN, 1);
  assert.equal(r.summary.PRUNE, 1);
  assert.equal(r.summary.MERGE, 1);
  assert.equal(r.kept, r.summary.CROWN + r.summary.STRENGTHEN + r.summary.KEEP);
  assert.equal(r.dropped, r.summary.MERGE + r.summary.PRUNE);
  assert.equal(r.decisions.length, 3);
});

test('DEFAULTS are frozen', () => {
  assert.throws(() => { DEFAULTS.k2 = 99; });
});
