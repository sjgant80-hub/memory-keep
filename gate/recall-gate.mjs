// ════════════════════════════════════════════════════════════════
// recall-gate.mjs — the proof-of-play for a consolidation. Pure, total, deterministic.
//
// WIPER tells us WHAT to drop; this gate decides whether we are ALLOWED to. A consolidation is accepted ONLY if,
// on a held-out recall probe, the store answers at least as many questions AFTER as before — and never loses a
// crown fact, and never prunes a fact nothing else covers. This is the estate's back-fold dream-gate rule, kept
// exactly: a change to memory is kept only if recall does not fall. Forgetting becomes provable and reversible.
//
// A probe is { q, hits:[ids] } — a question and the ids of the memories that answer it. A probe still "recalls"
// after consolidation if any of its answering memories survives, directly or by having been MERGED into a
// survivor (the fact lives on in the twin). Fail-closed: anything unreadable is treated as a recall loss.
// ════════════════════════════════════════════════════════════════

const isArr = Array.isArray;
const str = (x) => typeof x === 'string' && x.length > 0;

/** Apply a decision plan to a store → { survivors:Set<id>, mergedInto:Map<id,targetId> }. Total.
 *  CROWN/STRENGTHEN/KEEP/DECAY survive (DECAY is demoted, not deleted); MERGE folds into its target; PRUNE is gone. */
export function applyPlan(decisions) {
  const survivors = new Set(), mergedInto = new Map();
  try {
    for (const d of isArr(decisions) ? decisions : []) {
      if (!d || typeof d !== 'object' || !str(d.id)) continue;
      const v = d.verdict;
      if (v === 'CROWN' || v === 'STRENGTHEN' || v === 'KEEP' || v === 'DECAY') survivors.add(d.id);
      else if (v === 'MERGE') { if (str(d.into)) mergedInto.set(d.id, d.into); else if (str(d.reason)) { const m = /fold into (\S+)/.exec(d.reason); if (m) mergedInto.set(d.id, m[1]); } }
      // PRUNE: not added to survivors
    }
  } catch { /* total */ }
  return { survivors, mergedInto };
}

/** Is memory id still recallable after the plan? (survives, or merged into something that survives). Iterative with
 *  a visited-set so a cyclic merge chain terminates in false rather than looping. Total. */
function recallable(id, survivors, mergedInto) {
  let cur = id; const seen = new Set();
  while (str(cur) && !seen.has(cur)) {
    if (survivors.has(cur)) return true;
    seen.add(cur);
    cur = mergedInto.get(cur);
  }
  return false;
}

/** Fraction of probes (in permille) whose answer is still reachable among `reachable(id)`. Total. */
function recallScore(probes, reach) {
  const ps = isArr(probes) ? probes : [];
  if (ps.length === 0) return 1000;                       // nothing to recall ⇒ trivially 100%
  let hit = 0;
  for (const p of ps) {
    try { if ((isArr(p && p.hits) ? p.hits : []).some((id) => reach(id))) hit++; } catch { /* a bad probe counts as a miss */ }
  }
  return Math.floor((hit * 1000) / ps.length);
}

/**
 * Gate a consolidation. → { accept, recallBefore, recallAfter, crownLost, uncoveredPruned, reason }.
 * Accept ONLY if recallAfter ≥ recallBefore AND no crown dropped AND no uncovered fact pruned. Fail-closed.
 *   store     — the original memories [{ id, crowns, coverCount, ... }]
 *   decisions — the plan from field.decide(store).decisions
 *   probes    — held-out recall questions [{ q, hits:[ids] }]
 */
export function gateConsolidation(store, decisions, probes, params) {
  try {
    const mems = isArr(store) ? store : [];
    const byId = new Map();
    for (const m of mems) if (m && typeof m === 'object' && str(m.id)) byId.set(m.id, m);
    const { survivors, mergedInto } = applyPlan(decisions);

    // recall before: an answer exists in the original store at all
    const existed = (id) => byId.has(id);
    const recallBefore = recallScore(probes, existed);
    // recall after: the answer is still reachable
    const reach = (id) => recallable(id, survivors, mergedInto);
    const recallAfter = recallScore(probes, reach);

    // crowns must never be dropped
    let crownLost = 0;
    for (const d of isArr(decisions) ? decisions : []) {
      if (!d || typeof d !== 'object') continue;
      const m = byId.get(d.id);
      const isCrown = m && Number.isInteger(m.crowns) && m.crowns >= ((params && params.crownFloor) || 3);
      if (isCrown && (d.verdict === 'PRUNE' || d.verdict === 'MERGE')) crownLost++;
    }
    // a PRUNE is only ever allowed when the fact is covered elsewhere (coverCount > 1)
    let uncoveredPruned = 0;
    for (const d of isArr(decisions) ? decisions : []) {
      if (!d || typeof d !== 'object' || d.verdict !== 'PRUNE') continue;
      const m = byId.get(d.id);
      const covered = m && Number.isInteger(m.coverCount) && m.coverCount > 1;
      if (!covered) uncoveredPruned++;
    }

    const accept = recallAfter >= recallBefore && crownLost === 0 && uncoveredPruned === 0;
    const reason = accept
      ? 'recall held (' + recallAfter + '‰ ≥ ' + recallBefore + '‰), no crown lost, every pruned fact covered'
      : crownLost > 0 ? 'REFUSED — ' + crownLost + ' crown fact(s) would be lost'
      : uncoveredPruned > 0 ? 'REFUSED — ' + uncoveredPruned + ' pruned fact(s) are covered nowhere else'
      : 'REFUSED — recall would fall (' + recallAfter + '‰ < ' + recallBefore + '‰)';
    return { accept, recallBefore, recallAfter, crownLost, uncoveredPruned, reason };
  } catch {
    return { accept: false, recallBefore: 0, recallAfter: 0, crownLost: -1, uncoveredPruned: -1, reason: 'REFUSED — the gate failed closed' };
  }
}
