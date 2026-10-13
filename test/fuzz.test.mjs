import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as field from '../src/field.mjs';
import * as gate from '../gate/recall-gate.mjs';
import * as con from '../src/consolidate.mjs';
import { parseMemory, withOverlap } from '../src/store.mjs';

// Hostile inputs: the decision kernels are PURE and TOTAL — they must never throw, only fail closed.
const toxic = { get crowns() { throw new Error('boom'); }, get id() { throw new Error('boom'); }, get bytes() { throw new Error('boom'); } };
const circular = {}; circular.self = circular;
const JUNK = [undefined, null, NaN, Infinity, -1, 0, '', 'x', 1e9, true, false, [], {}, [null], [toxic], toxic, circular,
  { crowns: 'x', recalls: {}, links: [], ageDays: -5, bytes: 'big', coverCount: -1, redundancy: 1e9, dupOf: 42 },
  { bytes: Number.MAX_SAFE_INTEGER }, [{ id: toxic }], [{ verdict: 'PRUNE' }]];

test('field kernel never throws on any junk', () => {
  for (const j of JUNK) {
    assert.doesNotThrow(() => field.sigmoidInt(j, j));
    assert.doesNotThrow(() => field.crowding(j, j));
    assert.doesNotThrow(() => field.salience(j, j));
    assert.doesNotThrow(() => field.redundancy(j));
    assert.doesNotThrow(() => field.fieldStrength(j, j));
    assert.doesNotThrow(() => field.gate(j, j, j));
    assert.doesNotThrow(() => field.tau(j, j));
    assert.doesNotThrow(() => field.decideOne(j, j, j));
    assert.doesNotThrow(() => field.decide(j, j));
  }
});

test('field always returns a known verdict', () => {
  const VERDICTS = new Set(['CROWN', 'STRENGTHEN', 'KEEP', 'MERGE', 'DECAY', 'PRUNE']);
  for (const j of JUNK) assert.ok(VERDICTS.has(field.decideOne(j, 100, {}).verdict));
});

test('recall gate never throws and always returns a boolean accept', () => {
  for (const a of JUNK) for (const b of [[], JUNK, null]) {
    assert.doesNotThrow(() => gate.applyPlan(a));
    const g = gate.gateConsolidation(a, b, a);
    assert.equal(typeof g.accept, 'boolean');
  }
});

test('consolidate / receipt / receiptText never throw', () => {
  for (const j of JUNK) {
    assert.doesNotThrow(() => con.consolidate(j, j));
    assert.doesNotThrow(() => con.receipt(j, j));
    assert.doesNotThrow(() => con.receiptText(j, j));
    assert.doesNotThrow(() => con.canonical(j));
  }
});

test('store.parseMemory never throws, always yields a record with an id', () => {
  for (const j of ['', 'no frontmatter', '---\nname: x\n---\nbody ⚑⚑ [[a]] [[b]]', '---\nbroken', null]) {
    const r = parseMemory('/some/path-' + String(j).slice(0, 4) + '.md', j, 0);
    assert.equal(typeof r.id, 'string');
    assert.ok(r.id.length > 0);
  }
});

test('store.withOverlap never throws on empty / junk', () => {
  for (const j of [[], null, undefined, [{}], [parseMemory('/a.md', '---\nname: a\n---\n[[x]]', 0)]]) {
    assert.doesNotThrow(() => withOverlap(j));
  }
});
