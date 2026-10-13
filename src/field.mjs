// ════════════════════════════════════════════════════════════════
// field.mjs — WIPER turned onto MEMORY. Pure, total, integer-only, gated.
//
// Gary W. Floyd's WIPER (Weighted Information Pruning via Entropy Regulation, Dec 2025) decides which tokens
// survive transformer attention through an entropy-guided gate:
//     g = σ(E_t·κ₁ + α·salience·κ₂ − β·S_prev·κ₃),   keep if g ≥ τ,   with a KEEP-ONE rule so attention is
// never empty. τ rises across layers → progressive pruning. (WIPER is a theoretical transformer proposal; this
// is NOT that CUDA kernel — it is a faithful rendering of WIPER's GATE onto a different substrate: a memory store.)
//
// Here every MEMORY is a token in the field:
//   · salience(m)  — the α·A term: ⚑ flags + how often recalled + how linked + recency. High ⇒ kept, strengthened.
//   · redundancy(m)— the β·‖∇S‖ damping: how much this memory overlaps its neighbours (its local gradient).
//                    High ⇒ a near-duplicate ⇒ merge the weaker into the stronger.
//   · crowding(S)  — the field entropy of the WHOLE store: total bytes vs the store's byte budget. Drives τ, the
//                    WIPER layer schedule: a small store keeps everything; an overflowing one prunes hard.
//   · g(m)         — the keep-logit:  E_t·κ₁ + salience·κ₂ − redundancy·κ₃.
//
// KEEP-ONE, turned into CROWN-PROTECT: a ⚑⚑⚑ memory, or any memory that is the SOLE cover of a fact, is kept
// regardless of g. The store can only ever forget what is safe to forget — fail-closed memory. Integer-only and
// deterministic: the same store gives the same verdicts on every machine, so a consolidation is re-runnable.
// ════════════════════════════════════════════════════════════════

// Gary's reference gate constants (κ₁=5, κ₂=2, κ₃=1) set the SHAPE. WIPER's PRUNING is driven by τ rising across
// layers, not by the gate logit — so here the gate g ranks a memory by salience·κ₂ − redundancy·κ₃, and the field
// strength E_t = σ(k(S_prev − c)) lives in τ (the layer schedule): τ turns on as the store crowds past the centre
// c, demoting the middle and pruning only the near-empty-and-covered. salience dominates; redundancy damps.
export const DEFAULTS = Object.freeze({
  budgetBytes: 24000,     // the store's byte budget (the estate index limit WIPER regulates toward)
  c: 700, k: 3,           // E_t = sigmoid(k·(crowding − c)): the field turns on as the store passes ~70% full
  k2: 5, k3: 3,           // κ₂ (salience, dominant), κ₃ (redundancy damping)
  tauBase: 1200, tauSlope: 4,          // τ = tauBase + max(0, crowding − c)·tauSlope  (the WIPER schedule, rising)
  tauStrong: 2600, tauPrune: 700,      // absolute g cutoffs: promote above tauStrong; only ever prune below tauPrune
  crownFloor: 3,          // ⚑⚑⚑ (3+ flags) ⇒ never pruned
  wRecall: 90, wLink: 40, wRecency: 500, recencyDecayPerDay: 8, crownWeight: 320,
  mergeRedundancy: 650,   // redundancy ‰ at/above which a memory with a stronger twin is MERGED
});

const isInt = (x) => Number.isInteger(x);
const nn = (x) => (isInt(x) && x > 0 ? x : 0);            // non-negative integer or 0
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
// Param-normalization, made total: spreading a caller's object can trigger a throwing getter, so guard it once.
const P = (params) => { try { return Object.assign({}, DEFAULTS, params && typeof params === 'object' ? params : {}); } catch { return Object.assign({}, DEFAULTS); } };

/** Integer "sigmoid" → permille [0,1000]: a clamped linear ramp through 500 at x=0. Monotone, total, float-free. */
export function sigmoidInt(x, slope) {
  const k = isInt(slope) && slope > 0 ? slope : 1;
  const v = 500 + x * k;                                  // slope in permille per unit of x
  return clamp(v, 0, 1000);
}

/** Crowding S of the whole store: total bytes as permille of the byte budget. >1000 ⇒ over budget. Total. */
export function crowding(store, params) {
  try {
    const p = P(params);
    const mems = Array.isArray(store) ? store : [];
    let total = 0;
    for (const m of mems) total += nn(m && m.bytes);
    const budget = p.budgetBytes > 0 ? p.budgetBytes : DEFAULTS.budgetBytes;
    return Math.floor((total * 1000) / budget);
  } catch { return 1000; }                                // unreadable store ⇒ treat as full (conservative)
}

/** The salience of one memory (the α·A term), permille [0,1000]. Crowns dominate; recall/link/recency add. Total. */
export function salience(m, params) {
  try {
    const p = P(params);
    if (!m || typeof m !== 'object') return 0;
    const crowns = nn(m.crowns), recalls = nn(m.recalls), links = nn(m.links), age = nn(m.ageDays);
    const fromCrowns = Math.min(crowns, 4) * p.crownWeight;             // each ⚑ is worth a lot; capped
    const fromRecall = Math.min(recalls * p.wRecall, 400);
    const fromLinks = Math.min(links * p.wLink, 300);
    const fromRecency = clamp(p.wRecency - age * p.recencyDecayPerDay, 0, p.wRecency);
    return clamp(fromCrowns + fromRecall + fromLinks + fromRecency, 0, 1000);
  } catch { return 0; }
}

/** The redundancy of one memory (the β·‖∇S‖ damping): permille [0,1000]. A near-duplicate with a stronger twin
 *  reads high; a unique memory reads 0. The store supplies it (store.mjs measures overlap); junk ⇒ 0. Total. */
export function redundancy(m) {
  try { return m && typeof m === 'object' ? clamp(nn(m.redundancy), 0, 1000) : 0; } catch { return 0; }
}

/** Is this memory the SOLE cover of its fact? (nothing else in the store carries it ⇒ keep-one). Total. */
function soleCover(m) {
  try { return !m || !isInt(m.coverCount) ? true : m.coverCount <= 1; } catch { return true; }
}

/** The field strength E_t = σ(k(S_prev − c)) — how "on" the field is at this crowding, permille. Display + τ. Total. */
export function fieldStrength(crowd, params) {
  const p = P(params);
  const S = isInt(crowd) ? crowd : 1000;
  return sigmoidInt(S - p.c, p.k);
}

/** The keep-logit g for one memory: salience·κ₂ − redundancy·κ₃ (importance minus overlap). Integer, total. */
export function gate(m, crowd, params) {
  try {
    const p = P(params);
    return salience(m, p) * p.k2 - redundancy(m) * p.k3;
  } catch { return -1 << 30; }                                        // unreadable ⇒ maximally low (but keep-one guards)
}

/** τ for this crowding — the WIPER layer schedule, rising as the store fills past the centre c. Integer, total. */
export function tau(crowd, params) {
  const p = P(params);
  const S = isInt(crowd) ? crowd : 1000;
  return p.tauBase + Math.max(0, S - p.c) * p.tauSlope;
}

/**
 * Decide one memory's fate against the field. Returns { verdict, g, tau, salience, redundancy, reason, into? }.
 * verdict ∈ CROWN | STRENGTHEN | KEEP | MERGE | DECAY | PRUNE.
 *   CROWN      — a ⚑⚑⚑ memory (crowns ≥ crownFloor): kept no matter what.
 *   STRENGTHEN — high g AND recently recalled: promote / keep hot in the index.
 *   KEEP       — g at or above the schedule τ, OR a low-salience SOLE cover (keep-one: its fact lives nowhere else).
 *   MERGE      — a near-duplicate (redundancy high) with a stronger twin, AND NOT a sole cover: fold into the twin.
 *   DECAY      — middling g: demote (drop from the hot index to file-only / shorten), never delete.
 *   PRUNE      — low g AND the fact is covered elsewhere: safe to drop. A sole cover is NEVER pruned.
 * Two distinct WIPER guards: CROWN = the salience ceiling; keep-one = a fact with no other copy. Both fail-closed.
 */
export function decideOne(m, crowd, params) {
  const p = P(params);
  const g = gate(m, crowd, p), t = tau(crowd, p), sal = salience(m, p), red = redundancy(m);
  const base = { g, tau: t, salience: sal, redundancy: red };
  try {
    const crowns = m && isInt(m.crowns) ? m.crowns : 0;
    const recalls = m && isInt(m.recalls) && m.recalls > 0 ? m.recalls : 0;
    const dupOf = m && typeof m.dupOf === 'string' ? m.dupOf : '';
    const sole = soleCover(m);                                         // coverCount ≤ 1 ⇒ the only copy of its fact
    if (crowns >= p.crownFloor) return { verdict: 'CROWN', ...base, reason: 'crown (⚑⚑⚑) — never pruned' };
    if (!m || typeof m !== 'object') return { verdict: 'DECAY', ...base, reason: 'unreadable memory — demote, never delete (fail-closed)' };
    if (!sole && red >= p.mergeRedundancy && dupOf) {
      return { verdict: 'MERGE', into: dupOf, ...base, reason: 'near-duplicate (redundancy ' + red + '‰) of a stronger memory — fold into ' + dupOf };
    }
    if (g >= p.tauStrong && recalls > 0) return { verdict: 'STRENGTHEN', ...base, reason: 'high salience and recently recalled — promote' };
    if (g >= t) return { verdict: 'KEEP', ...base, reason: 'at or above the schedule τ (' + t + ') — kept' };
    if (sole) return { verdict: 'KEEP', ...base, reason: 'keep-one — the sole cover of its fact, kept though low-salience' };
    if (g < p.tauPrune) return { verdict: 'PRUNE', ...base, reason: 'low salience and the fact is covered elsewhere — safe to drop' };
    return { verdict: 'DECAY', ...base, reason: 'middling salience — demote from the hot index, keep the file' };
  } catch { return { verdict: 'DECAY', ...base, reason: 'unreadable memory — demote, never delete (fail-closed)' }; }
}

/** Decide the whole store. Returns { crowding, tau, decisions:[{id, ...decideOne}], summary:{counts}, kept, dropped }. Total. */
export function decide(store, params) {
  const p = P(params);
  const mems = Array.isArray(store) ? store : [];
  const crowd = crowding(mems, p), t = tau(crowd, p);
  const decisions = [];
  const counts = { CROWN: 0, STRENGTHEN: 0, KEEP: 0, MERGE: 0, DECAY: 0, PRUNE: 0 };
  for (let i = 0; i < mems.length; i++) {
    const m = mems[i];
    const d = decideOne(m, crowd, p);
    let id = 'mem#' + i;
    try { if (m && typeof m === 'object' && typeof m.id === 'string') id = m.id; } catch { /* toxic id ⇒ positional */ }
    decisions.push({ id, ...d });
    if (counts[d.verdict] !== undefined) counts[d.verdict]++;
  }
  const kept = counts.CROWN + counts.STRENGTHEN + counts.KEEP;
  const dropped = counts.MERGE + counts.PRUNE;
  return { crowding: crowd, tau: t, decisions, summary: counts, kept, dropped };
}
