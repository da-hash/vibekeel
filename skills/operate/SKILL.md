---
name: operate
description: Run the app after launch - a first-week watch plan, an incident response that mitigates first and investigates second, blameless postmortems that turn every incident into a test and a fix, and a monthly health review (errors, performance, costs, dependencies, backups, user feedback) that feeds the next plan. Use when something breaks in production, after launching, or for a regular health check.
argument-hint: "['incident <what is happening>' | 'postmortem' | 'review' | 'week-one']"
---

# Operate

Launching is the start. This skill keeps the app healthy and turns problems into improvements.
Input: `$ARGUMENTS`.

## week-one: the first week after launch

Set up and check daily (15 minutes):
- Error tracker: new error types, top errors by users affected. Fix what blocks a user journey first.
- Uptime and latency: any downtime, slow endpoints. Hosting/database dashboards: CPU, memory, connections.
- Sign-ups, activations and the core journey's completion rate - a silent drop is often a bug.
- Costs: hosting, database, AI, email - compare with the estimate; set or tighten spending alerts.
- User feedback channels (support email, in-app feedback): read everything.
Write findings to `.vibekeel/state.md`; bugs go to `/vibekeel:debug`, ideas to the plan's P2/P3.

## incident: something is broken now

1. **Assess (2 minutes)**: who is affected, how badly, since when. Check the error tracker, recent deploys, status
   pages of providers. Name a severity: **SEV1** core journey down or data at risk · **SEV2** major feature broken ·
   **SEV3** minor.
2. **Mitigate first, investigate second**: roll back the last deploy, turn off the feature flag, scale up, or switch
   to a degraded mode. A fast rollback beats a perfect fix. Don't run destructive commands in a hurry (vibekeel will ask).
3. **Communicate**: a short status note for affected users or the team for SEV1/2: what's affected, what you're
   doing, when the next update is.
4. **Investigate** with `/vibekeel:debug`'s method once the bleeding has stopped. Keep a timeline as you go (time,
   what was seen, what was done).
5. **Verify recovery** with the post-deploy smoke check from `/vibekeel:deploy`.
6. If data may have leaked or been corrupted: stop, preserve logs, and tell the person this may carry legal
   notification duties (e.g. GDPR's 72 hours) - involve a lawyer.

## postmortem: after every SEV1/SEV2

Blameless, in `docs/incidents/<date>-<slug>.md`, within a few days:
```
# <title> · SEV<n> · <date> · duration <n> min · users affected <n>
## Summary (3 lines)
## Timeline (detected → mitigated → resolved, with times)
## Root cause (with evidence) and contributing factors
## What went well / what didn't
## Actions
| Action | Type (prevent / detect / mitigate) | Owner | Due |
```
Every incident produces at least: a **regression test** for the cause, a **detection** improvement (alert or check
that would have caught it sooner), and, if relevant, a gate check so it can't ship again.

## review: monthly health check

A one-page report: error trends and top issues; performance against budgets (`/vibekeel:perf-check`); uptime;
costs vs last month; dependency updates and security advisories (`npm audit`, Dependabot); backup restore still
working (test one); stale feature flags to remove; open incident actions; what users asked for most. End with
the 3 most valuable next steps, feeding `/vibekeel:plan` for the next version.
