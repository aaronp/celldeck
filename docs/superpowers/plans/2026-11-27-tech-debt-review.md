# Tech-debt review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce a ranked tech-debt review of `lib/core.js`, `lib/store.js` and the `index.html` script for the owner to approve. This plan makes no code changes.

**Architecture:** This is a read-only review, written up as one markdown report. Plan 2 (fixes → split → types → Move + ghost) is written against the approved report.

**Tech Stack:** Plain ES modules, TypeBox 0.32 schemas, node:test.

**Spec:** `docs/superpowers/specs/2026-11-27-cleanup-and-move-design.md` (sections "Cleanup: shape of the work" step 1, "Order and gates").

## Global Constraints

- No build step and no TS conversion. The repo is served as-is (`cp -R index.html lib examples _site/`).
- No changes to behaviour without approval. Each item is labelled *refactor-only* or *behaviour-changing*.
- No new runtime dependencies. No format version bump.
- New files go under `lib/`.

## Review Focus

- Saved decks (localStorage and `deck.json` in examples): any proposed schema change has to keep existing decks valid. Flag the items that touch `DeckSchema`/`SceneSchema`.
- Share links (`encodeDeckLink`): a proposed change to the data shape must not break links already shared. Flag it.
- Proposed split boundaries must not need circular imports. Note any shared mutable state that crosses a boundary.

---

### Task 1: Write the ranked review report

**Files:**
- Create: `docs/superpowers/specs/2026-11-27-tech-debt-review.md`

**Interfaces:**
- Produces: a numbered list that plan 2 references by item number (`R1`, `R2`, …).

- [ ] **Step 1: Read `lib/core.js`, `lib/store.js`, `test/*.js` in full and the `index.html` `<script type="module">` (line 608 onwards) in full.**

- [ ] **Step 2: Write the report.** Sections:
  1. **Summary:** 3–5 lines on overall health.
  2. **Items `R1…Rn`, most valuable first.** Each item gives: location (`file:line`), what's wrong, the proposed fix, the label (*refactor-only* / *behaviour-changing*), effort (S/M/L), and whether it touches the saved format.
     Cover: the data model (optional vs required fields, naming, duplicated literal unions such as `head`/`dash` in Link and the connect action, `IconLiteral` defined but re-inlined in `ElementSchema`), function APIs (the `{ cmd, hints, sends }` shapes, the `applyCommand` command union with no documented type, error conventions `UserError` vs `bug:`), core/UI duplication, dead or unused exports (check every name in the `index.html` import list is used), and stale or misplaced comments (e.g. the orphaned doc comment at `core.js:1241`).
  3. **Proposed split:** a table of module → `index.html` line range → what it imports, plus the one-direction import rule and where `app`/`dispatch` live.
  4. **Typecheck scope:** the `tsconfig` sketch (`checkJs`, `noEmit`, `include: ["lib/*.js"]`) and the errors to expect.

- [ ] **Step 3: Verify:** every `file:line` in the report points at the code it names (spot-check by grep), and `npm test` still passes, which shows no code changed.

Run: `npm test && git status -s`
Expected: tests pass, and only the report file is new.

- [ ] **Step 4: Commit and stop for owner approval.**

```bash
git add docs/superpowers/specs/2026-11-27-tech-debt-review.md
git commit -m "Tech-debt review for approval"
```
