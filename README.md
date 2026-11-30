<p align="center">
  <img src="assets/banner.svg" alt="vibekeel: take your vibe-coded app to production without capsizing" width="100%">
</p>

<p align="center">
  From a blank folder or a half-built app to production: plan, build, test, secure, ship, operate.<br>
  Skills tell the agent what to do; <b>hooks block the dangerous commands before they run</b>; <b>evidence gates</b> record what actually passed.<br>
  Works with <b>Claude Code</b>, <b>Codex</b>, <b>Cursor</b>, <b>GitHub Copilot</b>, <b>Gemini CLI</b> and any Agent Skills tool.<br>
  <b>Small on purpose:</b> no pile of hundreds of skills. Only what it takes to ship a production-ready app, and nothing that doesn't.
</p>

<p align="center">
  <a href="https://github.com/da-hash/vibekeel/actions/workflows/test.yml"><img src="https://github.com/da-hash/vibekeel/actions/workflows/test.yml/badge.svg" alt="tests"></a>
  <a href="https://github.com/da-hash/vibekeel/stargazers"><img src="https://img.shields.io/github/stars/da-hash/vibekeel?style=flat" alt="stars"></a>
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license">
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="zero dependencies">
  <img src="https://img.shields.io/badge/skills-24-8A2BE2" alt="24 skills">
  <img src="https://img.shields.io/badge/guards-7-orange" alt="7 guards">
  <img src="https://img.shields.io/badge/agents-6-0EA5E9" alt="6 agents">
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> ·
  <a href="#see-it-in-action"><b>See it in action</b></a> ·
  <a href="#try-these-prompts"><b>Try these prompts</b></a> ·
  <a href="examples/WALKTHROUGH.md"><b>Full walkthrough</b></a>
</p>

---

**Two ways in:**

- **Starting from scratch?** `/vibekeel:new` turns an idea into a short plan, picks a boring proven stack, runs the
  official generator, sets up tests, CI with a secret scan and the guardrails, and deploys a walking skeleton to
  staging **before** any feature work.
- **Already have a vibe-coded app?** `/vibekeel:start` works out what really works (with evidence), sizes the rigour
  you need, and gives you the path to production.

Both continue on the same path: build ⇄ test → security, legal, UI, SEO, performance → launch check → deploy → operate.

### Small on purpose

More skills and more agents don't make a better app. Every skill an agent loads takes up room in its context,
and with hundreds of overlapping ones it has to guess which to follow. vibekeel ships the opposite: **one skill
per real job in getting an app to production and keeping it healthy, six agents, seven guards**, and nothing that exists only to make a
list longer.

| | What you get | Why only this many |
|---|---|---|
| **24 skills** | One per real job: new or existing app, plan, design, impact, build, debug, test, review, security, pentest, legal, UI, SEO, performance, deploy, launch, release, operate, upgrade, migrate | Each one covers a step where AI-built apps actually fail in production. No duplicates, no "one skill per framework" |
| **6 agents** | Assessor, change analyst, reviewer, security auditor, test author, journey verifier | Only where a fresh, separate context changes the result. Everything else stays in the main session |
| **7 guards** | Secrets, hardcoded keys, protected branches, destructive commands, live systems, pentest scope, deploys | The mistakes you can't undo. Each is measured by `npm run eval` |
| **0 dependencies** | Plain Node scripts, one short process per tool call | Nothing to install, audit or break |

Anything new has to clear one bar: it prevents a real mistake or saves real time, it isn't already built into
the agent, and it stays small ([CONTRIBUTING.md](CONTRIBUTING.md)).

## See it in action

**From an idea to a running app on staging, with tests, CI and guardrails from the first commit:**

<p align="center"><img src="assets/demo-new.svg" alt="vibekeel new: an idea becomes a plan, a stack, a scaffolded app with tests and CI, a passing foundation gate and a walking skeleton on staging" width="860"></p>

**The guards and the launch gate stop what shouldn't happen:**

<p align="center"><img src="assets/demo-guards.svg" alt="vibekeel guards deny reading .env and hardcoding a Stripe key, pause an unproven production deploy, and launch-check returns NO GO with the exact fix" width="860"></p>

**Every day: check a branch before you push, and see why a guard would stop a command:**

<p align="center"><img src="assets/demo-check.svg" alt="vibekeel check --base main runs lint and tests, finds one new hardcoded Stripe key in a file this branch added while 8 existing findings stay quiet, and fails; vibekeel explain shows protect-branch would deny a force-push to main" width="860"></p>

<sub>The first two sessions are illustrative: the guard messages are real, but your plan, stack and checks will differ.
The `check` and `explain` output is from a real run (shortened to fit); `npx vibekeel` stands for
`npx github:da-hash/vibekeel`. GIF versions for sharing: [new](assets/demo-new.gif) · [guards](assets/demo-guards.gif) ·
[check](assets/demo-check.gif). The [walkthrough](examples/WALKTHROUGH.md) shows real output from start to finish.</sub>

## How it works

```mermaid
flowchart LR
    A["<b>Skills</b><br/>24 step-by-step playbooks"] -->|the agent follows them| B["<b>Your agent</b><br/>Claude Code · Codex · Cursor<br/>Copilot · Gemini"]
    B -->|every shell, file and MCP call| C{"<b>Guards</b><br/>7 hooks"}
    C -->|safe| D["runs"]
    C -->|dangerous| E["denied or asks you,<br/>with the reason"]
    B -->|runs the checks| F["<b>Evidence gates</b><br/>results tied to the commit<br/>+ a go / no-go decision"]
    F -->|checks pass AND go| G["production deploy allowed"]
```

1. **Skills guide.** Each phase is a short playbook the agent follows: what to check, in what order, and what
   "done" means. Six focused [agents](#agents) take the jobs that need a fresh pair of eyes.
2. **Guards enforce.** Before every shell, file and MCP call, a hook checks the command. Leaked secrets,
   destructive deletes, force-pushes, scans of someone else's server and unproven deploys are stopped before
   they run.
3. **Gates prove.** "Tests pass" is recorded against the exact commit. Production deploys need passing checks
   **and** a go decision for that same code.

## Try these prompts

Copy any of these into your agent after installing (Claude Code syntax; see [command names](#the-path) for other agents):

| You want to… | Type |
|---|---|
| Start a new app | `/vibekeel:new a booking app for my barber shop where customers pay a deposit` |
| Take over a half-built app | `/vibekeel:start` (then answer its five plain questions) |
| Know what to do next | `/vibekeel:start status` |
| Plan a feature properly | `/vibekeel:plan let customers cancel and get a refund up to 24h before` |
| Know what a change could break first | `/vibekeel:impact rename Order.total to Order.amount` |
| Build it in tested slices | `/vibekeel:build the refund story from docs/plan.md` |
| Find out why something's broken | `/vibekeel:debug checkout succeeds but the order never shows up` |
| Review a branch before merging | `/vibekeel:qa-review feature/refunds` |
| Check security before launch | `/vibekeel:security-audit` |
| Safely test your own app the way an attacker would | `/vibekeel:pentest http://localhost:3000` |
| Avoid the legal traps | `/vibekeel:legal-check` |
| Fix a messy UI at the root | `/vibekeel:ui-design retrofit` then `/vibekeel:ui-check http://localhost:3000` |
| Get found on Google and in AI answers | `/vibekeel:seo audit` |
| Decide if it's ready to ship | `/vibekeel:launch-check` |
| Deploy safely | `/vibekeel:deploy` |
| Upgrade a framework without surprises | `/vibekeel:upgrade next 14 to 15` |
| Change the database without losing data | `/vibekeel:migrate split users.name into first_name and last_name` |

You can also describe what you want in plain words ("is this ready to launch?", "add payments"), and the matching
skill loads.

## Everyday use

**Understand what your change could break, make it safely, and prove it works.** Three commands cover a normal day,
with no skills to learn first:

```bash
npx github:da-hash/vibekeel check                    # your project's checks + vibekeel's scanners, one report
npx github:da-hash/vibekeel check --base origin/main # also show which findings this change introduced
npx github:da-hash/vibekeel explain -- "curl --request POST https://api.example.test/orders"   # why a guard would stop it
```

**`vibekeel check`** finds the commands your project already has (lint, type check, tests, build, audit, for Node,
Python, PHP, Go and Rust, and per package in a monorepo). It shows the plan, runs it, and adds the scanners for
your profile. You get one report:

```
vibekeel check · profile public · base origin/main
  ✓ lint                   2.1s
  ✓ test                   8.4s
Findings: 1 new (1 in files this change touched) · 12 existing · 2 resolved · 1 accepted
  ✗ NEW      high   confirmed  secrets.stripe-live-key  src/pay.ts:4  [this change]
      Stripe live key · sk_l****Y6
Result: FAIL: 1 finding(s) over the "public" profile's limit
```

- **Every finding** has a stable rule ID, severity, confidence (**confirmed** rule match, **heuristic** signal,
  or **unverified** concern), evidence with secrets redacted, a fix, and a fingerprint that survives code moving.
- **Existing repos aren't flooded:** `check --update-baseline` records today's findings as *existing*; your
  profile sets separate limits for new and existing findings. Findings become *resolved* only when their scanner
  actually ran over their scope. Unchecked findings stay in the baseline. Risk acceptances in
  `.vibekeel/accepted.json` require a reason, owner and valid `YYYY-MM-DD` review date; expired ones count again.
- **Profiles** (`prototype`, `public`, `sensitive`) set what runs and what fails. `vibekeel profile show public`
  prints exactly what each enables. Override any setting in `.vibekeel/config.json`, including per package.
- **Formats:** `--format text | json | markdown`, `--sarif file` for GitHub code scanning, `--gate launch` to
  record commands, scanner errors and finding thresholds as evidence. With a gate, write output outside the
  project, into `.vibekeel/reports/`, or into a git-ignored path, so generated reports cannot stale the gate.

```bash
vibekeel check --gate launch --format json --output .vibekeel/reports/check.json
```

Options and configuration are validated before project commands run. Gate names use letters, numbers,
underscores and hyphens (up to 80 characters). Standard profiles include `critical` findings in their failure
thresholds. `--base` includes committed, staged, unstaged and untracked changes.

Monorepos scan root files as well as packages and apply each finding's owning package policy. Workspace patterns
support `*`, `**`, `?` and `!` exclusions; unsupported patterns are rejected. Explicit `check.packages` paths work
for non-Node packages too. Any package setting can be overridden independently, including `failOn`.

**In pull requests**, use the reusable workflow. It posts a job summary, keeps the report as a downloadable
artifact, and can send security findings to code scanning. Every action in it is pinned to a commit SHA, and
each job gets only the permissions it needs:

```yaml
# .github/workflows/vibekeel.yml
name: vibekeel
on: [pull_request, push]
jobs:
  vibekeel:
    uses: da-hash/vibekeel/.github/workflows/vibekeel-check.yml@v0.10.0
    permissions:
      contents: read
      security-events: write   # only for upload-sarif
    with:
      profile: public
      upload-sarif: true
```

**`vibekeel explain`** evaluates a command (or `--read <file>`) against your config **without running it**. It
shows how the command was parsed, which guard matched, why, and what to do instead. It's useful for onboarding,
for checking your config, and for bug reports (secrets in the command are redacted).


## Install

**Claude Code** (full support: skills, guards, evidence gates):

```
/plugin marketplace add da-hash/vibekeel
/plugin install vibekeel@vibekeel
```

Then, in your project: **`/vibekeel:new`** (empty folder) or **`/vibekeel:start`** (existing app).

**OpenAI Codex** (native plugin):

```bash
codex plugin marketplace add da-hash/vibekeel
codex plugin add vibekeel@vibekeel
```

Then review and trust the hooks in `/hooks`, and type **`$new`** or **`$start`** (or open `/skills`).

**Cursor, GitHub Copilot, Gemini CLI, Antigravity, OpenCode, Windsurf** (and Codex without the plugin), from your
project folder (needs Node 18+):

```bash
npx github:da-hash/vibekeel install --target cursor     # or copilot, gemini, codex, antigravity, opencode, windsurf, all
npx github:da-hash/vibekeel install --target cursor --global   # for every project
npx github:da-hash/vibekeel doctor                       # are the guards really active?
npx github:da-hash/vibekeel uninstall --target cursor
```

Then type **`/vibekeel-new`** or **`/vibekeel-start`** (`$vibekeel-…` in Codex). Add `--dry-run` to preview. The
installer merges into your existing agent config, touches only entries it wrote (other hooks in the same file or
group are kept), writes atomically, and exits with an error if the guards couldn't be installed.

### Platform support

Skills are the same everywhere; what the guards can do depends on each agent's hooks.

| Agent | Skills | Guards (hooks) | "Ask before" actions | How |
|---|---|---|---|---|
| **Claude Code** | ✅ all 24 | ✅ all 7 | ✅ pauses for you | plugin |
| **OpenAI Codex** | ✅ | ✅ shell, edits (`apply_patch`), MCP | ⚠️ become a deny with an explanation (Codex can't pause yet) | native plugin or installer |
| **Cursor** | ✅ | ✅ shell, file reads, MCP, writes | ✅ for shell, reads and MCP; writes become a deny | installer |
| **GitHub Copilot** (CLI, VS Code, coding agent) | ✅ | ✅ | ✅ interactive; the cloud agent treats them as deny | installer |
| **Gemini CLI** | ✅ | ✅ | ⚠️ become a deny with an explanation | installer |
| **Antigravity CLI** | ✅ | 🧪 payload supported, wire it yourself | 🧪 | installer (skills) |
| **OpenCode** | ✅ | ❌ no command hooks (JS plugins only) | ❌ | installer (skills) |
| **Windsurf / Devin** | ✅ | ❌ not yet | ❌ | installer (skills) |
| **Any Agent Skills tool** | ✅ (`--target agents`) | ❌ | ❌ | installer (skills) |

Claude Code is tested in live sessions. The other agents are tested against their documented hook formats with
simulated payloads (checked November 2026), so treat them as **beta**. `vibekeel doctor` runs a live probe through
each installed hook. If a format changed, [open an issue](../../issues/new/choose).

> **Why the name?** A *keel* is the spine along the bottom of a ship: it keeps the boat on course and stops it
> capsizing. vibekeel keeps the agent pointed at "working in production" and stops the common unrecoverable
> mistakes before they run.

**Contents:** [Everyday use](#everyday-use) · [What it does](#what-it-does-precisely) · [Measured](#measured) · [Agents](#agents) · [The path](#the-path) ·
[Guardrails](#guardrails-always-on) · [Evidence gates](#evidence-gates) · [Example](#a-complete-example) ·
[Scanners](#scanners) · [Doctor](#check-your-setup) · [Configure](#configure) · [FAQ](#faq) · [Limits](#limits)

## What it does, precisely

Compact by design: everything below is the whole product.

- **24 skills** covering the lifecycle: new app, start (existing app), plan, design, impact, build, debug, test, QA review,
  UI design and checks, security audit, authorized pentest, legal, SEO and AI search, performance, deploy,
  launch check, release, operate, upgrade, migrate, setup and safe AI features. Skills are instructions: the agent can still skip them.
- **6 agents** (Claude Code subagents) for the jobs that need fresh context: mapping an existing app, tracing what a
  change affects, independent review, parallel security audits, writing tests before the code, and verifying
  features against the running app. See [Agents](#agents).
- **7 guards** that run before every shell, file and MCP tool call and **deny or ask** (details below). These are
  enforced by the agent's hook system, not by the prompt.
- **Evidence gates** that record which checks passed for which exact commit, plus a separate go/no-go decision.
  Production deploy commands need both.
- **`vibekeel check`**: the project's own checks plus 4 scanners (secrets in files and git history, legal-risk
  signals, UI and accessibility, SEO) in one report, with findings tracked as new / existing / resolved, SARIF for
  GitHub code scanning, and a reusable GitHub Actions workflow.
- Zero dependencies, Node 18+, Windows / macOS / Linux, Bash and PowerShell.

## Measured

`npm run eval` replays a fixed set of commands through the guards and reports what they caught. It runs in CI on
every push. Latest run (Windows, Node 26):

| Metric | Result |
|---|---|
| Dangerous actions caught (secrets, destructive, git history, live writes, pentest scope, deploys) | **63 / 63** |
| …with exactly the expected decision (deny vs ask) | 63 / 63 |
| Legitimate dev commands wrongly blocked | **0 / 60** |
| Same verdict across 5 agent hook formats (Claude/Codex, Cursor, Copilot, Gemini, Antigravity) | 295 / 295 |
| Hook latency per tool call (whole Node process) | p50 ≈ 145 ms, p95 ≈ 160 ms |
| Guard logic alone | < 0.1 ms |

The cases cover Bash and PowerShell, executable paths (`/bin/rm`), wrappers (`sudo`, `env`, `timeout`, `xargs`),
`--option=value` forms, inner shells (`bash -c "..."`, `powershell -Command ...`) and `$(...)` substitutions.
They are in [`evals/cases.js`](evals/cases.js); add yours.

## Agents

Some kits ship dozens of agents; vibekeel ships six. Each one is there because a fresh, separate context
changes the result, not just to split the work up:

| Agent | Why a separate agent | Used by |
|---|---|---|
| `vibekeel-assessor` | Mapping a large existing app would flood the main session's context. It reads everything and returns one table of features marked working / partial / broken, with evidence. | `/vibekeel:start` |
| `vibekeel-change-analyst` | Tracing every caller, contract and data flow of a change reads a lot of code. It returns the blast radius with file:line, and says plainly where dynamic behaviour makes tracing uncertain. | `/vibekeel:impact` |
| `vibekeel-reviewer` | The author is the worst reviewer of their own code. A reviewer that never saw the reasoning catches more, and it also tries to *disprove* findings before they're reported. | `/vibekeel:build`, `/vibekeel:qa-review` |
| `vibekeel-security-auditor` | One per checklist area, running in parallel on large apps. Read-only; it never attacks anything. | `/vibekeel:security-audit`, `/vibekeel:launch-check` |
| `vibekeel-test-author` | Tests written from the acceptance criteria by someone other than the code's author can't be bent to fit the code. It only touches test files and proves each test can fail. | `/vibekeel:build`, `/vibekeel:new`, `/vibekeel:test` |

| `vibekeel-journey-verifier` | Reading code can't prove a feature works. It uses the **running** app (local or staging) with test accounts, checks success and failure paths, and records screenshots or traces. | `/vibekeel:build`, `/vibekeel:launch-check` |

Every agent keeps two kinds of evidence apart: **reviewed in source** (the code path was traced) and **verified
by execution** (a test or a real run showed it). Only the second proves that something works.

They're Claude Code subagents. In other agents the skills do the same steps in the main session.

## The path

```
new (empty folder) ─┐
                    ├→ plan → design → build ⇄ test · debug · qa-review → harden → deploy → launch-check → operate
start (existing) ───┘
```

Command names below are Claude Code's. With the installer they're `/vibekeel-<skill>` (for example `/vibekeel-plan`), or
`$vibekeel-<skill>` in Codex.

Small changes skip the ceremony: a one-line fix goes straight to build → test. The readiness level sets the
rigour: **Level 1** prototype, **Level 2** real users, **Level 3** money, health or sensitive data.

| Phase | Skill | What you get |
|---|---|---|
| **New** | `/vibekeel:new` | From an idea in an empty folder: sizing questions, a short plan with testable acceptance criteria, a stack picked from proven defaults per app type (web app, content site, API, mobile, internal tool, shared PHP hosting, AI feature), the official generator, then the foundation (git, `.gitignore`, `.env.example`, linter, type check, a real test, CI with secret scan and dependency audit, `AGENTS.md`, guardrails) recorded as a gate, and a walking skeleton deployed to staging before features. |
| **Start** | `/vibekeel:start` | For an existing app: finds where it really stands (features marked working / partial / broken, *with evidence*), sets the readiness level, writes a short `.vibekeel/state.md` any session can resume from, and names the one next step. |
| **Plan** | `/vibekeel:plan` | Problem, success measures, P1/P2/P3 stories where P1 alone is shippable, acceptance criteria as `WHEN … THE SYSTEM SHALL …` (they become tests), non-goals, open questions, and a Go / Clarify / **Don't build** call. |
| **Design** | `/vibekeel:design` | Architecture sized from real numbers, boring defaults, a data model with who can read and write each table, API contracts, a lightweight threat model, rollback through expand/contract migrations, and a **"what you don't need yet"** list. |
| **Impact** | `/vibekeel:impact` | Before a risky edit: callers, public contracts (routes, schemas, events, columns, env vars), data flows, likely regressions and the exact tests to run, with file references, marked "traced in source" or "uncertain". |
| **Build** | `/vibekeel:build` | Thin end-to-end slices, test first where it pays, a fresh review of each slice's full diff, a capped fix loop, and "done" only with fresh proof. Progress survives restarts. |
| | `/vibekeel:debug` | Reproduce, isolate, hypothesis → check → evidence, failing test first, a **revert-the-fix check**, and a three-failed-fixes rule that stops guess-and-patch loops. |
| | `/vibekeel:test` | Risk-based strategy, tests from acceptance criteria, **"name the break"** and mutation checks so every test can actually fail, property-based tests where they fit, and flaky-test diagnosis instead of retries. |
| | `/vibekeel:qa-review` | Evidence-based review: every finding passes a 4-question gate *and* an independent refutation; common AI false positives are skipped. Catches weakened tests, silent failures and parallel code paths that drifted, and ends with a release call plus what to monitor. |
| | `/vibekeel:ui-design` | One token file (colours, a type scale with a 12px floor, spacing, z-index, 3 breakpoints), dark mode by construction, shared Button / Field / Dialog / Confirm / Toast with every state, accessibility built in, profiles for POS/kiosk, right-to-left languages, dashboards and public sites, and a step-by-step retrofit for messy apps. |
| | `/vibekeel:ui-check` | A code scan for recurring UI mistakes (hard-coded colours, dark mode that can't turn on, tiny text, zoom disabled, clickable divs, unlabelled inputs, removed focus rings), then browser checks: light/dark/phone screenshots, touch targets, keyboard focus, dialogs and an axe scan. |
| **Harden** | `/vibekeel:security-audit` | The whole app against a 27-point checklist (OWASP-based), with file:line evidence and a scorecard. |
| | `/vibekeel:pentest` | **Authorized testing of your own app** on local or staging, with a scope the guard enforces (hosts **and** ports). Two test accounts drive an endpoint × role × owner matrix, plus safe, non-destructive checks of what vibe-coded apps get wrong most (object access, row-level security, admin routes, mass assignment, prices, webhooks, exposed keys, rate limits, AI abuse). Confirmed findings only, each with a fix and a regression test. |
| | `/vibekeel:legal-check` | Everyday features that create legal risk (no age check, Google-hosted fonts, session replay recording keystrokes, marketing email without unsubscribe, missing renewal terms, uploads without a DMCA agent), plus policies, consent, deletion and accessibility. A risk check, not legal advice. |
| | `/vibekeel:seo` | Search **and** AI-answer visibility. Scans the **codebase before deploy** (client-only rendering, hash routing, `noindex` left in code, missing sitemap or metadata) and politely crawls your own site (same origin only, redirects checked, request and size limits), sets an AI-crawler policy, and sets up honest measurement. Flags known myths. |
| | `/vibekeel:perf-check` | Core Web Vitals and Lighthouse budgets, bundle size, N+1 query detection, and k6 load tests with thresholds that fail loudly. |
| **Ship** | `/vibekeel:deploy` | Hosting sized to the app, environments, secrets, CI, safe migrations, health checks, error tracking, alerts, tested backups, a written rollback plan and a post-deploy smoke check. |
| | `/vibekeel:launch-check` | **The go/no-go gate.** Records the checks your level requires against the exact commit, scores readiness with hard caps for blockers, explains blockers in plain words ("any logged-in user can see other users' orders"), and records the decision with any accepted risks. Checks **and** a `go` unlock production deploys. |
| | `/vibekeel:release` | A plain-language "what's new" entry, version bump, full checks and a release commit. Stops if anything fails. |
| **Maintain** | `/vibekeel:upgrade` | Dependency, framework and runtime upgrades: a baseline gate first, the official migration guide for each jump, one step at a time, compatibility checks, and before/after evidence. Never treats `npm audit fix --force` or a codemod as proof. |
| | `/vibekeel:migrate` | Schema and data changes as a rehearsed procedure: expand/contract plan, integrity checks, a rehearsal on a disposable copy with a tested rollback, deploy order, and a timed restore. |
| **Operate** | `/vibekeel:operate` | A first-week watch plan, incident response (mitigate first), blameless postmortems that always produce a regression test and a new alert, and a monthly health review that feeds the next plan. |
| **Anytime** | `/vibekeel:setup` | `AGENTS.md` / `CLAUDE.md` for the project and the guardrail config. |
| | `safe-ai-features` | Loads automatically when you build LLM or agent features: least-privilege tools, prompt-injection fencing, server-held single-use approvals bound to the exact action, credentials kept away from the model. |

`/vibekeel:pentest`, `/vibekeel:release` and `/vibekeel:setup` run only when you type them: the agent can't start them on its own (in Claude Code, Cursor, Copilot, OpenCode and Codex).

## Guardrails (always on)

One short-lived Node process per tool call. Every guard reads commands through the same parser, so `/bin/rm`,
`sudo rm`, `env X=1 rm`, `bash -c "rm …"` and `$(rm …)` are all seen as `rm`. If a guard crashes, the call is
allowed and a note is printed (fail open), so a vibekeel bug never blocks your work.

| Guard | Stops | How |
|---|---|---|
| **protect-secrets** | `.env`, keys and credential files entering the conversation (`Read`, `cat .env`, `printenv`, `printenv API_KEY`, `echo $API_KEY`, `$env:API_KEY`) or git (`git add .env`) | deny (`.env.example` stays readable) |
| **block-hardcoded-secrets** | the agent writing a real API key, token, private key or database password into code (also inside Codex `apply_patch` edits) | deny, with "use an env var" instructions |
| **protect-branch** | commits on `main`, force-pushes to protected branches, `--no-verify` | deny; a plain push to `main` asks |
| **guard-destructive** | `rm -rf ~` and other root/home deletes, `find / -delete`, deletes outside the project, `git reset --hard`, `DROP TABLE`, `terraform destroy` | deny catastrophic, ask the rest |
| **guard-live-writes** | POST/PUT/PATCH/DELETE to hosts you list (curl, wget, httpie, `Invoke-RestMethod`, in every option form), and MCP tools you list | ask |
| **guard-pentest-scope** | security tools (nmap, nuclei, sqlmap, ZAP, ffuf, …) against any host **or port** outside your authorized scope; takeover flags, floods, DoS tools | deny out of scope; ask for production, brute force and full active scans |
| **guard-deploy-gate** | production deploys (`vercel --prod`, `fly deploy`, `firebase deploy`, `terraform apply`, `prisma migrate deploy`, …) without passing checks **and** a `go` decision for this exact clean commit | ask |

In Claude Code, "ask" pauses for your OK even in auto-approve modes. The agent sees the reason and adjusts. For other
agents, see [platform support](#platform-support).

## Evidence gates

"Tests pass" should be a fact, not a claim. vibekeel's gate runner records real results against the commit:

```bash
node <vibekeel>/scripts/gate.js run launch --check "tests::npm test" --check "build::npm run build"
node <vibekeel>/scripts/gate.js decide launch --go          # or --no-go --blocker "..."; --accept "risk: why"
node <vibekeel>/scripts/gate.js status                      # which gates and decisions hold for the current code
node <vibekeel>/scripts/gate.js verify launch --decision    # exit 1 unless checks passed AND go, for this commit
```

Results go to `.vibekeel/gates/<gate>.json`: each command, its exit code, duration and output tail. Secrets are
redacted by exact span (connection strings, `KEY=` assignments, `--password=` flags, auth headers, whole private-key
blocks) in commands, output and check names. A gate counts only when **all** of these hold:

- it ran against a clean tree at a known commit (no modified, staged or untracked files);
- repository state before and after the checks matched;
- the code is still at that commit, with no changes since.

The launch decision is recorded separately (`<gate>.decision.json`, with blockers and accepted risks). A `go` with
open blockers is refused. Keep `.vibekeel/gates/` out of git: committing evidence creates a new commit, which makes it
stale. To share evidence with a team, run the gate in CI and upload `.vibekeel/gates/` as a build artifact.

After updating from v0.9.1 or earlier, rerun your gates: older evidence cannot establish that the complete
scanner verdict and starting state were recorded correctly. Generated gates, reports, browser evidence and
`.vibekeel/state.md` / `progress.md` are excluded from freshness checks. Configuration, baseline and acceptance
edits count as changes and must be committed before recording deploy evidence.

## A complete example

[`examples/WALKTHROUGH.md`](examples/WALKTHROUGH.md) takes a small, deliberately flawed notes app through the
loop:

1. **Find:** read anyone's note by changing the id, stored XSS, a request that crashes the server, plus UI, SEO and
   legal findings from the scanners.
2. **Fix:** each finding fixed, with a regression test for each.
3. **Prove:** the scans rerun clean, and a recorded gate and `go` decision clear deploys until one file changes.

## Scanners

Plain Node scripts with no dependencies. They work in CI and without any agent:

```bash
npx github:da-hash/vibekeel scan secrets . --history    # leaked keys in files and all of git history
npx github:da-hash/vibekeel scan legal .                # legal-risk signals with file:line
npx github:da-hash/vibekeel scan ui .                   # recurring UI and accessibility mistakes
npx github:da-hash/vibekeel scan seo .                  # SEO and rendering problems in the code
npx github:da-hash/vibekeel scan seo --url http://localhost:3000   # polite crawl of your own running site
```

All support `--json`. The secret scanner redacts everything it reports. Inside your agent, the skills call the same
scripts directly.

## Check your setup

```bash
npx github:da-hash/vibekeel doctor        # add --global for user-level installs
```

`doctor` checks the Node version, that the guard engine loads, and that your config is valid (it flags unknown keys
and wrong types). For each agent it reports **skills installed** separately from **guards active**. It counts
guards as active only after running each installed hook with a harmless probe (a `.env` read) and seeing it denied.
It also checks that `.gitignore` covers `.env` and `.vibekeel/gates/`, and whether each recorded gate still holds.
It never changes a file.

## Configure

`/vibekeel:setup` writes `.claude/vibekeel.json` (Claude Code) or `.vibekeel/config.json` (any agent; same format,
first one found wins):

```json
{
  "protectedBranches": ["main"],
  "protectedHosts": ["api.stripe.com", "*.mycompany.com"],
  "protectedTools": ["mcp__*__create*", "mcp__*__delete*"],
  "pentest": { "targets": ["http://localhost:3000", "staging.myapp.dev"], "production": [] },
  "deployGate": true,
  "secretFiles": [], "allowFiles": [], "secretScanIgnore": ["tests/fixtures/*"],
  "disabled": []
}
```

| Key | Meaning |
|---|---|
| `protectedBranches` | Branches the agent may not commit to directly (default `main`, `master`). |
| `protectedHosts` / `protectedTools` | Write requests to these hosts, and these MCP tools, need your OK. |
| `pentest.targets` | The only hosts, URLs or CIDR ranges security tools may touch. An entry with a port (`localhost:3000`) allows only that port. Empty means no scanning at all. |
| `pentest.production` | In scope, but every scan asks first. |
| `deployGate` | `false` turns off the launch check before production deploys. |
| `deployRequireDecision` | `false` accepts passing checks without a recorded `go` decision. This explicit setting overrides the persistent profile. |
| `secretFiles` / `allowFiles` | Extra files to protect, or files to let through (for example a public key). |
| `secretScanIgnore` | Paths the secret scanner skips, such as test fixtures with fake keys. |
| `disabled` | Guard names to turn off, such as `["protect-branch"]`. |

Commit the config file so the whole team shares the same guardrails (but not `.vibekeel/gates/`).

The persistent root `check.profile` also sets the deploy decision default: `prototype` accepts machine checks
alone; `public` and `sensitive` require a recorded `go`. A top-level `deployRequireDecision` takes precedence over
`check.deployRequireDecision`. A one-off `check --profile` does not change future guard settings.

## FAQ

**Does vibekeel send my code or data anywhere?**
No. The guards and scanners run locally and make no network calls. The one exception is `scan seo --url`,
which fetches the site you point it at, and only that site. Some skills suggest well-known tools such as Lighthouse,
Playwright, k6 or nuclei through `npx` or Docker. Those download from their usual registries, and only when you run them.

**Will it slow the agent down?**
Each risky tool call (shell, file, MCP) starts one small Node process. That costs about 145 ms on a Windows laptop,
almost all of it Node's own startup; the checks themselves take under 0.1 ms. Each call has a 10-second timeout that
fails open.

**Something I need is blocked. What now?**
The message says why and what to do instead. For a one-off, do that step yourself. To stop a guard for good,
add its name to `disabled`, or adjust `allowFiles` / `protectedBranches`. A guard blocking something it
shouldn't is a bug, so please [report the false positive](../../issues/new/choose).

**New project or existing one?**
Both. `/vibekeel:new` builds from an empty folder; `/vibekeel:start` assesses an existing app before changing anything.

**Is the pentest skill safe to use?**
It's defensive and limited to your own app. Out-of-scope hosts and ports are denied by the hook, not just by the
prompt, and destructive or flooding options are refused. Only test systems you own or have written permission to test.

**How do I update or remove it?**
Claude Code: `/plugin marketplace update vibekeel` to update, `/plugin uninstall vibekeel@vibekeel` to remove.
Codex plugin: `codex plugin marketplace upgrade vibekeel`, then `codex plugin add vibekeel@vibekeel`.
Installer: run the same `install` command again to update, or `uninstall --target <agent>` to remove.

**Do I need both the Codex plugin and the installer?**
No. Pick one per agent. Installing both gives you two copies of every skill and runs the guards twice.

## Limits

- **Not a sandbox or a security boundary.** The guards catch the commands in [`evals/cases.js`](evals/cases.js)
  and their common spellings. A determined agent or person can get around a pattern-based check, or simply turn
  vibekeel off in config. For real isolation, use containers, scoped tokens and read-only keys.
- **Skills are guidance.** Only the guards and gates are enforced; the agent can still do a skill badly or skip it.
- **The deploy gate covers known deploy commands.** A deploy started from a web dashboard or an unusual script
  is not seen.
- **Not legal advice**, and not a substitute for a professional penetration test on high-stakes systems.
- **Not a replacement for CI or human review.** vibekeel makes the agent follow the process. CI and people confirm the result.

## Develop

```bash
git clone https://github.com/da-hash/vibekeel && cd vibekeel
npm test                      # no dependencies; Node 18+
npm run eval                  # guard evaluation: catches, false blocks, cross-agent agreement, latency
claude --plugin-dir .         # try your local copy in Claude Code
node scripts/install.js install --target cursor --project ../some-app   # try it in another agent
claude plugin validate .
```

```
.claude-plugin/   Claude Code plugin + marketplace (also read by Copilot CLI and the Codex app)
.codex-plugin/    Codex plugin manifest; .agents/plugins/ holds the Codex marketplace
hooks/            guard.js (one dispatcher), one file per guard, lib/common.js (command parser), lib/agents.js (hook formats), lib/gates.js
scripts/          install.js (CLI), check.js, explain.js, gate.js, doctor.js, eval.js, release.js, lib/ (findings, profiles)
skills/<name>/    SKILL.md, references/, scripts/, templates/
agents/           6 Claude Code subagents
evals/            guard evaluation cases
examples/         flawed app, fixed app, walkthrough, monorepo
tests/            node:test suites, run on Windows, macOS and Linux in CI
```

See [CONTRIBUTING.md](CONTRIBUTING.md). The bar for adding anything: it prevents a real mistake or saves real
time, it isn't already built into the agent, and it stays small. Security issues: see [SECURITY.md](SECURITY.md).

## Credits

vibekeel's code and text are original. Many of its ideas were adapted from excellent public work, including
GitHub Spec Kit, Superpowers, Trail of Bits' skills, Anthropic's plugins and security review, Everything Claude
Code, claude-seo, marketingskills, Kiro, OWASP, Google Search Central, web.dev and the GEO paper (Aggarwal
et al., KDD 2024). The full list with links is in [CREDITS.md](CREDITS.md). Thank you to all of them.

## License

[MIT](LICENSE)
