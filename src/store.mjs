// ════════════════════════════════════════════════════════════════
// store.mjs — the adapter: a directory of memory .md files → the normalized records field.mjs judges.
//
// This is I/O-shaping, not decision logic (so it is value-tested, not mutation-gated — the DECISION kernel is
// field.mjs + recall-gate.mjs). It reads each memory's frontmatter and body and measures the salience inputs that
// are actually observable — ⚑ flags, [[links]], age, bytes — and an overlap pass that gives each memory its
// redundancy, its nearest twin (dupOf), and a coverCount. It is deliberately CONSERVATIVE: when overlap is
// unclear, coverCount stays 1, which makes the memory a sole cover, which makes it crown-protected. Unsure ⇒ keep.
// ════════════════════════════════════════════════════════════════

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { salience, DEFAULTS } from './field.mjs';

const DAY = 86400000;

/** Count ⚑ (crown) marks in a string. */
const crownCount = (s) => (typeof s === 'string' ? (s.match(/⚑/g) || []).length : 0);
/** The [[link]] slugs in a body. */
const linkSlugs = (s) => (typeof s === 'string' ? Array.from(s.matchAll(/\[\[([^\]]+)\]\]/g), (m) => m[1].trim().toLowerCase()) : []);
/** Lower-case word tokens of a title/name, for overlap. */
const titleTokens = (s) => (typeof s === 'string' ? s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2) : []);

/** Parse one memory file → a raw record (before the overlap pass). Totally defensive. */
export function parseMemory(path, text, nowMs) {
  const t = typeof text === 'string' ? text : '';
  const fm = /^---\n([\s\S]*?)\n---/.exec(t);
  const front = fm ? fm[1] : '';
  const nameM = /(^|\n)name:\s*(.+)/.exec(front);
  const modM = /(^|\n)modified:\s*["']?([0-9T:\-.Z]+)/.exec(front);
  const descM = /(^|\n)description:\s*([\s\S]*?)(\n[a-z_]+:|$)/.exec(front);
  const id = nameM ? nameM[2].trim() : String(path).replace(/^.*[\\/]/, '').replace(/\.md$/, '');
  const now = Number.isFinite(nowMs) ? nowMs : 0;
  let ageDays = 0;
  if (modM) { const ms = Date.parse(modM[2]); if (Number.isFinite(ms) && now > 0) ageDays = Math.max(0, Math.floor((now - ms) / DAY)); }
  const crowns = Math.min(Math.max(crownCount(descM ? descM[2] : ''), crownCount(t)), 4);
  const linkSet = new Set(linkSlugs(t));
  const tokens = new Set(titleTokens(id));
  return { id, crowns, recalls: 0, links: linkSet.size, linkSet, tokens, ageDays, bytes: Buffer.byteLength(t, 'utf8') };
}

/** Jaccard overlap (permille) of two memories by links ∪ title tokens. Total. */
function overlap(a, b) {
  try {
    const A = new Set([...(a.linkSet || []), ...(a.tokens || [])]), B = new Set([...(b.linkSet || []), ...(b.tokens || [])]);
    if (A.size === 0 || B.size === 0) return 0;
    let inter = 0; for (const x of A) if (B.has(x)) inter++;
    const uni = A.size + B.size - inter;
    return uni > 0 ? Math.floor((inter * 1000) / uni) : 0;
  } catch { return 0; }
}

/** The overlap pass: give each raw record its redundancy, dupOf (stronger twin), and coverCount. Conservative. */
export function withOverlap(raw, params) {
  const p = { ...DEFAULTS, ...(params && typeof params === 'object' ? params : {}) };
  const recs = Array.isArray(raw) ? raw : [];
  const sal = recs.map((r) => salience(r, p));
  const coverThresh = 300;                                // ≥30% overlap counts as "covers the same ground"
  return recs.map((r, i) => {
    let bestRed = 0, dupOf = null, cover = 1;
    for (let j = 0; j < recs.length; j++) {
      if (j === i) continue;
      const o = overlap(r, recs[j]);
      if (o >= coverThresh) cover++;
      if (o > bestRed) { bestRed = o; if (sal[j] >= sal[i]) dupOf = recs[j].id; }  // twin must be at least as strong
    }
    const { linkSet, tokens, ...clean } = r;             // drop the working sets from the record the kernel sees
    return { ...clean, redundancy: bestRed, dupOf, coverCount: cover };
  });
}

/** Load a memory directory → normalized records ready for field.decide. `nowMs` is passed in (deterministic). */
export function loadStore(memDir, nowMs, params) {
  const raw = [];
  let names = [];
  try { names = readdirSync(memDir).filter((f) => f.endsWith('.md') && f !== 'MEMORY.md'); } catch { return []; }
  for (const f of names) {
    const path = join(memDir, f);
    try { const text = readFileSync(path, 'utf8'); raw.push(parseMemory(path, text, nowMs)); } catch { /* skip unreadable */ }
  }
  return withOverlap(raw, params);
}
