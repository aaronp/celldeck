# xStocks, accurately Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "who's who" cast deck and three accurate mini-flow decks (minting, buying on Kraken, withdrawing), all
generated from one cast definition, plus two tool changes: newest-first queries, and a restyle step (with queries
skipping ghosts).

**Architecture:**
- `lib/core.js` gains:
  - query `order: 'newest'`;
  - ghost-skipping in `resolveSelector`'s query branch;
  - a `restyle` action kind, with the same cases as the other kinds in `fillAction`, `actionTexts`, `describeAction`
    and `actionCommand`.
- `examples/finance/build.mjs` defines the cast once (bubbles, elements, connections and their messages) and builds each
  deck as "subset of the cast + views". `npm run examples` writes the decks. Tests check that every deck agrees with the
  cast and that the generator reproduces the committed files.

**Tech Stack:** Plain ES modules, TypeBox 0.32, node:test, `tsc --checkJs` (core and store).

**Spec:** `docs/superpowers/specs/2026-11-28-xstocks-accurate-design.md`

## Global Constraints

- Nothing untrue:
  - no "Kraken issues xStocks";
  - no "buying moves the token";
  - no "a token is a share".
  - Say "announced" for the Kraken–Backed acquisition, and "reportedly" for professional-only redemption.
- No fake helper elements. Ids are fixed by the cast table in the spec, and the generator is their only source.
- Old decks load unchanged. New schema fields are `Type.Optional`.
- `npm test && npm run typecheck` pass after every task. The browser smoke check runs with `node smoke.mjs` in the
  session scratchpad, outside the sandbox.
- The deck 1 path `examples/finance/buy-xstock/deck.json` stays, with the corrected content.

## Review Focus

1. **Ghost-skipping changes existing behaviour.** A query step that used to pick a ghosted element (for example after
   "move, leave ghost") now skips it. It must still pick everything that is not a ghost, and `source`/`target` must
   still resolve to a ghost. Tested in Task 1.
2. **Restyle under the stop rule.** Restyling something already in that style is "nothing to do" and stops the
   message. A withdraw pressed twice must throw, not double-withdraw. Tested in Task 5.
3. **Satellites move when the cast grows.** Orbit positions depend on how many satellites a hub has on stage. A deck
   showing only some of Solana's wallets places them differently from the cast deck. The cast deck must still frame
   every hub. Checked by the smoke screenshot in Task 5.
4. **Connections whose two ends are on stage appear in a view; others do not.** A deck must never contain a
   connection to an element it leaves out, or `parseDeck` fails. Tested in Task 3, which parses every deck and view.
5. **Regenerating must be deterministic.** No `Date`, no random ids. Tested in Task 3 by comparing the generator's
   output with the files byte for byte.

---

### Task 1: Queries: newest first, and skip ghosts

**Files:**
- Modify: `lib/core.js`:
  - `QuerySelector` (add `order`);
  - `resolveSelector` (query branch: drop ghosts, then order by age, newest first when asked);
  - `describeSelector` (`newest`).
- Modify: `lib/ui/steps.js` (`selectorControl`: an Oldest / Newest segmented choice, shown while How many is First or
  First N).
- Test: `test/actions.test.js`

**Interfaces:**
- Produces:
  - `QuerySelector.order?: 'newest'`;
  - `describeSelector({..., count: 1, order: 'newest'})` returns `newest “x”`, and with count 3 returns
    `newest 3 “x”`.

- [ ] **Step 1: Write the failing tests:**

```js
test('newest first picks the most recently created match', () => {
  let s = applyCommand(scene, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n1', label: 'coin' }) });
  s = applyCommand(s, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n2', label: 'coin' }) });
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 1, order: 'newest' }, link), ['n2']);
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 1 }, link), ['n1']);
  assert.equal(describeSelector({ ...query('coin'), count: 1, order: 'newest' }), 'newest “coin”');
  assert.throws(() => parseOrThrow(SelectorSchema, { ...query('coin'), order: 'oldest' }, 'Selector'));
});
test('queries skip ghosts; source and target still name a ghost', () => {
  const s = applyCommand(scene, { type: 'updateElement', id: 'el-identity', patch: { ghost: true } });
  assert.deepEqual(resolveSelector(s, query('identity'), link), []);
  assert.deepEqual(resolveSelector(s, { kind: 'target' }, link), ['el-identity']);
});
```

- [ ] **Step 2: Run and see both fail.** `npm test 2>&1 | grep -E "^✖|ℹ (pass|fail)"`

- [ ] **Step 3: Implement the core.**
  - `order: Type.Optional(Type.Literal('newest', { description: 'With a count: newest first instead of oldest first.' }))`.
  - In `resolveSelector`, filter `!e.ghost` and use `buildOrder(...)`; reverse when `sel.order === 'newest'`; then
    slice to `count`.
  - Write the `describeSelector` prefix as `${s.order === 'newest' ? 'newest' : 'first'}`.
  - Update the QuerySelector description: "Ghosted elements never match."

- [ ] **Step 4: Run.** `npm test && npm run typecheck`. All pass.

- [ ] **Step 5: Editor.**
  - In `selectorControl`, add `segmented([['oldest','Oldest'],['newest','Newest']], …)` beside the How many row,
    hidden when How many is All.
  - `read()` adds `order: 'newest'` only when Newest is chosen and a count is set.
  - Smoke: in the existing how-many smoke flow, also choose Newest. The saved selector has `order: 'newest'`.

- [ ] **Step 6: Commit.** `git commit -am "Queries: newest first; ghosted elements never match a query"`

### Task 2: The restyle step

**Files:**
- Modify: `lib/core.js`:
  - `ActionSchema` (a new variant);
  - `fillAction`, `actionTexts`, `describeAction`, `actionCommand` (a `restyle` case each).
- Modify: `lib/ui/steps.js`:
  - `ACTION_KINDS` gets `['restyle','Restyle']`;
  - `ACTION_GLYPH.restyle` (a pen or brush path);
  - `DEFAULT_ACTION.restyle = () => ({ kind: 'restyle', ghost: true })`;
  - an `actionBody` case: `selectorControl('What', whichOf(a), [['target','Target'],['source','Source'],['query','Query']])`
    plus two checkboxes, Ghost and Strike through. `read()` refuses neither checked ("Pick Ghost, Strike through or
    both.").
- Test: `test/actions.test.js`

**Interfaces:**
- Produces:
  - the schema `{ kind: 'restyle', which?: Selector (source | target | query), ghost?: boolean, strike?: boolean }`.
    The schema refuses an object with neither flag (use `Type.Union` of two objects, or check in `actionCommand`;
    either way `parseOrThrow(ActionSchema, {kind:'restyle'})` must throw).
  - `describeAction`: `Ghost <sel>`, `Strike <sel>` or `Ghost + strike <sel>`. A `false` flag reads `Unghost` or
    `Unstrike`.
  - `actionCommand`: `updateElement` for each picked element whose style differs. If none differ, it throws
    `UserError("“label”: <sel> is already <style>.")`.

- [ ] **Step 1: Write the failing tests** (move fixture: `base`, `mv`, `cam`, `withActions`):

```js
const restyle = (over) => ({ kind: 'restyle', which: { kind: 'source' }, ghost: true, ...over });
const runOwn = (s, el, actions) => { const t = withActions(s, el, [{ id: 'a', label: 'act', actions }]); return { s: t, r: messageCommand(t, createRuntime(t, cam), { kind: 'element', id: el }, 'a', 's') }; };
test('restyle ghosts what it picks', () => {
  const { s, r } = runOwn(base, 'key', [restyle()]);
  assert.equal(byId(applyCommand(s, r.cmd), 'key').ghost, true);
});
test('restyling something already in that style stops the message', () => {
  const ghosted = applyCommand(base, { type: 'updateElement', id: 'key', patch: { ghost: true } });
  assert.throws(() => runOwn(ghosted, 'key', [restyle(), mv()]), (e) => e instanceof UserError && /already/.test(e.message));
});
test('restyle needs ghost or strike, and describes itself', () => {
  assert.throws(() => parseOrThrow(ActionSchema, { kind: 'restyle' }, 'Step'));
  assert.equal(describe(restyle({ strike: true })), 'Ghost + strike source');
  assert.equal(describe({ kind: 'restyle', ghost: false }), 'Unghost target');
});
```

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Implement the core.** Run `npm test && npm run typecheck`. All pass.

- [ ] **Step 4: Editor and smoke.**
  - Add the editor case.
  - Smoke: open a new step, pick Restyle, check Ghost, save. The saved action is `{kind:'restyle', ghost:true}`.
  - Run `node smoke.mjs`. All PASS.

- [ ] **Step 5: Commit.** `git commit -am "Restyle step: ghost or strike elements from a message"`

### Task 3: The cast generator, the cast deck and buying on Kraken

**Files:**
- Create: `examples/finance/build.mjs`. It exports `CAST` (bubbles, elements, links with their messages) and
  `buildDecks() → Record<slug, Deck>`. When run directly, it writes `examples/finance/<slug>/deck.json` for every slug.
  Imports come from `../../lib/core.js`.
- Modify: `package.json`, adding `"examples": "node examples/finance/build.mjs"`.
- Create: `examples/finance/xstocks-cast/deck.json` and regenerate `examples/finance/buy-xstock/deck.json` (both by
  running the script).
- Modify: `test/examples.test.js`. Replace the deck 1 tests with the new ones below, and keep the `play` helper.

**Interfaces:**
- Consumes: Tasks 1-2 (newest, restyle). They are not needed until Task 4 and Task 5, but they are already in place.
- Produces:
  - `CAST.bubbles`, `CAST.elements` and `CAST.links`, with the exact ids from the spec's cast table and relationship
    list;
  - `deck(slug, { bubbles: [...ids], extra elements (records, chips, tokens) per bubble, views: [{ id, name, show: [...bubble ids], camera }] })`.
    A view contains the given bubbles, their cast elements, the deck's starting chips in those bubbles, and every cast
    link whose two ends are present.
  - `buildDecks()` returns:
    - `xstocks-cast`, with views "Who's who" plus one per party (You, Kraken, Backed, Alpaca, Solana, Market maker);
    - `buy-xstock`, with views "You", "Your Kraken account", "A seller", "Buy one" and "Nothing moved on-chain".
  - Deck scenes are their last view (the full stage). Starting chips have fixed ids:
    - `el-usd-you-1`;
    - `el-rec-mm-xstock-1..3` (the seller's records);
    - `el-tok-kraken-1..3` (tokens in Kraken's wallet).
  - Descriptions (`showDescription: true`) carry the spec's facts and sources. The wording is the builder's, within
    the facts.

- [ ] **Step 1: Write the failing tests:**

```js
import { CAST, buildDecks } from '../examples/finance/build.mjs';
const decks = buildDecks();
test('every finance deck agrees with the cast', () => {
  const castB = new Map(CAST.bubbles.map((b) => [b.id, b])), castE = new Map(CAST.elements.map((e) => [e.id, e])), castL = new Map(CAST.links.map((l) => [l.id, l]));
  const pick = (o, keys) => JSON.stringify(keys.map((k) => o[k]));
  for (const [slug, d] of Object.entries(decks)) for (const sc of [d.scene, ...d.views.map((v) => v.scene)]) {
    for (const b of sc.bubbles) assert.equal(pick(b, ['title', 'hue', 'orbit', 'tags']), pick(castB.get(b.id), ['title', 'hue', 'orbit', 'tags']), `${slug} ${b.id}`);
    for (const e of sc.elements) if (castE.has(e.id)) assert.equal(pick(e, ['label', 'bubbleId', 'icon']), pick(castE.get(e.id), ['label', 'bubbleId', 'icon']), `${slug} ${e.id}`);
    for (const l of sc.links) assert.equal(pick(l, ['from', 'to', 'label', 'messages']), pick(castL.get(l.id), ['from', 'to', 'label', 'messages']), `${slug} ${l.id}`);
  }
});
test('the committed finance decks are what the generator makes', () => {
  for (const [slug, d] of Object.entries(decks)) assert.equal(readFileSync(`examples/finance/${slug}/deck.json`, 'utf8'), JSON.stringify(d, null, 2) + '\n', slug);
});
test('buying on Kraken: cash and token swap inside the ledger; nothing moves on Solana', () => {
  const d = decks['buy-xstock'];
  const you = { kind: 'element', id: 'el-you' };
  let s = play(d.scene, you, actionId(d.scene, 'el-you', 'deposit'));
  s = play(s, you, actionId(s, 'el-you', 'buy stock'));
  assert.equal(inBubble(s, 'bb-kraken-you', 'xstock'), 1);
  assert.equal(inBubble(s, 'bb-kraken-mm', 'usd'), 1);
  assert.deepEqual(s.elements.filter((e) => e.bubbleId === 'bb-sol-kraken').map((e) => e.id), d.scene.elements.filter((e) => e.bubbleId === 'bb-sol-kraken').map((e) => e.id));
});
test('buying before depositing buys nothing: your cash starts in your bank, not at Kraken', () => {
  const d = decks['buy-xstock'];
  assert.throws(() => play(d.scene, { kind: 'element', id: 'el-you' }, actionId(d.scene, 'el-you', 'buy stock')), UserError);
});
```

  So the buying test above deposits first: `play(... 'deposit')`, then `play(... 'buy stock')`.

- [ ] **Step 2: Run and see them fail** (the module is missing).

- [ ] **Step 3: Write `build.mjs`.**
  - It holds the cast table, the relationships with their messages, the buying deck, and the cast deck.
  - The buying flow's messages are as in spec mini-flow 2:
    - "deposit" sits on You → Your account;
    - "pay" sits on Your account → Seller's account;
    - "deliver" sits on Seller's account → Your account.
  - "buy stock" on `el-you` is `send "pay" from` a query for `#kraken-you` "Your account". Use a query on the
    account element's own tag, e.g. the tag `acct-you` on `el-kraken-you-acct`.
  - Run `npm run examples`, then `npm test && npm run typecheck`. All pass.

- [ ] **Step 4: Commit.** `git add examples/finance package.json test/examples.test.js && git commit -m "Finance examples: one cast, generated decks; who's who; buying on Kraken corrected"`

### Task 4: Minting an xStock

**Files:**
- Modify: `examples/finance/build.mjs` (the `mint-xstock` deck), `test/examples.test.js`
- Create: `examples/finance/mint-xstock/deck.json` (generated)

**Interfaces:**
- Consumes: `order: 'newest'` (Task 1), `CAST` and `deck()` (Task 3).
- Produces: the `mint-xstock` deck, with spec mini-flow 1's messages on the cast links:
  - "subscribe" is an action on `el-mm`;
  - "pay for shares" sits on Market maker → Backed;
  - "buy share" sits on Backed → Backed's account;
  - "mint" sits on Backed → Market maker's address.

  Its starting cash chips are `el-usd-mm-1..2`. Its views are "The issuer", "Shares are held at a custodian", "Tokens
  live on Solana" and "Mint one".

- [ ] **Step 1: Write the failing test:**

```js
test('minting: cash reaches the broker, a share is held at Alpaca, a backed token lands in the market maker\'s wallet', () => {
  const d = decks['mint-xstock'];
  const s = play(d.scene, { kind: 'element', id: 'el-mm' }, actionId(d.scene, 'el-mm', 'subscribe'));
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
  let s = play(d.scene, { kind: 'element', id: 'el-mm' }, actionId(d.scene, 'el-mm', 'subscribe'));
  s = play(s, { kind: 'element', id: 'el-mm' }, actionId(s, 'el-mm', 'subscribe'));
  const backs = s.links.filter((l) => l.label === 'backs');
  assert.equal(new Set(backs.map((l) => l.from)).size, 2);
  assert.equal(new Set(backs.map((l) => l.to)).size, 2);
});
```

- [ ] **Step 2: Run and see them fail** (no such deck).
- [ ] **Step 3: Add the deck to `build.mjs`.** Run `npm run examples`, then `npm test && npm run typecheck`. All pass.
- [ ] **Step 4: Commit.** `git add examples/finance test/examples.test.js && git commit -m "Finance examples: minting an xStock"`

### Task 5: Withdrawing to your wallet, the menu, and the smoke check

**Files:**
- Modify: `examples/finance/build.mjs` (the `withdraw-xstock` deck), `test/examples.test.js`
- Create: `examples/finance/withdraw-xstock/deck.json` (generated)
- Modify: `index.html`. In the Examples · Finance group, in story order: "xStocks: who's who", "Minting an xStock",
  "Buying an xStock on Kraken" (same path as today) and "Withdrawing to your wallet".

**Interfaces:**
- Consumes: restyle and ghost-skipping (Tasks 1-2), and the cast.
- Produces: the `withdraw-xstock` deck.
  - "withdraw" is an action on `el-kraken-you-acct` that sends "withdraw" along Your account → Your address.
  - The "withdraw" steps are exactly as in spec mini-flow 3: connect "withdrawn as" (dashed), move the oldest token
    (leave nothing), restyle the oldest record (ghost).
  - Starting chips:
    - your record `el-rec-you-xstock-1`;
    - Kraken's tokens `el-tok-kraken-1..3`.
  - Views: "Your claim at Kraken", "Kraken holds the tokens", "Your own wallet", "Withdraw".

- [ ] **Step 1: Write the failing tests:**

```js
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
  assert.throws(() => play(s, acct, actionId(s, 'el-kraken-you-acct', 'withdraw')), UserError);
});
```

- [ ] **Step 2: Run and see it fail.**
- [ ] **Step 3: Add the deck and the menu links.** Run `npm run examples`, then `npm test && npm run typecheck`. All
  pass.
- [ ] **Step 4: Smoke.** Extend section 8 of `smoke.mjs`. For each of the four menu entries:
  - open it, and check that `?src=` and the bubble ids match the generated deck;
  - for minting, buying and withdrawing, select the actor and press its main button;
  - minting and withdrawing need a wait of about 6 s, because the chains are 2-3 packets long;
  - check the counts as in the unit tests, reading `app.scene` via `import('/lib/ui/state.js')`;
  - take a screenshot of the cast deck's "Who's who" (`SHOT_CAST`) and look at it: every hub is visible and nothing
    overlaps badly. If it doesn't look right, adjust hub positions in `build.mjs` and regenerate.

  Run `node smoke.mjs`. All PASS.
- [ ] **Step 5: Commit.** `git add examples/finance index.html test/examples.test.js && git commit -m "Finance examples: withdrawing to your wallet; menu lists the series"`
