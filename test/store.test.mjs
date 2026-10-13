import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMemory, withOverlap } from '../src/store.mjs';

const NOW = Date.parse('2026-10-11T00:00:00.000Z');

test('parseMemory: id, crowns (⚑), unique links, age in days, bytes', () => {
  const text = '---\nname: foo-bar\ndescription: "⚑⚑ something important"\nmodified: 2026-10-01T00:00:00.000Z\n---\nbody [[alpha]] [[beta]] [[alpha]]';
  const r = parseMemory('/mem/foo-bar.md', text, NOW);
  assert.equal(r.id, 'foo-bar');
  assert.equal(r.crowns, 2);
  assert.equal(r.links, 2);        // alpha, beta — unique
  assert.equal(r.ageDays, 10);     // 2026-10-01 → 2026-10-11
  assert.ok(r.bytes > 0);
  assert.equal(r.recalls, 0);
});

test('parseMemory: id falls back to the filename when no frontmatter name', () => {
  const r = parseMemory('/mem/orphan.md', 'no frontmatter here', NOW);
  assert.equal(r.id, 'orphan');
});

test('parseMemory: crowns are capped at 4 even with many ⚑', () => {
  const r = parseMemory('/mem/x.md', '---\nname: x\ndescription: "⚑⚑⚑⚑⚑⚑⚑"\n---\n', NOW);
  assert.equal(r.crowns, 4);
});

test('withOverlap: two memories sharing all links read as redundant, cover each other, point to a twin', () => {
  const a = parseMemory('/mem/aa.md', '---\nname: aa\n---\n[[x]] [[y]] [[z]]', NOW);
  const b = parseMemory('/mem/bb.md', '---\nname: bb\n---\n[[x]] [[y]] [[z]]', NOW);
  const [ra, rb] = withOverlap([a, b]);
  assert.equal(ra.redundancy, 1000);
  assert.equal(ra.coverCount, 2);
  assert.equal(rb.coverCount, 2);
  assert.ok(ra.dupOf === 'bb' || rb.dupOf === 'aa');
});

test('withOverlap: a unique memory is a sole cover (coverCount 1) and points at no twin', () => {
  const a = parseMemory('/mem/lonely.md', '---\nname: lonely\n---\n[[unique-topic]]', NOW);
  const b = parseMemory('/mem/other.md', '---\nname: other\n---\n[[different]]', NOW);
  const [ra] = withOverlap([a, b]);
  assert.equal(ra.coverCount, 1);
  assert.equal(ra.dupOf, null);
  assert.equal(ra.redundancy, 0);
});
