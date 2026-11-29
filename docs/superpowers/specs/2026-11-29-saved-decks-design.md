# Saved decks: named documents in the browser

## Intent

The owner builds a series of small decks (the finance series now, LSEG next), often starting from an example or from
another deck. Today the browser holds exactly one deck, so every new deck replaces the last. The owner wants decks to
behave like documents in a desktop app:

- open an example, change it, and **Save as** a new named document;
- edit that document, then **Save** it back to the same name, or **Save as** another name;
- **Open** shows a submenu listing the saved documents, with a filter box to find one by name.

## Goals

1. Named documents kept in this browser: Save, Save as, Open (from a filterable list), Rename, Delete.
2. Saving is deliberate. A document changes only when you Save it.
3. Nothing is lost by forgetting to save: the working copy keeps autosaving underneath, as today.
4. Examples, shared links and files can all become documents through Save as.

## Non-goals

- Syncing between browsers or devices, accounts, or cloud storage.
- Version history inside a document.
- Folders, tags or sorting options beyond newest first.
- Moving to IndexedDB (approach 2). Revisit if the space limit starts to bite.
- Changing how Download, links or `?src=` examples work, apart from the menu label below.

## Anti-goals

- **Never lose work silently.** Opening another document, New, or Save as over an unsaved working copy asks first.
  A save that fails (storage full) leaves both the document and the working copy as they were, and says so.
- **Examples never touch your documents** unless you Save as. Opening one still loads it into memory only.
- **Presenting never writes** to a document or the working copy (unchanged).

## Approaches considered (owner picked 1)

1. **One storage entry per document, plus an index** (chosen). Each document is a deck under its own `localStorage`
   key, and a small index holds names and saved times. The existing synchronous deck store works per document
   unchanged, and the list reads only the index. The limit is about 5 MB for the whole site, roughly 50–100 decks the
   size of the examples (35–86 KB each).
2. **IndexedDB.** It has much more room, but it is asynchronous, and saving and loading are synchronous throughout
   today. That means a rewrite for space we don't need yet.
3. **Every document in one storage entry.** Every save would rewrite every deck, one oversized save could fail them
   all, and the quota is reached sooner.

Owner's earlier choice: saved decks are **documents** (option A), not frozen snapshots, with explicit Save and
Save as.

## Design

### Storage

- **The working copy** stays where it is today (`celldeck:deck:v1`) and keeps autosaving every edit.
  - Existing users' decks therefore load unchanged, as an untitled working copy.
  - It is the deck you're editing, whichever document it came from.
- **The current-document marker** is a new key, `celldeck:current`, holding `{ docId: string | null, dirty: boolean }`:
  - `docId` is the document the working copy was opened from or last saved to;
  - `null` means Untitled;
  - `dirty` is true once the working copy has changed since it was opened or saved.
- **Each document** is stored at `celldeck:doc:<id>` as deck JSON, validated with `parseDeck` like every store write.
  - Ids are generated, never derived from the name, so renaming never moves data.
- **The index** lives at `celldeck:docs`: `[{ id, name, savedAt }]`. `savedAt` is ISO time.
- **A new pure module** (`lib/library.js`, over any Storage, tested in node like `lib/store.js`) provides:
  - `listDocs()`, newest first;
  - `saveDoc(deck, { id?, name })`, which creates a document or overwrites one;
  - `loadDoc(id)`, `renameDoc(id, name)` and `deleteDoc(id)`.
- **Write order:** the document first, then the index. If the document write fails (quota), nothing changes. If the
  index write fails after a new document was written, the orphan document is removed again, so the library never
  lists something it can't open or hides something it holds.
- **Names:**
  - 1 to 60 characters, trimmed;
  - unique, ignoring case;
  - Save as to a name that already exists asks "Replace “<name>”?" and, if confirmed, overwrites that document.

### Menu (File)

- **Save:** writes the working copy to the current document and clears `dirty`. With no current document (Untitled),
  it behaves as Save as.
- **Save as…:** asks for a name, prefilled with the current document's name plus " copy", or the example or file
  title for an Untitled deck. It writes a new document (or replaces one, after the prompt above), makes it current,
  and clears `dirty`.
- **Open:** a submenu with:
  - a filter box (case-insensitive, matching anywhere in the name);
  - the documents, newest first, each showing its name and last-saved time;
  - the current one marked;
  - per row, **Rename** and **Delete** (with confirmation);
  - at the bottom, **From file or link…**, today's Open dialog.
- Choosing a document loads it into the working copy and makes it current. If the working copy is dirty, it first
  asks "Discard unsaved changes to “<current name or Untitled>”?".
- **New** asks the same when dirty, and starts an Untitled deck.
- **From file or link** works as today and gives an Untitled working copy (dirty). Save as names it.
- Today's **Save as…** (download with a file picker) is renamed **Download as…**. **Download deck.json** is
  unchanged.
- **Status** (where "Saved in this browser" shows today): `<name> · Saved`, `<name> · Unsaved changes`, or
  `Untitled · Unsaved changes`.
- **Keyboard:** ⌘S stays "save this slide". ⌘⇧S opens Save as…. *(My call: ⌘S is already taken by slides.)*

### Examples and links (`?src=`, `#deck=`)

- These still load into memory only, so the working copy and documents are untouched.
- From there, **Save as** writes a new document and switches the page to the browser's working copy, holding that
  document as current: `?src` and the `#deck=` hash are dropped. If the browser's working copy is dirty, it first
  asks to discard those changes, naming the document they belong to.
- **Save** on an example behaves as Save as (it is Untitled).

### Deleting and renaming

- **Renaming** the current document updates the status.
- **Deleting** the current document leaves the working copy as it is, now Untitled and dirty, so nothing is lost
  until you choose to.

### Tests

- **`test/library.test.js`**, against `memoryStorage()` and a storage that throws on `setItem` past a size:
  - save, list, load, rename and delete;
  - newest-first order;
  - name rules: trim, 1–60 characters, case-insensitive uniqueness;
  - replace keeps the id;
  - a failed document write leaves the index unchanged;
  - a failed index write removes the orphan document;
  - every saved deck passes `parseDeck`;
  - a broken stored document fails on `loadDoc` with a message naming it, and is still listed so it can be deleted.
- **Smoke (browser):**
  - open an example, Save as "Mine";
  - the status reads `Mine · Saved`;
  - edit, and the status reads `Mine · Unsaved changes`;
  - Save, then Save as "Mine 2";
  - Open shows both, newest first, and filtering by "2" shows one;
  - opening "Mine" while dirty asks first;
  - Rename and Delete from the list work;
  - reloading the page keeps the working copy and its current document.

## Constraints

- Plain ES modules, no build step. Decks stay validated by `parseDeck` on every write.
- `npm test` and `npm run typecheck` pass. Type-check the new module with the core and the store.
- Existing browsers' saved deck loads unchanged, as an untitled working copy.

## Left to the builder

- The look of the submenu, the filter box and the name prompt (a small dialog, not `prompt()`).
- How the saved time is shown (relative, like "2 min ago", or a date).
- Id format.
