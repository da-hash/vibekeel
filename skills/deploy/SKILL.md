---
name: deploy
description: Get an app ready to deploy and keep deploys safe - choose hosting sized to the app, separate environments, secrets in the platform, CI that runs the checks, migrations that can roll back, health checks, error tracking and alerts, backups with a tested restore, a written rollback plan, and a post-deploy smoke check. Use when deploying for the first time, setting up CI/CD, or before a risky release.
argument-hint: "[platform if known, e.g. vercel / fly / render / railway / cloudflare; or 'smoke <url>' after a deploy]"
---

# Deploy

A deploy is safe when you can **answer "how do we undo this?" before you press the button**. Input:
`$ARGUMENTS`. Read `docs/design.md` and `.vibekeel/state.md` for the stack and readiness level.

## 1. Hosting sized to the app

Prefer managed platforms; keep what the project already uses. Typical fits: static/Next.js front-ends → Vercel,
Netlify or Cloudflare Pages; full-stack servers and workers → Render, Railway or Fly.io; database → the
platform's managed Postgres, Supabase or Neon, with automatic backups. Kubernetes and hand-built servers are
almost never right for a new app; say so if someone suggests them.

## 2. Readiness checklist

Work through each; mark done / not needed (why) / missing. Create files only when the person agrees.

**Environments and config**
- [ ] Separate **staging** and **production** (different databases and keys). Preview deploys for branches if the platform offers them.
- [ ] All config from environment variables, set in the platform's secret store - never committed. `.env.example` lists every name.
- [ ] The app validates required env vars at startup and fails with a clear message.

**CI**
- [ ] A pipeline runs on every pull request: install, type check, lint, tests, build, secret scan. Offer a GitHub Actions workflow based on the project's actual commands.
- [ ] Main branch protected: merge only with green checks (and review, for teams).

**Database changes**
- [ ] Migrations are versioned files run by a tool (Prisma, Drizzle, Supabase, Alembic, Rails), not manual SQL.
- [ ] Each risky change follows **expand → migrate → contract**: add the new column/table, backfill and write to both, switch reads, remove the old one in a later release. Every step can roll back.
- [ ] No long locks on big tables (create indexes concurrently; batch backfills).

**Rollback**
- [ ] Written plan in `docs/runbook.md`: how to roll back code (platform "redeploy previous", revert commit) and what to do about the database (usually: roll forward with a fix, because expand/contract kept the old code compatible).
- [ ] Risky features behind a flag that can be switched off without a deploy. Every temporary flag has a removal task.

**Health and visibility**
- [ ] A health endpoint that checks the app and its database (`/api/health` → 200 with no secrets in the body).
- [ ] Error tracking (Sentry or the platform's) with source maps, for server and browser.
- [ ] Uptime check on the health endpoint and the main page, alerting someone who will see it (email/Slack/phone).
- [ ] Logs are structured, kept for a while, and don't contain passwords, tokens or full card numbers.

**Data safety**
- [ ] Automatic daily backups, kept 7+ days. **A restore has been tested** into a scratch database at least once - an untested backup isn't one.
- [ ] Payment webhooks, email and other external integrations point at production endpoints with production keys only in production.

**Domain and edge**
- [ ] Custom domain with HTTPS forced, `www`/apex redirect decided, security headers (see `/vibekeel:security-audit`).
- [ ] Spending alerts on hosting, database, AI and email providers.

## 3. Smoke check after every deploy (`smoke <url>`)

Within minutes of deploying, compare with before:
- health endpoint 200; main pages 200 with key content present (screenshot via `/vibekeel:ui-check`);
- log in with a test account and complete the core journey once;
- error tracker: no new error types; server 5xx not increased; browser console free of new errors;
- page speed not markedly worse (Lighthouse LCP within ~0.5 s of before).
Anything wrong → roll back first, investigate second.

## 4. The gate

Production deploy commands are paused by vibekeel unless the **launch** gate passed for this exact commit. Run
`/vibekeel:launch-check` first. Update `.vibekeel/state.md` with the environments, URLs and what's done.
