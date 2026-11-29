# xStocks, accurately: a cast deck and three mini-flows

## Intent

The finance examples must be a credible explainer as well as a demo. Deck 1 ("Buying an xStock") simplified the
parties: it showed Kraken as the issuer, and it showed the token as if it sat in Kraken. This round shows the real
parties and their relationships. Each example is a small "mini-flow" between a few of those parties. Later, the
copy/import mechanism joins the mini-flows into an end-to-end deck.

The owner's framing:
- Show the entities and how they relate, so each party's small flows are visible: from tokenisation to a bubble for
  Solana or Ethereum.
- Keep a visible link between a user and their asset as it moves from a database Kraken runs to an on-chain token.
- Each example presentation is one mini part, e.g. issuance, DvP, trading, listing, settling, custody or clearing.
- A ledger can be a bubble orbiting Kraken, with records as elements inside it.

## What is true (research, 2026-11-28)

1. **The issuer** is Backed Assets (JE) Ltd, a Jersey company that exists only to issue and redeem xStocks. It is part
   of Backed Finance AG (Swiss).
   - Kraken announced on 2025-12-02 that it will acquire Backed. We could not confirm that the deal has closed, so the
     deck says "announced".
2. **The real shares** are bought through a broker and held by a custodian.
   - Kraken's FAQ names Alpaca Securities LLC as the custodian and InCore Bank as a secondary custodian.
   - One token is minted per share held. Solana is the main chain; there are Ethereum versions too.
3. **Kraken is where retail customers buy.**
   - Trades match on Kraken's own order book, in USD.
   - A purchase changes Kraken's internal ledger only. On-chain, the tokens stay in Kraken's own wallet (an omnibus
     wallet), so **buying on Kraken moves nothing on the chain.**
   - A customer can withdraw tokens to their own Solana or Ethereum wallet.
4. **What a holder owns.** A holder has a claim on the issuer, not a share: no voting rights. Dividends raise a
   per-token multiplier.
5. **Minting and redeeming.** These happen directly with Backed, reportedly only for vetted professional firms. Retail
   customers only trade tokens that already exist.
   - The redemption detail comes from third-party sources only. The deck says "reportedly".

**Sources** (also listed in each deck's README note):
- https://support.kraken.com/articles/xstocks-faq
- https://www.kraken.com/xstocks
- https://blog.kraken.com/news/backed-acquisition
- https://www.theblock.co/news/business/2025-12-02-kraken-to-buy-backed-finance-in-tokenization-push-ahead-of-ipo-381095
- https://solana.com/news/case-study-xstocks
- https://solanacompass.com/defi/tokenization/tokenized-stocks
- https://alearesearch.substack.com/p/xstocks-equity-markets-on-crypto

## Goals

1. **A cast deck, "xStocks: who's who".** It contains every actor with a fixed id and position, and its relationships
   as labelled connections. It has no messages. It is the single source of ids and layout for every mini-deck.
2. **Three mini-flow decks**, each showing a subset of the cast:
   - **Issuance: "Minting an xStock".** Backed buys a share, Alpaca holds it, and an AAPLx is minted to a
     professional buyer's wallet on Solana.
   - **Trading: "Buying an xStock on Kraken"** (replaces deck 1). Your cash and the seller's AAPLx change hands
     inside Kraken's ledger; Kraken's on-chain wallet does not change.
   - **Custody: "Withdrawing to your wallet".** Your ledger record ghosts out, a token leaves Kraken's wallet, and a
     token lands in your wallet, with a dashed trail from the record to the token.
3. **All four decks appear in File → Examples → Finance**, in story order: cast, minting, buying, withdrawing.

## Non-goals

- The LSEG parts: listing, DvP, matching, settlement, clearing. They come next round, with a second party and an
  exchange.
- Redemption, dividends (the multiplier) and Ethereum flows. Ethereum appears in the cast only.
- Building copy/merge. This round only keeps the decks merge-ready: same id, same position, same thing.
- Real prices. Each chip stands for "one share's worth"; the decks say amounts are simplified.

## Anti-goals

- Nothing untrue, and nothing implied that is false:
  - no "Kraken issues xStocks";
  - no "buying moves the token";
  - no "a token is a share".
- No fake helper elements. Every element is something real: a party, an account, a wallet address, a record, a share,
  a token, cash.

## Approaches (for ledgers, wallets and ownership)

**A. Ledgers and wallets as orbiting bubbles; records and tokens as elements. Picked by the owner.**
- A transfer is a move between bubbles, which is what happens on a ledger or a chain.
- It needs no new step kinds.

**B. Inner cells instead of orbits.** Rejected: a wallet is not part of Solana the way a ledger is part of Kraken. Move
steps target bubbles, not cells.

**C. Flat chains, with ownership shown only by lines.** Rejected: a transfer would mean rewiring lines (a remove, then
a connect), which hides the movement.

## Design

### The cast (ids and layout are fixed here; every deck uses them)

Hubs and their satellites. A satellite's position comes from its orbit, spaced evenly around its hub.

| Bubble id | Title | Orbits | Elements (id: label) |
|---|---|---|---|
| `bb-you` | You | — | `el-you`: You; cash chips (`usd`) |
| `bb-kraken` | Kraken | — | `el-kraken`: Kraken (exchange) |
| `bb-kraken-you` | Your Kraken account | `bb-kraken` | `el-kraken-you-acct`: Your account; records (`usd`, `xstock`) |
| `bb-kraken-mm` | Seller's Kraken account | `bb-kraken` | `el-kraken-mm-acct`: Market maker; records |
| `bb-backed` | Backed (issuer) | — | `el-backed`: Backed Assets (JE) Ltd |
| `bb-alpaca` | Alpaca (custodian) | — | `el-alpaca`: Alpaca Securities |
| `bb-alpaca-backed` | Backed's custody account | `bb-alpaca` | `el-custody-acct`: Backed's account; AAPL shares (`share`) |
| `bb-solana` | Solana | — | `el-solana`: Solana |
| `bb-sol-kraken` | Kraken's wallet | `bb-solana` | `el-sol-kraken-addr`: Kraken's address; AAPLx tokens (`xstock`) |
| `bb-sol-you` | Your wallet | `bb-solana` | `el-sol-you-addr`: Your address |
| `bb-ethereum` | Ethereum | — | `el-ethereum`: Ethereum |
| `bb-mm` | Market maker | — | `el-mm`: Market maker (a professional firm); cash chips (`usd`) |
| `bb-sol-mm` | Market maker's wallet | `bb-solana` | `el-sol-mm-addr`: Market maker's address |

*(My call:)* the professional buyer is a generic **market maker** with its own hub and its own Solana wallet, not Kraken.
- Firms like this mint with Backed and sell on exchanges.
- The seller's account in the buying deck is the same market maker's account at Kraken. Its `el-…` names stay
  `mm`, so the story joins up.
- Every satellite has its own tag (e.g. `kraken-you`, `sol-kraken`), so a query can find what sits in it. A query
  counts only the element's own bubble's tags, not its hub's.

**Connections are cast too** *(my call)*. The generator owns every connection id, **and the messages it carries**, in
one place. A deck shows the subset whose two ends are both on its stage.
- So the same id always carries the same messages, which keeps merging safe.
- The test checks connections as well as actors.

**Relationships in the cast deck** (labelled connections, no messages):
- Backed → Alpaca: "holds shares at"
- Backed → Solana: "mints AAPLx on"
- Market maker → Backed: "subscribes with" (carries "pay for shares")
- Backed → Backed's account: "buys shares into" (carries "buy share")
- Backed → Market maker's address: "mints to" (carries "mint")
- Your account → Seller's account and back: "pay" / "deliver"
- Your account → Your address: "withdraw to"
- Kraken → Kraken's address: "controls"
- You → Your account: "owns"
- You → Your address: "owns"
- Kraken → Backed: "acquiring (announced 12/2025)"

**Element descriptions** (`showDescription` on) carry the facts above, one per actor. Each says "reportedly" or
"announced" where the research says so.

**Cast views:**
1. "Who's who": everything.
2. One view per party: You, Kraken, Backed, Alpaca, Solana. Each is zoomed in, with that party's description as its
   message.

### Mini-flow 1: Minting an xStock

**On stage:** the market maker with its cash, Backed, Alpaca with Backed's custody account, and Solana with the market
maker's wallet.

**The market maker's action "subscribe"** sends "pay for shares" along market maker → Backed:
1. Move the oldest `usd` chip into Backed's bubble.
2. Send "buy share" from the target.

**"buy share"** (Backed → Backed's custody account, at Alpaca):
1. Move the oldest `usd` chip at Backed into Alpaca's bubble. The cash is spent through the broker. *(My call:
   otherwise Backed would keep both the cash and the share.)*
2. Add an AAPL `share` into Backed's custody account.
3. Send "mint" from Backed.

**"mint"** (Backed → Market maker's address):
1. Add AAPLx (`xstock`) into the market maker's wallet.
2. Connect the **newest** `share` to the **newest** `xstock`, labelled "backs", dashed. *(My call: a plain dashed line.
   A connect step cannot set opacity, and that isn't worth a second tool change.)*

**Views:**
1. "The issuer": Backed.
2. "Shares are held at a custodian": Alpaca.
3. "Tokens live on Solana": Solana.
4. "Mint one": the presenter selects the buyer and presses "subscribe".

**Shown by the end:**
- The cash went to Backed, and through it to the broker.
- A share sits at Alpaca.
- A token sits in Kraken's wallet.
- A dashed "backs" line joins the share and the token. That line is the 1:1 backing.

### Mini-flow 2: Buying an xStock on Kraken (replaces deck 1)

**On stage:**
- You, with your cash.
- Kraken, with your account and the seller's account.
- Solana, with Kraken's wallet, drawn smaller and further away.

**Your actions:**
- "deposit": move the oldest cash chip into your Kraken account. (The connection You → Your account carries it.)
- "buy stock" sends "pay" along Your account → Seller's account:
  1. Move the oldest `usd` record from your account into the seller's account.
  2. Send "deliver" from the target.

**"deliver"** (Seller's account → Your account): move the oldest `xstock` record into your account.

**The point the deck makes** (in a description and in the last view's name): **"Nothing moved on Solana"**. The token
count in Kraken's wallet is the same before and after the purchase.
- Kraken's wallet starts with tokens. Its description says sellers deposited them; depositing is not a flow this
  round.

**Views:**
1. "You"
2. "Your Kraken account"
3. "A seller"
4. "Buy one"
5. "Nothing moved on-chain"

### Mini-flow 3: Withdrawing to your wallet

**On stage:**
- Kraken, with your account (holding one AAPLx record).
- Solana, with Kraken's wallet (several tokens) and your wallet.

**Your account's action "withdraw"** sends "withdraw" along Your account → Your address. Decided by the owner: the
real token moves. In order:
1. **Connect** the oldest `xstock` record in your Kraken account to the oldest `xstock` token in Kraken's wallet,
   labelled "withdrawn as", dashed.
   - If there is no record left (all ghosted), this step has nothing to do, so the message stops here. A second
     press can't withdraw twice.
2. **Move** that oldest token from Kraken's wallet into your wallet, leaving nothing.
   - It is the *real* token: it keeps its "backs" line, so the backing survives merging.
   - The "withdrawn as" line follows it.
   - Kraken's on-chain balance goes down by one.
3. **Restyle** the oldest `xstock` record in your account to a ghost: Kraken no longer owes you that one.

**Views:**
1. "Your claim at Kraken"
2. "Kraken holds the tokens"
3. "Your own wallet"
4. "Withdraw"

### Tool change: "restyle" step, and queries skip ghosts (owner's decision)

- **New step** `{ kind: 'restyle', which?: Which, ghost?: boolean, strike?: boolean }`. At least one of ghost and
  strike must be given.
  - It sets those styles on the picked elements (the target by default) with `updateElement`.
  - If nothing changes (already styled that way), the step has nothing to do. Under the stop rule, that stops the
    message.
- **Query selectors skip ghosted elements.** A ghost is "something that was here", so no step acts on it through a
  query. `source` and `target` still name exactly what they name, even if ghosted.
  - This also keeps a ghost left by "move, leave ghost" from being moved again.
- **Step editor:** a "Restyle" kind, with "What" (selector) and two checkboxes, Ghost and Strike through.
  `describeAction`: `Ghost first “x”` / `Strike target` / `Ghost + strike …`.
- **Tests:**
  - restyle sets ghost;
  - restyling an already-ghosted element is a note that stops the message;
  - a query no longer matches a ghost;
  - `source` and `target` still resolve to a ghost;
  - the schema rejects a restyle with neither flag.

### Tool change: "newest first"

Minting has to link the share it just bought to the token it just minted. Today, "how many" counts oldest first.
- Add a choice of order to query selectors: `order?: 'newest'` (absent means oldest first).
- In the step editor, the How many control gets "oldest / newest" when a count is set.
- `describeSelector`: `first “x”` becomes `newest “x”` when ordered newest first.
- Tests:
  - newest-first picks the highest `seq`;
  - an absent order keeps oldest first;
  - the schema rejects any other value.

### How the decks are made (my call)

- **One generator script**, `examples/finance/build.mjs`, run with `npm run examples`, writes all four `deck.json`
  files.
  - It defines the cast once: ids, titles, hues, positions, descriptions.
  - Each deck picks its subset and its flows.
  - Each view is "the scene so far".
- This is what keeps ids and positions identical across decks. It is merge-ready by construction.
- A test checks that every deck's actors match the cast's ids, titles and hubs.
- The generator is committed. Running it again must reproduce the committed decks byte for byte (a test checks this).

### Checks

- `test/examples.test.js` plays each mini-flow through `messageCommand` and its sends:
  - **minting:** shares at Alpaca +1, tokens in Kraken's wallet +1, one "backs" connection between the newest pair;
  - **buying:** your account gains an `xstock` record and loses a `usd` record; **Kraken's wallet is unchanged**;
  - **withdrawing:** your wallet +1 token, and it is the token that carried a "backs" line, if the deck gives it one;
    Kraken's wallet −1; your record is ghosted; there is a "withdrawn as" line from the record to the token; a second
    press throws (no record left);
  - for every deck, actor ids, titles and orbits match the cast.
- The browser smoke check opens each example from the menu and runs its main button once.

## Constraints

- Decks are plain data. There are two tool changes: `order: 'newest'` on queries, and the restyle step (with queries
  skipping ghosts).
- Limits:
  - the cast deck has 11 bubbles, well under `LIMITS.bubbles` (40);
  - elements stay under 80;
  - each message has at most 8 steps.
- Existing decks and links keep working. The deck 1 path `examples/finance/buy-xstock/deck.json` stays, with the
  corrected content.

## Left to the builder

- Hues, icons and chip sizes.
- Hub positions on the shared canvas, kept readable with every hub on screen in "Who's who".
- Exact view wording and description text, within the facts above.
- How Solana is drawn "smaller and further away" in the buying deck (camera framing is enough).
