// ════════════════════════════════════════════════════════════════
// consolidate.mjs — tie WIPER (what to drop) to the recall gate (are we allowed to) and emit a receipt.
//
// A consolidation is a PROPOSAL until the gate accepts it. The receipt is byte-reproducible: re-run on the same
// store and probes and it is identical, so what the memory kept / decayed / merged / pruned — and WHY — is proof,
// not a claim. When the gate REFUSES, the plan is not applied and the receipt says so; the store is never
// mutated here (writing is a separate, reversible step in tools/consolidate-run.mjs). Pure, total, deterministic.
// ════════════════════════════════════════════════════════════════

import { decide } from './field.mjs';
import { gateConsolidation } from '../gate/recall-gate.mjs';

/** Run a full consolidation: decide the field, gate it, assemble the result. decide() and gateConsolidation()
 *  each normalize params internally, so none is normalized here. Total. */
export function consolidate(store, probes, params) {
  const field = decide(store, params);
  const gate = gateConsolidation(store, field.decisions, probes, params);
  const applied = gate.accept;                            // only an accepted plan is ever applied downstream
  return { crowding: field.crowding, tau: field.tau, summary: field.summary, kept: field.kept, dropped: field.dropped, decisions: field.decisions, gate, applied };
}

/** Canonical JSON (sorted keys) → byte-identical across machines/runs. Same as the estate's other receipts. Total:
 *  a property whose getter throws serializes as null rather than taking the whole receipt down. */
export function canonical(v) {
  try {
    if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => { let val; try { val = v[k]; } catch { val = null; } return JSON.stringify(k) + ':' + canonical(val); }).join(',') + '}';
  } catch { return 'null'; }
}

/** A compact, byte-reproducible receipt of the consolidation (the decisions, the gate verdict, the field state). */
export function receipt(store, probes, params) {
  const r = consolidate(store, probes, params);
  const rows = r.decisions.map((d) => ({ id: d.id, verdict: d.verdict, g: d.g, salience: d.salience, redundancy: d.redundancy, reason: d.reason }));
  return {
    kind: 'memory-keep-receipt', v: 1,
    rule: 'WIPER keep-gate (salience·κ₂ + field·κ₁ − redundancy·κ₃ vs τ), crown-protected keep-one; applied only if recall holds',
    store: { memories: Array.isArray(store) ? store.length : 0, crowding: r.crowding, tau: r.tau },
    summary: r.summary, kept: r.kept, dropped: r.dropped,
    gate: r.gate, applied: r.applied,
    decisions: rows,
  };
}

/** The receipt as its canonical text (newline-terminated), for writing / byte-comparison. */
export function receiptText(store, probes, params) {
  return canonical(receipt(store, probes, params)) + '\n';
}
