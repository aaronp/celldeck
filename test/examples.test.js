import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { UserError, parseDeck, playPress } from '../lib/core.js';
import { CAST, buildDecks } from '../examples/finance/build.mjs';

// Plays a message and every send it sets off. New element ids come from the seed, so every play needs its own.
let plays = 0;
const play = (scene, at, messageId) => playPress(scene, { at, messageId }, `p${++plays}-`);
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
const slide = (slug, id) => ({ scene: decks[slug].views.find((v) => v.id === id).scene });
test('buying on Kraken: cash and token swap inside the ledger; nothing moves on Solana', () => {
  const d = slide('buy-xstock', 'v-buy');
  let s = play(d.scene, you, actionId(d.scene, 'el-you', 'deposit'));
  s = play(s, you, actionId(s, 'el-you', 'buy stock'));
  assert.equal(inBubble(s, 'bb-kraken-you', 'xstock'), 1);
  assert.equal(inBubble(s, 'bb-kraken-you', 'usd'), 0);
  assert.equal(inBubble(s, 'bb-kraken-mm', 'usd'), 1);
  const onChain = slide('buy-xstock', 'v-onchain').scene.elements.filter((e) => e.bubbleId === 'bb-sol-kraken' && e.tags.includes('xstock')).map((e) => e.id);
  assert.deepEqual(onChain, [1, 2, 3].map((i) => `el-tok-kraken-${i}`), "Kraken's wallet is as it started");
});
test('buying before depositing buys nothing: your cash starts in your bank, not at Kraken', () => {
  const d = slide('buy-xstock', 'v-buy');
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

// Each slide carries its presses: they play from that slide, and the next slide starts where they ended.
const buttonsOf = (sc) => [...sc.elements, ...sc.links].flatMap((o) => o.messages ?? []);
const exampleDecks = readdirSync('examples', { recursive: true }).filter((f) => f.endsWith('deck.json')).sort()
  .map((f) => [f, JSON.parse(readFileSync(`examples/${f}`, 'utf8'))]);
test('every example deck plays', () => {
  let pressed = 0;
  for (const [file, raw] of exampleDecks) for (const v of parseDeck(raw, file).views) {
    let s = v.scene;
    pressed += v.presses?.length ?? 0;
    (v.presses ?? []).forEach((p, k) => assert.doesNotThrow(() => { s = playPress(s, p, `${file}-${v.id}-${k}-`); }, `${file} ${v.id}: press ${k}`));
  }
  assert.ok(pressed >= 4, 'the finance decks record their presses');
});
test('a deck shows only buttons its presses use or set off', () => {
  for (const [slug, d] of Object.entries(decks)) {
    const live = new Set(d.views.flatMap((v) => (v.presses ?? []).map((p) => buttonsOf(v.scene).find((m) => m.id === p.messageId).label)));
    const all = [d.scene, ...d.views.map((v) => v.scene)].flatMap(buttonsOf);
    for (let grew = true; grew;) {
      grew = false;
      for (const m of all) if (live.has(m.label)) for (const a of m.actions) if (a.kind === 'send' && !live.has(a.message)) { live.add(a.message); grew = true; }
    }
    for (const m of all) assert.ok(live.has(m.label), `${slug}: “${m.label}” is never pressed or set off`);
  }
  assert.equal(buttonsOf(decks['xstocks-cast'].scene).length, 0, "who's who shows no buttons");
});
test('the slide after a recorded slide starts where it ended', () => {
  const s = decks['buy-xstock'].views.find((v) => v.id === 'v-onchain').scene;
  assert.equal(inBubble(s, 'bb-kraken-you', 'xstock'), 1);
  assert.equal(inBubble(s, 'bb-kraken-you', 'usd'), 0);
  assert.equal(inBubble(s, 'bb-kraken-mm', 'usd'), 1);
});
test('the cast introduces itself, one party per slide', () => {
  const vs = decks['xstocks-cast'].views;
  assert.deepEqual(vs.map((v) => v.id), ['v-you', 'v-kraken', 'v-mm', 'v-backed', 'v-alpaca', 'v-solana', 'v-ethereum', 'v-who']);
  const ids = (v) => v.scene.bubbles.map((b) => b.id);
  // Each party slide adds to the one before; who's who repeats the full stage at zoom 0.46.
  vs.slice(1, -1).forEach((v, i) => {
    assert.ok(ids(vs[i]).every((b) => ids(v).includes(b)) && ids(v).length > ids(vs[i]).length, `${v.id} adds a party`);
  });
  for (const v of vs.slice(0, -1)) {
    assert.equal(v.scene.stage.showDescription, true, v.id);
    assert.ok(v.scene.stage.description, v.id);
    assert.ok(!v.scene.stage.description.includes('<b>'), `${v.id} names no button: the cast deck has none`);
  }
  assert.deepEqual(ids(vs.at(-1)).sort(), CAST.bubbles.map((b) => b.id).sort());
});
test('a slide with presses has notes', () => {
  for (const [slug, d] of Object.entries(decks)) for (const v of d.views) {
    if (!v.presses?.length) continue;
    assert.equal(v.scene.stage.showDescription, true, `${slug} ${v.id}`);
    assert.ok(v.scene.stage.description, `${slug} ${v.id}`);
  }
});
