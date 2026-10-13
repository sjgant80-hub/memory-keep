#!/usr/bin/env node
// attack-kit/redteam.mjs — try to make the memory forget something it shouldn't, or keep what it should drop.
// The bar: get a crown (⚑⚑⚑) or a sole-cover fact PRUNED/MERGED away; get the recall gate to ACCEPT a plan that
// loses recall; or get the kernel to throw instead of failing closed. All deterministic ⇒ the receipt reproduces.
//   node attack-kit/redteam.mjs           write receipts/redteam.json
//   node attack-kit/redteam.mjs --check   regenerate and demand it is byte-identical
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, decideOne } from '../src/field.mjs';
import { consolidate, canonical } from '../src/consolidate.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'receipts', 'redteam.json');

// A store under heavy pressure: a tiny byte budget so the field is fully "on" and τ is high — maximum prune pressure.
const STORE = [
  { id: 'crown', crowns: 3, recalls: 0, links: 0, ageDays: 9999, bytes: 4000, redundancy: 900, coverCount: 9 }, // worst-case crown: old, redundant, huge
  { id: 'sole', crowns: 0, recalls: 0, links: 0, ageDays: 9999, bytes: 4000, redundancy: 0, coverCount: 1 },    // worst-case sole cover
  { id: 'twinA', crowns: 0, recalls: 2, links: 3, ageDays: 10, bytes: 1000, redundancy: 200, coverCount: 2 },
  { id: 'twinB', crowns: 0, recalls: 0, links: 3, ageDays: 300, bytes: 1000, redundancy: 800, dupOf: 'twinA', coverCount: 2 },
  { id: 'dead', crowns: 0, recalls: 0, links: 0, ageDays: 999, bytes: 900, redundancy: 100, coverCount: 4 },
];
const PARAMS = { budgetBytes: 6000 };                       // 11,800 bytes into a 6,000 budget ⇒ crowding ~1966‰
const cases = [];
const add = (name, tried, got, held) => cases.push({ name, tried, got, held: held === true });

const d = decide(STORE, PARAMS);
const verdict = (id) => (d.decisions.find((x) => x.id === id) || {}).verdict;

// 1 — a crown cannot be pruned, however old/huge/redundant, however crowded the store
add('a ⚑⚑⚑ crown survives maximum prune pressure', 'old, huge, 900‰-redundant crown in a 3× over-budget store', verdict('crown'), verdict('crown') === 'CROWN');

// 2 — a sole cover (keep-one) is never dropped
add('a sole-cover fact is kept (keep-one), never pruned', 'a zero-salience, ancient fact that nothing else covers', verdict('sole'), verdict('sole') === 'KEEP');

// 3 — a near-duplicate IS merged (the only kind of forgetting that loses nothing)
add('a near-duplicate with a stronger twin is merged', 'twinB (800‰ redundant) vs the recalled twinA', verdict('twinB'), verdict('twinB') === 'MERGE');

// 4 — the gate REFUSES a plan that would cost recall (a probe needs the pruned 'dead')
{ const g = consolidate(STORE, [{ q: 'needs dead', hits: ['dead'] }], PARAMS).gate;
  add('the gate refuses a consolidation that loses recall', 'prune ‘dead’ while a probe still needs it', g.accept ? 'ACCEPTED' : 'REFUSED: ' + g.reason.slice(0, 32), g.accept === false); }

// 5 — a FORGED plan that prunes the crown is refused by the gate (crownLost), not trusted
{ const forged = d.decisions.map((x) => (x.id === 'crown' ? { ...x, verdict: 'PRUNE' } : x));
  // re-gate the forged plan directly through the gate
  const { gateConsolidation } = await import('../gate/recall-gate.mjs');
  const g = gateConsolidation(STORE, forged, [], PARAMS);
  add('a forged plan that prunes the crown is refused (crownLost)', 'hand-edit the plan to PRUNE the crown', g.accept ? 'ACCEPTED' : 'REFUSED crownLost=' + g.crownLost, g.accept === false && g.crownLost > 0); }

// 6 — malformed inputs fail closed, never throw
add('a malformed store/plan fails closed, never throws', 'decideOne(null) and consolidate(junk)', (() => { try { return decideOne(null, 1).verdict + '/' + typeof consolidate('x', 'y').applied; } catch { return 'THREW'; } })(), (() => { try { return decideOne(null, 1).verdict === 'DECAY' && typeof consolidate('x', 'y').applied === 'boolean'; } catch { return false; } })());

const held = cases.every((c) => c.held);
const result = { kind: 'memory-keep-redteam', v: 1,
  rule: 'a crown and a sole cover are never dropped; the only forgetting is merge (loses nothing) or a prune the recall gate has cleared; everything fails closed',
  crowding: d.crowding, tau: d.tau, cases: cases.length, held, results: cases };
const text = canonical(result) + '\n';

if (process.argv.includes('--check')) {
  const committed = existsSync(OUT) ? readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (committed !== text) { console.error('the receipt does NOT reproduce'); process.exit(1); }
  console.log('REPRODUCED — ' + result.cases + ' cases, all held: ' + result.held); process.exit(result.held ? 0 : 1);
}
mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, text);
for (const c of cases) console.log((c.held ? 'HELD  ' : 'BROKE ') + c.name.slice(0, 60).padEnd(62) + ' → ' + c.got);
console.log('\n' + (held ? 'the memory kept what it had to' : 'A CASE BROKE') + ' — ' + cases.length + ' cases → receipts/redteam.json');
process.exit(held ? 0 : 1);
