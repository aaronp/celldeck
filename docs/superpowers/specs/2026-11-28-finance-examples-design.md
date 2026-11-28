# Finance examples: element actions, "how many" on queries, built-in examples, deck 1

## Intent

A series of small decks that is at once a demo of celldeck and a credible explainer, and proves the tool works for this
kind of story. The series follows a retail investor who buys an xStock via Kraken, and later trades it on the LSEG
exchange: listing, a second party, trade matching, settlement, clearing. Each deck covers one "window" of actors. Later,
decks are joined into an end-to-end deck by copying actors from one deck into the next.

Bubbles are systems and entities (you, Kraken, an exchange). Elements are data (money, an xStock, an order). Message
steps carry the story: money moves to Kraken, an xStock moves back.

This round builds what deck 1 needs and ships deck 1 under **File → Examples → Finance**. Copying and merging decks is
designed here and built with deck 2.

## Goals

1. **Element actions.** An element can carry its own messages, which are actions of that element ("buy stock" on You,
   "mint stock" on Kraken). They are not sent anywhere.
2. **How many.** A query step can act on all of its matches (today's behaviour), the first one, or the first N.
3. **Built-in examples.** File → Examples → Finance → *Buying an xStock* opens the deck from this site.
4. **Deck 1, "Buying an xStock"**, built from the features above.
5. **A merge plan** (design only, below) that deck 1's ids already follow.

## Non-goals

- Building copy or merge (this round only designs it).
- Selecting by an element id or serial number. Non-fungible assets come in a later deck; until then a selector cannot
  pick an element by an id.
- Two packets crossing visibly from one button. The owner did not mean that. "At the same time" means two send steps
  in one trigger.
- Decks after deck 1.

## Anti-goals

- **No fake helper elements in the decks** (no hidden "Buy" button elements). They hurt the explainer and get copied
  along when decks merge.
- **Nothing claimed that isn't true.** Where the deck simplifies (Kraken shown alone, see below), it says so.

## Approaches considered (for where a trigger lives)

Every message belongs to a connection today, and an element cannot connect to itself
(`addLink`: "Connect two different elements."). So "buy stocks", "earn money" and "mint stock" had nowhere to live.

1. **Element actions: picked by the owner.** An element carries its own messages. Firing one runs its steps at once, on
   that element. It reads as "the customer decides to buy". The later decks need the same thing: an exchange matches, a
   clearing house nets.
2. **Self-loop connections.** Rejected: the loops clutter the slide and read as "talks to itself", not "acts".
3. **Hidden helper elements.** Rejected because of the anti-goal above.

## Design

### 1. Element actions

- **Data.** `ElementSchema` gains `messages?: Message[]`. It is optional, so existing decks load unchanged. It is
  limited to `LIMITS.messages`, and it is the same `MessageSchema` as on a connection (label, fields, steps).
- **Firing.** Firing an element action runs its steps **at once**: no packet travels. The element gives a short pulse.
  Steps run as if the message came along a connection from the element to itself, so **source = target = the element**:
  - `add` buds a new element out of it, in its own bubble;
  - `move` into its own bubble skips everything, with the existing "already in that bubble" note;
  - queries are unchanged.
  For `split`, which today carries elements on in the direction of travel, there is no direction. Elements move outward
  from the element's bubble centre (builder's call on the details).
- **Chains.** A `send` step now reaches element actions too. "Every element the selector picks sends each of its
  messages with this label": the messages on connections starting at the element, **and** the element's own actions
  with that label. An element action reached by `send` fires at once. It counts as one hop towards `LIMITS.chain`, as
  packets do.
- **Both owner patterns work.** With connections *You → Kraken* "send money" and *Kraken → You* "send asset":
  - *In order:* the "buy stock" action on You has one step, `send "send money" from source`. The "send money" message
    ends with `send "send asset" from target`, so the xStock leaves only when the money has arrived.
  - *At once:* "buy stock" has two steps: `send "send money" from source`, and `send "send asset" from` a query that
    picks Kraken. Both packets leave in the same frame.
- **UI.**
  - The element panel gets an **Actions** list with *Add action*. It uses the same list rows and the same message
    editor as the connection panel's messages.
  - The message bar (`#msgbar`, shown for the selected element, also in present mode) shows the element's own actions
    **first**, then its connection messages. The presenter clicks You or Kraken, then the button. *(My call: no new
    always-visible strip this round; revisit if presenting deck 1 feels clumsy.)*
  - Copies of an element (Cmd-D, `clone`, the twin from a `move` with copy or ghost) carry its actions, like the rest
    of its look. *(My call.)*
  - An action's button has no "→ target" part. A field form works as for messages.
- **Core.** `messageCommand` works for an element's own action as well as a connection's message, with the same result
  (`{cmd, hints, sends, notes}`). A `Send` names either a connection message or an element action. The builder chooses
  the exact signature. Tests cover: an action fires on its own element; send reaches an element action; send still
  reaches connection messages; the chain limit counts element hops.

### 1b. A step with nothing to do stops the rest (owner's decision)

- Today each step runs on its own: a step that can do nothing becomes a note and the steps after it still run. So
  "buy stock" with no `$100` left still sends "send asset", and the customer gets an xStock for free.
- **New rule, for every message (connection or element action):** when a step can do nothing (it raises a `UserError`),
  its note is shown and **the steps after it do not run**. Steps before it stay done; nothing is rolled back, and sends
  they produced still go out.
- Deck 1 consequence: with no money, "send money" stops at its move and never sends "send asset".
- **Not covered:** Kraken out of xStocks. The money has already moved when "send asset" finds nothing. That needs
  "all steps or none" (delivery-versus-payment), which is left for the settlement deck.
- **Tests:**
  - a failing middle step stops the later steps, and the earlier steps' commands still apply;
  - a message whose first step fails still reports its note;
  - deck 1 "buy stock" with no `$100` gives no xStock.

### 2. How many (first / N / all)

- **Data.** `QuerySelector` gains `count?: integer ≥ 1`. When it is absent, every match counts (today's behaviour).
  "First" is `count: 1`.
- **Order.** "First" means **oldest first**, by the element's `seq` creation counter (`buildOrder` already sorts by
  it). Array order is not used: `moveElement` appends to the end and clone inserts next to the source, so array order
  drifts. A `$100` that leaves and comes back keeps its age. *(My call: first-in-first-out reads right for money and
  stock.)* `resolveSelector` sorts matches by `seq` before taking the first `count`.
- **Where it applies.** Everywhere a query is used: split, clone, remove and move, and connect and send ends.
- **UI.**
  - The query control in the step editor gets a "How many" segmented choice, **All / First / N**. N shows a stepper.
  - `describeSelector` shows it: `first “$100” + #customer`, `first 3 #xstock`.
- **Tests:**
  - count 1 picks the earliest in scene order;
  - count beyond the number of matches picks all of them;
  - absent count picks all;
  - a schema test that `count: 0` is rejected.

### 3. Built-in examples

- The File menu gets an **Examples** item, with a submenu grouped by subject: **Finance → Buying an xStock**. The list
  is a short constant in `lib/ui/openfile.js`: `{ group, title, path }`. Adding a deck later is one line.
- Choosing one goes to `?src=<path>` (relative to the site, e.g. `examples/finance/buy-xstock/deck.json`), using the
  existing `?src=` path: the deck loads into memory and **the deck saved in this browser is left alone**. Share gives a
  link that works for others. Loading the page without `?src` brings the saved deck back. *(My call: an example must
  never cost a visitor their own deck. Open's replace-after-confirm is the wrong path.)*
- Deck files live at `examples/finance/<slug>/deck.json`. They are plain data folders, not the standalone template repo
  that `examples/acme-architecture` is (no `index.html` redirect, no `clone.sh`). Pages already deploys `examples/`.
- The test "every example deck parses" must walk nested folders (today it reads `examples/*/deck.json` only).

### 4. Deck 1, "Buying an xStock"

**Actors (bubbles).**
- **You** (tag `customer`), with a *You* element.
- **Kraken** (tag `kraken`), with a *Kraken* element.

**Data (elements).**
- In You: `$100` (tag `usd`).
- In Kraken: three xStocks, e.g. `AAPLx`, tag `xstock`.

**Connections.**
- *You → Kraken* "send money": `move` first `#usd #customer` into the target's bubble, leave nothing.
- *Kraken → You* "send asset": `move` first `#xstock #kraken` into the target's bubble, leave nothing.

**Element actions.**
- On You:
  - "earn money" adds `$100`, tag `usd`;
  - "buy stock" sends "send money", which ends by sending "send asset" (the in-order pattern).
- On Kraken: "mint stock" adds an `AAPLx`, tag `xstock`.

**Views, in present order (wording is the builder's draft for the owner to edit).**
1. "This is you": the You bubble alone.
2. "You have some money": `$100` appears.
3. "This is Kraken": Kraken and its xStocks.
4. "Kraken sells xStocks": the two connections.
5. "Buy one": the presenter selects You and presses **buy stock** in the message bar.

The live buttons (earn, mint, buy) work on any view after 3.

**Accuracy (my call; the owner hasn't decided this).**
- xStocks are issued by Backed Finance, and the shares behind them are held by a custodian. Kraken is where the
  customer buys.
- Deck 1 shows Kraken alone to keep the first purchase short. View 3's note says so, and names Backed as the issuer.
- A later deck, "What backs an xStock", adds Backed and the custodian.
- LSEG does not list xStocks today (as far as we know), so the LSEG decks are framed as "what if".

**Ids.** Actors and data get stable, globally unique ids, the same in every deck where they appear. For example, the
Kraken bubble is `bb-kraken` and its element is `el-kraken` in deck 1 and deck 2. Merging (below) treats the same id as
the same thing.

**Checks.**
- The deck parses (via the examples test).
- A core test plays deck 1's "buy stock" through `messageCommand` and its sends. Afterwards You holds one AAPLx, Kraken
  holds the `$100`, and Kraken has one xStock fewer.
- The browser smoke check opens it from the Examples menu.

### 5. Merge and copy plan (design only; built with deck 2)

- **New deck from selection.** Select bubbles; a new deck starts with:
  - those bubbles and their elements;
  - every connection whose two ends were both copied, with its messages;
  - the elements' own actions.
  Views are dropped and the camera frames the copy.
- **Add deck into this one.** Brings another deck's scene into the current one:
  - **an id already present is the same thing and is skipped**, so Kraken from deck 1 and deck 2 lands once;
  - everything else comes in at its own coordinates, because the decks in a series share one canvas;
  - views are appended after the current ones;
  - limits are checked before anything changes (`assertRoom`).
- Both work because steps find elements by selector (tags, text), not by fixed id. Stable ids (above) are the only
  thing deck authors must keep.
- **Open for deck 2:**
  - what happens when a skipped duplicate differs (keep the current one is the likely answer);
  - whether a merged deck keeps both decks' stage settings.

## Constraints

- Plain ES modules, no build step. TypeBox schemas are the source of truth for the data, with TypeBox `Static` JSDoc
  typedefs.
- `npm test` and `npm run typecheck` must pass.
- Decks saved before this change must load unchanged.
- Elements now hold messages, so `LIMITS` still bounds a deck's size (messages per element = `LIMITS.messages`).

## Left to the builder

- `messageCommand` and `Send` signatures.
- The pulse look.
- Outward direction for `split` from an element action.
- Menu markup.
- Deck 1 coordinates and colours, and the exact view wording (the owner will edit it).
