# Changelog

## 0.10.0
- vibekeel now lives at github.com/da-hash/vibekeel. Install with `/plugin marketplace add da-hash/vibekeel` or `npx github:da-hash/vibekeel`.
- Checks and launch gates now agree: scanner failures count, and evidence records the repository state before work starts. Staged changes are included in change comparisons.
- Action needed: rerun existing gates after updating. Evidence written by earlier versions no longer clears deploy checks.
- Gate names cannot escape the evidence directory. Reports used with a gate must go outside the source tree, into `.vibekeel/reports/`, or into a git-ignored path.
- Plans and UI excerpts redact secrets before displaying or shortening them. Installer updates preserve unrelated tools with similarly named guard scripts.
- Guards recognize Windows executable names, continued commands and explicit directory changes. Deployment checks use the target repository and cover Rails and Alembic migrations.
- Monorepo scans include root files, apply the owning package's policy, honor nested workspace patterns and exclusions, and support partial package overrides. History scans stay within the requested project.
- Critical findings fail the standard profiles. Baselines retain findings that were not checked and remove duplicate results from overlapping scans.
- Invalid options, configuration, baseline data and risk acceptance dates are rejected before project commands run. Persistent prototype profile settings now reach the deploy guard; explicit deployment settings take precedence.
- Doctor verifies each agent's own response format. The CI workflow separates tool checkouts and evidence from project source and preserves evidence artifacts. The release command keeps the workflow's checker version in sync.

## 0.9.1
- `vibekeel check` lists new and failing findings in full and folds the rest into one line (`--verbose` lists all).
- New demo: everyday `check` and `explain` (animated SVG + GIF).

## 0.9.0
- New: `vibekeel check`, one command for everyday checks. It finds your project's own lint / type check / test /
  build / audit commands (Node, Python, PHP, Go, Rust, and each package in a monorepo), shows the plan, runs it with
  vibekeel's scanners, and prints one report. `--base origin/main` marks the findings a change introduced;
  `--format json|markdown`, `--sarif`, `--gate` and `--plan` are supported.
- New: findings have stable rule IDs and fingerprints, severity, confidence (confirmed / heuristic / unverified),
  evidence and a fix, and are tracked as new / existing / resolved / accepted across runs. Adopt vibekeel on an
  existing repo with `check --update-baseline`. Accept a risk in `.vibekeel/accepted.json` (reason, owner and
  review date required).
- New: `vibekeel explain -- "<command>"` shows which guard would act on a command and why, without running it.
- New: readiness profiles (`prototype`, `public`, `sensitive`); `vibekeel profile show <name>` prints exactly what
  each enables.
- New: a reusable GitHub Actions workflow (`.github/workflows/vibekeel-check.yml`) with a job summary, an evidence
  artifact and optional SARIF upload to code scanning. All actions are pinned to commit SHAs, with minimal permissions.
- New skills: `/vibekeel:impact` (what a change could break, before editing), `/vibekeel:upgrade` (dependency and
  framework upgrades with before/after evidence) and `/vibekeel:migrate` (rehearsed, reversible data migrations).
  `debug` now covers CI-only failures, `release` checks the docs, and `build` covers behaviour-preserving refactors.
- New agents: `vibekeel-change-analyst` (read-only impact tracing) and `vibekeel-journey-verifier` (checks features
  against the running app with evidence). All agents now keep "reviewed in source" and "verified by execution" apart.
- Fixed: the UI scanner reported wrong line numbers for CSS inside `<style>` tags and counted some issues twice.
- Docs: `docs/COMPATIBILITY.md` (what was verified, where and how), a "one bug, one blocked case, one allowed case"
  contribution guide, and a monorepo example.
- Secrets: quoted values with spaces (passphrases) are now redacted too, in `KEY="..."`, `--password "..."`,
  `export X='...'` and `key: "..."` forms.
- Pentest scope: a scan asks for your OK whenever **any** port it touches is a production port, including mixed
  lists like `-p 3000,443` and full port scans. A mix of staging and production ports is no longer wrongly denied.
- Guards no longer block literal examples: `'$(cat .env)'` in single quotes or `\$(...)` is text, not a command.
  Substitutions the shell really runs (unquoted or in double quotes) are still checked.
- `vibekeel doctor` now checks that each guard is attached to the right event and matcher before calling it
  active, and explains what's wrong when it isn't.
- The SEO crawl stops as soon as its request budget is used up, says how many queued URLs it skipped, and no
  longer reports those as broken links.

## 0.8.0
- New: four focused agents for Claude Code: `vibekeel-assessor` (maps an existing app with evidence), `vibekeel-reviewer`
  (fresh-context review and refutation), `vibekeel-security-auditor` (one per checklist area, in parallel) and
  `vibekeel-test-author` (tests from acceptance criteria, proven to fail first). The skills use them when available.
- New homepage: animated demos (with GIF versions for sharing), a how-it-works diagram and ready-to-copy prompts.
- New: `/vibekeel:new` starts an app from scratch: sizing questions, a short plan, a proven default stack per app
  type, the official generator, the production foundation (tests, CI with secret scan and dependency audit,
  `AGENTS.md`, guardrails) and a walking skeleton on staging before any feature work. `/vibekeel:start` now hands
  empty folders to it.
- Evidence gates are stricter. A gate no longer counts if it was recorded against uncommitted changes (even if
  they were later undone), if untracked files exist, if files changed while the checks ran, or outside a git
  repository. Check `node <vibekeel>/scripts/gate.js status` after updating.
- The launch decision is now recorded separately (`gate.js decide launch --go | --no-go`, with blockers and accepted
  risks), and production deploys need both passing checks and a `go` for the same commit. Action needed if you
  deploy from your agent: rerun `/vibekeel:launch-check` (or set `"deployRequireDecision": false`).
- Secrets are redacted by their exact detected span (passwords with punctuation, `KEY=` assignments, `--password=`
  flags, auth headers, whole private-key blocks), in commands, output and check names.
- All guards read commands through one shared parser, closing bypasses like `/bin/rm -rf ~`, `printenv API_KEY`,
  `curl --data=x`, `curl --request=POST`, `sudo git push --force` and `bash -c "..."`. The pentest scope now checks
  ports too (`nmap -p 8080` against a `localhost:3000` scope is denied). `find . -name "*.tmp" -delete` stays allowed.
- The installer keeps other hooks that share a group or file with vibekeel's, merges Copilot config instead of
  replacing it, writes atomically, and exits with an error if guards could not be installed.
- New: `vibekeel doctor` (skills installed vs guards active, proven with a live probe; config, `.gitignore` and gate
  checks) and `vibekeel scan <secrets|legal|ui|seo>` for CI.
- New: `npm run eval`, a reproducible guard evaluation (dangerous actions caught, false blocks, agreement across
  agent formats, latency), run in CI.
- New: a complete worked example (`examples/WALKTHROUGH.md`): a flawed app, its findings, fixes and recorded evidence.
- `safe-ai-features` now teaches server-held, single-use approvals bound to the exact action, user and expiry,
  instead of a `confirm: true` flag the model could set itself.
- The SEO crawler compares parsed origins, checks every redirect and sitemap URL, and caps requests and response size.
- README: precise claims, measured results and documented limits instead of broad comparisons.

## 0.7.0
- For maintainers: `npm run release -- <version | patch | minor | major>` bumps the version in every manifest, turns `## Unreleased` into the new version, runs the tests, and commits and tags the release (it never pushes).

## 0.6.0
- New: works beyond Claude Code. A native **Codex** plugin, plus an installer for **Cursor, GitHub Copilot, Gemini CLI,
  Antigravity, OpenCode and Windsurf**: `npx github:da-hash/vibekeel install --target <agent>`. Skills install as
  `/vibekeel-<skill>`; the guards run in Codex, Cursor, Copilot and Gemini. See the platform support table in the README.
- Where an agent can't pause to ask (Codex, Gemini), an "ask" becomes a deny that explains what needs the user's OK.
- Guard settings can now also live in `.vibekeel/config.json`, for projects that don't use Claude Code.
- New logo, icon and social preview image.
- Renamed from keel to **vibekeel**. Commands are now `/vibekeel:<skill>`, config lives in `.claude/vibekeel.json` and state in `.vibekeel/`.
- Docs: a full README with a FAQ and config reference, plus CREDITS, SECURITY, CODE_OF_CONDUCT, and GitHub issue and pull request templates (including one for guard false positives).
- The right-to-left profile in `/vibekeel:ui-design` is now language-neutral.

## 0.5.0
- New: `/vibekeel:seo` covers search and AI answers end to end: SEO, AEO, GEO, AI Overviews/AI Mode and search experience. Every recommendation is tagged by evidence, and a myths list keeps it from repeating outdated advice.
- New: an SEO scanner (`skills/seo/scripts/scan-seo.js`) that checks your codebase before deploy (client-only rendering, hash routing, noindex left in code, missing sitemap or metadata) and politely crawls your own site. It shows which search, AI-citation and AI-training crawlers your robots.txt allows.
- The launch check now includes SEO basics for public sites.

## 0.4.0
- New: the full path from idea to production. `/vibekeel:start` (works on half-built apps too, sizes the rigour as Level 1-3), `/vibekeel:plan`, `/vibekeel:design`, `/vibekeel:build`, `/vibekeel:debug`, `/vibekeel:test`, `/vibekeel:perf-check`, `/vibekeel:deploy`, `/vibekeel:launch-check` and `/vibekeel:operate`.
- New: `/vibekeel:pentest` for authorized testing of your own app on local or staging. A new guard denies security tools against anything outside the scope you list in .claude/vibekeel.json.
- New: evidence gates. `scripts/gate.js` records real check results against the exact commit, and a new guard asks before production deploys that have no passing launch gate.
- New: `/vibekeel:ui-design` and a much stronger `/vibekeel:ui-check`, with a UI code scanner and in-browser checks for touch targets, font sizes, keyboard focus and dialogs.
- Improved: `/vibekeel:qa-review`. Every finding now passes a 4-question gate and an independent refutation. It also catches weakened tests, silent failures and out-of-sync code paths, and says what to watch after release.
- Action needed (only if you deploy from Claude): run `/vibekeel:launch-check` before production deploys, or set "deployGate": false in .claude/vibekeel.json.

## 0.3.0
- New: `/vibekeel:legal-check` finds the everyday features that get new apps sued (signup without an age check, Google-hosted fonts, session replay recording what users type, marketing email without unsubscribe or postal address, subscriptions without renewal terms, uploads without a DMCA agent) and shows the code and the fix. It is a risk check, not legal advice.
- New: a compliance scanner (`skills/legal-check/scripts/scan-compliance.js`) that lists those signals with file and line, for CI too.

## 0.2.0
- New: `/vibekeel:security-audit` checks your whole app against a 27-point launch security checklist and gives you a scorecard with evidence and a fix-first list.
- New: a leaked-key scanner for your files and full git history (`skills/security-audit/scripts/scan-secrets.js`), redacted output, works in CI with `--json`.
- New guard: Claude can no longer hardcode an API key, token, private key or database password in source code; it is told to use an environment variable instead.
- protect-secrets now also stops `git add .env` (and other secret files).
- Action needed (only if your tests contain fake keys): add those paths to `"secretScanIgnore"` in `.claude/vibekeel.json`.

## 0.1.0
- First release: protect-secrets, protect-branch, guard-destructive and guard-live-writes guards; setup, qa-review, release, ui-check and safe-ai-features skills.
