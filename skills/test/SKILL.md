---
name: test
description: Write and strengthen tests that actually catch bugs - a risk-based test strategy, tests derived from acceptance criteria, proof each test can fail ("name the break", mutation checks), property-based tests where they fit, end-to-end tests for critical journeys, and flaky-test diagnosis. Use to add tests to an untested app, test a feature, check whether existing tests are worth anything, or fix flaky tests.
argument-hint: "[feature, file, or 'audit' to assess existing tests, or 'flaky <test>']"
---

# Test

A test is only worth having if it fails when the code is wrong. Coverage percentages measure what ran, not
what was checked, so this skill measures tests by the bugs they'd catch. Input: `$ARGUMENTS`.

## 1. Strategy: test where the risk is

Find the critical paths first (from `docs/plan.md`, `.vibekeel/state.md` or the code): sign-up/login, anything
with money, permissions (who can see/change what), data that's hard to fix if corrupted, and the one journey
the product exists for. Choose the cheapest test that would catch a break there:

- **Unit**: pure logic (prices, dates, parsing, permissions rules). Fast, many.
- **Integration**: API route + database + auth together. The best value for most web apps: it catches the
  "works in isolation, broken when wired" bugs. Use a real test database, not mocks of your own code.
- **End-to-end** (Playwright): 3-10 critical journeys only, through the real UI.
- Mock only what you don't own and can't run (payment provider, email), and prefer the provider's test mode.

Use the project's existing test tools. If there are none, pick the ecosystem default (Vitest/Jest + Playwright
for JS, pytest for Python) and add one script to run them.

## 2. Write tests from behaviour

Each acceptance criterion (WHEN/IF/WHILE...SHALL) becomes at least one test. Name tests after behaviour
("rejects a coupon that expired yesterday"), not methods. For each one, cover the cases that break code:
zero / one / many, empty and missing, boundaries (limits, exactly at the limit, one over), wrong types,
unauthorized user, another user's object, repeated action (double submit, retry), slow or failed dependency,
time (time zones, month ends, DST), and order (concurrent updates) where relevant.

## 3. Prove every test can fail

For each new or changed test:
- **Name the break**: which plausible change to production code makes this test fail? If none would, or only a
  deliberate redesign would, it's not testing behaviour - rewrite it.
- **Mutation check** (manual if no tool): for each behaviour, would a test fail if you changed a constant, swapped
  a branch, removed a side effect, returned empty/default, or dropped a check for empty/unauthorized input? A
  surviving mutation is an unprotected behaviour. If the project has StrykerJS / mutmut / PIT, run it on the
  changed files only (`--incremental`, `--since`) and review survivors, most important code first.
- **Regression tests**: see it fail without the fix, pass with it.

**Tests that assert nothing - rewrite these on sight:**
- The expected value is computed by the code under test (or its helpers); use literal expected values.
- It asserts on a mock you configured ("the mock returned what I told it to").
- It only checks "no error thrown" or `toBeTruthy()` where a specific value is knowable.
- Snapshot updated in the same change as the logic, without anyone reading the diff.
- It reads source text instead of running behaviour.

## 4. Property-based tests where they shine

For parsers, serializers (encode/decode), formatters, normalizers, sorting/comparison, money maths and
rewrites of existing code, suggest a property test (fast-check, Hypothesis): roundtrip (`decode(encode(x)) == x`),
idempotence (`f(f(x)) == f(x)`), invariants (total never negative), or old-vs-new implementation agreement.
Only add the library if the person agrees.

## 5. Audit mode (`audit`)

Assess an existing suite: does it run, how long, what's skipped or `.only`, which critical paths have no
test, which tests assert nothing (list above), which are slow or flaky. Also flag **weakened tests** in recent
history (`git log -p` on test files): deleted assertions, `toEqual` → `toBeTruthy`, new `.skip`, loosened
timeouts. Output a short table: critical path · tested? · test quality · gap · fix.

## 6. Flaky tests (`flaky <test>`)

Never just retry or skip. Run the test 20+ times alone and in random order (`--repeat-each`, `pytest -p
randomly`, `--runInBand` vs parallel) to classify the cause: **order dependence / shared state, time and
clocks, randomness without a seed, concurrency and races, network or external services, leaked resources,
fixed sleeps instead of waiting for a condition**. Fix the cause (isolate state, fake the clock, seed randomness,
wait on conditions). If quarantine is unavoidable, add an issue link and a removal date.

## Done

Tests run in one command, pass on a fresh run, each new test has a named break, and critical paths are
covered. Report: what's tested now, what's still not (and why), and the commands. Add the test command to the
`launch` gate checks (see `/vibekeel:launch-check`).
