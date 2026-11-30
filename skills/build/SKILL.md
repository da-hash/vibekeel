---
name: build
description: Build a feature in small, verified slices - a task list sized to one test cycle each, test first where it pays, one branch, a fresh review of each slice's full diff, a capped fix loop, and proof before any "done". Keeps a progress ledger so work survives restarts. Use when implementing a planned story or feature, or continuing an unfinished one.
argument-hint: "[story or feature; default: next unbuilt P1 story in docs/plan.md]"
---

# Build

Goal: working software in small steps, each one proven. Input: `$ARGUMENTS`, or the next unbuilt story from
`docs/plan.md` (respect `docs/design.md` and CLAUDE.md).

## 1. Slice the work

Write the task list to `.vibekeel/progress.md` (create or append):

```markdown
## <story> - branch feature/<name> - base <commit sha>
- [ ] 1. <vertical slice: thin but end-to-end, e.g. "create invoice: form → API → db, happy path">
      files: <paths> · done when: `<command>` shows <expected result>
- [ ] 2. <next slice: e.g. "validation and error states">
- [ ] 3. <...>
Review focus: <the 2-4 real-world inputs most likely to break this, each tied to a test>
```

Rules:
- Each task fits one test cycle (minutes, not hours) and leaves the app working.
- Vertical slices (thin end-to-end) beat horizontal layers (all db, then all API, then all UI).
- If the task list is longer than the code it describes, you're writing the code in prose. Shorten it.
- Record the **base commit** before starting: reviews diff `base..HEAD`, never `HEAD~1` (which silently drops earlier commits).

## 2. For each task

1. **Test first when the behaviour is clear** (logic, APIs, bug fixes): write the test from the acceptance
   criterion, run it, **see it fail for the right reason**, then write the code. In Claude Code, hand the criteria
   to the **`vibekeel-test-author`** agent so the tests don't bend to the code you're about to write. For UI layout and spikes, test
   after, but before calling it done.
2. **Write the minimum code** that passes. Follow existing patterns in the codebase; copy the nearest similar
   feature's structure. UI work follows `/vibekeel:ui-design` (tokens, shared components, every state).
3. **Run the checks**: the test, the related suite, type check, lint. Paste the actual result.
4. **Commit** with a message saying what and why. Tick the task in `.vibekeel/progress.md`.

## 3. Review each slice with fresh eyes

After every 1-3 tasks, review the full diff since base (`git diff <base>..HEAD`), ideally in a fresh subagent
that sees only the diff, the story and the acceptance criteria (in Claude Code: the **`vibekeel-reviewer`** agent, job A). Two verdicts:
- **Spec**: does it do what the criteria say, including the IF...THEN failure paths? Anything missing or extra?
- **Quality**: bugs, security (auth on every new endpoint, input validation, no secrets), consistency with the codebase, tests that would actually fail if the code broke.

Fix what's found. **Cap the loop**: after 3 rounds on the same problem, stop and rethink the approach (or
go to `/vibekeel:debug`) rather than patching again.

## Refactoring without changing behaviour

When the task is a refactor (rename, extract, move, simplify), the goal is **zero behaviour change**:

1. Run `/vibekeel:impact` on what you're moving, so every caller and contract is known.
2. Make sure the current behaviour is pinned by tests first. If it isn't, add characterization tests that record
   what the code does today (even if it looks wrong), and see them pass before refactoring.
3. Refactor in small steps, running the tests after each. Keep refactors and behaviour changes in **separate
   commits**, so a reviewer can verify each.
4. Public contracts (routes, response shapes, exported names, database columns) stay identical, or get a
   compatibility shim and a deprecation note.
5. Done = the same tests pass before and after, with no test changed except imports and names.

## 4. Done means proven

Before saying a story is done:
- Every acceptance criterion has a passing test or a recorded check against the running app (what you did, what
  you saw). In Claude Code, the **`vibekeel-journey-verifier`** agent does this independently on localhost or
  staging, success and failure paths, with screenshots or traces. Source review alone is not "done".
- Fresh run of the full test suite and build - the output from now, not from earlier in the session.
- UI changed? `/vibekeel:ui-check`.
- No leftover debug logs, commented-out code, TODOs without an issue, or skipped tests.

Then update `.vibekeel/progress.md` and `.vibekeel/state.md` (feature status → working, with the evidence), and
suggest `/vibekeel:qa-review` for anything risky before merging.

## Rules

- One story per branch; never commit to main (vibekeel's guard enforces this).
- Don't widen scope mid-build. New ideas go to the plan's P2/P3 or non-goals.
- Never weaken or delete a test to make it pass. If a test is wrong, say why and fix it in its own commit.
- Stuck for more than ~3 attempts? `/vibekeel:debug`.
