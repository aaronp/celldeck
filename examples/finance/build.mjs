// Generates the finance example decks from one cast: `npm run examples`.
// The cast fixes every actor's id, title, place and connections (with the messages they carry), so each deck is
// "a subset of the cast + its own starting chips + views", and decks merge cleanly later: same id, same thing.
// Facts and sources: docs/superpowers/specs/2026-11-28-xstocks-accurate-design.md
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DECK_VERSION, newLink, playPress } from '../../lib/core.js';

const SOURCES = 'Sources: support.kraken.com/articles/xstocks-faq · kraken.com/xstocks · blog.kraken.com/news/backed-acquisition';
const q = (tags, over = {}) => ({ kind: 'query', q: '', tags, icons: [], count: 1, ...over });
const msg = (id, label, actions) => ({ id, label, actions });
const say = (html) => ({ description: html, showDescription: true });

const bubble = (id, title, hue, x, y, tags, hubId = null) => ({ id, title, hue, x, y, orbit: hubId ? { hubId } : null, tags });
const element = (id, bubbleId, label, icon, tags = [], over = {}) => ({ id, bubbleId, label, icon, imageId: null, tags, hue: null, ...over });

export const CAST = {
  bubbles: [
    bubble('bb-you', 'You', 'teal', -940, 320, ['you']),
    bubble('bb-kraken', 'Kraken', 'violet', -400, 320, ['kraken']),
    bubble('bb-kraken-you', 'Your Kraken account', 'violet', -400, 320, ['kraken-you'], 'bb-kraken'),
    bubble('bb-kraken-mm', "Seller's Kraken account", 'violet', -400, 320, ['kraken-mm'], 'bb-kraken'),
    bubble('bb-mm', 'Market maker', 'orange', -400, -340, ['mm']),
    bubble('bb-backed', 'Backed (issuer)', 'blue', 220, -340, ['backed']),
    bubble('bb-alpaca', 'Alpaca (custodian)', 'amber', 780, -340, ['alpaca']),
    bubble('bb-alpaca-backed', "Backed's custody account", 'amber', 780, -340, ['custody'], 'bb-alpaca'),
    bubble('bb-solana', 'Solana', 'green', 400, 320, ['solana']),
    bubble('bb-sol-kraken', "Kraken's wallet", 'green', 400, 320, ['sol-kraken'], 'bb-solana'),
    bubble('bb-sol-you', 'Your wallet', 'green', 400, 320, ['sol-you'], 'bb-solana'),
    bubble('bb-sol-mm', "Market maker's wallet", 'green', 400, 320, ['sol-mm'], 'bb-solana'),
    bubble('bb-ethereum', 'Ethereum', 'slate', 940, 320, ['ethereum']),
  ],
  elements: [
    element('el-you', 'bb-you', 'You', 'user', [], {
      ...say('A retail investor. Your cash starts in your bank. <b>deposit</b> moves $100 into your Kraken account; <b>buy stock</b> buys one AAPLx there. (Amounts simplified: each $100 chip stands for one share\'s worth.)'),
      messages: [
        msg('msg-deposit', 'deposit', [{ kind: 'send', from: { kind: 'source' }, message: 'deposit $100' }]),
        msg('msg-buy-stock', 'buy stock', [{ kind: 'send', from: { kind: 'query', q: '', tags: ['acct-you'], icons: [] }, message: 'pay' }]),
      ],
    }),
    element('el-kraken', 'bb-kraken', 'Kraken', 'store', [], say(`An exchange: it matches buyers and sellers on its own order book, in USD, and keeps who-owns-what in its own ledger (the accounts orbiting it). On-chain, the tokens sit in Kraken's own wallet. Kraken lists xStocks for trading; it does not issue them. Buying here changes only Kraken\'s ledger: nothing moves on-chain. ${SOURCES}`)),
    element('el-kraken-you-acct', 'bb-kraken-you', 'Your account', 'doc', ['acct-you'], {
      ...say("Your account in Kraken's ledger: records of what Kraken owes you. A record is not a token. <b>withdraw</b> asks Kraken to send a real token to your own wallet."),
      messages: [msg('msg-withdraw', 'withdraw', [{ kind: 'send', from: { kind: 'source' }, message: 'withdraw to wallet' }])],
    }),
    element('el-kraken-mm-acct', 'bb-kraken-mm', "Seller's account", 'doc', ['acct-mm'], say("A seller's account in Kraken's ledger, here the market maker's.")),
    element('el-mm', 'bb-mm', 'Market maker', 'users', [], {
      ...say('A professional firm. Firms like this mint, and reportedly redeem, xStocks directly with the issuer (reportedly only vetted firms) and sell them on exchanges. <b>subscribe</b> pays Backed for one new AAPLx. (Amounts simplified: each $100 chip stands for one share\'s worth.)'),
      messages: [msg('msg-subscribe', 'subscribe', [{ kind: 'send', from: { kind: 'source' }, message: 'pay for shares' }])],
    }),
    element('el-backed', 'bb-backed', 'Backed Assets (JE) Ltd', 'shield', [], say(`The issuer: a Jersey company that exists only to issue and redeem xStocks. It buys each share through a broker, has it held by a custodian, and mints one token per share held. A token is a claim on Backed, not a share: holders get no voting rights. Part of Backed Finance AG; Kraken announced in December 2025 that it will acquire Backed. ${SOURCES}`)),
    element('el-alpaca', 'bb-alpaca', 'Alpaca Securities', 'office', [], say('The custodian holding the real shares behind xStocks (Kraken names Alpaca Securities LLC, with InCore Bank as a secondary custodian).')),
    element('el-custody-acct', 'bb-alpaca-backed', "Backed's account", 'lock', ['acct-custody']),
    element('el-solana', 'bb-solana', 'Solana', 'globe', [], say('A public blockchain, and the main home of xStocks tokens (there are Ethereum versions too). A wallet is an address on the chain; a token in it belongs to whoever holds that address\'s key.')),
    element('el-sol-kraken-addr', 'bb-sol-kraken', "Kraken's address", 'key', ['addr-kraken'], say("Kraken's own wallet: it holds the tokens behind its customers' records. Sellers deposited these.")),
    element('el-sol-you-addr', 'bb-sol-you', 'Your address', 'key', ['addr-you'], say('Your own wallet. A token here is yours on-chain, not a record at Kraken.')),
    element('el-sol-mm-addr', 'bb-sol-mm', "Market maker's address", 'key', ['addr-mm']),
    element('el-ethereum', 'bb-ethereum', 'Ethereum', 'globe', [], say('Another public blockchain with xStocks versions. Not used in these flows yet.')),
  ],
  links: [
    newLink({ id: 'ln-backed-alpaca', from: 'el-backed', to: 'el-alpaca', label: 'holds shares at', messages: [
      // The issuer pays the cash into custody to buy the share, which lands in its custody account.
      msg('msg-fund-purchase', 'fund purchase', [
        { kind: 'move', which: q(['usd', 'backed']), into: 'target', leave: 'nothing', trail: false },
        { kind: 'send', from: { kind: 'source' }, message: 'buy share' },
      ]),
    ] }),
    newLink({ id: 'ln-acct-withdraw', from: 'el-kraken-you-acct', to: 'el-sol-you-addr', label: 'withdraw to', messages: [
      // The real token moves (keeping any "backs" line); the record Kraken no longer owes you ghosts out.
      // No record left means step 1 has nothing to do, so a second press stops there.
      msg('msg-withdraw-to-wallet', 'withdraw to wallet', [
        { kind: 'connect', from: q(['xstock', 'kraken-you']), to: q(['xstock', 'sol-kraken']), label: 'withdrawn as', head: 'end', dash: 'dashed', elasticity: 0 },
        { kind: 'move', which: q(['xstock', 'sol-kraken']), into: 'target', leave: 'nothing', trail: false },
        { kind: 'restyle', which: q(['xstock', 'kraken-you']), ghost: true },
      ]),
    ] }),
    newLink({ id: 'ln-mm-backed', from: 'el-mm', to: 'el-backed', label: 'subscribes with', messages: [
      msg('msg-pay-for-shares', 'pay for shares', [
        { kind: 'move', which: q(['usd', 'mm']), into: 'target', leave: 'nothing', trail: false },
        { kind: 'send', from: { kind: 'target' }, message: 'fund purchase' },
      ]),
    ] }),
    newLink({ id: 'ln-backed-custody', from: 'el-backed', to: 'el-custody-acct', label: 'buys shares into', messages: [
      msg('msg-buy-share', 'buy share', [
        { kind: 'add', label: 'AAPL share', icon: 'apple', tags: ['share'], hue: 'amber' },
        { kind: 'send', from: { kind: 'source' }, message: 'mint' },
      ]),
    ] }),
    newLink({ id: 'ln-backed-mmaddr', from: 'el-backed', to: 'el-sol-mm-addr', label: 'mints to', messages: [
      // One token per share held: the newest share backs the newest token.
      msg('msg-mint', 'mint', [
        { kind: 'add', label: 'AAPLx', icon: 'chart', tags: ['xstock'], hue: 'violet' },
        { kind: 'connect', from: q(['share', 'custody'], { order: 'newest' }), to: q(['xstock', 'sol-mm'], { order: 'newest' }), label: 'backs', head: 'end', dash: 'dashed', elasticity: 0 },
      ]),
    ] }),
    newLink({ id: 'ln-backed-solana', from: 'el-backed', to: 'el-solana', label: 'mints AAPLx on' }),
    newLink({ id: 'ln-kraken-backed', from: 'el-kraken', to: 'el-backed', label: 'acquiring (announced 12/2025)', dash: 'dashed' }),
    newLink({ id: 'ln-kraken-wallet', from: 'el-kraken', to: 'el-sol-kraken-addr', label: 'controls' }),
    newLink({ id: 'ln-you-acct', from: 'el-you', to: 'el-kraken-you-acct', label: 'owns', messages: [
      msg('msg-deposit-move', 'deposit $100', [{ kind: 'move', which: q(['usd', 'you']), into: 'target', leave: 'nothing', trail: false }]),
    ] }),
    newLink({ id: 'ln-you-addr', from: 'el-you', to: 'el-sol-you-addr', label: 'owns' }),
    newLink({ id: 'ln-mm-acct', from: 'el-mm', to: 'el-kraken-mm-acct', label: 'owns' }),
    newLink({ id: 'ln-mm-addr', from: 'el-mm', to: 'el-sol-mm-addr', label: 'owns' }),
    newLink({ id: 'ln-acct-pay', from: 'el-kraken-you-acct', to: 'el-kraken-mm-acct', label: 'pays', messages: [
      msg('msg-pay', 'pay', [
        { kind: 'move', which: q(['usd', 'kraken-you']), into: 'target', leave: 'nothing', trail: false },
        { kind: 'send', from: { kind: 'target' }, message: 'deliver' },
      ]),
    ] }),
    newLink({ id: 'ln-acct-deliver', from: 'el-kraken-mm-acct', to: 'el-kraken-you-acct', label: 'delivers', messages: [
      msg('msg-deliver', 'deliver', [{ kind: 'move', which: q(['xstock', 'kraken-mm']), into: 'target', leave: 'nothing', trail: false }]),
    ] }),
  ],
};

// Starting chips: what each deck begins with, by bubble. Cash and records are distinct from tokens on purpose.
const cash = (id, bubbleId) => element(id, bubbleId, '$100', null, ['usd'], { hue: 'green' });
const record = (id, bubbleId, label, tag) => element(id, bubbleId, label, 'doc', [tag]);
const token = (id, bubbleId) => element(id, bubbleId, 'AAPLx', 'chart', ['xstock'], { hue: 'violet' });

/** Labels the presses set off, following every send through the cast's messages. */
function liveLabels(press) {
  const live = new Set(press.map(([, label]) => label));
  const all = [...CAST.elements, ...CAST.links].flatMap((o) => o.messages ?? []);
  for (let grew = true; grew;) {
    grew = false;
    for (const m of all) if (live.has(m.label)) for (const a of m.actions) if (a.kind === 'send' && !live.has(a.message)) { live.add(a.message); grew = true; }
  }
  return live;
}

/** A view's presses, [elementId, action label][], as the deck stores them: { at, messageId }. */
const resolve = (press) => press.map(([id, label]) => {
  const m = CAST.elements.find((e) => e.id === id)?.messages?.find((x) => x.label === label);
  if (!m) throw new Error(`build: ${id} has no action “${label}”`);
  return { at: { kind: /** @type {const} */ ('element'), id }, messageId: m.id };
});

/**
 * One deck: views show the listed bubbles, their elements, and every link whose two ends are both present. A view may
 * list presses ([elementId, action label] in order) and must then have notes (HTML) saying what happens. The presses
 * play from that view's scene, and later views start from the result. The deck keeps only the buttons its presses use
 * or set off. The deck's own scene and camera are its last view.
 */
function deck(slug, chips, views) {
  const live = liveLabels(views.flatMap((v) => v[4] ?? []));
  const keep = (o) => {
    const messages = (o.messages ?? []).filter((m) => live.has(m.label));
    const { messages: _, ...rest } = o;
    return messages.length ? { ...rest, messages } : 'from' in o ? { ...rest, messages } : rest;
  };
  const castLinks = CAST.links.map(keep), castIds = new Set(castLinks.map((l) => l.id));
  let seq = 0;
  // The running world: every element, plus links that presses added. Each view is cut from it.
  let world = [...CAST.elements, ...chips].map((e) => ({ ...keep(e), seq: ++seq }));
  let added = [];
  const sceneOf = (show, notes) => {
    const bubbles = CAST.bubbles.filter((b) => show.includes(b.id));
    const elements = world.filter((e) => show.includes(e.bubbleId));
    const ids = new Set(elements.map((e) => e.id));
    const stage = { grid: true, color: null, opacity: 1, ...(notes ? { description: notes, showDescription: true } : {}) };
    return { stage, bubbles, elements, links: [...castLinks, ...added].filter((l) => ids.has(l.from) && ids.has(l.to)) };
  };
  const vs = views.map(([id, name, show, camera, press = [], notes]) => {
    if (press.length && !notes) throw new Error(`build: ${slug} ${id} has presses but no notes`);
    const presses = resolve(press);
    const scene = sceneOf(show, notes);
    // ponytail: new elements take seq from this scene only, so they can tie with an off-stage element; harmless today.
    const end = presses.reduce((s, p, k) => playPress(s, p, `${slug}-${id}-${k}-`), scene);
    world = [...world.filter((e) => !show.includes(e.bubbleId)), ...end.elements];
    added = [...added.filter((l) => !scene.links.includes(l)), ...end.links.filter((l) => !castIds.has(l.id))];
    return { id, name, scene, camera, ...(presses.length ? { presses } : {}) };
  });
  return { version: DECK_VERSION, scene: vs.at(-1).scene, camera: vs.at(-1).camera, views: vs };
}
const hub = (id) => CAST.bubbles.find((b) => b.id === id);
const on = (id, zoom = 1.4) => ({ x: hub(id).x, y: hub(id).y, zoom });
const between = (a, b, zoom) => ({ x: (hub(a).x + hub(b).x) / 2, y: (hub(a).y + hub(b).y) / 2, zoom });
const withSatellites = (...ids) => CAST.bubbles.filter((b) => ids.includes(b.id) || ids.includes(b.orbit?.hubId)).map((b) => b.id);

const everyone = CAST.bubbles.map((b) => b.id);
// The cast, one party per slide: each adds its bubbles to the stage, with the party's description as the notes.
const parties = [
  ['v-you', 'You', 'el-you', ['bb-you']],
  ['v-kraken', 'Kraken: the exchange', 'el-kraken', ['bb-kraken', 'bb-kraken-you', 'bb-kraken-mm'], 1.1],
  ['v-mm', 'A market maker', 'el-mm', ['bb-mm']],
  ['v-backed', 'Backed: the issuer', 'el-backed', ['bb-backed']],
  ['v-alpaca', 'Alpaca: the custodian', 'el-alpaca', ['bb-alpaca', 'bb-alpaca-backed'], 1.1],
  ['v-solana', 'Solana: where tokens live', 'el-solana', withSatellites('bb-solana'), 1],
  ['v-ethereum', 'Ethereum', 'el-ethereum', ['bb-ethereum']],
];
// Cast notes drop SOURCES and any sentence naming a <b>button</b>: the cast deck has no buttons.
const said = (id) => CAST.elements.find((e) => e.id === id).description.replace(` ${SOURCES}`, '')
  .split(/(?<=[.)])\s+/).filter((t) => !t.includes('<b>')).join(' ');
const castViews = parties.map(([id, name, el, bubbles, zoom], i) => [id, name, parties.slice(0, i + 1).flatMap((p) => p[3]), on(bubbles[0], zoom), [], said(el)]);

const DECKS = {
    'xstocks-cast': [[], [
      ...castViews,
      ["v-who", "Who's who", everyone, { x: 0, y: 0, zoom: 0.46 }],
    ]],
    'mint-xstock': [[
      cash('el-usd-mm-1', 'bb-mm'), cash('el-usd-mm-2', 'bb-mm'),
    ], [
      ['v-issuer', 'The issuer', ['bb-mm', 'bb-backed'], between('bb-mm', 'bb-backed', 1.1), [],
        'New AAPLx are made by Backed, the issuer, which exists only to issue and redeem xStocks. Firms like this market maker mint directly with Backed (reportedly only vetted firms).'],
      ['v-custodian', 'Shares are held at a custodian', ['bb-mm', 'bb-backed', ...withSatellites('bb-alpaca')], between('bb-mm', 'bb-alpaca', 0.8), [],
        "Backed buys each real share through a broker and has it held by a custodian: Alpaca Securities, in Backed's account there."],
      ['v-chain', 'Tokens live on Solana', ['bb-mm', 'bb-backed', ...withSatellites('bb-alpaca'), 'bb-solana', 'bb-sol-mm'], { x: 300, y: 0, zoom: 0.62 }, [],
        "The tokens live on Solana, the main chain for xStocks, in the market maker's wallet. Backed mints one token per share held."],
      ['v-mint', 'Mint one', ['bb-mm', 'bb-backed', ...withSatellites('bb-alpaca'), 'bb-solana', 'bb-sol-mm'], { x: 300, y: 0, zoom: 0.62 }, [['el-mm', 'subscribe']],
        "The market maker pays Backed. Backed funds a share purchase at Alpaca, the share lands in custody, and a new AAPLx is minted to the market maker's wallet, backed by that share."],
    ]],
    'withdraw-xstock': [[
      record('el-rec-you-xstock-1', 'bb-kraken-you', 'AAPLx', 'xstock'),
      ...[1, 2, 3].map((i) => token(`el-tok-kraken-${i}`, 'bb-sol-kraken')),
    ], [
      ['v-claim', 'Your claim at Kraken', ['bb-kraken', 'bb-kraken-you'], on('bb-kraken', 1.3), [],
        "Your Kraken account holds an AAPLx record: Kraken's ledger saying what it owes you. A record is not a token."],
      ['v-tokens', 'Kraken holds the tokens', ['bb-kraken', 'bb-kraken-you', 'bb-solana', 'bb-sol-kraken'], between('bb-kraken', 'bb-solana', 0.85), [],
        "The real tokens sit on Solana in Kraken's own wallet, behind its customers' records."],
      ['v-wallet', 'Your own wallet', ['bb-kraken', 'bb-kraken-you', 'bb-solana', 'bb-sol-kraken', 'bb-sol-you'], between('bb-kraken', 'bb-solana', 0.85), [],
        'You also have your own Solana wallet. A token there is yours on-chain, not a record at Kraken.'],
      ['v-withdraw', 'Withdraw', ['bb-kraken', 'bb-kraken-you', 'bb-solana', 'bb-sol-kraken', 'bb-sol-you'], between('bb-kraken', 'bb-solana', 0.85), [['el-kraken-you-acct', 'withdraw']],
        'Kraken sends a real token from its wallet to yours. Your record at Kraken turns into a ghost.'],
    ]],
    'buy-xstock': [[
      cash('el-usd-you-1', 'bb-you'),
      ...[1, 2, 3].map((i) => record(`el-rec-mm-xstock-${i}`, 'bb-kraken-mm', 'AAPLx', 'xstock')),
      ...[1, 2, 3].map((i) => token(`el-tok-kraken-${i}`, 'bb-sol-kraken')),
    ], [
      ['v-you', 'You', ['bb-you'], on('bb-you', 1.6), [],
        "You are a retail investor, with $100 in your bank. (Amounts simplified: each $100 chip stands for one share's worth.)"],
      ['v-account', 'Your Kraken account', ['bb-you', 'bb-kraken', 'bb-kraken-you'], between('bb-you', 'bb-kraken', 1.1), [],
        "Kraken is an exchange. Your account there lives in Kraken's own ledger: records of what Kraken owes you."],
      ['v-seller', 'A seller', ['bb-you', ...withSatellites('bb-kraken')], between('bb-you', 'bb-kraken', 1.1), [],
        "A seller, here a market maker, has an account in the same ledger, holding AAPLx records. Trades match on Kraken's own order book, in USD."],
      ['v-buy', 'Buy one', ['bb-you', ...withSatellites('bb-kraken')], between('bb-you', 'bb-kraken', 1.1), [['el-you', 'deposit'], ['el-you', 'buy stock']],
        "You deposit $100, then buy one AAPLx. Kraken moves your cash to the seller's account and the seller's record to yours."],
      ['v-onchain', 'Nothing moved on-chain', ['bb-you', ...withSatellites('bb-kraken'), 'bb-solana', 'bb-sol-kraken'], between('bb-you', 'bb-solana', 0.75), [],
        "Your account now holds the AAPLx record, and the seller has your $100. Kraken's wallet on Solana holds the same tokens as before: buying on Kraken moves nothing on-chain."],
    ]],
};

export const buildDecks = () => Object.fromEntries(Object.entries(DECKS).map(([slug, [chips, views]]) => [slug, deck(slug, chips, views)]));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = fileURLToPath(new URL('.', import.meta.url));
  for (const [slug, d] of Object.entries(buildDecks())) {
    mkdirSync(`${here}${slug}`, { recursive: true });
    writeFileSync(`${here}${slug}/deck.json`, JSON.stringify(d, null, 2) + '\n');
    console.log(`wrote examples/finance/${slug}/deck.json`);
  }
}
