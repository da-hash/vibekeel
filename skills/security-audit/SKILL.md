---
name: security-audit
description: Pre-launch security audit of a whole web app or API against a 27-point checklist (auth, secrets, database access, HTTPS, password hashing, validation, XSS, CSRF, CORS, headers, cookies, rate limits, uploads, prices, debug mode, dependencies, exposed files, leaked keys in git history) with file:line evidence, a scorecard and a prioritised fix list. Use when asked for a security audit, security review of the app, launch or production readiness, or "is my app secure".
argument-hint: "[optional: folder or app to audit; add 'fix' to fix after the report]"
---

# Security audit

Audit the **whole app** against the checklist in [references/checklist.md](references/checklist.md) and
produce a scorecard a founder or reviewer can act on. (For reviewing only the current diff, Claude Code's
built-in `/security-review` is the better tool.)

Scope: `$ARGUMENTS`, or the project root. Read-only until the report is accepted.

## Rules

- Every verdict needs evidence: `path:line` you read, a command you ran and its output, or a config value.
  No evidence means **Unknown**, not Pass.
- Decide **N/A** honestly: no passwords stored → hashing is N/A; no uploads → upload limits is N/A. Say why.
- Check the code path, not the intention: a `validate()` function that is never called is a Fail.
- Never print a secret. The scanner redacts; do the same in your report.
- Never test against production or real user data. Never run attacks against a live host.
- Don't change code during the audit.

## Steps

1. **Map the app** (5 minutes, not more): stack and framework, entry points, routes/controllers, auth
   library, database layer and ORM, config and env loading, deployment config (Dockerfile, `vercel.json`,
   `netlify.toml`, IaC, Nginx), frontend vs backend boundary. Note which checklist items apply.

2. **Run the scanners** (they're cheap and give hard evidence):
   ```bash
   node "<this skill's folder>/scripts/scan-secrets.js" . --history     # leaked keys in files and git history
   ```
   Plus the stack's dependency audit: `npm audit --omit=dev` (or `pnpm audit`, `yarn npm audit`),
   `pip-audit`, `bundle audit`, `govulncheck ./...`, `dotnet list package --vulnerable`, `cargo audit`.
   If a tool isn't installed, say so and mark that item Unknown rather than installing global tools without asking.
   Unused packages: `npx -y depcheck` (JS) or the stack's equivalent; review its output by hand, it has false positives.

3. **Go through all 27 items** in [references/checklist.md](references/checklist.md). Use its search
   hints, then read the code they point to. Run independent searches in parallel. On a larger app in Claude Code,
   split the checklist by area (auth and sessions · data access and ownership · input handling · secrets and
   config · payments and webhooks · AI features) and run one **`vibekeel-security-auditor`** agent per area in
   parallel; then confirm each fail yourself before it goes in the report.

4. **Run the tests** the project has, and report the result (item 27).

## Report

```
# Security audit: <app>  ·  <date>
Stack: <...>  ·  Scope: <folders>  ·  Not reviewed: <...>
Score: <passes> / <applicable items>  (Fail: n · Partial: n · Unknown: n · N/A: n)

## Fix first
1. <Critical/High item>: what is wrong, where (path:line), the risk in one sentence, the fix.
...

## Scorecard
| #  | Check                 | Status  | Evidence              | Priority | Fix |
| 01 | Authentication        | Pass    | src/auth.ts:12 ...    |          |     |
| 02 | Hide API keys         | Fail    | src/api.js:8 (Stripe) | Critical | move to env ... |
...all 27 rows...

## Leaked credentials
<scanner findings, redacted; for each: rotate at the provider first, then clean history only if the team agrees>

## Tests and tools run
<command → result>
```

Status: **Pass** · **Partial** (done but with a gap) · **Fail** · **Unknown** (couldn't verify, say why)
· **N/A** (doesn't apply, say why). Priority for anything not Pass: **Critical** (exploitable now: leaked live
key, missing auth on data, SQL injection), **High**, **Medium**, **Low**.

## Fixing (only if asked)

If the person says to fix (or passed `fix`): on a new branch, one commit per item, Critical first. Use the
framework's standard solution (e.g. `helmet`, `express-rate-limit`, Django settings, Rails defaults)
instead of hand-rolled security code. Add or update a test for each fix where practical, run the tests,
and re-run the scanners. Leaked keys: the code fix is moving them to env vars, but tell the person clearly
that **only rotating the key at the provider makes them safe**; never rewrite git history without explicit
approval.
