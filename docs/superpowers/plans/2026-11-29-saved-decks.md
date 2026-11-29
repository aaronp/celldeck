# Saved Decks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Named documents in the browser: Save, Save as…, and an Open ▸ submenu (filter, rename, delete), with the
working copy still autosaving underneath.

**Architecture:**
- A new pure module, `lib/library.js` over any Storage, owns the documents and their index. It is node-tested like
  `lib/store.js` and type-checked.
- `lib/ui/persist.js` owns the current-document marker, the computed "unsaved" state, Save/Save as, and the single
  discard prompt.
- A new `lib/ui/library.js` renders the Open submenu.
- The working copy key (`celldeck:deck:v1`) and its `DeckStore` are unchanged.

**Tech Stack:** Plain ES modules, TypeBox 0.32 (via `parseDeck`), node:test, `tsc --checkJs`, and the headless-Chrome
smoke script in the scratchpad.

**Spec:** `docs/superpowers/specs/2026-11-29-saved-decks-design.md`

## Global Constraints

- Plain ES modules, no build step. Every stored deck is validated with `parseDeck`.
- `npm test` and `npm run typecheck` pass. Add `lib/library.js` to `tsconfig.json` `include`.
- Keys:
  - `celldeck:deck:v1` (working copy, unchanged);
  - `celldeck:current` (`{ docId: string | null }`);
  - `celldeck:doc:<id>`;
  - `celldeck:docs` (`[{ id, name, savedAt }]`, with `savedAt` an ISO string).
- Names are trimmed, 1–60 characters, and unique ignoring case.
- Exact copy:
  - discard prompt: `Discard unsaved changes to “<name or Untitled>”?`;
  - replace prompt: `Replace “<name>”?`;
  - status: `<name> · Saved`, `<name> · Unsaved changes`, `Untitled · Unsaved changes`, and
    `<title> · Example — Save as to keep`;
  - full-storage note: `This browser's storage is full (about 5 MB for all decks). Delete some saved decks, or
    Download this one.`
- Menu order: New, Open ▸, Save, Save as…, separator, Download deck.json, Download as…, Copy edit link, Copy present
  link, Examples.
- Renames: File "Save as…" (download) → **Download as…**. Slide **Save** → **Save slide**, and **Save as new** →
  **New slide**. ⌘S stays "save this slide", and ⌘⇧S opens Save as….
- Presenting never writes. Examples and links load into memory and never touch documents except through Save as.

## Review Focus

1. **An existing browser deck, with no `celldeck:current`.** Expected: it loads as Untitled · Unsaved changes, and
   Open/New ask before discarding it. (Task 2 smoke.)
2. **Undo back to the saved state.** Expected: the status returns to `· Saved`. Camera moves and orbiting never mark it
   unsaved. (Task 2 smoke.)
3. **Save as from an example while the browser's working copy has unsaved changes to another document.** Expected:
   exactly one discard prompt naming that document, and the example then becomes the new document in the working
   copy. (Task 2 smoke.)
4. **Storage full on Save.** Expected: the note shows, the status reads "Save failed", and the document, the index and
   the unsaved state are unchanged. (Task 1 unit test, Task 2 smoke with a stubbed `setItem`.)
5. **A broken stored document.** Expected: opening it shows the error and changes nothing; it is still listed and can
   be deleted. (Task 1 unit test, Task 3 smoke.)

---

### Task 1: `lib/library.js`, the document library

**Files:**
- Create: `lib/library.js`, `test/library.test.js`.
- Modify: `tsconfig.json` (`include`).

**Interfaces:**
- Produces: `createLibrary(storage) ->` an object with:
  - `list(): { id, name, savedAt }[]`, newest first;
  - `find(name): { id, name, savedAt } | null`, matching names ignoring case and trimming;
  - `save(deck, { name, id? }): { id, name, savedAt }`:
    - with `id`, it overwrites that document and may rename it;
    - without one, it creates a document;
    - it throws a `UserError` on a bad name, or when the name belongs to a different document. The caller confirms
      Replace and then passes that document's `id`;
  - `load(id): Deck`, which throws a `UserError` naming the document when the data is missing or fails `parseDeck`;
  - `rename(id, name)` and `remove(id)`.

  Write order: the document key first, then the index. If the index write throws after a new document's write, remove
  that document key and rethrow. Every throw is a `UserError` whose message, for a storage `setItem` failure, is the
  full-storage note from Global Constraints. Ids come from `newId`-style random strings (`doc-` + 10 base36
  characters), never from the name.

- [ ] **Step 1: Write the failing tests** in `test/library.test.js`. Use `memoryStorage()` from `lib/store.js`, and a
  `quotaStorage(limitChars)` helper whose `setItem` throws `DOMException('QuotaExceededError')` once total stored
  length would pass the limit. Tests:
  - save, then list, shows one entry; load returns a deck equal to what was saved;
  - two saves are listed newest first (inject `now` through an optional `createLibrary(storage, { now })` for
    deterministic times);
  - names are trimmed; an empty name or one of 61 characters throws; `find(' MINE ')` finds "mine";
  - saving a new document under an existing name (any case) throws; saving with that document's `id` overwrites it
    and keeps its id;
  - rename to a taken name throws; rename keeps the id; remove deletes the index entry and the document key;
  - with quota storage, a save that doesn't fit throws the full-storage note, and `list()` and the earlier documents
    are unchanged;
  - when the index write fails after the document write, no orphan `celldeck:doc:*` key remains;
  - a document key holding broken JSON: `load` throws a message containing its name, and `list()` still shows it.
- [ ] **Step 2: Run** `node --test test/library.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `lib/library.js`, with JSDoc types, and add it to `tsconfig.json`.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: all pass, typecheck clean.
- [ ] **Step 5: Commit** `Library: named decks in browser storage, with an index`.

### Task 2: Current document, Save and Save as, status and the discard prompt

**Files:**
- Modify: `lib/ui/persist.js`:
  - `setStatus`, `useStore`, `openDeck`;
  - the current marker, `isDirty`, `saveDoc`, `saveDocAs`, `confirmDiscard`.
- Modify: `lib/ui/openfile.js`: the menu handlers, New, and From file or link.
- Modify: `lib/main.js` (boot: read the marker).
- Modify: `lib/ui/input.js` (⌘⇧S).
- Modify: `lib/ui/views.js` and `index.html`:
  - the menu items and their order;
  - the `#saveDocBtn` and `#saveDocAsBtn` buttons;
  - Download as…;
  - the slide button labels;
  - a small name dialog `#nameDlg` (input `#nameIn`, OK and Cancel).
- Modify: `lib/app.css`.
- Smoke: a new section 11 in the scratchpad `smoke.mjs`.

**Interfaces:**
- Consumes: `createLibrary` (Task 1).
- Produces (in `persist.js`):
  - `app.library`, the library over `localStorage`, or null when storage is unavailable;
  - `app.docId` (string or null), persisted to `celldeck:current` whenever it changes;
  - `isDirty(): boolean`. It follows the spec's rule: views or scene differ from the current document, ignoring the
    camera and orbiting bubbles' x/y (reuse the `sceneSig` idea from `views.js`; export one shared helper rather than
    copying it). An Untitled deck is dirty unless it is empty. In memory mode (example or link) it reports the
    browser's working copy against its own document, which is what the discard prompt needs.
  - `confirmDiscard(): boolean`, which returns true when nothing is dirty or the user confirms the discard prompt;
  - `saveDoc()` and `saveDocAs()` (the latter returns a Promise; it opens `#nameDlg` with the prefill rule).
  - `openDeck(deck, { docId = null } = {})`: it calls `confirmDiscard()`, replacing today's
    "Replace the deck saved in this browser?" confirm, and sets `app.docId`.

  Save as from memory mode writes the document, copies it into the working copy, switches to the local store, sets
  `app.docId`, and drops `?src`/`#deck=`. That is one `confirmDiscard()` against the browser's working copy.

- [ ] **Step 1: Write the failing smoke checks** (section 11). Start each from a cleared `localStorage`, unless the
  check says otherwise. The checks:
  - **Review Focus 1:** seed `celldeck:deck:v1` with a non-empty deck and no marker, then reload. The status is
    `Untitled · Unsaved changes`, and New asks first (stub `confirm` to return false, and the deck stays).
  - Open the buy example (`?src`). Save as "Mine". The status is `Mine · Saved`, `?src` is gone, and
    `celldeck:docs` holds "Mine".
  - Add a bubble, and the status is `Mine · Unsaved changes`. Undo, and it's `Mine · Saved` (**Review Focus 2**).
    Pan the camera, and it's still `Saved`.
  - Edit, then Save. The status is `Mine · Saved`, and reloading keeps `Mine · Saved` with the edit present.
  - Save as "Mine 2", and the status is `Mine 2 · Saved`. Save as "mine" asks `Replace “Mine”?`. Cancel, and
    nothing changes.
  - **Review Focus 3:** edit "Mine 2" (now dirty), open the mint example, then Save as "Mint copy". Exactly one
    prompt shows: `Discard unsaved changes to “Mine 2”?`. Accept, and the status is `Mint copy · Saved`.
  - **Review Focus 4:** stub `localStorage.setItem` to throw for `celldeck:doc:*`, then Save. The full-storage note
    shows, the status reads "Save failed", and `celldeck:docs` is unchanged.
  - The menu order matches Global Constraints. **Download as…**, **Save slide** and **New slide** labels are present.
    ⌘⇧S opens `#nameDlg`.
- [ ] **Step 2: Run** `node smoke.mjs` from the scratchpad, outside the sandbox. Expected: the new checks FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` and the smoke script. Expected: all PASS, with no earlier check
  broken. Earlier checks that click `#vSave` or `#vUpdate` keep working, because only the labels change.
- [ ] **Step 5: Commit** `Saved decks: Save and Save as named documents; one discard prompt`.

### Task 3: The Open ▸ submenu

**Files:**
- Create: `lib/ui/library.js`.
- Modify: `index.html`: Open becomes a submenu trigger, with a panel holding `#docFilter`, `#docList`, and
  `#openFileBtn` ("From file or link…", which opens today's `#openDlg`).
- Modify: `lib/app.css`, `lib/ui/openfile.js`.
- Smoke: a new section 12 in `smoke.mjs`.

**Interfaces:**
- Consumes: `app.library`, `openDeck(deck, { docId })`, `confirmDiscard`, and `app.docId` (Task 2).
- Produces: `renderDocList()`. Each row shows:
  - the name;
  - the saved time (relative, like "2 min ago");
  - `aria-current="true"` on the current document;
  - **Rename** (inline input; Enter saves, Escape cancels; errors shown inline);
  - **Delete** (click once to arm, "Confirm" within 3 s, the same pattern as the slide Delete button).

  The filter is case-insensitive and matches anywhere in the name. Choosing a row loads it. If loading throws, the
  error shows and nothing changes. Deleting the current document sets `app.docId = null`.

- [ ] **Step 1: Write the failing smoke checks** (section 12):
  - save three documents, "Alpha", "Beta 2" and "Gamma", in that order;
  - Open lists them newest first: Gamma, Beta 2, Alpha;
  - typing "2" in `#docFilter` leaves only "Beta 2";
  - choosing "Alpha" loads it, and the status is `Alpha · Saved`;
  - rename "Alpha" to "Gamma" shows an inline error; rename it to "Alpha 1" works, and the status updates;
  - Delete on "Beta 2" needs Confirm, then it's gone and its `celldeck:doc:*` key is removed;
  - delete the current document, and the status is `Untitled · Unsaved changes`, with the stage unchanged;
  - **Review Focus 5:** write broken JSON into one document's key. Choosing it shows an error, and the status and the
    stage are unchanged. Delete still removes it;
  - "From file or link…" opens `#openDlg`.
- [ ] **Step 2: Run** the smoke script. Expected: the new checks FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` and the smoke script. Expected: all PASS.
- [ ] **Step 5: Commit** `Saved decks: Open lists saved decks with a filter, rename and delete`.
