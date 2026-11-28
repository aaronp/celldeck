# Finance examples Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Element actions, "how many" on query steps, a step that has nothing to do stops the rest, and deck 1
"Buying an xStock" shipped under File → Examples → Finance.

**Architecture:**
- The core (`lib/core.js`) stays pure.
  - A message is found by where it lives, `At = { kind: 'link' | 'element', id }`.
  - `messageCommand` runs either kind. For an element's own action, source and target are both that element.
- The UI (`lib/ui/messages.js`) sends a connection message as a travelling packet, and fires an element action at
  once with a pulse.
- Examples are plain `<a href="?src=…">` links in the File menu, so they reuse `?src=` loading and never touch the
  deck saved in this browser.
  - This departs from the spec, which asked for a submenu built from a constant in `openfile.js`. Links in a labelled
    group need no JS, and adding a deck is still one line.

**Tech Stack:** Plain ES modules, TypeBox 0.32 schemas, node:test, `tsc --checkJs` (core and store only).

**Spec:** `docs/superpowers/specs/2026-11-28-finance-examples-design.md`

## Global Constraints

- Decks saved before this change must load unchanged. Every new field is `Type.Optional`.
- `npm test && npm run typecheck` must pass after every task.
- A step that has nothing to do raises a `UserError`, which becomes a note. Programming errors stay `Error('bug: …')`.
- Limits come from `LIMITS`. An element holds up to `LIMITS.messages` actions.
- No fake helper elements in example decks. Where deck 1 simplifies, it says so (Backed Finance is the issuer).
- Browser smoke check: `node smoke.mjs` in the session scratchpad. It runs outside the sandbox and needs the
  `examples/` folder served.

## Review Focus

1. **Loops.** An element action whose step sends its own label: the chain must stop at `LIMITS.chain` with the
   "Stopped a chain" note. The page must not freeze or recurse without bound. Element actions fire synchronously, so
   the depth guard must run before each immediate fire. Covered by the Task 4 smoke step.
2. **Saving and sharing.** A deck with element actions and counted queries must round-trip through `parseDeck`, the
   share link and autosave. Covered by a Task 3 test.
3. **Same label on both kinds.** A `send` whose selector picks an element that has both a connection message and its
   own action with that label fires both. Covered by a Task 3 test.
4. **Deleting while editing.** If the element whose action is open in the editor is deleted, or the selection changes,
   the editor closes. Today the editor already closes when its connection is deselected; the same must hold for
   elements. Covered by a Task 4 smoke step.
5. **Opening an example.** It leaves the localStorage deck untouched, and loading the page without `?src` shows the
   visitor's own deck again. Covered by a Task 5 smoke step.

---

### Task 1: A step that has nothing to do stops the rest

**Files:**
- Modify: `lib/core.js` (`messageCommand`, ~1507-1531)
- Test: `test/actions.test.js`

**Interfaces:**
- Produces: the same `messageCommand` result shape. Steps after the first `UserError` are not run. Its note is in
  `notes`.

- [ ] **Step 1: Write the failing tests** in `test/actions.test.js`, using the existing move fixture (`sendMove`,
  `mv`, `byId`):

```js
test('a step with nothing to do stops the steps after it; earlier steps stay done', () => {
  // step 1 moves key; step 2 matches nothing; step 3 would move wallet
  const q = (t) => ({ kind: 'query', q: t, tags: [], icons: [] });
  const msg = { id: 'm', label: 'publish', actions: [mv(), mv({ which: q('zzz-none') }), mv({ which: q('wallet') })] };
  const s = applyCommand(base, { type: 'addLink', link: { id: 'k2a', from: 'key', to: 'accounts', label: '', head: 'end', dash: 'solid', elasticity: 0, tags: [], messages: [msg] } });
  const r = messageCommand(s, createRuntime(s, { x: 0, y: 0, zoom: 1 }), { kind: 'link', id: 'k2a' }, 'm', 's');
  const after = applyCommand(s, r.cmd);
  assert.equal(byId(after, 'key').bubbleId, 'chain');
  assert.equal(byId(after, 'wallet').bubbleId, 'dev');
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /nothing matched/);
});
```

  This test already uses Task 3's `At` argument. In Task 1, pass `'k2a'` instead, and Task 3 updates it.

- [ ] **Step 2: Run and see it fail.** Run: `npm test 2>&1 | grep -E "✖|ℹ (pass|fail)"`. Expected: the new test
  fails, because wallet ended in `chain`.

- [ ] **Step 3: Implement.** In `messageCommand`, replace `msg.actions.forEach` with a `for` loop that `break`s after
  pushing a `UserError`'s note. The final `if (!cmds.length && !sends.length) throw new UserError(notes.join(' '))`
  stays. Update the JSDoc above it: "steps run in order; the first step with nothing to do stops the rest".

- [ ] **Step 4: Run.** `npm test && npm run typecheck`. Expected: all pass.

- [ ] **Step 5: Commit.** `git commit -am "Messages: a step with nothing to do stops the steps after it"`

### Task 2: How many: first / N / all on query selectors

**Files:**
- Modify: `lib/core.js` (`QuerySelector` ~161, `resolveSelector` ~1290, `describeSelector` ~1310)
- Modify: `lib/ui/steps.js` (`selectorControl` ~61-106)
- Test: `test/actions.test.js`

**Interfaces:**
- Produces:
  - `QuerySelector.count?: integer`, 1..`LIMITS.elements`. Absent means all.
  - `resolveSelector` returns query matches oldest first, using the existing private `buildOrder` (`seq`, then
    deck order), sliced to `count`.
  - `describeSelector` prefixes `first ` (count 1) or `first N ` (count N > 1).

- [ ] **Step 1: Write the failing tests:**

```js
test('a counted query picks the oldest matches first', () => {
  let s = applyCommand(scene, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n1', label: 'coin' }) });
  s = applyCommand(s, { type: 'addElement', bubbleId: 'bb-app', element: newElement({ id: 'n2', label: 'coin' }) });
  s = applyCommand(s, { type: 'moveElement', id: 'n1', toBubbleId: 'bb-app' }); // moving appends n1 to the end of scene.elements; age must win
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 1 }, link), ['n1']);
  assert.deepEqual(resolveSelector(s, { ...query('coin'), count: 5 }, link), ['n1', 'n2']);
  assert.deepEqual(resolveSelector(s, query('coin'), link), ['n1', 'n2']);
});
test('describeSelector names the count', () => {
  assert.equal(describeSelector({ ...query('db'), count: 1 }), 'first “db”');
  assert.equal(describeSelector({ ...query('', ['x']), count: 3 }), 'first 3 #x');
});
test('a query count must be at least 1', () => {
  assert.throws(() => parseOrThrow(SelectorSchema, { ...query('db'), count: 0 }, 'Selector'));
});
```

  Import `newElement`, `parseOrThrow` and `SelectorSchema`. If `moveElement` into the same bubble is refused, move n1
  out to a second bubble and back instead. The point is that n1 ends up later in the array while staying older.

- [ ] **Step 2: Run and see them fail.** Expected: the count and describe tests fail, and the schema test fails
  because `count` is not allowed yet (additionalProperties).

- [ ] **Step 3: Implement the core.**
  - Add `count: Type.Optional(Type.Integer({ minimum: 1, maximum: LIMITS.elements, description: 'How many matches, oldest first; absent for all of them.' }))`.
  - In `resolveSelector` (query branch), use `buildOrder(scene.elements.filter(...))` and then `.slice(0, sel.count)`
    (`slice(0, undefined)` keeps all).
  - In `describeSelector`, add the prefix.

- [ ] **Step 4: Run.** `npm test && npm run typecheck`. Expected: all pass.

- [ ] **Step 5: Step editor UI.**
  - In `selectorControl`, add `segmented([['all','All'],['first','First'],['n','N']], …, 'How many')` and a
    `stepper` (2..`LIMITS.elements`, shown only for N) to the query sub-box. Both use the `dom.js` helpers.
  - `read()` adds `count`: absent for All, 1 for First, the stepper value for N.
  - Initialise both from `sel.count`.

- [ ] **Step 6: Smoke.**
  - Add a check to `smoke.mjs`: open a step editor on a fixture message, set a query to First, save, and see the
    step text start with "first".
  - Run `node smoke.mjs` (outside the sandbox). Expected: all PASS.

- [ ] **Step 7: Commit.** `git commit -am "Query steps: how many (all, first, first N), oldest first"`

### Task 3: Element actions in the core

**Files:**
- Modify: `lib/core.js`:
  - `ElementSchema`;
  - typedefs `Send` and `Hints` (~766);
  - `actionCommand`'s `send` and `split` cases;
  - `messageCommand`;
  - new `findMessage`.
- Modify: `lib/ui/messages.js`, so its callers pass `At`. Enough to keep the page working; the UI comes in Task 4.
- Test: `test/actions.test.js`, `test/model.test.js`

**Interfaces:**
- Produces:
  - `/** @typedef {{ kind: 'link' | 'element', id: string }} At */`
  - `ElementSchema.messages?: Message[]` (maxItems `LIMITS.messages`).
  - `findMessage(scene, at, messageId) → { msg, link } | null`. Here `link` is the real connection, or
    `{ from: id, to: id }` for an element action.
  - `messageCommand(scene, rt, at, messageId, seed, values = {})`, the same result as today.
    - A missing owner throws a UserError: "The connection was removed before the message arrived." or "The element
      was removed before its action ran."
    - A missing message throws "The message was deleted before it arrived."
  - `Send = { at: At, messageId: string, values: Record<string,string> }`.
  - A `send` step picks, for each selected element, its connection messages with the label (`at: {kind:'link'}`) and
    its own actions with the label (`at: {kind:'element'}`).
  - `split` from an element action (`link.from === link.to`): each element flies out from its bubble's centre, not
    from the sender's position.

- [ ] **Step 1: Write the failing tests** in `test/actions.test.js`:
  - In `sendMove`, change the argument `'k2a'` to `{ kind: 'link', id: 'k2a' }`, and the same in Task 1's test and
    the resend test.
  - Add a fixture helper `withActions(scene, elementId, messages)`, which is `updateElement` with a `messages` patch,
    and `const cam = { x: 0, y: 0, zoom: 1 }`.

```js
test('an element action runs on its own element: add buds into its bubble', () => {
  const s = withActions(base, 'wallet', [{ id: 'earn', label: 'earn', actions: [{ kind: 'add', label: '$100', icon: null, tags: ['usd'], hue: null }] }]);
  const r = messageCommand(s, createRuntime(s, cam), { kind: 'element', id: 'wallet' }, 'earn', 's');
  const after = applyCommand(s, r.cmd);
  assert.equal(after.elements.find((e) => e.label === '$100').bubbleId, 'dev');
  assert.deepEqual(Object.values(r.hints.spawnFrom), ['wallet']);
});
test('send reaches element actions as well as connection messages with that label', () => {
  // key has a connection message "go" on k2a and also its own action "go"; wallet's action sends "go" from key
  let s = applyCommand(base, { type: 'addLink', link: newLink({ id: 'k2a', from: 'key', to: 'accounts', messages: [{ id: 'm', label: 'go', actions: [mv()] }] }) });
  s = withActions(s, 'key', [{ id: 'own', label: 'go', actions: [mv()] }]);
  s = withActions(s, 'wallet', [{ id: 't', label: 'trigger', actions: [{ kind: 'send', from: { kind: 'query', q: 'key', tags: [], icons: [] }, message: 'go' }] }]);
  const r = messageCommand(s, createRuntime(s, cam), { kind: 'element', id: 'wallet' }, 't', 's');
  assert.deepEqual(r.sends.map((x) => x.at).sort((a, b) => a.kind.localeCompare(b.kind)), [{ kind: 'element', id: 'key' }, { kind: 'link', id: 'k2a' }]);
});
test('an element action on a removed element says so', () => {
  assert.throws(() => messageCommand(base, createRuntime(base, cam), { kind: 'element', id: 'nope' }, 'x', 's'), (e) => e instanceof UserError && /element was removed/.test(e.message));
});
```

  In `test/model.test.js`:

```js
test('a deck with element actions and counted queries survives save and share', async () => {
  const s = applyCommand(scene, { type: 'updateElement', id: 'el-ui', patch: { messages: [{ id: 'a', label: 'go', actions: [{ kind: 'remove', which: { kind: 'query', q: 'x', tags: [], icons: [], count: 1 } }] }] } });
  const deck = parseDeck({ ...EMPTY_DECK, scene: s });
  assert.deepEqual(await decodeDeckLink(await encodeDeckLink(deck)), deck);
});
```

- [ ] **Step 2: Run and see them fail.** Expected: failures on the `messages` patch (`bug: bad`), on the `At`
  argument, and on the missing element-action sends.

- [ ] **Step 3: Implement** the Interfaces block in `lib/core.js`:
  - `messageCommand` uses `findMessage`, then builds the same `link`-shaped object that `actionCommand` already takes.
    Callers of `actionCommand` don't change.
  - Copies carry their actions (spec), so nothing strips `messages`. `duplicateElement` and the move twin's
    `...look` already copy them.
  - Then update `lib/ui/messages.js` minimally:
    - packets store `at` instead of `linkId`;
    - `sendMessage(at, messageId, depth, values)` is used only for `kind: 'link'` for now;
    - the `sends` loop calls it with `sd.at`;
    - an element-kind send can be skipped with a `showError` "not yet" until Task 4. Keep that call; Task 4
      replaces it.
  - Update `input.js`'s digit-key call and the overlay packet lookup (it reads `pk.linkId`; switch it to `pk.at.id`).

- [ ] **Step 4: Run.** `npm test && npm run typecheck`, then `node smoke.mjs`. Expected: all pass. The existing
  message smoke checks prove the packets still work.

- [ ] **Step 5: Commit.** `git commit -am "Core: element actions (At owner for messages); send reaches them"`

### Task 4: Element actions in the UI

**Files:**
- Modify: `index.html`. In `#inspElement` add an Actions field: `<span class="lbl" id="eActsLbl">Actions</span>`, a
  note, `<ul class="mlist" id="eActs">` and `<button id="eActAdd">Add action</button>`.
- Modify: `lib/ui/messages.js`:
  - editor owner;
  - the shared list-row renderer;
  - message bar ordering;
  - immediate firing.
- Modify: `lib/ui/state.js`: `msgDraft: { at, messageId, actions }`, and new `pulses: []`.
- Modify: `lib/ui/steps.js`, only where it reads `msgDraft.linkId`.
- Modify: `lib/ui/overlay.js` and `lib/main.js`: draw the pulses and pass `app.pulses`.
- Modify: `lib/ui/input.js`: digit keys use `m.at`.

**Interfaces:**
- Consumes: Task 3's `At`, `findMessage` and `messageCommand`.
- Produces:
  - `availableMessages()` returns `{ at, msg, target | null }[]`, with the element's own actions first.
  - `requestSend(at, messageId)`.
  - `fire(at, messageId, depth, values)`. A link kind is a packet. An element kind runs now, pushes
    `{ id, start: app.rt.t }` to `app.pulses`, then handles its sends.
  - `deliver(at, messageId, values, depth)` is the shared body of today's per-packet delivery. The chain-limit check
    runs before any further `fire`.

- [ ] **Step 1: Editor owner.**
  - `openMessageEditor(at, messageId)`. For the element kind, move the `#msgEd` form under `#eActAdd` with
    `$('eActAdd').after($('msgEd'))`; for the link kind, move it back after `#lMsgAdd`'s field.
  - Save writes `updateElement { messages }` or `updateLink { messages }`.
  - The "close when the owner is deselected" rule in `renderMessages` compares `msgDraft.at` with the selection, for
    both kinds.
  - The editor title says "New action" or "Edit “x”" for elements. The steps heading reads "When it runs, in order"
    for element actions and "When it arrives, in order" for messages.

- [ ] **Step 2: Lists.** Pull the `#lMsgs` row builder out into `messageRow(at, m, subtitle, onDelete)` and use it for
  `#eActs` too. An element action's subtitle is just `describeMessage(m)`, with no "→".

- [ ] **Step 3: Message bar.**
  - Own actions come first.
  - A button for an element action has no `→ target` span. Its glyph is the first step's.

- [ ] **Step 4: Firing and pulse.**
  - `fire` as in the Interfaces block.
  - The overlay draws each pulse as an expanding ring around the element's chip: about 0.5 s, then fading. Pulses
    older than 0.6 s are pruned in the frame loop.

- [ ] **Step 5: Smoke checks** in `smoke.mjs`, using a fixture deck with element actions:
  - (a) select an element, Add action "earn" with an add step, save, press it in the bar, and a new element appears;
  - (b) an action "loop" whose only step sends "loop" from source: pressing it shows the "Stopped a chain" error,
    and the page still responds;
  - (c) open an action in the editor, delete that element, and the editor is gone;
  - (d) digit key 1 fires the first own action.

  Run `npm test && npm run typecheck && node smoke.mjs`. Expected: all pass.

- [ ] **Step 6: Commit.** `git commit -am "Element panel: actions; message bar shows them first; they fire at once with a pulse"`

### Task 5: Built-in examples and deck 1

**Files:**
- Create: `examples/finance/buy-xstock/deck.json`
- Modify: `index.html`. At the end of `#fileMenu`, add a `<div class="mgroup" role="group" aria-label="Examples · Finance">`
  with a heading "Examples · Finance" and `<a role="menuitem" href="?src=examples/finance/buy-xstock/deck.json">Buying an xStock</a>`.
- Modify: `lib/app.css`, with minimal styles for the group heading and for an `a` in `.menu` that looks like the
  buttons.
- Modify: `test/model.test.js` and `test/store.test.js`. Both walk `examples/*/deck.json` today. Change the one in
  `model.test.js` to `readdirSync('examples', { recursive: true }).filter((f) => f.endsWith('deck.json'))`, and delete
  the duplicate walk in `store.test.js`.
- Modify: `README.md`, adding one line in the layout or examples text: "Built-in examples: File → Examples."
- Test: `test/examples.test.js` (new), which plays deck 1.

**Interfaces:**
- Consumes: Tasks 1-4.
- Deck 1's ids, which deck 2 reuses:
  - bubbles `bb-you` and `bb-kraken`;
  - elements `el-you` and `el-kraken`;
  - links `ln-you-kraken` and `ln-kraken-you`.

- [ ] **Step 1: Write the failing test** `test/examples.test.js`:

```js
// Plays a deck's element action and every send it sets off, ignoring travel time.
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

test('deck 1: buy stock swaps one $100 for one xStock', () => {
  const s = play(deck.scene, { kind: 'element', id: 'el-you' }, actionId(deck.scene, 'el-you', 'buy stock'));
  assert.equal(inBubble(s, 'bb-you', 'xstock'), 1);
  assert.equal(inBubble(s, 'bb-you', 'usd'), inBubble(deck.scene, 'bb-you', 'usd') - 1);
  assert.equal(inBubble(s, 'bb-kraken', 'xstock'), inBubble(deck.scene, 'bb-kraken', 'xstock') - 1);
});
test('deck 1: no money, no xStock', () => {
  let s = deck.scene;
  for (const e of s.elements.filter((x) => x.tags.includes('usd'))) s = applyCommand(s, { type: 'deleteElement', id: e.id });
  // hop 1 (buy stock) only sends; hop 2 (send money) finds no $100, so it does nothing and never sends "send asset"
  assert.throws(() => play(s, { kind: 'element', id: 'el-you' }, actionId(s, 'el-you', 'buy stock')), UserError);
});
test('deck 1: earn money and mint stock add one each', () => {
  const earned = play(deck.scene, { kind: 'element', id: 'el-you' }, actionId(deck.scene, 'el-you', 'earn money'));
  assert.equal(inBubble(earned, 'bb-you', 'usd'), inBubble(deck.scene, 'bb-you', 'usd') + 1);
  const minted = play(deck.scene, { kind: 'element', id: 'el-kraken' }, actionId(deck.scene, 'el-kraken', 'mint stock'));
  assert.equal(inBubble(minted, 'bb-kraken', 'xstock'), inBubble(deck.scene, 'bb-kraken', 'xstock') + 1);
});
```

  Run it and expect it to fail: there is no deck file yet.

- [ ] **Step 2: Author `deck.json`** per spec §4:
  - The bubbles, elements, tags (`customer`, `kraken`, `usd`, `xstock`) and both connections with their messages:
    - "send money": move, first `#usd #customer`, into the target's bubble, leave nothing; then
      `send "send asset" from target`.
    - "send asset": move, first `#xstock #kraken`, into the target's bubble.
  - The element actions:
    - on You, "earn money" (add `$100`, `usd`) and "buy stock" (`send "send money" from source`);
    - on Kraken, "mint stock" (add `AAPLx`, `xstock`).
  - Five views as in spec §4.
  - The Kraken view's element description, with `showDescription`: "xStocks are issued by Backed Finance; each token
    is backed by a real share held by a custodian. Kraken is where you buy it."
  - The easiest way to author it is to build it in the page, then Download, so ids and positions are valid. Rename
    the ids to the ones in the Interfaces block afterwards.

- [ ] **Step 3: Run.** `npm test && npm run typecheck`. Expected: all pass, including the walk over the nested folder.

- [ ] **Step 4: Smoke** in `smoke.mjs`:
  - Seed localStorage with the fixture deck.
  - Open the File menu and click "Buying an xStock". The URL has `?src=…buy-xstock…`.
  - Step to the "Buy one" view, select You, press "buy stock", and wait about 3 s. One AAPLx is in You's bubble.
  - The localStorage deck is byte-identical to the seeded one.
  - Load the page without `?src`, and the fixture deck shows.

  The smoke server already serves the repo root, `examples/` included. Run `node smoke.mjs`. Expected: all PASS.

- [ ] **Step 5: Commit.** `git add examples/finance test/examples.test.js && git commit -am "Examples: File → Examples → Finance → Buying an xStock (deck 1)"`
