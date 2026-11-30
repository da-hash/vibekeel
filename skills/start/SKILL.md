---
name: start
description: Start here. Takes any project - a new idea or a half-built (vibe-coded) app - works out where it really stands, sizes how much rigour it needs from a few plain questions, and gives the path from here to production with the next step. Keeps a short state file so any session can pick up where the last one stopped. Use when starting a project, taking over an existing app, asking "what should I do next", or "is this ready".
argument-hint: "[optional: the idea in a sentence, or 'status']"
---

# Start

vibekeel takes a project from idea to production in phases, each ending in a **gate** with evidence. This skill
finds where the project is and what comes next. Input: `$ARGUMENTS`.

```
idea → new (plan, stack, scaffold, foundation) → design → build ⇄ test/debug/qa-review → harden (security, pentest, legal, perf) → deploy → launch → operate
        /vibekeel:plan  /vibekeel:design  /vibekeel:build  /vibekeel:test /vibekeel:debug /vibekeel:qa-review   /vibekeel:security-audit /vibekeel:pentest
                                                                                         /vibekeel:legal-check /vibekeel:perf-check
                                                                     /vibekeel:deploy  /vibekeel:launch-check  /vibekeel:operate
```

## 1. Read before asking

If `.vibekeel/state.md` exists, read it, run `node "<vibekeel>/scripts/gate.js" status` (`<vibekeel>` = two folders up
from this skill's folder) and continue from it. If `$ARGUMENTS` is `status`, report that and stop.

Otherwise work out from the files, without asking:

- **Is there code?** New idea (empty repo or just a README) → hand over to `/vibekeel:new`, which plans, picks a
  stack, scaffolds and lays the foundation from scratch. Existing app → continue below.
- **For an existing app, reverse-engineer the real state** (this is where most help is needed - vibe-coded
  apps are usually further along *and* shakier than their owner thinks). In Claude Code, for anything beyond a
  few dozen files, delegate this to the **`vibekeel-assessor`** agent and work from its report:
  - Stack, framework, database, auth provider, payments, hosting (config files, `package.json`, env names in `.env.example`, never `.env`).
  - What works: run the install, build and tests. Record the commands and results; a build that fails is the first finding.
  - Features: routes/pages and API endpoints, grouped by user-visible feature. Mark each **working / partial / broken / unknown** with evidence.
  - Data model: tables/collections and who can read/write them (RLS, rules, middleware).
  - Tests: what exists and whether it runs. Git history: how active, any half-finished branches.
  - Deploy: is it live? Where? Is there CI?
- **Existing guidance**: CLAUDE.md, README, specs, TODOs. If there's no CLAUDE.md or `.claude/vibekeel.json`, suggest `/vibekeel:setup` at the end.

## 2. Size the rigour (ask once, in plain words)

Ask only what the files couldn't tell you, all in one message:

1. Who will use it? (just me / friends or a team / the public)
2. Does it take money? (no / payments or subscriptions)
3. Does it store personal data - and could children, health or financial data be involved?
4. If it's down for an hour, what happens? (nothing / annoying / lost money or trust)
5. Is there a deadline or a budget limit?

Map the answers to a **readiness level**. It decides which gates are required, so nobody gold-plates a
weekend project or under-protects a payments app:

| Level | When | Required before launch |
|---|---|---|
| **1 - Prototype** | just you or friends, no money, no sensitive data | builds, core flow tested, guardrails on, secrets clean |
| **2 - Launch** | public users, or payments, or personal data | Level 1 + qa-review, security-audit, legal-check, pentest on staging, deploy readiness (rollback, backups, monitoring) |
| **3 - Critical** | money at volume, children/health/financial data, downtime costs real money | Level 2 + perf budgets and load test, restore drill, incident runbook, independent human review of security |

Say which level you chose and why in one line; the person can override it.

## 3. Write `.vibekeel/state.md`

Short (under 60 lines), facts not prose, so any session can resume from it:

```markdown
# <app name> - vibekeel state
Updated: <date> · Level: <1|2|3> (<why>) · Phase: <phase>

## What it is
<one sentence> · Users: <...> · Money: <...> · Data: <...>

## Stack
<framework, db, auth, payments, hosting, CI>

## Features
| Feature | Status | Evidence |
| Sign up / log in | working | e2e test passes / tried manually |
| Checkout | partial | creates session, webhook not verified |

## Known problems
- <build fails: ...> · <no tests for ...> · <secrets in ...>

## Decisions
- <date>: <decision> (why)

## Next
1. <the one next step> → /vibekeel:<skill>
```

Commit it only if the person wants it in git (useful for a team). Never commit `.vibekeel/gates/`: evidence is tied
to a commit, so committing it makes it stale. Add `.vibekeel/gates/` to `.gitignore`; in CI, upload it as an artifact.

## 4. Recommend the next step - one, not ten

Pick the phase by what's missing first: no clear scope → `/vibekeel:plan`; scope but no structure for something
non-trivial → `/vibekeel:design`; broken build or failing tests → `/vibekeel:debug`; working features without tests
→ `/vibekeel:test`; feature-complete → harden; hardened → `/vibekeel:deploy`. Explain the choice in one or two
sentences, plus the 2-3 steps after it.

## Rules

- **Small work skips ceremony.** A one-line fix or a small feature goes straight to build → test. Plans and
  designs are for work that's big or risky enough to get wrong.
- **Know when to stop.** "Done" for this stage = the P1 stories from the plan work, the level's gates pass.
  Everything else is a later version. Say so when the person keeps adding scope.
- Never mark something "working" without evidence you saw (test output, a run, a screenshot).
