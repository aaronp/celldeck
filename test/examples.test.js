import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS, UserError, applyCommand, createRuntime, messageCommand, parseDeck } from '../lib/core.js';
import { CAST, SCRIPTS, buildDecks } from '../examples/finance/build.mjs';

// Plays a message and every send it sets off, in order, ignoring travel time.
let plays = 0; // new element ids come from the seed, so every play needs its own (as newId gives the page)
function play(scene, at, messageId) {
  plays++;
  let s = scene; const queue = [{ at, messageId, values: {} }]; let hops = 0;
  while (queue.length && hops++ < LIMITS.chain) {
    const { at: a, messageId: m, values } = queue.shift();
    const r = messageCommand(s, createRuntime(s, { x: 0, y: 0, zoom: 1 }), a, m, `p${plays}-${hops}-`, values);
    if (r.notes?.length) throw new UserError(r.notes.join(' '));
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
      const sameMessages = (o, c) => (o.messages ?? []).every((m) => (c.messages ?? []).some((cm) => JSON.stringify(cm) === JSON.stringify(m)));
      for (const e of sc.elements) if (castE.has(e.id)) {
        assert.equal(pick(e, ['label', 'bubbleId', 'icon']), pick(castE.get(e.id), ['label', 'bubbleId', 'icon']), `${slug} ${e.id}`);
        assert.ok(sameMessages(e, castE.get(e.id)), `${slug} ${e.id} actions come from the cast`);
      }
      for (const l of sc.links) {
        assert.equal(pick(l, ['from', 'to', 'label']), pick(castL.get(l.id), ['from', 'to', 'label']), `${slug} ${l.id}`);
        assert.ok(sameMessages(l, castL.get(l.id)), `${slug} ${l.id} messages come from the cast`);
      }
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

const mm = { kind: 'element', id: 'el-mm' };
test('minting: cash reaches custody, a share is held at Alpaca, a backed token lands in the market maker\'s wallet', () => {
  const d = decks['mint-xstock'];
  const s = play(d.scene, mm, actionId(d.scene, 'el-mm', 'subscribe'));
  assert.equal(inBubble(s, 'bb-alpaca', 'usd'), 1);
  assert.equal(inBubble(s, 'bb-alpaca-backed', 'share'), inBubble(d.scene, 'bb-alpaca-backed', 'share') + 1);
  const tok = s.elements.filter((e) => e.bubbleId === 'bb-sol-mm' && e.tags.includes('xstock'));
  assert.equal(tok.length, 1);
  const backs = s.links.filter((l) => l.label === 'backs');
  assert.equal(backs.length, 1);
  assert.equal(backs[0].to, tok[0].id);
  assert.equal(s.elements.find((e) => e.id === backs[0].from).bubbleId, 'bb-alpaca-backed');
});
test('minting twice backs each token with its own share', () => {
  const d = decks['mint-xstock'];
  let s = play(d.scene, mm, actionId(d.scene, 'el-mm', 'subscribe'));
  s = play(s, mm, actionId(s, 'el-mm', 'subscribe'));
  const backs = s.links.filter((l) => l.label === 'backs');
  assert.equal(new Set(backs.map((l) => l.from)).size, 2);
  assert.equal(new Set(backs.map((l) => l.to)).size, 2);
});

test('withdrawing: the real token moves to your wallet, your record ghosts, a line joins them; twice is refused', () => {
  const d = decks['withdraw-xstock'];
  const acct = { kind: 'element', id: 'el-kraken-you-acct' };
  const s = play(d.scene, acct, actionId(d.scene, 'el-kraken-you-acct', 'withdraw'));
  assert.equal(inBubble(s, 'bb-sol-you', 'xstock'), 1);
  assert.equal(inBubble(s, 'bb-sol-kraken', 'xstock'), inBubble(d.scene, 'bb-sol-kraken', 'xstock') - 1);
  const moved = s.elements.find((e) => e.bubbleId === 'bb-sol-you' && e.tags.includes('xstock'));
  assert.ok(d.scene.elements.some((e) => e.id === moved.id), 'the token that landed is one that was in Kraken\'s wallet');
  assert.equal(s.elements.find((e) => e.id === 'el-rec-you-xstock-1').ghost, true);
  assert.ok(s.links.some((l) => l.label === 'withdrawn as' && l.from === 'el-rec-you-xstock-1' && l.to === moved.id));
  assert.throws(() => play(s, acct, actionId(s, 'el-kraken-you-acct', 'withdraw')), (e) => e instanceof UserError && /nothing matched/.test(e.message) && !/every pair/.test(e.message));
});

test('the cast says what it simplifies and what is true', () => {
  const said = (id) => CAST.elements.find((e) => e.id === id).description ?? '';
  assert.match(said('el-you'), /amounts simplified/i);
  assert.match(said('el-mm'), /amounts simplified/i);
  assert.match(said('el-backed'), /not a share/);
  assert.match(said('el-kraken'), /nothing moves on-chain/);
  assert.doesNotMatch(said('el-alpaca'), /broker/);
  assert.ok(!CAST.links.some((l) => (l.messages ?? []).some((m) => /broker/.test(m.label))), 'no message calls Alpaca the broker');
});

// The presenter's script: each slide lists the buttons to press, in order, and its notes say so.
const buttonsOf = (sc) => [...sc.elements, ...sc.links].flatMap((o) => o.messages ?? []);
test('every slide\'s script plays without a problem, from that slide', () => {
  for (const [slug, d] of Object.entries(decks)) for (const v of d.views) {
    let s = v.scene;
    for (const [el, label] of SCRIPTS[slug][v.id] ?? []) {
      assert.ok(s.elements.some((e) => e.id === el && e.messages?.some((m) => m.label === label)), `${slug} ${v.id}: ${el} has “${label}”`);
      assert.doesNotThrow(() => { s = play(s, { kind: 'element', id: el }, actionId(s, el, label)); }, `${slug} ${v.id}: ${el} “${label}”`);
    }
  }
});
test('a deck shows only buttons its script presses or sets off', () => {
  for (const [slug, d] of Object.entries(decks)) {
    const live = new Set(Object.values(SCRIPTS[slug]).flat().map(([, label]) => label));
    const all = [d.scene, ...d.views.map((v) => v.scene)].flatMap(buttonsOf);
    for (let grew = true; grew;) {
      grew = false;
      for (const m of all) if (live.has(m.label)) for (const a of m.actions) if (a.kind === 'send' && !live.has(a.message)) { live.add(a.message); grew = true; }
    }
    for (const m of all) assert.ok(live.has(m.label), `${slug}: “${m.label}” is never pressed or set off`);
  }
  assert.equal(buttonsOf(decks['xstocks-cast'].scene).length, 0, "who's who shows no buttons");
});
test('a slide with a script tells the presenter what to press', () => {
  for (const [slug, d] of Object.entries(decks)) for (const v of d.views) {
    const press = SCRIPTS[slug][v.id] ?? [];
    if (!press.length) continue;
    assert.equal(v.scene.stage.showDescription, true, `${slug} ${v.id}`);
    for (const [, label] of press) assert.ok(v.scene.stage.description.includes(`<b>${label}</b>`), `${slug} ${v.id} names “${label}”`);
  }
});
