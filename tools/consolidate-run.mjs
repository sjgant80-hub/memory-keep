#!/usr/bin/env node
// tools/consolidate-run.mjs — run the consolidation over a REAL memory directory and emit a receipt.
//
// READ-ONLY. It never writes to, renames, or deletes anything in the memory directory. It reads the .md files,
// scores them with the WIPER field, gates the plan on recall, and prints (and optionally writes) a byte-reproducible
// receipt of what it WOULD keep / strengthen / decay / merge / prune and why. Applying a plan to the real store is a
// separate, human, reversible step — this tool only proposes, so a wrong guess can never cost a memory.
//
//   node tools/consolidate-run.mjs <memoryDir> [--budget N] [--out receipts/real-run.json] [--full]
//
// Default probes are conservative: one per memory (hits:[its own id]). Under that probe set the recall gate will
// REFUSE any PRUNE (a deleted memory fails its own probe), so by default the tool proposes only merges and demotions
// and never deletion. To let it clear a prune you must supply topic probes proving the fact survives elsewhere.
import { loadStore } from '../src/store.mjs';
import { receipt, consolidate, canonical } from '../src/consolidate.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
const memDir = args.find((a) => !a.startsWith('--'));
const flag = (name, def) => { const i = args.indexOf(name); return i !== -1 ? args[i + 1] : def; };
if (!memDir) { console.error('usage: node tools/consolidate-run.mjs <memoryDir> [--budget N] [--out FILE] [--full]'); process.exit(2); }

const budget = Number(flag('--budget', 24000)) || 24000;
const params = { budgetBytes: budget };
const now = Date.now();
const store = loadStore(memDir, now, params);
if (store.length === 0) { console.error('no .md memories found in ' + memDir); process.exit(1); }

const probes = store.map((m) => ({ q: m.id, hits: [m.id] }));   // conservative: each memory is its own probe
const rc = receipt(store, probes, params);
const r = consolidate(store, probes, params);

console.log(`\nmemory-keep · ${store.length} memories · budget ${budget.toLocaleString()} B · crowding ${rc.store.crowding}‰ · τ ${rc.store.tau}`);
console.log('  ' + Object.entries(rc.summary).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(' · '));
console.log(`  gate: ${r.gate.accept ? 'APPLIED' : 'REFUSED'} — ${r.gate.reason}`);
if (args.includes('--full')) for (const d of r.decisions) console.log(`    ${d.verdict.padEnd(10)} ${d.id.padEnd(34)} g=${String(d.g).padStart(5)}  ${d.reason}`);
else for (const d of r.decisions.filter((x) => x.verdict === 'MERGE' || x.verdict === 'DECAY' || x.verdict === 'PRUNE')) console.log(`    ${d.verdict.padEnd(10)} ${d.id.padEnd(34)} ${d.reason}`);

const out = flag('--out', null);
if (out) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, canonical(rc) + '\n'); console.log(`\nreceipt → ${out}`); }
console.log('\n(read-only — nothing in the memory directory was changed)');
