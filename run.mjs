#!/usr/bin/env node
// run.mjs — a 30-second demo: watch an entropy field decide what a memory keeps as the store fills.
import { decide, crowding, tau } from './src/field.mjs';
import { consolidate } from './src/consolidate.mjs';

const STORE = [
  { id: 'the-wedge', crowns: 3, recalls: 9, links: 12, ageDays: 2, bytes: 1800, redundancy: 40, coverCount: 1 },
  { id: 'authn-proof', crowns: 2, recalls: 3, links: 8, ageDays: 3, bytes: 1600, redundancy: 180, coverCount: 2 },
  { id: 'experiment-a', crowns: 0, recalls: 1, links: 2, ageDays: 200, bytes: 900, redundancy: 300, coverCount: 3 },
  { id: 'experiment-b', crowns: 0, recalls: 0, links: 2, ageDays: 220, bytes: 850, redundancy: 760, dupOf: 'experiment-a', coverCount: 3 },
  { id: 'stale-note', crowns: 0, recalls: 0, links: 0, ageDays: 300, bytes: 700, redundancy: 120, coverCount: 4 },
  { id: 'one-of-a-kind', crowns: 0, recalls: 0, links: 0, ageDays: 400, bytes: 500, redundancy: 0, coverCount: 1 },
];
const probes = [{ q: 'the wedge', hits: ['the-wedge'] }, { q: 'the experiment', hits: ['experiment-a', 'experiment-b'] }, { q: 'the one-off', hits: ['one-of-a-kind'] }];

for (const budget of [24000, 9000]) {
  const p = { budgetBytes: budget };
  const r = decide(STORE, p);
  console.log(`\n── byte budget ${budget.toLocaleString()} · crowding ${crowding(STORE, p)}‰ · τ ${tau(crowding(STORE, p), p)} ──`);
  for (const d of r.decisions) console.log(`  ${d.verdict.padEnd(10)} ${d.id.padEnd(16)} g=${String(d.g).padStart(5)}  ${d.reason}`);
  const g = consolidate(STORE, probes, p).gate;
  console.log(`  gate: ${g.accept ? 'APPLIED' : 'REFUSED'} — recall ${g.recallAfter}‰ (was ${g.recallBefore}‰), crownLost ${g.crownLost}`);
}
console.log('\nthe crown and the one-of-a-kind are kept in both; the duplicate merges; the middle decays as the store fills.\n');
