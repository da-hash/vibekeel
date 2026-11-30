---
name: debug
description: Systematic debugging - reproduce, isolate, find the root cause with evidence, write a failing test, fix, and prove the fix and that nothing else changed. Stops the guess-and-patch loop with a three-failed-fixes rule. Use for any bug, failing test, broken build, error message, or "it worked yesterday".
argument-hint: "[the bug, error message, or failing test]"
---

# Debug

**No fix without a root cause.** Guessing creates new bugs and hides the real one. Input: `$ARGUMENTS`.

## 1. Reproduce

Get a reliable reproduction before anything else: the exact command, input, page or request that shows the
bug, and what happens vs what should happen. Can't reproduce? Gather more (logs, error tracking, browser
console, the user's exact steps, environment differences) - don't fix what you can't see.

Write down three things (they become the bug's definition of done):
- **Current**: what happens now.
- **Expected**: what should happen (from the plan, the docs, or the person - not your guess).
- **Unchanged**: what must keep working (nearby behaviour a careless fix could break).

## 2. Isolate

- **Read the error fully**: the message, the whole stack trace, the first line in *our* code.
- **What changed?** `git log --oneline -20`, `git diff <last-good>`; if it worked before, `git bisect` with the repro.
- **Compare with something that works**: a similar feature, the same code with other input, another environment.
- **Narrow the space**: add temporary logging at boundaries (input in, output out) to find where good data turns bad. Remove it after.

## 3. Hypothesis → test → evidence

One hypothesis at a time, one variable at a time: "The total is wrong because the discount is applied twice
in `applyCoupon` (cart.ts:88)". Then a check that would prove it wrong. Record each:

| # | Hypothesis | Check | Result |

Only a hypothesis that survives its check is the root cause. Keep going up the chain: "the value is null" is
a symptom; "the webhook runs before the order row is committed" is a cause.

## 4. Fix

1. **Write a test that reproduces the bug** and see it fail.
2. Fix the root cause, not the symptom (no `if (x === null) return` around a value that should never be null).
3. The test passes. **Revert the fix and confirm the test fails again**, then restore it. Otherwise the test isn't testing the bug.
4. Run the full suite: the "unchanged" list still holds.
5. Search for the same mistake elsewhere (same pattern, same misuse of the API) and fix or list them.

## When CI fails but it works locally

1. Read the failing job's log from the first error, not the last line. Note the exact command, runner OS, and
   versions of the runtime and package manager.
2. Classify it: **real failure** (reproduces locally with the same command), **environment** (versions, missing
   env variable or secret, OS paths and line endings, timezone or locale, case-sensitive file names),
   **flaky** (passes on rerun: find the cause, don't add retries), or **infrastructure** (registry outage, cache,
   timeout).
3. Reproduce with CI's exact steps: a clean install from the lockfile (`npm ci`), the same Node/Python version,
   `CI=true`, and the same command. Docker or a fresh clone beats "it works on my machine".
4. Fix the cause, and make the difference visible next time (pin the version, add the missing env variable to
   `.env.example` and the CI settings, normalize paths). Never skip, delete or weaken the failing test to go green.

## The three-fixes rule

If three fixes have failed, **stop patching**. The model of the problem is wrong. Step back: re-read the
code path end to end, question the design or the assumption everyone made, and tell the person what you've
ruled out. Three failed fixes on one bug usually means an architecture or understanding problem, not a
fourth missing `if`.

## Report

Root cause (with file:line and the evidence), the fix, the regression test (and that it failed before the
fix), what else you checked, and anything left uncertain. Update `.vibekeel/state.md` if a feature's status changed.
