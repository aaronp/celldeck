import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  EMPTY_DECK, INK, LIMITS, UserError, applyCommand, assertRoom, backdropLook, createRuntime, decodeDeckLink, elementLook,
  buildSteps, encodeDeckLink, newElement, newLink, parseDeck, syncRuntime,
} from '../lib/core.js';

const scene = EMPTY_DECK.scene;

test('every example deck still parses', () => {
  const decks = readdirSync('examples', { recursive: true }).map(String).filter((f) => f.endsWith('deck.json'));
  assert.ok(decks.length >= 2, decks.join());
  for (const f of decks) parseDeck(JSON.parse(readFileSync(join('examples', f), 'utf8')), f);
});

test('runtime bodies follow every look field after an edit', () => {
  const s0 = applyCommand(scene, { type: 'updateElement', id: 'el-ui', patch: { strike: true } });
  const rt = createRuntime(s0, EMPTY_DECK.camera);
  const s1 = applyCommand(s0, { type: 'updateElement', id: 'el-ui', patch: { label: 'Front' } });
  const body = syncRuntime(rt, s0, s1).elements['el-ui'];
  assert.equal(body.label, 'Front');
  assert.equal(body.strike, true);
  assert.deepEqual(elementLook(s1.elements[0]), { label: 'Front', icon: 'ui', imageId: null, hue: null, textHue: null, strike: true, fill: false, ghost: false });
});

test('updateElement rejects a patch that breaks the schema', () => {
  assert.throws(() => applyCommand(scene, { type: 'updateElement', id: 'el-ui', patch: { hue: 'mauve' } }), /bug: bad/);
  assert.throws(() => applyCommand(scene, { type: 'updateBubble', id: 'bb-app', patch: { x: 'left' } }), /bug: bad/);
});

test('assertRoom says how many fit', () => {
  let s = scene;
  for (let i = s.elements.length; i < LIMITS.elements; i++) s = applyCommand(s, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: `e${i}`, label: `e${i}` }) });
  assert.throws(() => assertRoom(s, { elements: 1 }), (e) => e instanceof UserError && /up to 80 elements/.test(e.message));
  assertRoom(scene, { elements: 1 });
});

test('newElement and newLink fill the defaults', () => {
  assert.deepEqual(newElement({ id: 'x' }), { id: 'x', label: '', icon: null, imageId: null, tags: [], hue: null });
  assert.deepEqual(newLink({ id: 'l', from: 'a', to: 'b' }), { id: 'l', from: 'a', to: 'b', label: '', head: 'end', dash: 'solid', elasticity: 0, tags: [], messages: [] });
});

test('backdropLook flips the ink on a dark custom backdrop', () => {
  const look = backdropLook([1, 1, 1], { rgb: [0, 0, 0], a: 1, grid: 1 });
  assert.equal(look.dark, true);
  assert.equal(look.ink, INK.onDark);
  assert.deepEqual(look.bg, [0, 0, 0]);
  assert.equal(backdropLook([1, 1, 1], { rgb: [0, 0, 0], a: 0, grid: 1 }).ink, INK.onLight);
});

test('deck errors shown to the user are UserErrors', () => {
  assert.throws(() => parseDeck({ version: 99 }), UserError);
  assert.throws(() => parseDeck({ ...EMPTY_DECK, camera: null }), UserError);
});

test('share links round-trip', async () => {
  assert.deepEqual(await decodeDeckLink(await encodeDeckLink(EMPTY_DECK)), EMPTY_DECK);
  await assert.rejects(decodeDeckLink('not-a-deck'), UserError);
});

test('ghost is an optional element style and decks without it still load', () => {
  const s = applyCommand(scene, { type: 'updateElement', id: 'el-ui', patch: { ghost: true } });
  parseDeck({ ...EMPTY_DECK, scene: s });
  assert.equal(elementLook(s.elements[0]).ghost, true);
  assert.equal(elementLook(scene.elements[0]).ghost, false);
});

test('ghost reaches the runtime body', () => {
  const rt = createRuntime(scene, EMPTY_DECK.camera);
  const s1 = applyCommand(scene, { type: 'updateElement', id: 'el-ui', patch: { ghost: true } });
  assert.equal(syncRuntime(rt, scene, s1).elements['el-ui'].ghost, true);
});

test('a view that only ghosts an element is a build step', () => {
  const s1 = applyCommand(scene, { type: 'updateElement', id: 'el-ui', patch: { ghost: true } });
  assert.ok(buildSteps(scene, s1).length > 0);
});

test('a deck with element actions and counted queries survives save and share', async () => {
  const s = applyCommand(scene, { type: 'updateElement', id: 'el-ui', patch: { messages: [{ id: 'a', label: 'go', actions: [{ kind: 'remove', which: { kind: 'query', q: 'x', tags: [], icons: [], count: 1 } }] }] } });
  const deck = parseDeck({ ...EMPTY_DECK, scene: s });
  assert.deepEqual(await decodeDeckLink(await encodeDeckLink(deck)), deck);
});
