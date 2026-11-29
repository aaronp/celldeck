# Recorded Presses Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Slides carry recorded button presses that the presenter plays with →.
- The generated finance decks carry their presses and pass them forward to the next slide.
- The cast deck introduces one party per slide.

**Architecture:**
- **Core** (pure, `lib/core.js`) owns the press format, checking presses against a slide (`fitPresses`), and
  deterministic replay (`playPress`).
- The **generator** and the **tests** use the same `playPress`, so a deck that loads also plays.
- The **UI** adds two thin layers over the existing message firing:
  - recording, in `lib/ui/messages.js` and `lib/ui/views.js`;
  - playback, in `lib/ui/views.js` and `lib/ui/present.js`.

**Tech Stack:** Plain ES modules, TypeBox 0.32, node:test, `tsc --checkJs` (core, store), headless-Chrome smoke script
in the scratchpad.

**Spec:** `docs/superpowers/specs/2026-11-29-recorded-presses-design.md`

## Global Constraints

- Plain ES modules, no build step. TypeBox schemas are the source of truth, with `Static` JSDoc typedefs.
- `npm test` and `npm run typecheck` pass after every task. The byte-for-byte regeneration test stays.
- Decks saved before this change load unchanged (`presses` is optional).
- `LIMITS.presses` = 20 per view.
- `values` keys follow `FIELD_PATTERN`, and each value is at most 60 characters (the same as a send step's `args`).
- Refusal note, exactly: `Recording: “<label>” was made by an earlier press, so it can't be replayed. Not recorded.`
- Save-over drop note: `Dropped press “<message label>” on <owner label>: <reason>.`
- The Save button's title while recording, exactly: `Stop recording to save over this slide`.
- HUD while a slide has presses: `<i> / <n> · <name> · press <k> of <m>`.
- Presenting never writes to the deck.

## Review Focus

1. **Leaving a slide or entering present mode while Record is on.** Expected: Record turns off. Nothing is appended to
   the slide you left. (Task 3 smoke.)
2. **→ pressed twice quickly on "Buy one".** Expected: the second → is ignored while the deposit packet is still
   travelling, and no problem banner appears. (Task 4 smoke.)
3. **A message with fields, recorded then replayed.** Expected: the recorded values are used and the form doesn't
   appear in present mode. (Task 1 core test, Task 4 `playNextPress` path.)
4. **Save over after deleting an element a press targets.** Expected: that press is dropped with the note, and the
   other presses are kept. (Task 1 `fitPresses` test, Task 3 smoke.)
5. **Jump navigation mode on a slide with presses.** Expected: → still plays the presses first, then jumps. (Task 4
   smoke.)

---

### Task 1: Core — press format, checking, deterministic replay

**Files:**
- Modify: `lib/core.js`:
  - `LIMITS` (line ~73);
  - `ViewSchema` (line ~373);
  - `parseDeck` (line ~424);
  - add near `messageCommand` (line ~1578).
- Create: `test/presses.test.js`.

**Interfaces:**
- Produces:
  - `PressSchema`: TypeBox object `{ at: {kind:'element'|'link', id}, messageId: Id, values?: Record<FIELD, string≤60> }`,
    with `additionalProperties: false`. Typedef `Press`.
  - `ViewSchema.presses?: Press[]`, at most `LIMITS.presses`.
  - `fitPresses(scene: Scene, presses: Press[]) -> { kept: Press[], dropped: { press: Press, note: string }[] }`. A
    press fits when its `at` is in `scene`, its message is on that owner, and every `values` key is one of that
    message's `fields`. Each `note` is the full drop note from Global Constraints. The reason part is one of:
    - `<owner label> is no longer on this slide`;
    - `the message is gone`;
    - `“<key>” is not one of its fields`.
  - `parseDeck` throws a `UserError` naming the view and the first dropped note when any view's presses don't all fit
    its own scene.
  - `playPress(scene: Scene, press: Press, seed: string) -> Scene`. Fires the press and every send it sets off, in
    order, ignoring travel time, up to `LIMITS.chain` hops (the same loop as `play()` in
    `test/examples.test.js:9-18`). It uses `createRuntime(scene, {x:0,y:0,zoom:1})` per hop, with seed
    `${seed}${hop}-`. It **throws a `UserError` carrying the notes** when any hop returns notes.

- [ ] **Step 1: Write the failing tests** in `test/presses.test.js`:
  - a view with one valid press parses;
  - a press on an element not in the view's scene is rejected, and the message contains `is no longer on this slide`;
  - a press whose `messageId` isn't on its owner is rejected (`the message is gone`);
  - a `values` key that isn't a field is rejected (`is not one of its fields`);
  - 21 presses are rejected by the schema;
  - `fitPresses` keeps the good presses and drops the bad, in order, and `dropped[0].note` matches
    `/^Dropped press “.+” on .+: .+\.$/`;
  - `playPress` with `values` fills `$field` (use an element action with `fields: ['who']` and a step
    `{kind:'add', label:'$who'}`, then assert an element labelled with the value exists);
  - `playPress` throws a `UserError` when a step can do nothing (a move with no match);
  - a deck with no `presses` anywhere still parses unchanged (`deepEqual` to the input after a round trip).
- [ ] **Step 2: Run** `node --test test/presses.test.js`. Expected: FAIL (`PressSchema`/`fitPresses`/`playPress` not
  exported).
- [ ] **Step 3: Implement** the produced names in `lib/core.js`. Add `presses: 20` to `LIMITS`.
- [ ] **Step 4: Replace `play()` in `test/examples.test.js` with `playPress`.** Keep the per-play seed counter, and
  keep the press-from-label helper. Run `npm test && npm run typecheck`. Expected: all pass, typecheck clean.
- [ ] **Step 5: Commit** `Presses: a view can carry recorded presses; fitPresses checks them, playPress replays them`.

### Task 2: Generator — presses in the decks, carried forward; the cast introduces itself

**Files:**
- Modify: `examples/finance/build.mjs`.
- Modify: `test/examples.test.js`.
- Regenerate: `examples/finance/*/deck.json`.

**Interfaces:**
- Consumes: `playPress`, `PressSchema` (Task 1).
- Produces: `buildDecks()`, unchanged in signature. The `SCRIPTS` export is **removed**. Views carry `presses` instead.

- [ ] **Step 1: Write the failing tests** in `test/examples.test.js`. Delete the three `SCRIPTS`-based tests and add:
  - **every example deck plays.** For each `examples/**/deck.json`, parse it. For each view, fold `playPress` over
    `view.presses ?? []` from `view.scene`, with seed `${file}-${view.id}-`. `doesNotThrow`, with the message naming
    the file, view and press index.
  - **buttons only if pressed or set off.** Same as today, but the live labels come from each deck's
    `views[].presses` (resolve each press's message label from its view's scene).
  - **the slide after a recorded slide starts where it ended.** `buy-xstock`: in view `v-onchain`, `bb-kraken-you`
    holds 1 non-ghost `xstock` and 0 `usd`, and `bb-kraken-mm` holds 1 `usd`. `withdraw-xstock` and `mint-xstock`
    have no slide after their recorded one, so they need no assertion.
  - **the cast introduces itself.** `xstocks-cast` view ids, in order: `v-you, v-kraken, v-mm, v-backed, v-alpaca,
    v-solana, v-ethereum, v-who`. Each view's bubble set strictly grows. Every view before `v-who` has
    `stage.showDescription === true` and a non-empty `stage.description`. `v-who` holds every cast bubble.
  - **slides with presses have notes.** `showDescription` is true and the description is non-empty. The
    `<b>label</b>` naming test goes, because notes now describe the step rather than the button.
- [ ] **Step 2: Run** `node --test test/examples.test.js`. Expected: FAIL (`SCRIPTS` import gone, or the new
  assertions fail).
- [ ] **Step 3: Implement in `build.mjs`:**
  - The view tuple stays `[id, name, show, camera, press?, notes?]`. `press` is `[elementId, actionLabel][]`. Each
    entry resolves to `{ at: {kind:'element', id}, messageId }` through the cast action's id. Unknown labels throw at
    build time.
  - **Carry forward.** `deck()` keeps a running world: all elements, plus links added by presses.
    - Each view's scene is cut from the world, as `sceneOf` does today.
    - After a view, fold `playPress` over its presses on **that view's scene**, with seed `${slug}-${viewId}-${k}-`.
    - Write the result back into the world. Elements in the view's shown bubbles are replaced by the result's
      elements. Links in the result that aren't cast links are added to the world.
    - Later views are cut from the updated world.
  - **Notes.** A view's `notes` (HTML) become `stage.description`, with `showDescription: true`. A view with presses
    must have notes, and the build throws otherwise. Drop `notesFor`.
  - **Cast deck:**
    - The views from the test above. Each adds its party: Kraken with `bb-kraken-you`/`bb-kraken-mm`, Alpaca with
      `bb-alpaca-backed`, Solana with its three wallets.
    - Each view's notes are that party's hub element description, without the `SOURCES` suffix. The cast keeps
      SOURCES on the elements themselves.
    - Camera: `on(hub)` per party, and `v-who` keeps `{x:0,y:0,zoom:0.46}`.
  - **Notes for the other decks.** Every slide gets one or two sentences of draft wording (the owner will edit it).
    The recorded slides:
    - **Buy one:** "You deposit $100, then buy one AAPLx. Kraken moves your cash to the seller's account and the
      seller's record to yours.";
    - **Mint one:** "The market maker pays Backed. Backed funds a share purchase at Alpaca, the share lands in
      custody, and a new AAPLx is minted to the market maker's wallet, backed by that share.";
    - **Withdraw:** "Kraken sends a real token from its wallet to yours. Your record at Kraken turns into a ghost."
- [ ] **Step 4: Run** `npm run examples && npm test && npm run typecheck`. Expected: all pass, and the regeneration
  test is green.
- [ ] **Step 5: Commit** `Finance examples: slides carry their presses and pass the result on; the cast introduces
  itself`.

### Task 3: Recording in the editor

**Files:**
- Modify: `lib/ui/state.js` (`app.recording: false`).
- Modify: `lib/ui/messages.js` (`requestSend`/`fire` entry).
- Modify: `lib/ui/views.js`:
  - `goToView`, `updateView` callers (Save over), `saveView`, `renderViewChips`;
  - the record controls.
- Modify: `lib/ui/present.js` (`enterPresent` turns Record off).
- Modify: `index.html` (`#vedit`: `#vRec` toggle button with `aria-pressed`, `#vRecN` count, `#vClear`).
- Modify: `lib/app.css`.
- Smoke: the scratchpad `smoke.mjs`.

**Interfaces:**
- Consumes: `fitPresses`, `PressSchema` (Task 1).
- Produces:
  - `pressFromButton(at, messageId, values)` in `messages.js`. It is the single place a button press goes after its
    values are known. `requestSend` and its form submit call it.
    - When `app.recording` and a view is active, it first runs
      `fitPresses(presentedScene(app.views, app.activeViewId), [press])`.
      - If the press is dropped, it shows the refusal note (Global Constraints) and does not fire.
      - Otherwise, if this is the first press since Record went on and `app.scene` differs from the snapshot, it
        reloads the snapshot first (`goToView`, then set `app.recording` back on).
      - Then it appends through `app.store.updateView(id, { presses: [...old, press] })` and fires.
    - When not recording, it just fires.
  - `setRecording(on: boolean)` in `views.js`. `goToView` and `enterPresent` call `setRecording(false)`.

- [ ] **Step 1: Write the failing smoke checks** (new section in `smoke.mjs`):
  - open the buy deck (the `?src=` link);
  - go to "Buy one", click `#vRec`, select You, press **deposit**;
  - the active view's `presses.length` is 1, and `#vRecN` reads `1 press`;
  - `#vUpdate` is disabled, with title `Stop recording to save over this slide`;
  - click another view chip, then `app.recording === false`;
  - back on "Buy one", Record on, press **deposit**, then call `pressFromButton` (imported from `/lib/ui/messages.js`) with `at` = the id of the `$100` now in your account (made by no press here, but absent from the snapshot's account bubble is not enough — use a fresh id the snapshot lacks, e.g. an element added by hand after the snapshot). Assert the refusal note shows and `presses.length` is unchanged;
  - `#vClear` empties the presses;
  - **Save-over drop:** record one press, Record off, delete You, Save. The note `Dropped press “deposit” on You`
    shows, and `presses` is empty.
- [ ] **Step 2: Run** `node smoke.mjs` in the scratchpad (outside the sandbox). Expected: the new checks FAIL.
- [ ] **Step 3: Implement:**
  - the controls;
  - `pressFromButton` and `setRecording`;
  - Save over: `updateView` passes the stage through `fitPresses` against the new snapshot, stores `kept`, and shows
    each `dropped` note;
  - Save as new turns Record off.
- [ ] **Step 4: Run** `npm test && npm run typecheck` and the smoke script. Expected: all PASS.
- [ ] **Step 5: Commit** `Recording: the Record toggle saves button presses to the slide`.

### Task 4: Playing in present mode, with a caption

**Files:**
- Modify: `lib/ui/state.js`:
  - `app.pressAt: 0`;
  - `app.caption: [] as { label, steps: string[] }[]`;
  - `app.captionTrigger: null`.
- Modify: `lib/ui/views.js`:
  - `stepView`;
  - `goToView`, which resets `pressAt`, `caption` and `captionTrigger`.
- Modify: `lib/ui/messages.js`. `deliver` appends to `app.caption` when `trigger === app.captionTrigger`. Export
  `playNextPress()`.
- Modify: `lib/ui/present.js`: the HUD text, the Next/Prev enabled state, and rendering `#pcap`.
- Modify: `index.html` (`#pcap` above `#pdesc`).
- Modify: `lib/app.css`.
- Smoke: `smoke.mjs`.

**Interfaces:**
- Consumes: `view.presses` (Task 1); `fire(at, messageId, depth, values, trigger)` (existing).
- Produces: `playNextPress() -> boolean` in `messages.js`. It returns false when the slide has no unplayed press.
  Otherwise it returns true and does one of two things:
  - if `app.packets.length > 0`, it ignores the request (the chain is still travelling);
  - otherwise it creates a fresh trigger, sets `app.captionTrigger`, clears the caption, fires
    `presses[app.pressAt]` with its `values ?? {}`, and increments `pressAt`.

  Each caption entry is `{ label: msg.label, steps: msg.actions.map(describeAction) }`, with `$field` filled from the
  delivered values (export the existing `fillAction(a, values)` from `lib/core.js` for this).

- [ ] **Step 1: Write the failing smoke checks:**
  - present the buy deck at "Buy one";
  - the HUD contains `press 0 of 2`;
  - → once: `#pcap` contains `deposit $100`;
  - wait until `app.packets.length === 0`, then → again;
  - wait for the chain to finish: You's account holds an `xstock` record and the HUD shows `press 2 of 2`;
  - **Review Focus 2:** go back to the slide, → twice with no wait. The second is ignored: `pressAt === 1` and no
    `#banner` problem shows;
  - ← restarts: `pressAt === 0`, and the `$100` is back in `bb-you`;
  - **Review Focus 5:** switch to Jump mode. → plays the presses, then the next → goes to "Nothing moved on-chain";
  - Next stays enabled on a last slide that still has unplayed presses (the withdraw deck's "Withdraw").
- [ ] **Step 2: Run** the smoke script. Expected: the new checks FAIL.
- [ ] **Step 3: Implement.**
  - `stepView(1)` in present mode calls `playNextPress()` first and returns if it returned true.
  - `stepView(-1)` with `app.pressAt > 0` calls `goToView(app.activeViewId)`.
  - Update the HUD and the button states.
  - The caption renders as a list: a bold label, then the steps joined with ` · `.
- [ ] **Step 4: Run** `npm test && npm run typecheck` and the smoke script. Expected: all PASS.
- [ ] **Step 5: Commit** `Present mode plays a slide's recorded presses, with a caption`.
