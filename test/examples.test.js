import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS, UserError, applyCommand, createRuntime, messageCommand, parseDeck } from '../lib/core.js';
import { CAST, buildDecks } from '../examples/finance/build.mjs';

// Plays a message and every send it sets off, in order, ignoring travel time.
function play(scene, at, messageId) {
  let s = scene; const queue = [{ at, messageId, values: {} }]; let hops = 0;
  while (queue.length && hops++ < LIMITS.chain) {
    const { at: a, messageId: m, values } = queue.shift();
    const r = messageCommand(s, createRuntime(s, { x: 0, y: 0, zoom: 1 }), a, m, `p${hops}`, values);
    s = applyCommand(s, r.cmd); queue.push(...r.sends);
  }
  return s;
}
const decks = buildDecks();
const inBubble = (s, b, tag) => s.elements.filter((e) => e.bubbleId === b && e.tags.includes(tag) && !e.ghost).length;
const actionId = (s, el, label) => s.elements.find((e) => e.id === el).messages.find((m) => m.label === label).id;
const you = { kind: 'element', id: 'el-you' };

test('every finance deck parses, and agrees with the cast', () => {
  const castB = new Map(CAST.bubbles.map((b) => [b.id, b])), castE = new Map(CAST.elements.map((e) => [e.id, e])), castL = new Map(CAST.links.map((l) => [l.id, l]));
  const pick = (o, keys) => JSON.stringify(keys.map((k) => o[k]));
  for (const [slug, d] of Object.entries(decks)) {
    parseDeck(JSON.parse(JSON.stringify(d)), slug);
    for (const sc of [d.scene, ...d.views.map((v) => v.scene)]) {
      for (const b of sc.bubbles) assert.equal(pick(b, ['title', 'hue', 'orbit', 'tags']), pick(castB.get(b.id), ['title', 'hue', 'orbit', 'tags']), `${slug} ${b.id}`);
      for (const e of sc.elements) if (castE.has(e.id)) assert.equal(pick(e, ['label', 'bubbleId', 'icon', 'messages']), pick(castE.get(e.id), ['label', 'bubbleId', 'icon', 'messages']), `${slug} ${e.id}`);
      for (const l of sc.links) assert.equal(pick(l, ['from', 'to', 'label', 'messages']), pick(castL.get(l.id), ['from', 'to', 'label', 'messages']), `${slug} ${l.id}`);
    }
  }
});
test('the committed finance decks are what the generator makes', () => {
  for (const [slug, d] of Object.entries(decks)) assert.equal(readFileSync(`examples/finance/${slug}/deck.json`, 'utf8'), JSON.stringify(d, null, 2) + '\n', slug);
});
test('buying on Kraken: cash and token swap inside the ledger; nothing moves on Solana', () => {
  const d = decks['buy-xstock'];
  let s = play(d.scene, you, actionId(d.scene, 'el-you', 'deposit'));
  s = play(s, you, actionId(s, 'el-you', 'buy stock'));
  assert.equal(inBubble(s, 'bb-kraken-you', 'xstock'), 1);
  assert.equal(inBubble(s, 'bb-kraken-you', 'usd'), 0);
  assert.equal(inBubble(s, 'bb-kraken-mm', 'usd'), 1);
  const onChain = (sc) => sc.elements.filter((e) => e.bubbleId === 'bb-sol-kraken').map((e) => e.id);
  assert.deepEqual(onChain(s), onChain(d.scene));
  assert.ok(onChain(d.scene).length > 1);
});
test('buying before depositing buys nothing: your cash starts in your bank, not at Kraken', () => {
  const d = decks['buy-xstock'];
  assert.throws(() => play(d.scene, you, actionId(d.scene, 'el-you', 'buy stock')), UserError);
});
