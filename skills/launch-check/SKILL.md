---
name: launch-check
description: The go/no-go gate before production - runs every check the project's readiness level requires (tests, build, types, leaked keys, dependencies, plus the results of qa-review, security-audit, pentest, legal-check, perf-check and deploy readiness), records the evidence against the exact commit, applies hard score caps for blockers, and explains anything blocking in plain words. Its passing result unlocks vibekeel's production deploy guard. Use before launching or deploying to production.
argument-hint: "[optional: 'quick' for code checks only]"
---

# Launch check

One answer to "can we ship this?", backed by evidence anyone can re-run. Read `.vibekeel/state.md` for the readiness
level (ask, or assume Level 2, if there is none).

## 1. Record the machine-checkable gate

**Commit first.** Evidence only counts for a clean tree at a known commit: modified, staged or untracked files make
it not count, and so does any file a check changes while running.

Find the project's real commands (CLAUDE.md, package scripts, CI). Then run them through vibekeel's gate runner,
which records each exit code against the current commit in `.vibekeel/gates/launch.json`
(`<vibekeel>` = two folders up from this skill's folder):

```bash
node "<vibekeel>/scripts/gate.js" run launch \
  --check "install::npm ci" \
  --check "types::npx tsc --noEmit" \
  --check "lint::npm run lint" \
  --check "tests::npm test" \
  --check "build::npm run build" \
  --check "secrets::node <vibekeel>/skills/security-audit/scripts/scan-secrets.js . --history" \
  --check "deps::npm audit --omit=dev --audit-level=high"
```

Adapt to the stack (pytest, go test, etc.), drop what doesn't exist, and add what the level needs: e2e tests
(`npx playwright test`), Lighthouse CI or k6 thresholds (Level 3), regression tests from the pentest. Commit
first: the gate only counts for a clean, committed tree. A check that can't run is a failure, not a skip.

## 2. Collect the judgement checks

These come from the other skills. Use a report if it exists **and covers the current code** (same commit or no
relevant changes since); otherwise run the skill or mark it missing.

| Check | Level 1 | Level 2 | Level 3 | Source |
|---|---|---|---|---|
| Core journey works end to end | ✔ | ✔ | ✔ | e2e test or manual run with evidence |
| QA review of changes since last release | | ✔ | ✔ | /vibekeel:qa-review |
| Security audit (27 points) | | ✔ | ✔ | /vibekeel:security-audit |
| Pentest on staging, Critical/High fixed and retested | | ✔ | ✔ | /vibekeel:pentest |
| Legal check | | ✔ | ✔ | /vibekeel:legal-check |
| Deploy readiness: rollback plan, backups, monitoring | | ✔ | ✔ | /vibekeel:deploy |
| SEO basics for public pages (indexable, rendered HTML, sitemap, no stray noindex) | | ✔ if public | ✔ if public | /vibekeel:seo |
| Performance budgets and load test | | | ✔ | /vibekeel:perf-check |
| Backup restore tested, incident runbook | | | ✔ | /vibekeel:deploy, /vibekeel:operate |

## 3. Score with hard caps

Score 0-100 from the checks above (each required check weighted equally; partial = half). Then apply caps -
they can't be outweighed by everything else being good:

- **Max 49 (No go)** if: any machine check failed; a leaked live secret not yet rotated; any confirmed Critical
  from pentest or security audit; users can read or change other users' data; payments can be tampered with or
  webhooks aren't verified.
- **Max 69 (No go)** if: no rollback path; a destructive migration without expand/contract; no error tracking at
  Level 2+; a High finding open without an owner and date; legal High risk open (e.g. no age check on a
  children-facing app, no unsubscribe on marketing email).
- Core journeys count as verified only when they were **run** against the app (e2e tests, or the
  **`vibekeel-journey-verifier`** agent on staging with evidence), not when the code was reviewed.
- **Max 84 (Go with risks)** if: core journey verified only manually; no staging; backups never restored (Level 3: max 69).

**Go** ≥ 85 with no caps triggered · **Go with risks** 70-84 (each risk listed with owner and mitigation) ·
**No go** below 70.

## 4. Report

```
# Launch check: <app> · <commit> · <date> · Level <n>
Decision: GO | GO WITH RISKS | NO GO   (score <n>/100<, capped by: ...>)

## Blocking (plain words, one action each)
- "Any logged-in user can see other users' orders." → fix the ownership check in app/api/orders/[id]/route.ts:14, then rerun /vibekeel:pentest check 1.

## Evidence
Machine gate: .vibekeel/gates/launch.json - <passed/failed>, <n> checks · Decision: .vibekeel/gates/launch.decision.json
| Check | Result | Evidence | Date / commit |

## Accepted risks (Go with risks only)
| Risk | Owner | Mitigation | Review by |

## Not checked
<anything skipped and why>
```

Write blockers as consequences a non-expert understands, not jargon. Update `.vibekeel/state.md` (phase, decision).

## 5. Record the decision (this is what unlocks deploy)

Passing machine checks is not the same as "go". Record your verdict from step 3 against the same commit:

```bash
# NO GO: list each blocker in plain words
node "<vibekeel>/scripts/gate.js" decide launch --no-go --blocker "any logged-in user can see other users' orders"
# GO WITH RISKS: every accepted risk named, with why it's acceptable (no open blockers allowed)
node "<vibekeel>/scripts/gate.js" decide launch --go --accept "no load test: under 50 users at launch, owner Sam, review in 30 days"
# GO
node "<vibekeel>/scripts/gate.js" decide launch --go
```

vibekeel's deploy guard lets production deploy commands run without asking only when **both** hold for the current
clean commit: the machine gate passed (step 1) **and** the recorded decision is `go`. Record a go only when the
person agrees with the verdict; never record a go to get past the guard. Any new commit makes both stale: rerun
(step 1 plus a fresh decision is enough for a small fix when the judgement checks still apply). Check anytime:
`node "<vibekeel>/scripts/gate.js" status`.

Keep `.vibekeel/gates/` out of git (committing evidence creates a new commit, which makes it stale). For a team,
run the same gate in CI and upload `.vibekeel/gates/` as a build artifact.
