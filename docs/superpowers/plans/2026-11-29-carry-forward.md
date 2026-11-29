# Carry Forward Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Carry forward mode: with it on, Save slide copies changed settings of each item to the same item on every
later slide.

**Architecture:**
- A pure `carryForward` in `lib/core.js` computes the new views.
- `lib/ui/views.js` calls it from the Save slide path when the mode is on, re-checks presses with `fitPresses`, and
  writes all views in one store write.

**Tech Stack:** Plain ES modules, node:test, `tsc --checkJs`, and the scratchpad smoke script.

**Spec:** `docs/superpowers/specs/2026-11-29-carry-forward-design.md`

## Global Constraints

- Settings fields, exactly:
  - links: `label head dash tags messages opacity elasticity`;
  - elements: `label icon imageId tags hue textHue fill description showDescription messages`;
  - bubbles: `title hue tags pinch space`.
- Never carried: `x y orbit bubbleId from to seq ghost strike cell`, additions, deletions, stage, camera.
- The toggle `#vCarry` is a button with `aria-pressed`, labelled "Carry forward", and sits next to `#vUpdate`
  (Save slide). It is off by default and persisted at `localStorage['celldeck.carry']`.
- Note copy: `Updated <n> later slide` / `Updated <n> later slides`. It is a neutral note, not the Problem banner.
  There is no note when n = 0.
- All views are written in one store write. Presses on changed later slides are re-checked with `fitPresses`, and the
  ones that no longer fit are dropped with the existing drop note.

## Review Focus

1. **A field missing on one side** (e.g. `elasticity` absent in an old deck, or `messages` undefined). Expected: it
   counts as changed only when the values differ, comparing JSON of `undefined` vs a value. (Task 1 test.)
2. **The last slide is saved.** Expected: nothing is carried and there is no note. (Task 1 test.)
3. **A slide's item that was deleted on the current slide.** Expected: later slides keep it unchanged. (Task 1 test.)
4. **⌘S with Carry forward on.** Expected: it behaves exactly like the button. (Task 2 smoke.)
5. **Carrying a message edit onto a later slide that has recorded presses using that message's fields.** Expected:
   unfit presses are dropped with the note, and the rest are kept. (Task 2 smoke.)

---

### Task 1: `carryForward` in core

**Files:**
- Modify: `lib/core.js` (export `CARRY_FIELDS` and `carryForward`).
- Create: `test/carry.test.js`.

**Interfaces:**
- Produces:
  - `CARRY_FIELDS = { links: [...], elements: [...], bubbles: [...] }`;
  - `carryForward(views: View[], index: number, before: Scene, after: Scene) -> { views: View[], changed: number }`.
    It is pure. It returns new view objects only for the later slides it changed; `changed` counts them.

- [ ] **Step 1: Write the failing tests:**
  - changing a link's elasticity carries to the same link on two later slides (`changed === 2`), and the earlier
    slide is untouched (same object);
  - only changed fields are copied: a later slide's own label survives when only elasticity changed here;
  - a later slide without the item is untouched;
  - position, `bubbleId`, `from`/`to`, `ghost`, `strike` and `seq` changes are never carried (change each one here,
    and later slides stay equal);
  - an item deleted here leaves later slides' copies untouched;
  - when `index` is the last slide, `changed === 0`;
  - `elasticity` absent before and `0.4` after carries; absent in both doesn't count as changed;
  - element and bubble settings carry (one test each: an element's `icon`, a bubble's `hue`).
- [ ] **Step 2: Run** `node --test test/carry.test.js`. Expected: FAIL (`carryForward` not exported).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit** `Carry forward: core copies changed settings to later slides`.

### Task 2: The Carry forward toggle on Save slide

**Files:**
- Modify: `index.html` (`#vCarry` next to `#vUpdate`), `lib/app.css`, `lib/ui/state.js` (`app.carry`, read from
  localStorage), and `lib/ui/views.js` (the toggle, and the Save slide path `saveOver`/`updateView`).
- Add a small neutral note helper if none exists. Reuse an existing info/status mechanism if there is one, and say
  which in the report.
- Smoke: a new section 14 in the scratchpad `smoke.mjs`.

**Interfaces:**
- Consumes: `carryForward`, `fitPresses`, `presentedScene`/`ownedScene` (core); `app.store.replace` or an equivalent
  single write of the whole deck.

- [ ] **Step 1: Write the failing smoke checks:**
  - open the mint example and Save as "Carry" so it is a writable document;
  - go to slide 2, turn on `#vCarry`, change a connection that exists on slides 2–4 to elasticity 0.5, and Save
    slide. Slides 3 and 4 hold 0.5, slide 1 is unchanged, and the note reads `Updated 2 later slides`;
  - turn `#vCarry` off, change it again on slide 2, and Save slide. Only slide 2 changes;
  - reload, and `#vCarry` keeps its state;
  - **Review Focus 4:** ⌘S with it on carries;
  - **Review Focus 5:** on the slide with presses, carry a change that makes one press unfit (e.g. remove a message
    a later slide's press uses). That press is dropped with the note, and the others are kept.
- [ ] **Step 2: Run** the smoke script (outside the sandbox). Expected: the new checks FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` and the full smoke. Expected: all PASS.
- [ ] **Step 5: Commit** `Carry forward: a Save slide mode that updates later slides`.
