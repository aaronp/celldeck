# Tech-debt review: for approval

Date: 2026-11-27 · Scope: `lib/core.js`, `lib/store.js`, `test/*.js`, `index.html` module script ·
Design: `2026-11-27-cleanup-and-move-design.md`

## Summary

- `core.js` is in good shape. It is pure, tested, and its schemas are well documented. Its debt is
  repetition: field lists copied by hand, repeated literals and limits, and a few stale comments.
  It also has no types for the command and result shapes.
- The larger problem is that **what each action kind means is spread across six places in core
  and the UI**. Adding `move` today would mean editing all six. The same goes for the element look
  fields, which are copied in two places, so `ghost` would too.
- The `index.html` script is splittable, but not by section marker alone. About 300 lines sit under
  the wrong marker, and a few `let`s are shared across sections. Those need moving first.
- **None of the items below change the saved format.** Decks, `deck.json` files and share links stay as they are.

## Items

Labels: **R** = refactor-only, **B** = behaviour-changing. Effort is S/M/L. Ranked by value, and the
first three come first because Move, ghost and the split depend on them.

| # | What's wrong | Fix | Label | Effort |
|---|---|---|---|---|
| R1 | **What each action kind means is spread over 6 places:** `ActionSchema`, `fillAction` (core:1245), `describeAction` (core:1209), `actionCommand` (core:1265), UI `actionTexts` (html:1824), and UI `ACTION_KINDS`/`DEFAULT_ACTION` (html:2024). `fillAction` ends with `default: return a`, so a new kind's `$fields` would silently go unfilled. The selector handling is duplicated: `a.which ?? {kind:'target'}` appears 4 times, `selSummary` (html:1859) copies the `sel` helper in `describeAction`, the `ix.elements.has` filter runs after `resolveSelector` at 3 call sites, and `picked()` builds its "nothing matched" message with regexes over `describeAction` output (core:1277). The pure step parsers `parseTags`/`parseFields` (html:1772, 1817) sit in the UI. | In core: `actionTexts`, `parseTags` and `parseFields`. Export `describeSelector(sel)` and `whichOf(a)`. `resolveSelector` drops ids that no longer exist. Lift `needTarget`/`picked` to module level as `pickElements(scene, link, which, label, verb)`. `fillAction` throws a `bug:` error on an unknown kind. | R | M |
| R2 | **The element and link look fields are copied by hand:** `elementBody` (core:785) and the `syncRuntime` update (core:886) both list label, icon, imageId, hue, textHue, strike and fill, and links are copied the same way (core:790, 896). Adding `ghost` to one but not the other leaves the render stale. | `elementLook(e)` and `linkLook(l)`, spread into both places. | R | S |
| R3 | **The UI won't split cleanly yet:** <ul><li>`lastIcon` (html:2665), `newLook` (2663) and `size`/`renderer` (2990) are module-level `let`s shared across sections. An imported `let` is read-only, so these break the split.</li><li>`app.cleanViews` is set at html:1245 but never declared in `app`.</li><li>About 300 lines sit under the wrong section marker: `startViewDrag` and the element hue/label pickers are under "messages", the bubble and element wiring is under presenter strip, rich-text and breadcrumbs, and the step-dialog handlers are under "open dialog".</li></ul> | Move the shared state into `app` (or a `size` object). Re-home the misfiled code before splitting. | R | S |
| R4 | **`renderUI` (html:1494–1605) does about 7 jobs:** the three inspectors, pickbar, view chips, HUD and notes. `renderMessages` also sets the element hue button states (html:2519). `setScene` already calls `renderUI`, and `goToView`, `showBuildStep`, `exitPresent` and `addBubbleAt` call it again. | One render function per module, composed in `main`. A single `render()` hook replaces the repeated calls. | R | M |
| R5 | **Widgets built several times over:** icon grids ×4 (html:1468, 1925, 1991, 2675), hue swatch rows ×4 (1457, 1945, 2549, 2566), drag-to-reorder ×2 (views 2232 and steps 2267, differing only in axis), view-chip buttons ×2, and the `parseFields` try/catch ×3. | `iconButtons()`, `swatches()` and `dragReorder(axis)` in `lib/ui/dom.js`. The ghost toggle then uses them. | R | M |
| R6 | **No types for the core API.** The `applyCommand` command union isn't documented. `actionCommand` returns `{cmd\|null, hints, sends}` and takes 7 positional parameters, where `msg` is only used for its label. The `{ spawnFrom: {} }` default is written out 4 times. The `messageCommand` doc misses `values` in `sends`. | `@typedef` for `Command`, `Hints` and `ActionResult`, plus the scene types from `Static<typeof …Schema>`. `hints` defaults to `{}`. Pass `label` in place of `msg`. | R | S |
| R7 | **Schema literals, limits and defaults are repeated:** <ul><li>The Id pattern is written 3 times. `IconLiteral` is inlined again (core:103) and so is `HueLiteral` (core:119). The `head`/`dash` unions appear twice (core:174 and 202). `#rrggbb` appears twice. `.slice(0,60)` appears 3 times.</li><li>The limits mix a `LIMITS` object with `LIMIT_*` constants. "A stage holds up to N" is written 5 times. The UI hard-codes the 12-tag and 8-field limits.</li><li>The defaults `pinch ?? 0.6`, `space ?? 1`, `opacity ?? 1` and `cell ?? 0` are repeated in both core and UI. `nextHue` copies the split hue pick. The `EMPTY_DECK` stage duplicates `DEFAULT_STAGE`.</li></ul> | Helpers `IdRef`, `Head`, `Dash` and `Hex`. Export the limits under one name and add `assertRoom(scene, need)`. Export accessors for the optional-field defaults. | R | S |
| R8 | **Three error conventions:** `UserError`, `Error('bug: …')`, and a plain `Error` carrying user-facing text from `parseDeck`, `parseOrThrow`, `decodeDeckLink`, store.js:35/53 and html:2368. `showError` is given a string in 4 places and an Error elsewhere. `UserError` is declared at core:404 but already used at core:92. | Throw `UserError` for anything shown to the user; it's a subclass of `Error`, so existing checks still hold. `showError` always takes an Error. Declare `UserError` at the top of core. | R | S |
| R9 | **Dead code:** <ul><li>21 unused imports in index.html, including the schemas, `LIMITS`, `migrateScene`, `checkScene`, `hashPhase`, `orbitTargets` and `linkLanes`.</li><li>`dragElementId` is passed and then ignored (html:849, 3323).</li><li>`describeAction`/`describeMessage` take a `scene` they don't use.</li><li>`buildOrder` is exported but only used internally.</li><li>`readTheme` computes about 8 values that `frame` overwrites every frame; only `bg` and `css.cells` are used.</li><li>`hexToRgb` (html:629) duplicates core's `hexRgb`.</li></ul> | Delete them. Trim `readTheme` to what's used. Move the backdrop ink choice (html:3313) into a pure `backdropLook()` in core, with a test. | R | S |
| R10 | **Stale or misplaced comments:** an orphaned doc above `fillAction` (core:1240, it belongs to `actionCommand`), the `carriedStage` doc that describes `presentedScene` (core:220), the `laneMemo` doc that belongs to `linkLanes` (core:959), the `CORE START/END` markers and a duplicated header (core:7), "connect selector" (core:1188, also used by send/which), store.js:41 missing `version`, and a doubled doc comment at html:2230. | Fix or move each one. | R | S |
| R11 | `const [P, Q]` in `step` (core:1140) shadows the module-level physics constants `P`. | Rename it to `[E0, E1]`. | R | S |
| R12 | **The new-element and new-link literals are repeated:** `{imageId:null, tags:[], hue:null}` appears 3 times, and "add, select, focus label" appears 3 times (html:2699, 2710, 2766). `addBubbleAt` and `addAround` differ only in position and orbit. | `newElement()`/`newLink()` defaults in core, so a new field has one default. One `addBubble(x, y, orbit)` in the UI. | R | S |

### Your call (behaviour-changing)

| # | What | Proposal |
|---|---|---|
| B1 | Image upload can never succeed: `app.assets` is always `null`, so `uploadImage`, the paste handler, `#eUpload`, the `canUpload` UI and `/_blob/` (html:1544, 2964–2984, 841) are unreachable. | **Remove it**. `imageId` stays in the schema so existing decks still load. Bring it back when assets exist. |
| B2 | In present mode, Delete removes only the clicked element (html:3235), while edit mode deletes the whole multi-selection. | Make it delete the whole multi-selection, as edit mode does. |
| B3 | `updateElement`, `updateBubble` and `updateLink` don't validate the patch (core:709–727). A bad patch sits in memory until autosave rejects it. | `Value.Check` the patched item and throw a `bug:` error. |

### Left as is

- **The optional-vs-required rule is uneven:** `hue` is required but nullable, while `textHue` is
  optional. Fixing it needs migrations. Rule for new fields, `ghost` included: `Type.Optional`, and absent means the default.

## Proposed split

There are no cycles. UI modules import `core.js` plus `ui/state.js`, and `state.js` breaks the
back-edges with two hooks. `onSceneChange(fn)` is where persist registers autosave.
`setRender(fn)`/`render()` is set by main and called wherever `renderUI()` is called today.

| Module | From html lines (approx.) | Holds |
|---|---|---|
| `lib/app.css` | 1–590 | styles |
| `lib/ui/dom.js` | 621–626, 1607–1620, 1834–1973 | `$`, `newId`, form widgets, `iconButtons`, `swatches`, `dragReorder` |
| `lib/ui/state.js` | 1123–1204, 1319–1325 | `app`, `dispatch`, `setScene`, undo/redo, `selIds`, `setParams`, `selectedLinkId`, `onSceneChange`, `render` hook |
| `lib/ui/theme.js` | 628–643, 2597–2607, 3283 | `readTheme`, ink |
| `lib/ui/membrane.js` | 645–837 | WebGL renderer |
| `lib/ui/overlay.js` | 839–1121 | `drawOverlay` (ghost drawing goes here) |
| `lib/ui/stage.js` | 2987–3006 | canvases, `size`, `resize`, `toWorld` |
| `lib/ui/persist.js` | 1206–1317 | store, autosave, open/download/fetch |
| `lib/ui/openfile.js` | 2360–2433 | open dialog |
| `lib/ui/views.js` | 1348–1423, 2232–2265, 2625–2660 | views, view chips, presenter strip |
| `lib/ui/present.js` | 1425–1452, 1584–1604, 2609–2623 | present mode, HUD |
| `lib/ui/filter.js` | 1622–1683 | filter bar, tag datalist |
| `lib/ui/steps.js` | 1771–1833, 1857–2162, 2297–2358 | step dialog and editors (the **move** editor goes here) |
| `lib/ui/messages.js` | 1685–1768, 2164–2229, 2267–2295, 2434–2547 | message list, send, packet delivery |
| `lib/ui/richtext.js` | 2774–2841 | description editor |
| `lib/ui/inspector.js` | 1456–1557, 2549–2599, 2662–2773, 2842–2892, 2943–2963 | bubble, element and link inspectors, add/duplicate/delete (the **ghost** toggle goes here) |
| `lib/ui/crumbs.js` | 2894–2935 | breadcrumbs (imports inspector, never the other way) |
| `lib/ui/input.js` | 3008–3281 | pointer and keys; nothing imports it |
| `lib/main.js` | 3288–3334, `boot` 1326–1346 | composes `renderUI`, the frame loop, boot, `__cellDeckBooted` |

`index.html` keeps the markup, the boot-failure banner, the import map,
`<link href="lib/app.css">` and `<script type="module" src="lib/main.js">`. The Pages copy
(`index.html lib examples`) still covers all of it. One hidden coupling has to be kept: the tag
editor reads the `#tagList` datalist that the filter fills.

## Typecheck scope

```json
{ "compilerOptions": { "checkJs": true, "noEmit": true, "target": "es2022",
    "lib": ["es2023", "dom"], "module": "esnext", "moduleResolution": "bundler" },
  "include": ["lib/*.js"] }
```

`typescript@5` is a devDependency and `npm run typecheck` runs it.

- **Non-strict:** expect it to pass almost at once. TypeScript 5 knows `CompressionStream`; the
  only errors seen were on 4.9.
- **With `strict`:** expect about 2 real errors (`err` as `unknown` at core:366, and `filterMatch`
  possibly returning null at core:1202) plus about 400 implicit-any warnings, which the R6 typedefs
  mostly remove.
- **Proposal:** start non-strict in CI, then turn on `strict` once the R6 typedefs are in.

## Note for Move

The core reviewer suggested `move.to: SelectorSchema` (the destination is the bubble of the first
element it resolves to) in place of the design's `into: 'target' | 'source'`. It's more general: a
query could name "accounts". It costs one more picker in the dialog. **The design's `into` stays
unless you prefer `to`.**
