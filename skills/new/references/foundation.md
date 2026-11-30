# Foundation checklist (every new app, before features)

Tick each one with evidence (a command that passes, a file that exists). Adapt names to the stack.

## Repository
- [ ] `git init -b main`; first commit = untouched generator output; work on a branch from then on.
- [ ] `.gitignore`: dependencies, build output, `.env`, `.env.*`, `!.env.example`, `.vibekeel/gates/`, OS files.
- [ ] `.env.example` lists every variable the app reads, with empty values and a comment each.
- [ ] `README.md`: what it is, how to run it locally (exact commands), how to run tests.

## Code quality
- [ ] Formatter (Prettier / Ruff / Pint) and linter (ESLint / Ruff / PHPStan) with scripts: `lint`, `format`.
- [ ] Type checking on (`strict` in TypeScript; mypy/pyright in Python) with a `typecheck` script.
- [ ] Test runner with **one real test** that would fail if the app broke, and a `test` script.
- [ ] Web apps: one Playwright smoke test that loads the home page and signs in with a test account.

## CI (`.github/workflows/ci.yml`, from this skill's `templates/`)
- [ ] Runs on every push and pull request: install (locked), lint, type check, tests, build.
- [ ] Secret scan on the full history (vibekeel's scanner or gitleaks); the build fails on a finding.
- [ ] Dependency audit at high severity (`npm audit --omit=dev --audit-level=high`, `pip-audit`, `composer audit`).
- [ ] Branch protection on `main`: CI must pass before merging (GitHub → Settings → Branches).

## Agents and guardrails
- [ ] `AGENTS.md`: how to run, test and build; the rules; where secrets live. `CLAUDE.md` is just `@AGENTS.md`.
- [ ] `/vibekeel:setup` → `.vibekeel/config.json` (or `.claude/vibekeel.json`): protected branches and hosts,
      pentest scope left empty, deploy gate on.
- [ ] Guards active in the agent you use (`npx github:da-hash/vibekeel doctor`).

## Runtime
- [ ] Web/API: `GET /health` returns 200 and checks the database connection.
- [ ] Error tracking SDK added (Sentry or the host's), enabled by an env variable.
- [ ] Security headers and HTTPS-only cookies are the framework's defaults or set once in middleware.

## Evidence
- [ ] Commit, then record the gate: `gate.js run foundation --check "lint::..." --check "types::..." --check "tests::..." --check "build::..." --check "secrets::..."`.
