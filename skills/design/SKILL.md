---
name: design
description: Right-sized system design for an app or feature - architecture sized from real numbers (users, data, requests), boring proven defaults, data model with access rules, API contracts, auth, a lightweight threat model, failure and rollback plan, and an explicit "what you don't need yet" list. Records decisions as short ADRs and justifies every bit of extra complexity. Use before building anything with new data, integrations, payments, auth, or scale concerns.
argument-hint: "[feature or system to design; default: P1 from docs/plan.md]"
---

# Design

Goal: the simplest design that meets the plan's P1 at the readiness level in `.vibekeel/state.md`, with the
risky decisions made on purpose. Over-engineering is the most common failure here, so complexity has to
earn its place. Input: `$ARGUMENTS`, or P1 from `docs/plan.md`.

## 1. Numbers before boxes

Estimate, in one small table, with the person's help where needed: users in month 1 and month 12, requests
per second at peak (users × actions per day / 86,400 × 10 for peaks), data size per year, read/write ratio,
money flowing through, acceptable downtime. Most apps: < 10 requests/second, < 10 GB. Say so - it means a
single app server and one database are plenty.

## 2. Boring defaults, then deviations

Start from defaults; change one only for a reason you can write down:

- **One deployable app** (a monolith with clear modules). Not microservices.
- **One relational database** (Postgres, or SQLite for Level 1). Not a NoSQL store unless the data is truly document-shaped.
- **Managed services** for auth, payments, email, file storage: don't build auth or payments yourself.
- **Stateless servers**; config from environment variables, validated at startup (fail fast with a clear message).
- **Background jobs** only when work takes > a few seconds or must retry; a simple queue table is fine at small scale.
- **Cache** only when numbers show reads dominate and a few items are hot.
- Use what the project already uses. A half-built app's stack is a constraint, not a suggestion.

**Complexity tracking**: every deviation from these defaults gets a row - what, why it's needed now, and why
the simpler option was rejected. No row, no complexity.

## 3. Write `docs/design.md` (one to three screens)

```markdown
# Design: <name>   (Level <n>, sized for <users/rps/data>)
## Overview
<one paragraph + a small diagram (mermaid or ASCII): client, app, db, external services>
## Data model
| Entity | Key fields | Owned by | Who can read | Who can write |
Relations, unique constraints, indexes for the main queries, soft vs hard delete, PII marked.
## API / actions
| Method + path (or server action) | Who can call | Input (validated) | Output | Errors |
## Auth and permissions
Provider, session/token handling, roles, and where each check happens (server-side, per request, per object).
## External services
<service: what for, failure mode, what users see when it's down, webhook verification, idempotency>
## Threat model (lightweight)
For each entry point and data store: who could misuse it and how (read others' data, tamper with prices,
replay webhooks, abuse AI or email costs, inject into prompts), and the control that stops it.
## Failure and rollback
How a bad deploy is undone. Migrations: expand → migrate → contract (add new, backfill, switch, remove old
later) so every step can roll back. Backups and how a restore is tested.
## What you don't need yet
<e.g. no Kubernetes, no Redis, no microservices, no multi-region - and the number at which that changes>
## Complexity tracking
| Deviation | Why needed now | Simpler option rejected because |
## Decisions
ADR-1: <title> - Context · Options (with pros/cons) · Decision · Consequences
```

## 4. Check it against the plan and the level

- Every P1 acceptance criterion maps to a component, endpoint or data rule. List any that don't.
- Every table holding user data has an explicit read/write rule (this is where most vibe-coded breaches come from: missing row-level rules, client-side-only checks).
- Money paths: prices computed server-side, webhooks verified and idempotent.
- Level 2+: monitoring and error tracking named; Level 3: backup restore drill and incident plan named.

Show it, take corrections, then update `.vibekeel/state.md` (phase: design done, key decisions). Next:
`/vibekeel:build`.
