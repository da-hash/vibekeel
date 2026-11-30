---
name: perf-check
description: Measure and fix web app performance with budgets that fail loudly - Core Web Vitals and Lighthouse for pages, bundle size, database query counts (N+1), and load tests with pass/fail thresholds on staging. Use before launch, when the app feels slow, or after adding heavy features.
argument-hint: "[URL or route; 'load' for a load test; default: the main pages]"
---

# Perf check

Measure first, fix the biggest thing, measure again. Opinions about speed don't count; numbers do.
Input: `$ARGUMENTS`.

## Budgets (defaults - tighten for Level 3)

| What | Budget | Tool |
|---|---|---|
| Largest Contentful Paint (LCP) | ≤ 2.5 s (mobile, p75) | Lighthouse / web-vitals |
| Interaction to Next Paint (INP) | ≤ 200 ms | web-vitals in the field, Lighthouse TBT as a proxy |
| Cumulative Layout Shift (CLS) | ≤ 0.1 | Lighthouse |
| Lighthouse performance score | ≥ 0.9 mobile | Lighthouse CI |
| JS shipped on first load | ≤ ~200 KB gzipped | build output / bundle analyzer |
| API p95 latency | ≤ 300 ms at expected peak | k6 / autocannon |
| Error rate under load | < 1% | k6 / autocannon |
| DB queries per request | flat, not growing with list size | query log |

## 1. Pages

Run against a production build (not the dev server):
```bash
npx -y lighthouse <url> --preset=desktop --output=json --output-path=./lh-desktop.json --quiet --chrome-flags="--headless=new"
npx -y lighthouse <url> --output=json --output-path=./lh-mobile.json --quiet --chrome-flags="--headless=new"   # mobile is the default
```
Read the opportunities. Usual big wins: oversized images (serve modern formats at the displayed size, lazy-load
below the fold, set width/height to stop layout shift), render-blocking fonts and scripts (self-host fonts with
`font-display: swap`, defer third-party scripts), too much JavaScript (split routes, drop heavy libraries, move
work to the server), and slow server responses (see APIs).

To keep it fixed, add Lighthouse CI with assertions (`categories:performance` minScore 0.9, script size budget,
`numberOfRuns: 3`) so a regression fails the build.

## 2. Bundle

Check the build output for the largest chunks (`next build` prints route sizes; for Vite add `rollup-plugin-visualizer`; any bundle with source maps: `npx -y source-map-explorer dist/**/*.js`).
Flag: whole libraries imported for one function (lodash, moment, icon packs), duplicated dependencies, big JSON
or images bundled into JS, server-only code leaking into the client.

## 3. Database and APIs

- **N+1 queries**: turn on the ORM/query log, load a list page with 5 items then 50. If the query count grows with
  the list, it's N+1: batch it (`include`/`join`/`IN (...)`, DataLoader).
- **Missing indexes**: for the main queries, check the plan (`EXPLAIN ANALYZE`) for sequential scans on large tables;
  add indexes for the columns in `WHERE`, `JOIN` and `ORDER BY`.
- Unbounded queries (no `LIMIT`/pagination), work in request handlers that belongs in background jobs, and calls to
  slow third parties without timeouts.

## 4. Load test (`load`, staging only)

Agree the target (from `docs/design.md` numbers) and test **staging**, never production, never someone else's
service. A k6 script with thresholds makes it a gate - k6 exits non-zero if a threshold fails:
```js
export const options = {
  stages: [{ duration: '1m', target: 20 }, { duration: '3m', target: 20 }, { duration: '30s', target: 0 }],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<300'] },
};
```
Quick alternative: `npx -y autocannon -c 20 -d 30 <staging-url>/api/health`. Watch server CPU/memory and the
database while it runs. Report the breaking point if you find one (and stop at it).

## Report

Before → after for each metric against its budget, the fixes made (one commit each), and what's left. Add the
checks that must stay green (Lighthouse CI assertion, k6 thresholds) to the `launch` gate.
