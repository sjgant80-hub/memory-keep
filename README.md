# MEMORY KEEP

### ▶ Live: **https://sjgant80-hub.github.io/memory-keep/**

A memory that decides what to **keep**. Every memory is a token in an entropy field; an entropy-weighted
gate **keeps, strengthens, decays, merges or prunes** each one — and the change is accepted only if
**held-out recall holds** and no crown fact is lost. Forgetting, made provable, re-runnable and reversible.

> WIPER — **Weighted Information Pruning via Entropy Regulation** — is Gary W. Floyd's entropy-guided gate for
> deciding which tokens survive transformer attention. This build turns the **gate** onto a different
> substrate: a memory store. (It is not Gary's transformer kernel, and makes no claim about transformers —
> see [`NOTICE`](NOTICE).)

## Why it exists

An AI system's memory only ever *grows*. Indexes overflow, the least-used context silently falls off the end
of what loads, and nothing decides — on the record — what was worth keeping. WIPER gives memory a regulator.

## How it works

Each memory has a **salience** (⚑ flags + how often it is recalled + how linked + recency) and a
**redundancy** (how much it overlaps its neighbours). The keep-logit is

```
g = salience·κ₂ − redundancy·κ₃
```

and the field's threshold **τ** rises as the store fills past its byte budget (WIPER's progressive schedule).
So a small store keeps everything; a crowded one demotes the middle and prunes only the near-empty-and-covered.

- **CROWN** — a ⚑⚑⚑ memory: kept no matter what.
- **STRENGTHEN** — high salience and recently recalled: promoted.
- **KEEP** — above the schedule τ, *or* a **keep-one** sole cover (a fact with no other copy is never dropped).
- **MERGE** — a near-duplicate with a stronger twin: folded in (loses nothing).
- **DECAY** — the middle: demoted from the hot index, the file kept.
- **PRUNE** — only the near-empty *and* covered-elsewhere.

Then the **recall gate** decides whether the plan is even allowed: it is applied only if a held-out recall
probe answers at least as many questions *after* as before, **no crown is lost, and every pruned fact is
covered elsewhere**. Otherwise it is refused and the store is left exactly as it was. Integer-only and
deterministic, so the whole consolidation — and its receipt — is byte-reproducible.

## Run it

```bash
node run.mjs                                         # a 30-second demo: watch the field decide as the store fills
node tools/consolidate-run.mjs <memoryDir> --budget 90000 --full   # propose over a real memory dir (READ-ONLY)
```

`consolidate-run.mjs` **never writes to the memory directory** — it only proposes and prints a receipt, so a
wrong guess can never cost a memory. Run over the estate's own 322-memory store it finds the near-duplicate
verifiers (e.g. `kar-canon` → `kar-tally`), proposes merges and demotions, and the recall gate refuses any plan
that would dip recall — nothing is applied unless recall holds.

## Proof it holds (all re-runnable; CI runs them)

- **`node attack-kit/redteam.mjs --check`** — 6 cases, byte-identical receipt: a ⚑⚑⚑ crown and a sole-cover
  fact survive maximum prune pressure; a near-duplicate merges; the gate refuses a plan that loses recall; a
  **forged** plan that prunes the crown is refused (`crownLost`); malformed input fails closed.
- **`node witness-all.mjs`** — mutation + fuzz gate over `field.mjs`, `recall-gate.mjs`, `consolidate.mjs`:
  **CLEAN, 84/90 killed**, 6 reviewed-equivalent (each with a written reason in `witness.baseline.json`). The
  fuzz first caught real total-ness gaps (toxic getters, param spreads) before the gate ran; fixed, then gated.
- **`node --test test/*.test.mjs`** — 67 unit + boundary + hostile-input suites.

## Where it sits

Memory Keep is the **retention** layer of a Gary-grounded sovereign memory: **WIPER** decides what to keep,
the **recall gate** decides what may be forgotten, a hash-chained ledger is the audit. Credits in
[`NOTICE`](NOTICE) — WIPER and GEP are Gary W. Floyd (Lumiea / ThunderStruck); compression lineage Thomas
Frumkin (Konomi). MIT licensed.
