#!/usr/bin/env node
// tools/rank.mjs — rank a real memory directory by the WIPER field (READ-ONLY).
// Prints one TSV row per memory: verdict \t salience \t g \t bytes \t id — sorted by salience descending.
// Guides index compaction: high-salience = keep prominent, DECAY/low = compress to a bare pointer. Changes nothing.
import { loadStore } from '../src/store.mjs';
import { decide, salience } from '../src/field.mjs';

const memDir = process.argv[2];
const budget = Number(process.argv[3]) || 24000;
if (!memDir) { console.error('usage: node tools/rank.mjs <memoryDir> [budgetBytes]'); process.exit(2); }
const params = { budgetBytes: budget };
const store = loadStore(memDir, Date.now(), params);
const r = decide(store, params);
const byId = new Map(store.map((m) => [m.id, m]));
const rows = r.decisions.map((d) => ({ ...d, sal: salience(byId.get(d.id), params), bytes: (byId.get(d.id) || {}).bytes || 0 }));
rows.sort((a, b) => b.sal - a.sal || b.g - a.g);
for (const d of rows) console.log(`${d.verdict}\t${d.sal}\t${d.g}\t${d.bytes}\t${d.id}`);
const c = r.summary;
console.error(`\n${store.length} memories · ${Object.entries(c).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(' · ')}`);
