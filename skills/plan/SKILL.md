---
name: plan
description: Turn an idea or feature request into a short, testable plan - the problem, who it's for, prioritised user stories (P1 = smallest version worth shipping), acceptance criteria that become tests, explicit non-goals, open questions, and a go / clarify / don't-build call. Use when starting a product or a non-trivial feature, or when scope is fuzzy.
argument-hint: "[the idea or feature, in a sentence or a paragraph]"
---

# Plan

Goal: agree on **what** to build and **how we'll know it works** before any code, at the smallest size that
is worth shipping. Input: `$ARGUMENTS`.

## 1. Size check first

Read the code and `.vibekeel/state.md` before asking anything. If the request is small (a fix, a tweak, one
screen), say so and skip to `/vibekeel:build` with 2-3 acceptance criteria inline. A plan for small work is
ceremony.

## 2. Understand, one question at a time

Ask only what you can't infer, **one question per message**, each with a recommended answer the person can
just accept. Cover: the problem and who has it, what they do today, what success looks like (measurable),
constraints (deadline, budget, platform), and what this is **not**. State your assumptions out loud: a default
the person never heard is one they can't correct.

If the idea has a fatal problem (illegal, already free elsewhere, needs data they can't get), say so now.
**"Don't build" is a valid outcome.**

## 3. Write the plan

Save to `docs/plan.md` (or `docs/plans/<feature>.md` for a feature). Keep it to one or two screens:

```markdown
# <name>
## Problem
<who has it, how they cope today, why that's bad - 3 lines>
## Success
- <measurable, tech-free: "a new user creates their first invoice in under 2 minutes">
## Users
<the 1-3 kinds of user and what each needs>

## Stories
### P1 - <the smallest version worth shipping>
As a <user>, I want <thing> so that <outcome>.
- WHEN <event> THE SYSTEM SHALL <behaviour>
- IF <bad input / failure> THEN THE SYSTEM SHALL <safe behaviour>
- WHILE <state> THE SYSTEM SHALL <behaviour>
### P2 - <next most valuable, ships on its own>
### P3 - ...

## Non-goals (not in this version)
- <explicit list - this is where scope creep goes to die>
## Open questions
- [NEEDS CLARIFICATION] <question> - <who decides>
## Risks
- <what could make this fail: technical, legal (/vibekeel:legal-check), data, cost>

## Decision: Go | Clarify first | Don't build - <one line why>
```

Rules for stories and criteria:
- **Each story stands alone**: if only P1 ships, users get something useful. P1 is your natural stopping point.
- **Every criterion is testable** and uses WHEN/IF/WHILE...SHALL. Always include at least one IF...THEN for
  the failure path: non-experts forget errors, and that's where bugs live.
- Mark unknowns `[NEEDS CLARIFICATION]` instead of guessing. Don't start building a story that has one.
- No tech in stories or success criteria (no "use Postgres"); that's for `/vibekeel:design`.

## 4. Cold read

Before showing it, re-read the plan as a stranger who has only this file: could they build P1 and write its
tests? Fix anything vague. Then show it and wait for approval. **Nothing gets built until the person says go.**

## 5. Next

Update `.vibekeel/state.md` (phase: plan done, decision). Next step: `/vibekeel:design` if P1 needs new data
models, integrations, payments or auth; otherwise `/vibekeel:build`.
