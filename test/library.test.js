import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_DECK, UserError } from '../lib/core.js';
import { memoryStorage } from '../lib/store.js';
import { createLibrary } from '../lib/library.js';

const FULL = /storage is full/;
const deckA = structuredClone(EMPTY_DECK);
const deckB = { ...structuredClone(EMPTY_DECK), camera: { ...EMPTY_DECK.camera, zoom: 2 } };

/** memoryStorage whose setItem throws QuotaExceededError once total stored length would pass the limit. */
function quotaStorage(limit) {
  const m = new Map();
  const total = (skip) => [...m].reduce((n, [k, v]) => n + (k === skip ? 0 : k.length + v.length), 0);
  return {
    m,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      if (total(k) + k.length + String(v).length > limit) throw new DOMException('full', 'QuotaExceededError');
      m.set(k, String(v));
    },
    removeItem: (k) => { m.delete(k); },
  };
}
const clock = () => { let t = 0; return () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++t)); };
const docKeys = (s) => [...s.m.keys()].filter((k) => k.startsWith('celldeck:doc:'));

test('save then list and load', () => {
  const lib = createLibrary(memoryStorage());
  const e = lib.save(deckA, { name: 'Mine' });
  assert.match(e.id, /^doc-[0-9a-z]{10}$/);
  assert.deepEqual(lib.list(), [e]);
  assert.deepEqual(lib.load(e.id), deckA);
});

test('list is newest first', () => {
  const lib = createLibrary(memoryStorage(), { now: clock() });
  lib.save(deckA, { name: 'one' });
  lib.save(deckA, { name: 'two' });
  assert.deepEqual(lib.list().map((e) => e.name), ['two', 'one']);
});

test('names are trimmed, 1-60 chars, found ignoring case', () => {
  const lib = createLibrary(memoryStorage());
  assert.equal(lib.save(deckA, { name: '  mine ' }).name, 'mine');
  assert.throws(() => lib.save(deckA, { name: '   ' }), UserError);
  assert.throws(() => lib.save(deckA, { name: 'x'.repeat(61) }), UserError);
  lib.save(deckA, { name: 'x'.repeat(60) });
  assert.equal(lib.find(' MINE ').name, 'mine');
  assert.equal(lib.find('nope'), null);
});

test('a taken name needs the document id; id overwrites and keeps it', () => {
  const lib = createLibrary(memoryStorage());
  const e = lib.save(deckA, { name: 'Mine' });
  assert.throws(() => lib.save(deckB, { name: 'MINE' }), UserError);
  const e2 = lib.save(deckB, { name: 'MINE', id: e.id });
  assert.equal(e2.id, e.id);
  assert.equal(lib.list().length, 1);
  assert.deepEqual(lib.load(e.id), deckB);
  assert.equal(lib.save(deckB, { name: 'Renamed', id: e.id }).id, e.id);
  assert.equal(lib.list()[0].name, 'Renamed');
});

test('rename and remove', () => {
  const s = memoryStorage();
  const lib = createLibrary(s);
  const a = lib.save(deckA, { name: 'a' });
  const b = lib.save(deckA, { name: 'b' });
  assert.throws(() => lib.rename(b.id, ' A '), UserError);
  lib.rename(b.id, 'c');
  assert.equal(lib.find('c').id, b.id);
  lib.remove(a.id);
  assert.deepEqual(lib.list().map((e) => e.name), ['c']);
  assert.equal(s.getItem(`celldeck:doc:${a.id}`), null);
  assert.throws(() => lib.load(a.id), UserError);
});

test('a save that does not fit throws the full note and changes nothing', () => {
  const s = quotaStorage(2000);
  const lib = createLibrary(s);
  const a = lib.save(deckA, { name: 'a' });
  const before = [...s.m];
  const big = { ...deckA, scene: { ...deckA.scene, stage: { ...deckA.scene.stage, description: 'x'.repeat(4000) } } };
  assert.throws(() => lib.save(big, { name: 'big' }), FULL);
  assert.throws(() => lib.save(big, { name: 'a', id: a.id }), FULL);
  assert.deepEqual([...s.m], before);
  assert.deepEqual(lib.list(), [a]);
  assert.deepEqual(lib.load(a.id), deckA);
});

test('index write failing leaves no orphan document key', () => {
  const s = quotaStorage(Infinity);
  const lib = createLibrary(s);
  const a = lib.save(deckA, { name: 'a' });
  const set = s.setItem;
  s.setItem = (k, v) => { if (k === 'celldeck:docs') throw new DOMException('full', 'QuotaExceededError'); set(k, v); };
  assert.throws(() => lib.save(deckB, { name: 'b' }), FULL);
  assert.throws(() => lib.save(deckB, { name: 'a', id: a.id }), FULL);
  s.setItem = set;
  assert.deepEqual(docKeys(s), [`celldeck:doc:${a.id}`]);
  assert.equal(lib.list().length, 1);
  assert.deepEqual(lib.load(a.id), deckA);
});

test('a broken document still lists; load names it', () => {
  const s = memoryStorage();
  const lib = createLibrary(s);
  const e = lib.save(deckA, { name: 'Oops' });
  s.setItem(`celldeck:doc:${e.id}`, '{not json');
  assert.throws(() => lib.load(e.id), /Oops/);
  assert.equal(lib.list().length, 1);
  lib.remove(e.id);
  assert.equal(lib.list().length, 0);
});
