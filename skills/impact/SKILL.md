---
name: impact
description: Before changing code, find out what the change could break - who calls the code, which public contracts (APIs, events, database columns, exported types, config) depend on it, how data flows through it, the likely regressions, and exactly which tests to run - with file references and honest uncertainty where behaviour is dynamic. Use before a risky edit, a refactor, renaming or removing something, changing an API or schema, or when asked "what will this break?".
argument-hint: "[the change you're about to make, or a file/function/endpoint]"
---

# Impact: what could this change break?

Run this **before** editing. The goal is a short, evidence-backed map of consequences, so the change is made
safely and the right tests run afterwards. Input: `$ARGUMENTS`. Read-only: change nothing here.

In Claude Code, for anything beyond a few files, hand the tracing to the **`vibekeel-change-analyst`** agent and
work from its report. Elsewhere, do the same steps in the main session.

## 1. Pin down the change

Restate it in one line: what changes (signature, behaviour, schema, config, dependency) and what stays the same.
Find the exact symbols, routes, tables or settings involved (file:line).

## 2. Trace outward

For each changed symbol, follow it until the trail ends, recording file:line for each hop:

- **Callers and importers**: direct calls, re-exports, dependency injection, string-based lookups (route names,
  event names, reflection, `getattr`, dynamic imports). Search for the name *and* for strings that build it.
- **Public contracts**: HTTP routes and their response shapes, GraphQL/RPC schemas, webhooks, queue/event
  payloads, CLI flags, exported types and package APIs, database columns and indexes, environment variables,
  feature flags, URLs that users or search engines have saved.
- **Data flow**: where the data comes from (user input, DB, third party), what transforms it, where it ends up
  (DB writes, emails, payments, logs, analytics, caches). Note anything persisted: old data must still work.
- **Other consumers**: mobile apps on old versions, other services, scheduled jobs, scripts, docs and examples.
- **Tests**: which tests exercise each path, and which paths have none.

## 3. Mark how sure you are

Use two statuses and keep them separate:

- **Traced in source**: you followed the code path and it's there.
- **Uncertain**: behaviour depends on runtime data, configuration, reflection, generated code, or a service you
  can't see. Say what would settle it (a log query, a feature-flag value, a test against staging).

Never present an uncertain path as safe.

## 4. Report

```
## Change
<one line>

## Blast radius
| Affected | Where (file:line) | How it breaks if we get it wrong | Sure? |

## Contracts that must not change (or need a versioned migration)
## Data already stored that must keep working
## Likely regressions (most likely first)
## Tests to run
- existing: <exact commands / test names>
- missing: <tests to write first, as WHEN … THE SYSTEM SHALL … criteria>
## Uncertain (and how to settle it)
## Safer way to make the change
<e.g. expand/contract, a feature flag, a compatibility shim, two deploys>
```

## 5. Hand over

- Small, well-tested change: go to `/vibekeel:build` with the test list.
- Contract or schema change: `/vibekeel:design` for the rollout, and `/vibekeel:migrate` for data.
- Write the missing tests first (`vibekeel-test-author` in Claude Code), then make the change, then run every
  test in the list plus `vibekeel check --base <main branch>`.
