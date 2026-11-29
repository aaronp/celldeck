# Code cleanup + "Move" message step — design

Date: 2026-11-27 · Branch: `examples`

## Intent

Next up are example presentations, for instance one that tells the story of creating a digital
asset, putting it on a blockchain, listing it on an exchange, and matching, settling and clearing
the trade. In these decks bubbles stand for systems and elements stand for data. Two things have to
come first:

1. **Pay down tech debt.** `index.html` has grown to about 3,300 lines (about 590 of CSS, about 2,700
   in one module script). The owner wants the data model, the function APIs and the types reviewed
   for quality before more features are built on them. The concern is code quality, not TypeScript as such.
2. **Add a "move" message step.** Decks will show data travelling between systems, for example a
   device's public key copied over to "blockchain accounts".

The examples get their own planning conversation after this work. They are out of scope here.

## Goals

- A ranked tech-debt review of `lib/core.js`, `lib/store.js` and the `index.html` script, approved
  by the owner before any fixes are made.
- The approved fixes, then the `index.html` script split into plain ES modules along its existing
  section boundaries.
- A check-only type pass: JSDoc types based on TypeBox `Static<>` of the existing schemas,
  checked with `tsc --checkJs --noEmit` as a dev command.
- A `move` action that can be authored in the step dialog and is described, tested and validated
  like the other step types.
- A new `ghost` element style, which also gets a toggle in the inspector.

## Non-goals / anti-goals

- **No build step and no TypeScript conversion.** The repo must keep working when served as it is.
  Example repos redirect to the viewer on GitHub Pages, and the deploy copies `index.html lib examples` verbatim.
- **No behaviour changes from the cleanup.** It is a refactor. Anything that changes behaviour is
  flagged in the review and only done with approval.
- **No new runtime dependencies.** TypeScript can be a devDependency for checks only.
- **No format version bump.** `move` and `ghost` are additive, optional fields under `DECK_VERSION` 1.
  Existing decks must still validate and look the same.

## Constraints

- New files must live under `lib/` (e.g. `lib/ui/*.js`, `lib/app.css`), or
  `.github/workflows/pages.yml` must be updated to copy them. Putting them under `lib/` is preferred.
- TypeBox loads from a CDN import map in `index.html`. Modules split out of the page import
  `./core.js` etc. by relative path, and the import map covers them.
- `make dev` (Vite) and `npm test` (node:test) must keep working.
- The UI has no automated tests. After each split, check by hand in a browser: edit, present, send
  a message, open/download, and a share link.

## Approaches considered (cleanup)

| Approach | Trade-off | Picked |
|---|---|---|
| Review, fix, then split into ES modules plus check-only JSDoc types | Large diff and risk to untested UI, but it fixes the size problem and keeps the code buildless | **Yes** |
| Review and fix in place, one file | Cheaper and lower risk, but `index.html` stays the same size | No |
| Types only | Catches real bugs but leaves the structure as it is | No |
| Convert to TypeScript with a build | Breaks the "serve as-is" setup the example repos depend on | Dropped |

The owner picked the first approach. The result is judged on the `examples` branch before merging.

## Cleanup: shape of the work

1. **Review (a report, no code changes).** A ranked list covering the data model (schemas, optional
   vs. required fields, naming), function APIs (signatures, return shapes such as
   `{ cmd, hints, sends }`, errors), duplication between core and UI, dead code, and misplaced or
   stale comments (e.g. the stray doc comment above `fillAction`, `core.js:1241`). Each item gives
   what is wrong and the proposed fix, and is labelled *refactor-only* or *behaviour-changing*. The
   owner approves the list.
2. **Fix** the approved items, with `npm test` green after each.
3. **Split** the module script. A starting proposal, which the builder refines:
   `lib/app.css`, `lib/ui/state.js` (the single mutable `app` holder plus `dispatch`),
   `lib/ui/render.js` (theme, WebGL membrane, overlay), `lib/ui/messages.js` (the step and message
   editors), `lib/ui/input.js` (pointer and keys), `lib/ui/present.js`, `lib/ui/open.js`
   (open/download/links), with `index.html` keeping the markup and a small boot module. The rule is
   one direction of imports: UI modules import core and state, and nothing imports UI modules back.
4. **Types.** `@typedef`s from `Static<typeof …Schema>` in core. Annotate the public core API
   and the command union. Add `npm run typecheck`. It is not wired into CI unless it is clean.

## Move step

### Schema (added to `ActionSchema`)

```js
{
  kind: 'move',
  which: Type.Optional(SelectorSchema), // source | target | query; target when absent
  into: 'target' | 'source',            // bubble the moved element ends up in
  leave: 'nothing' | 'copy' | 'ghost',  // what stays where it was
  trail: boolean,                       // dotted faint line from what stays to what moved; ignored when leave = 'nothing'
}
```

Moving the sender is the common case, as in
"key → accounts: move the key into the accounts bubble".

### Behaviour

- **leave = nothing:** the original element moves into the destination bubble (an existing
  `moveElement` command), keeping its id and its connections. It glides over, as dragging does now.
- **leave = copy:** the original stays. A new element (same label, icon, image, tags and colours, no
  connections) is created in the destination bubble and buds off the original (`spawnFrom` hint) so it
  visibly flies across.
- **leave = ghost:** as for copy, but the original is then given `ghost: true`.
- **trail:** when something stays behind, add a connection from it to the moved element, dashed,
  no arrowhead or an end arrowhead, at low opacity (e.g. 0.35), with an empty label. *(The exact style
  is the builder's call.)*
- An element already in the destination bubble is skipped. If every picked element is skipped,
  the step reports a `UserError`, as the other steps do ("nothing to move").
- Limits are checked as clone checks them (elements, links).
- `describeAction`: `Move source → target's bubble, leave ghost + trail`.
- `fillAction`: query fields are filled in as they are for clone and remove.

### Ghost style

- `ElementSchema.ghost?: boolean`. Absent means false.
- Drawn as a wireframe: chip outline only (no fill), with the icon, label and ring at about 35% opacity.
- An inspector toggle sits next to fill and strikethrough. Like other styles it is carried by
  views, so a view build can ghost or un-ghost an element.

### Authoring UI

The step dialog gets a "Move" kind with: what (Source / Target / Query), into (Target's bubble /
Source's bubble), leave (Nothing / Copy / Ghost) and a trail checkbox, which is disabled when
leave is Nothing.

### Tests

Core tests for: each `leave` mode (ids, bubbles, connections kept or not kept, `ghost` flag), trail
link created only when something stays, skipping an element already in the destination, query
`which`, and `describeAction` text.

## Order and gates

1. Review → **stop for owner approval** of the list. The fix/split/types work is planned after that, against the approved list.
2. Fixes → split → types.
3. Move + ghost, built on the split code (the owner's order: cleanup first, then move, then examples brainstorm).

## Calls made without the owner (check these)

- **Move's `which` reuses `SelectorSchema`** (source | target | query) instead of a new `Which` variant; absent means target.
- **Typecheck covers `lib/core.js` and `lib/store.js` only** (tsconfig scoped to `lib/*.js`); UI modules are not annotated in this pass. Wired into CI once clean.
- **leave = nothing empties a bubble** → same as dragging: an untitled empty bubble goes, a titled one (a "system") stays. Reuses `moveElement`.
- Copies of a ghosted element inherit `ghost` (duplicate copies all fields); ghosts stay clickable and count in filters.

## Left to the builder

- The final module boundaries and file names for the split.
- The exact ghost rendering and trail line style, within the description above.
- The order of the review items and how fixes are grouped into commits.
