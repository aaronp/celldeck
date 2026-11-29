# Recorded presses and a cast that introduces itself

## Intent

The finance decks should work as a talk, not only as a stage to click around on:

1. **The cast introduces itself.** "xStocks: who's who" adds one party per slide, and each slide's notes say who
   that party is. The talk ends with everyone on stage.
2. **Slides play the steps.** Issuance, transfer and purchase are shown by the real messages running (packets
   travelling, money and tokens moving), not by frozen pictures. The author records the button presses once. The
   presenter then plays them with → and sees what each step does.

The recordings are also a test script. Every slide of every deck can be played by a test, so a deck that shows a
problem when presented fails the suite. This is the owner's earlier ask, "is there a way we can test our data
model/examples?", made a property of every deck, including hand-made ones.

## Goals

1. A view (slide) can carry an ordered list of **presses**. Each press names an element action or a connection
   message, plus the values for its fields.
2. A **Record** toggle in the view editor (edit mode) appends each press you make to the current slide.
3. **In present mode**, → plays the slide's next press, with a caption saying what runs. When no presses are left,
   → moves on as it does today. ← restarts the slide.
4. **The cast deck** is rebuilt as a gradual introduction, one party per slide, with notes.
5. **The generated decks** carry presses instead of the separate `SCRIPTS` list. One general test plays every
   example deck's presses.

## Non-goals

- Editing single presses: reordering, deleting one, changing a value. This round you can clear the slide's list and
  record it again.
- A deck-wide timeline that puts presses between slides (approach 2, rejected).
- Auto-play and timing. The presenter drives every press.
- Undo of a recorded press in edit mode, beyond clearing the list.
- The LSEG decks and copy/merge. Presses travel with their view when merge is built later.

## Anti-goals

- **Presenting never writes to the deck.** Playing presses changes the stage only. The slide's snapshot and its list
  stay as saved.
- **A press that can't replay is never recorded.** If a recording loads, it plays (see Validation).
- **No hidden helper elements or story steps in messages** (approach 3, rejected).

## Approaches considered (owner picked 1)

1. **Each slide carries its own presses** (chosen). The slide stays a self-contained beat: its snapshot is the start,
   its presses are what happens. This is the smallest change to the format, merging appends views with their presses
   intact, and the test needs nothing but the deck.
2. **A separate timeline of beats** interleaving slides and presses. It is more flexible (a press between two
   slides), but it means a bigger format change, harder merges, and a second kind of chip in the slide strip.
3. **Presses saved as steps inside messages.** Rejected: it mixes the story into the model.

Owner's earlier pick between "play presses live" (A) and "each press becomes a snapshot slide" (B): **A**.

## Design

### Data

- `ViewSchema` gains `presses?: Press[]`. It is optional, so existing decks load unchanged. It is bounded by a new
  `LIMITS.presses` (20).
- `Press = { at: { kind: 'element' | 'link', id }, messageId, values?: Record<field, string> }`. `at` is the same
  `At` that `messageCommand` already takes. `values` uses the same key pattern and 60-character limit as a send
  step's `args`.
- **Validation** happens in `parseDeck` and on every store write of a view (Save over first drops the presses that no longer fit, see Recording). Each press's `at` must exist in that
  view's own scene, and its `messageId` must be a message on that element or link. A press pointing at something an
  earlier press would create cannot be checked, so it is refused. That is why recording refuses such a press too.
  `values` keys must be fields of that message.

### Recording (edit mode)

- The view editor (`#vedit`, shown when a view is selected) gets a **Record** toggle and a count: "● Recording ·
  2 presses". It also gets **Clear presses**, enabled when the slide has any.
- While Record is on, each press from the message bar, the digit keys or the field form:
  - is appended to the active view's `presses` through the store;
  - then fires as normal, with the values the form gathered.
- **Where the presses start from.** Recording is about what happens from the slide's start. The first press made
  with Record on reloads the slide's snapshot first, if the stage differs from it, so the stage matches what replay
  will start from. *(My call. Without this, a recording made on a modified stage would replay differently.)*
- A press on an element or connection that isn't in the slide's snapshot is **refused**, with the note: "Recording:
  “<label>” was made by an earlier press, so it can't be replayed. Not recorded." The message does not fire.
  *(My call: firing it unrecorded would make the stage disagree with what replay shows.)*
- **While recording**, Save over the current view is disabled, with the title "Stop recording to save over this
  slide": saving would replace the start snapshot with the end state. Save as new stays available. It makes the next
  slide from the current stage and turns Record off.
- Record turns off when you leave the slide, enter present mode, or select another view.
- **Save over a slide that has presses (Record off).** The save goes through. Presses that no longer validate against
  the new snapshot are dropped, with a note naming each one ("Dropped press “buy stock” on You: You is no longer on
  this slide."), and the rest are kept. *(My call: refusing the save would trap the author behind Clear presses.)*

### Playing (present mode)

- Present mode keeps a cursor: the number of the active slide's presses played so far. It resets to 0 whenever a
  slide is shown.
- **→ (and Space, PageDown, Enter):**
  - If the slide has unplayed presses, play the next one. It fires exactly as a button press with the recorded
    values, and the cursor moves on.
  - If a chain from the previous press is still travelling (packets in flight or deliveries pending), → is ignored.
    *(My call: pressing "buy stock" before the deposit packet lands would show a problem banner on stage.)*
  - With no presses left, → behaves as today: a step-mode build to the next slide, or a jump.
- **← (and PageUp):** if any press on this slide has played, restart the slide from its snapshot (cursor 0).
  Otherwise go back as today.
- **HUD:** `2 / 5 · Buy one · press 1 of 2`. The Next button stays enabled while presses remain, even on the last
  slide.
- **Caption:** while a press plays, a footer block above the slide notes lists each message as it runs, oldest
  first. Each entry shows the message label in bold, then its steps in words (`describeAction`), for example:
  **deposit $100**: Move first $100 #usd + #you into the target. Field values are filled in. The caption clears
  when the slide changes or restarts.
- A press that runs into a problem shows the usual banner. It doesn't stop the presentation; that is the test's job.

### The generated decks

- The view tuples in `build.mjs` keep their press lists: `[elementId, actionLabel]`, resolved to
  `{ at, messageId }` from the cast. The generator writes them as `view.presses`. The `SCRIPTS` export goes.
- Slide notes no longer say "press X", because the slide plays itself. They say what is about to happen in words.
  *(Builder drafts the wording; the owner edits.)*
- Pruning stays: a deck keeps only the buttons its presses use or set off.
- **Slides carry the story forward (owner's decision, option a).** The generator plays each slide's presses, the
  same way the test does, and the following slides start from the result. So "Nothing moved on-chain" shows You
  holding the record, with Kraken's wallet unchanged, and → never visibly rewinds a purchase.
  - Elements that presses create (tokens, shares, lines) carry forward.
  - Their ids come from a fixed per-deck seed, so regeneration stays byte-for-byte.
  - In the editor you get the same by recording and then pressing Save as new. No new editor feature.
- **"xStocks: who's who"**, one party per slide, each added to what came before, with that party's description as
  the slide notes and the camera on that party:
  1. You;
  2. Kraken, with your account and the seller's account (its ledger);
  3. the market maker;
  4. Backed (the issuer);
  5. Alpaca, with Backed's custody account;
  6. Solana and its wallets;
  7. Ethereum;
  8. **Who's who**: everyone, at zoom 0.46.

  Connections appear once both ends are on stage, as today.
- The other three decks' early slides get notes too, from the same facts.

### Tests

- **Core:**
  - `parseDeck` accepts a view with valid presses;
  - it rejects a press whose target isn't in the view's scene;
  - it rejects a press whose message isn't on its target;
  - it rejects a `values` key that isn't a field;
  - it rejects more presses than `LIMITS.presses`.
- **Examples:** for every example deck (walk `examples/`, not just the finance ones), play each view's presses in
  order from that view's scene. Any problem note fails, naming the deck, view and press. The "buttons only if pressed
  or set off" test reads presses from the decks.
- **Smoke (browser):**
  - present the buy deck, step to "Buy one", and press → twice, waiting for the chain between presses;
  - the caption shows "deposit $100" and You's account ends up holding a token record;
  - ← restarts the slide, and the $100 is back with You;
  - in edit mode, Record and a press append one press to the view.

## Constraints

- Plain ES modules, no build step. TypeBox schemas are the source of truth for the data, with TypeBox `Static` JSDoc
  typedefs.
- `npm test` and `npm run typecheck` must pass. The byte-for-byte regeneration test stays.
- Decks saved before this change load unchanged.

## Left to the builder

- The look of the Record toggle and the caption, and where the caption sits.
- How "chain still travelling" is detected (packets in flight, pending deliveries).
- Slide note wording.
- The camera and zoom for each party's slide.
