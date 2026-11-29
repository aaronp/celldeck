# Carry forward: settings changes reach later slides

## Intent

Each slide stores its own complete copy of the stage, so changing a connection's elasticity on slide 2 leaves slides
3–4 as they were. Today the owner would have to repeat the edit on every later slide. The owner wants this as a
**mode**: turn it on, and every Save slide carries the change forward, without having to say so per edit.

## Approaches considered

- **Per-item "Apply to later slides" button.** Rejected by the owner, who wants a mode rather than a per-edit action.
- **"Save slide and later ones" (carry every difference).** Rejected. It would also spread moves and deletions that
  were meant for one slide.
- **A Carry forward mode on Save slide, carrying settings only** (chosen by the owner).

## Design

- **The toggle:** **Carry forward** sits next to Save slide, as a toggle button with `aria-pressed`.
  - It is off by default.
  - It is remembered per browser under the key `celldeck.carry`, like the Step/Jump choice.
- **When it's on,** Save slide (the button and ⌘S) saves this slide as today, then compares this slide's saved
  version before and after the save, item by item, matching on id. For each item that exists in both versions, the
  **settings fields whose values changed** are copied to the same item (same id) in **every later slide** that
  contains it.
  - Only fields you changed are copied, so a later slide's own different label or colour survives unless you changed
    that field here.
- **Settings fields** (the owner chose "settings only"):
  - connection: `label`, `head`, `dash`, `tags`, `messages`, `opacity`, `elasticity`;
  - element: `label`, `icon`, `imageId`, `tags`, `hue`, `textHue`, `fill`, `description`, `showDescription`,
    `messages`;
  - bubble: `title`, `hue`, `tags`, `pinch`, `space`.
- **Never carried:**
  - positions (`x`, `y`, `orbit`) and which bubble an element sits in (`bubbleId`);
  - a connection's ends (`from`, `to`) and an element's creation number (`seq`);
  - story state (`ghost`, `strike`, `cell`);
  - adding or deleting items, the stage backdrop and notes, and the camera.
- **What isn't touched:** an item that doesn't exist on a later slide is skipped there.
- **Recorded presses:** a later slide whose items changed has its presses re-checked against its new stage, as Save
  over already does. Presses that no longer fit are dropped, with the usual note.
- **Saving:** all slides are written in one store write, so either every slide updates or none does.
- **Feedback:** a short neutral note, not the "Problem" banner: `Updated <n> later slide(s)`. When nothing needed
  carrying, no note.
- **Undo:** none. Save slide isn't undoable today, and this mode adds no undo. *(Correction to the earlier sketch,
  which promised ⌘Z would reverse it. Slide saves aren't in the undo history.)*
- **Present mode:** unaffected. Save slide is an edit-mode action.

## Tests

- **Core:** a pure `carryForward(views, index, before, after) -> { views, changed }`, which:
  - copies only changed settings fields to later slides;
  - leaves earlier slides alone;
  - skips later slides without the item;
  - never copies positions, `bubbleId`, ends, `ghost`, `strike` or `seq`;
  - keeps a later slide's own value for a field you didn't change;
  - counts each changed later slide once.
- **Browser smoke:** with Carry forward on, change a connection's elasticity on slide 2 of the mint example and Save
  slide. Then:
  - slides 3–4 have the new elasticity, slide 1 is unchanged, and the note reads "Updated 2 later slides";
  - with the toggle off, only slide 2 changes;
  - the toggle state survives a reload.

## Constraints

- Plain ES modules, no build step. `npm test` and `npm run typecheck` pass.
- Every store write is still validated by `parseDeck`.
