---
name: new
description: Start a brand-new app from scratch with production habits from day one - turn an idea into a short plan, size the rigour, pick a boring proven stack for the app type, scaffold it with the official generator, lay the foundation (git, .gitignore, .env.example, formatter, linter, a real test, CI with a secret scan, AGENTS.md/CLAUDE.md, vibekeel guardrails), then build and deploy a walking skeleton to staging before any feature work. Use when there is no code yet - "build me an app that...", "new project", "start from scratch".
argument-hint: "[the idea in a sentence]"
---

# New app from scratch

Most vibe-coded apps get stuck at the same places: no tests, secrets in code, no way to deploy safely, and a
stack nobody chose on purpose. This skill avoids all of that in the first hour, before any feature exists.
Input: `$ARGUMENTS` (the idea). Existing code? Stop and use `/vibekeel:start` instead.

## 0. Check the folder

Empty folder, or only a README / notes? Continue. Anything that looks like an app (package manifest, `src/`,
framework config)? Use `/vibekeel:start`: it works out what the existing code really does first.

## 1. Understand the idea and size the rigour (one message)

Ask only what the idea doesn't already answer:

1. What is it, and who is it for? (one sentence each)
2. What kind of app? web app with accounts · content / marketing site · API only · mobile app · internal tool · adds AI
3. Who will use it? (just me / friends or a team / the public) · Does it take money? · Personal, children's,
   health or financial data? · What happens if it's down for an hour?
4. Any stack you already know or must use (language, host, company standard)? Any deadline or budget?

Map to a readiness level exactly as `/vibekeel:start` does (Level 1 prototype, 2 launch, 3 critical) and say
which and why in one line.

## 2. Plan the smallest real version

Write `docs/plan.md` following `/vibekeel:plan`: problem, P1 stories (the smallest version worth shipping),
acceptance criteria as `WHEN … THE SYSTEM SHALL …`, non-goals, open questions. Keep P1 to 3-6 stories. If the
idea is fuzzy, run `/vibekeel:plan` in full first. For Level 2-3, also sketch the data model and who can read or
write each table (`/vibekeel:design`, short form).

## 3. Choose the stack: boring and proven

Pick from [references/stacks.md](references/stacks.md) by app type. Rules, in order:

1. **What the person already knows wins** over anything on the list.
2. One language end to end where possible. Managed database, auth and hosting over self-run.
3. Auth from a provider or the framework's built-in. **Never hand-roll password storage or sessions.**
4. Nothing on the "you don't need it yet" list (microservices, Kubernetes, queues, GraphQL, a separate
   frontend and backend repo) unless step 1 gave a concrete reason.

State the choice in 4-6 lines (framework, database, auth, hosting, tests) with one reason each, and confirm
with the person before generating anything.

## 4. Scaffold with the official generator

Use the generator listed in `references/stacks.md`; never hand-write a framework skeleton. Run `--help` first
because flags change between versions, then run it non-interactively. Pin the major versions it chose.

## 5. Lay the foundation (before any feature)

Work through [references/foundation.md](references/foundation.md). In short:

- `git init` on `main`, then create a working branch; first commit is the untouched generator output.
- `.gitignore` with `.env`, `.env.*`, `!.env.example`, `.vibekeel/gates/`, build output; `.env.example`
  listing every variable with an empty value.
- Formatter + linter + type check wired as scripts (`lint`, `typecheck`, `test`, `build`).
- One **real** test that exercises the app (not `expect(true)`), and an end-to-end smoke test for web apps
  (in Claude Code the **`vibekeel-test-author`** agent can write them from the P1 acceptance criteria).
- CI from [templates/](templates/): runs install, lint, type check, tests, build and a secret scan on every
  push and pull request.
- `AGENTS.md` (shared rules for every coding agent) and `CLAUDE.md` containing `@AGENTS.md`: run
  `/vibekeel:setup`, which also writes `.vibekeel/config.json` (or `.claude/vibekeel.json`) for the guardrails.
- A `/health` endpoint (web/API) and error tracking wired but optional until deploy.

Record it: `node "<vibekeel>/scripts/gate.js" run foundation --check "lint::npm run lint" --check
"types::npm run typecheck" --check "tests::npm test" --check "build::npm run build" --check "secrets::node
<vibekeel>/skills/security-audit/scripts/scan-secrets.js ."` (adapt the commands to the stack; commit first: gates only
count on a clean tree).

## 6. Walking skeleton, deployed

Build the thinnest end-to-end slice that touches every layer: for a web app with accounts, **sign up → sign in
→ one page that reads and writes one row you own**, with the access rule enforced on the server or in the
database (row-level security). Then deploy it to a **staging** environment with `/vibekeel:deploy` (secrets in
the host's settings, never in the repo). Seeing it live on day one surfaces hosting, env and auth problems
while the app is tiny.

## 7. Hand over to the build loop

Write `.vibekeel/state.md` (as in `/vibekeel:start`: level, stack, features table with the skeleton marked
working with evidence, next step). Next is `/vibekeel:build` for the first P1 story, then the normal path:
build ⇄ test → harden → `/vibekeel:launch-check` → deploy → operate.

## Rules

- **No feature work before the foundation gate passes and the skeleton is on staging.**
- Secrets only in environment variables; the guardrails block hardcoding them and reading `.env`.
- Every P1 story's acceptance criteria become tests in `/vibekeel:build`.
- Keep the person in the loop at three points only: the sizing answers, the stack choice, and the staging URL.
