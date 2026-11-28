import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS, UserError, applyCommand, createRuntime, messageCommand, parseDeck } from '../lib/core.js';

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
const deck = parseDeck(JSON.parse(readFileSync('examples/finance/buy-xstock/deck.json', 'utf8')));
const inBubble = (s, b, tag) => s.elements.filter((e) => e.bubbleId === b && e.tags.includes(tag)).length;
const actionId = (s, el, label) => s.elements.find((e) => e.id === el).messages.find((m) => m.label === label).id;
const you = { kind: 'element', id: 'el-you' };

test('deck 1: buy stock swaps one $100 for one xStock', () => {
  const s = play(deck.scene, you, actionId(deck.scene, 'el-you', 'buy stock'));
  assert.equal(inBubble(s, 'bb-you', 'xstock'), 1);
  assert.equal(inBubble(s, 'bb-you', 'usd'), inBubble(deck.scene, 'bb-you', 'usd') - 1);
  assert.equal(inBubble(s, 'bb-kraken', 'usd'), 1);
  assert.equal(inBubble(s, 'bb-kraken', 'xstock'), inBubble(deck.scene, 'bb-kraken', 'xstock') - 1);
});
test('deck 1: no money, no xStock', () => {
  let s = deck.scene;
  for (const e of s.elements.filter((x) => x.tags.includes('usd'))) s = applyCommand(s, { type: 'deleteElement', id: e.id });
  // hop 1 (buy stock) only sends; hop 2 (send money) finds no $100, so it does nothing and never sends "send asset"
  assert.throws(() => play(s, you, actionId(s, 'el-you', 'buy stock')), UserError);
});
test('deck 1: earn money and mint stock add one each', () => {
  const earned = play(deck.scene, you, actionId(deck.scene, 'el-you', 'earn money'));
  assert.equal(inBubble(earned, 'bb-you', 'usd'), inBubble(deck.scene, 'bb-you', 'usd') + 1);
  const minted = play(deck.scene, { kind: 'element', id: 'el-kraken' }, actionId(deck.scene, 'el-kraken', 'mint stock'));
  assert.equal(inBubble(minted, 'bb-kraken', 'xstock'), inBubble(deck.scene, 'bb-kraken', 'xstock') + 1);
});
test('deck 1: buying twice spends two $100s once you have earned a second', () => {
  let s = play(deck.scene, you, actionId(deck.scene, 'el-you', 'earn money'));
  s = play(s, you, actionId(s, 'el-you', 'buy stock'));
  s = play(s, you, actionId(s, 'el-you', 'buy stock'));
  assert.equal(inBubble(s, 'bb-you', 'xstock'), 2);
  assert.equal(inBubble(s, 'bb-you', 'usd'), 0);
});
