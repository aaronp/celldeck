# Cleanup, split, types, ghost + Move Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the approved tech-debt items, split the `index.html` script into ES modules under `lib/`, add check-only types, then add the `ghost` element style and the `move` message step.

**Architecture:** Pure logic moves into `lib/core.js`, which stays tested with node:test. The UI becomes `lib/ui/*.js` plus `lib/main.js`. Imports go in one direction only, through `lib/ui/state.js` hooks. There is still no build step.

**Tech Stack:** Plain ES modules, TypeBox 0.32 (CDN import map in the browser, devDependency in node), node:test, `typescript@5` (devDependency, check only).

**Spec:** `docs/superpowers/specs/2026-11-27-cleanup-and-move-design.md` (the design) and `docs/superpowers/specs/2026-11-27-tech-debt-review.md` (approved items R1–R12 and B1–B3, cited by number). The owner approved everything, including the B1–B3 proposals, and Move keeps `into: 'target' | 'source'`.

## Global Constraints

- No build step and no TS conversion. The repo is served as-is; the deploy copies `index.html lib examples`. New files go under `lib/`.
- No changes to the saved format and no `DECK_VERSION` bump. Every existing deck (`examples/**/deck.json`, saved localStorage decks, share links) still validates and renders the same.
- No new runtime dependencies.
- Refactor-only items (R*) change no behaviour. The only behaviour changes are B1–B3, ghost and move.
- `npm test` passes after every task. The tests in `test/*.js` keep passing unchanged, except where a task updates an import.
- New optional fields follow the rule `Type.Optional`, where absent means the default.

## Review Focus

- **Old decks.** An `examples/acme-architecture/deck.json` that loads today must load and validate after every task. A test in Task 2 parses every `examples/**/deck.json`.
- **A browser with no network to the CDN, or a module that throws while loading.** The boot-failure banner must still appear. Keep `window.__cellDeckBooted` set in `lib/main.js` only after every import has resolved.
- **A move whose destination is the element's own bubble, or whose target an earlier step removed.** It should be skipped with a note, never crash. Covered by the Task 7 tests.
- **A ghosted element in a view build or morph.** Ghosting must be carried by views like `strike`. `buildSteps` treats the change as a difference. Covered by the Task 6 test.
- **A share link made before this work.** It must still decode. Task 2 adds a round-trip test with a fixed encoded string.

---

### Task 1: Core action API (R1, R6)

**Files:**
- Modify: `lib/core.js` (selectors, `describeAction`, `fillAction`, `actionCommand`, `messageCommand`)
- Modify: `index.html` (delete `parseTags`, `parseFields`, `actionTexts`, `selSummary`; import them from core)
- Test: `test/actions.test.js` (new)

**Interfaces:**
- Produces, exported from core:
  - `whichOf(a) → Selector`: `a.which ?? { kind: 'target' }`
  - `describeSelector(sel) → string`: the text `describeAction` uses today (`source`, `target`, `“q” + #tag + Icon`, `nothing`)
  - `resolveSelector(scene, sel, link) → string[]`: only ids that exist in `scene`
  - `pickElements(scene, link, which, label, verb) → string[]`: the target, or the ids the query matches. Throws `UserError` with `“${label}”: the target was removed by an earlier step…` or `“${label}”: nothing matched ${describeSelector(which)} to ${verb}.`
  - `actionTexts(a) → string[]`: moved verbatim from index.html
  - `parseTags(raw: string) → string[]` and `parseFields(raw: string) → string[]`: moved verbatim
  - `describeAction(a) → string` and `describeMessage(m) → string`: the `scene` parameter is dropped (R9)
  - `fillAction(a, values)`: throws `Error('bug: unknown action …')` on an unknown kind
  - JSDoc `@typedef` blocks at the top of the reducers section: `Command` (the union of every `cmd.type` in `applyCommand`, each with its fields), `Hints = { spawnFrom?: Record<string,string> }`, `ActionResult = { cmd: Command|null, hints: Hints, sends: Send[] }`, `Send = { linkId, messageId, values }`
  - `actionCommand(scene, rt, link, label, a, seed)`: takes an already-filled action and the message label. `messageCommand` does the filling.
  - `syncRuntime(rt, prev, next, hints = {})`: reads `hints.spawnFrom?.[id]`

- [ ] **Step 1: Write failing tests** in `test/actions.test.js`:
  - `whichOf defaults to target`: `assert.deepEqual(whichOf({kind:'clone'}), {kind:'target'})`
  - `describeSelector`: for `{kind:'query', q:'db', tags:['prod'], icons:['database']}` it returns `“db” + #prod + ${ICONS.database[0]}`
  - `resolveSelector drops missing ids`: a link whose `to` was deleted gives `[]` for `{kind:'target'}`
  - `pickElements throws a UserError naming the verb`: an empty-match query with verb `'clone'` gives an error whose message ends with `to clone.`
  - `fillAction rejects unknown kinds`: `assert.throws(() => fillAction({kind:'nope'}, {}), /bug: unknown action/)`
  - `parseTags normalises and keeps $fields`: `parseTags('Prod, $env ,prod')` gives `['prod', '$env']`
  - `actionTexts lists every templated string`: for a connect with a query `to`, it gives `[label, q, ...tags]`
- [ ] **Step 2: Run** `node --test test/actions.test.js`. Expected: FAIL (the names aren't exported).
- [ ] **Step 3: Implement** the interfaces above. Replace the `a.which ?? {kind:'target'}` sites (core:1214–1216, 1275; html:2059) with `whichOf`. Replace the `ix.elements.has` post-filters at core:1276, 1316 and 1331. Replace `selSummary` (html:1859) with `describeSelector`. Delete the orphaned doc comment at core:1240.
- [ ] **Step 4: Run** `npm test`. Expected: PASS, all files.
- [ ] **Step 5: Commit** `git commit -am "Core: one home for action semantics (whichOf, describeSelector, pickElements, actionTexts)"`

### Task 2: Core model hygiene (R2, R7, R8, R10, R11, R12, B3, R9 core)

**Files:**
- Modify: `lib/core.js`, `lib/store.js`, `index.html` (callers)
- Test: `test/model.test.js` (new)

**Interfaces:**
- Produces, exported from core:
  - `elementLook(e)` → `{ label, icon, imageId, hue, textHue, strike, fill }` (with `textHue ?? null` and `!!` on the booleans). It is used by `elementBody` and by the `syncRuntime` update.
  - `linkLook(l)` → `{ from, to, label, head, dash, e, op }`
  - `LIMITS = { bubbles: 40, elements: 80, links: 120, views: 100, actions: 8, chain: 12, messages: 12, tags: 12, fields: 8, label: 60, link: 32000 }`. The `LIMIT_*` exports are removed and every use, in core and in index.html, reads `LIMITS.x`. The schema `maxItems`/`maxLength` values come from `LIMITS`.
  - `assertRoom(scene, { bubbles = 0, elements = 0, links = 0 }, prefix = '')`: throws `UserError` `${prefix}A stage holds up to N …`. It replaces the 5 repeated messages.
  - `defaults`: `pinchOf(b) = b.pinch ?? 0.6`, `spaceOf(b) = b.space ?? 1`, `opacityOf(l) = l.opacity ?? 1`, plus the existing `cellOf`. The UI imports these instead of repeating `??` (html:1513, 1530, 1533, 3182).
  - `newElement(over) → Element`: `{ id, label: '', icon: null, imageId: null, tags: [], hue: null, ...over }`, and `newLink(over) → Link`: `{ id, from, to, label: '', head: 'end', dash: 'solid', elasticity: 0, tags: [], messages: [], ...over }`. These replace the literals in core and index.html (html:2699, 2710, 2766, 3159).
  - `nextHue(scene) → Hue`: `HUES[scene.bubbles.length % HUES.length]`. It is used by split and by the UI `nextHue`.
  - `INK` (moved verbatim from html:2602) and `backdropLook(themeBg: number[3], stage: {rgb, a, grid}) → { bg, dark: boolean, ink, cellInk, gridA }`, which is the pure part of html:3313–3319.
  - Schema helpers: `IdRef(desc, example)`, `Head(desc)`, `Dash(desc)`, `HexColor(desc)`, `IconLiteral` and `HueLiteral` used everywhere, and `.slice(0, LIMITS.label)`.
  - `UserError` is declared before its first use. `parseDeck`, `parseOrThrow`, `decodeDeckLink` and store.js:35/53 throw `UserError` with their messages unchanged.
  - `applyCommand` for `updateElement`/`updateBubble`/`updateLink` uses `Value.Check` on the patched item against its schema and throws `Error('bug: bad … patch …')` (B3).
  - `buildOrder` is no longer exported. `step`'s `[P, Q]` is renamed `[E0, E1]`. The stale comments listed in R10 are fixed. The header duplicate and the `CORE START/END` markers are removed.
- [ ] **Step 1: Write failing tests** in `test/model.test.js`:
  - `every example deck still parses`: `parseDeck` on each `examples/**/deck.json` does not throw.
  - `elementLook covers runtime fields`: for an element with `strike: true`, `createRuntime` then `syncRuntime` with `label` changed gives the new label, and `strike` stays true.
  - `updateElement rejects a bad patch`: `assert.throws(() => applyCommand(s, {type:'updateElement', id, patch:{hue:'mauve'}}), /bug: bad/)`
  - `assertRoom`: a scene with 80 elements, asked for `{elements:1}`, throws a `UserError` matching `/up to 80 elements/`.
  - `backdropLook flips ink on a dark custom backdrop`: a light theme bg `[1,1,1]` with stage `{rgb:[0,0,0], a:1, grid:1}` gives `dark === true` and `ink === INK.onDark`.
  - `parseDeck errors are UserErrors`: `parseDeck({version: 99})` throws `instanceof UserError`.
  - `share link round-trip`: `decodeDeckLink(await encodeDeckLink(EMPTY_DECK))` deep-equals `EMPTY_DECK`.
- [ ] **Step 2: Run** `node --test test/model.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces and update every caller in core, store and index.html. In index.html the frame loop calls `backdropLook` and stops reading `INK` locally.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. Then `grep -n "LIMIT_\|imageId: null, tags: \[\], hue: null" lib/core.js index.html`. Expected: no matches outside `newElement`.
- [ ] **Step 5: Commit** `git commit -am "Core: shared looks, limits, defaults, constructors; UserError for user-facing errors; validate patches"`

### Task 3: UI prep before the split (R3, R4, R5, R8 UI, R9 UI, R12 UI, B1, B2)

**Files:**
- Modify: `index.html` only

**Interfaces:**
- Produces, used by Task 4:
  - All cross-section mutable state lives on `app`: `app.lastIcon`, `app.newLook`, `app.cleanViews` (declared in the `app` literal), and a `const size = { W, H, dpr }` object that is mutated, never rebound. `renderer` becomes `app.renderer`.
  - `onSceneChange(fn)`: `setScene` calls each listener with `(next, prev)`, and autosave registers through it.
  - `render()`: one coalesced call (`queueMicrotask`, at most once per tick) that runs the composed `renderUI`. Every direct `renderUI()` call becomes `render()`. The double renders in `goToView`, `showBuildStep`, `exitPresent` and `addBubbleAt` go.
  - `renderUI` composes `renderBubbleInspector`, `renderElementInspector`, `renderLinkInspector`, `renderPickbar`, `renderViews`, `renderHud`, `renderNotes` and `renderMessages`. The hue/text button states move out of `renderMessages` into `renderElementInspector`.
  - Widgets: `iconButtons(keys, pressed, onPick)`, `swatches(hues, pressed, onPick, extra?)`, `dragReorder(listEl, axis: 'x'|'y', onMove(from, to))`. They replace the 4 icon grids, the 4 swatch rows, and both drag-reorder implementations.
  - `addBubble(x, y, orbit|null)` replaces `addBubbleAt`/`addAround`, and `focusNewElement(eid)` replaces the 3 copies of select-render-focus.
  - `showError(err: Error)` only: string callers wrap their text in `new UserError(...)`.
  - Code is re-homed under the right section markers, as listed in R3, so that each marker's block matches a module in the review's split table.
  - B1: delete `uploadImage`, the paste handler, the `#eUpload` markup and handler, `canUpload`, `app.assets` and the `/_blob/` image path. `imageId` stays in the schema, and an element that has one draws its icon fallback.
  - B2: present-mode Delete (html:3235) deletes `selIds()`, as edit mode does.
  - R9: drop the unused imports, the `dragElementId` param, `hexToRgb`, and the `readTheme` fields `frame` never reads.
- [ ] **Step 1: Implement**, committing after each bullet group (state, render, widgets, re-home, B1, B2, dead code), with `npm test` passing before each commit.
- [ ] **Step 2: Browser smoke check.** Run `make dev`, open `http://localhost:8000/?src=examples/acme-architecture/deck.json&view=v-pulled-apart` and walk through this checklist (use the browser tools if available, otherwise ask the owner):
  1. add a bubble, add an element, change its icon and hue, then undo and redo
  2. drag an element into another bubble
  3. connect two elements, add a message with a clone step, and send it
  4. save a view and reorder the views by dragging
  5. present: → and ←, click an element with a description, Delete on a multi-selection (B2)
  6. download, open the file, copy a share link and open it
  7. no console errors

  Expected: every item works as it does on `master`.
- [ ] **Step 3: Commit** any fixes the smoke check found.

### Task 4: Split into modules

**Files:**
- Create: `lib/app.css`, `lib/main.js`, and `lib/ui/{dom,state,theme,membrane,overlay,stage,persist,openfile,views,present,filter,steps,messages,richtext,inspector,crumbs,input}.js`, as in the review's split table
- Modify: `index.html` (keeps the markup, the boot banner, the import map, `<link rel="stylesheet" href="lib/app.css">` and `<script type="module" src="lib/main.js">`)
- Test: `test/modules.test.js` (new)

**Interfaces:**
- Consumes: Task 3's `app`, `size`, `onSceneChange`, `render` and widget names, unchanged.
- Rules: a `lib/ui/*` module imports only `../core.js`, `../store.js` and other `lib/ui/*` modules, never `../main.js`. `state.js` imports only core, store and `dom.js`. `input.js` is imported by nobody except `main.js`. `main.js` calls `setRender(renderUI)`, wires `onSceneChange(scheduleSave)`, runs `boot()`, starts `requestAnimationFrame(frame)`, and sets `window.__cellDeckBooted = true` as its last top-level statement.
- [ ] **Step 1: Write the failing test** `test/modules.test.js`. It parses `import … from '…'` lines with a regex across `lib/**/*.js` and asserts that:
  - no `lib/ui/*` file imports `main.js`;
  - the import graph has no cycles (a DFS over the parsed edges);
  - every relative import target exists;
  - `index.html` has exactly one module script, pointing at `lib/main.js`.

  Run `node --test test/modules.test.js`. Expected: FAIL (`lib/main.js` missing).
- [ ] **Step 2: Move the code** block by block. Each block moves verbatim, except that it gains `import`/`export` lines and module-level `let`s become `app`/`size` properties (Task 3 already did most of this). Shared state stays in `state.js`, with no copies.
- [ ] **Step 3: Run** `npm test && for f in lib/main.js lib/ui/*.js; do node --check "$f" || exit 1; done`. Expected: PASS, with no syntax errors.
- [ ] **Step 4: Repeat the Task 3 browser smoke check in full.** Also check that the boot banner appears if `lib/ui/overlay.js` is temporarily renamed (then restore it). Expected: everything works as before.
- [ ] **Step 5: Commit** `git commit -am "Split the page script into lib/main.js + lib/ui modules; styles to lib/app.css"`. Also check that `index.html` is now under about 600 lines (`wc -l index.html`).

### Task 5: Type checking

**Files:**
- Create: `tsconfig.json`, exactly as in the review's "Typecheck scope" (`include: ["lib/*.js"]`, not strict)
- Modify: `package.json` (`"typecheck": "tsc -p ."`, devDependency `typescript@^5`), `.github/workflows/pages.yml` (a `npm run typecheck` step after `npm test`), `lib/core.js` (fixes)

**Interfaces:**
- Consumes: Task 1's `@typedef`s. Add `/** @typedef {import('@sinclair/typebox').Static<typeof SceneSchema>} Scene */` and the same for `Element`, `Bubble`, `Link`, `Action`, `Message`, `Deck`, then annotate the exported core functions' params and returns with them.
- [ ] **Step 1: Run** `npx tsc -p .` after `npm i -D typescript@^5`. Record the error count.
- [ ] **Step 2: Fix the errors in `lib/core.js` and `lib/store.js`** until `npm run typecheck` exits 0. Only types and null guards may change, and a null guard must keep today's behaviour (e.g. `filterMatch` null means "no filter").
- [ ] **Step 3: Run** `npm test && npm run typecheck`. Expected: both pass.
- [ ] **Step 4: Commit** `git commit -am "Typecheck lib/*.js with tsc --checkJs (TypeBox Static types); CI runs it"`

### Task 6: Ghost element style

**Files:**
- Modify: `lib/core.js` (`ElementSchema.ghost`, `elementLook`), `lib/ui/overlay.js` (drawing), `lib/ui/inspector.js` (toggle), `index.html` (the toggle button's markup sits beside `#eStrike`, if the button row is static markup)
- Test: `test/model.test.js`

**Interfaces:**
- Produces: `ElementSchema.ghost: Type.Optional(Type.Boolean(...))`, where absent means false, with the description `Draw the element as a faint wireframe: something that was here, or a reference to something elsewhere. Absent means false.` `elementLook(e).ghost = !!e.ghost`.
- Drawing: ring only, with no chip fill even when `fill` is set, and the icon, label and ring drawn at `globalAlpha × 0.35`. Hit-testing and filters are unchanged.
- Inspector: an icon button `#eGhost`, `aria-pressed`, title `Ghost (wireframe)`, in the same group as fill and strike, and built with Task 3's `swatches(..., extra)`. It toggles `updateElement { ghost: !e.ghost }`.
- [ ] **Step 1: Write failing tests:**
  - `ghost validates and is optional`: `parseDeck` accepts an element with `ghost: true`, and the acme deck still parses.
  - `ghost reaches the runtime`: syncing an element patched to `ghost: true` gives a runtime body with `ghost === true`.
  - `views carry ghost`: `buildSteps(a, b)`, where only `ghost` differs, gives a non-empty step list.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the schema, the look, the drawing and the toggle.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS. Browser check: ghost an element and see that it draws faint with no fill, toggle it back, save a view with it ghosted, and step between the views.
- [ ] **Step 5: Commit** `git commit -am "Ghost element style: faint wireframe, inspector toggle"`

### Task 7: Move message step

**Files:**
- Modify: `lib/core.js` (`ActionSchema`, `actionTexts`, `fillAction`, `describeAction`, `actionCommand`), `lib/ui/steps.js` (`ACTION_KINDS`, `DEFAULT_ACTION`, the editor), `lib/ui/messages.js` (`ACTION_GLYPH.move`)
- Test: `test/actions.test.js`

**Interfaces:**
- Consumes: `whichOf`, `pickElements`, `describeSelector` (Task 1), `newElement`/`newLink`/`assertRoom`/`LIMITS` (Task 2), and `ghost` (Task 6).
- Schema variant: `{ kind: 'move', which: Type.Optional(SelectorSchema), into: 'target'|'source', leave: 'nothing'|'copy'|'ghost', trail: boolean }`, with `additionalProperties: false`. Its descriptions are written in the same voice as the existing ones, from the design's "Behaviour" section.
- `describeAction`: `Move ${describeSelector(whichOf(a))} → ${a.into}'s bubble` + (leave ≠ nothing ? `, leave ${a.leave}` : '') + (trail && leave ≠ nothing ? ' + trail' : ''). For example: `Move source → target's bubble, leave ghost + trail`.
- `actionCommand` for move. The destination bubble is the bubble of `link.to` (for `into: 'target'`) or of `link.from` (for `into: 'source'`). If that end is gone, it throws `UserError` `“${label}”: the ${a.into} was removed by an earlier step…`. Each id picked by `pickElements(scene, link, whichOf(a), label, 'move')` is skipped if it is already in the destination; otherwise:
  - `nothing` → `{ type: 'moveElement', id, toBubbleId: dest }`
  - `copy` → `{ type: 'addElement', bubbleId: dest, element: { ...element fields minus bubbleId, seq and cell, id: seed-i } }`, with hint `spawnFrom[seed-i] = id`
  - `ghost` → the same as copy, plus `{ type: 'updateElement', id, patch: { ghost: true } }`
  - `trail && leave !== 'nothing'` → `{ type: 'addLink', link: newLink({ id: seed-t-i, from: id, to: seed-i, head: 'none', dash: 'dashed', opacity: 0.35 }) }`
  - If every id was skipped, it throws `UserError` `“${label}”: ${describeSelector(…)} is already in that bubble.` Room is checked with `assertRoom` before any command is built.
- Editor defaults: `DEFAULT_ACTION.move = () => ({ kind: 'move', into: 'target', leave: 'nothing', trail: false })`, with label `Move`. The editor shows `selectorControl('What', whichOf(a), [source, target, query])`, a segmented `into` (Target's bubble / Source's bubble), a segmented `leave` (Nothing / Copy / Ghost), and a `trail` checkbox that is disabled while leave is Nothing. When `which` is target, `read()` omits `which`. The glyph is an arrow into a box: `M4 12h9M10 8l4 4-4 4M15 5h5v14h-5`.
- [ ] **Step 1: Write failing tests** in `test/actions.test.js`. The fixture is two bubbles: `dev`, holding `key` and `wallet`, and `chain`, holding `accounts`. The link is `key → accounts`, with one message whose single action is the move under test, sent with `messageCommand`.
  - `move nothing`: `key.bubbleId === 'chain'`, the element count is unchanged, and the `key → accounts` link survives.
  - `move copy`: `key` stays in `dev` with `ghost` unset, a new element with label `key` is in `chain`, and `hints.spawnFrom[newId] === 'key'`.
  - `move ghost`: as copy, and `key.ghost === true`.
  - `trail only when something stays`: copy + trail adds 1 link (`dash: 'dashed'`, `opacity: 0.35`, from `key`), and nothing + trail adds 0.
  - `into source`: `{which:{kind:'target'}, into:'source'}` moves `accounts` into `dev`.
  - `already there is skipped`: moving `wallet` (query) into source's bubble throws a `UserError` from `messageCommand` matching `/already in that bubble/`.
  - `query fields fill`: `which: {kind:'query', q:'$k', tags:[], icons:[]}`, sent with `{k:'key'}`, moves `key`.
  - `describeAction`: it gives `Move source → target's bubble, leave ghost + trail` for `{kind:'move', which:{kind:'source'}, into:'target', leave:'ghost', trail:true}`.
- [ ] **Step 2: Run** `node --test test/actions.test.js`. Expected: FAIL (`move` is not in `ActionSchema`).
- [ ] **Step 3: Implement** core first, then run `npm test` to see PASS. Then the editor and the glyph.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS. Browser check: on a fresh deck, build `device` with a key, `accounts` with an element, and connect key → accounts. Add a message with *Move source → target's bubble, leave ghost + trail*, then send it. Expected: the copy flies over, the original goes faint, and a faint dashed line joins them. Undo restores everything.
- [ ] **Step 5: Commit** `git commit -am "Move message step: nothing / copy / ghost, optional trail"` and update the README's message-step list if it has one (`grep -n "clone" README.md`).
