---
name: upgrade
description: Upgrade dependencies, a framework or the runtime safely after launch - baseline checks first, the official migration guide for each version jump, one step at a time, compatibility checks, and before/after evidence. Never treats an automatic fix (npm audit fix --force, codemods, bots) as proof that the app still works. Use for dependency updates, security advisories, framework or Node/Python/PHP version upgrades, or when asked to "update everything".
argument-hint: "[package, framework or runtime, and target version; or 'audit' for security updates]"
---

# Upgrade safely

Upgrades break apps quietly: a changed default, a removed API, a transitive dependency. The rule: **prove the app
works before, change one thing, prove it works after.** Input: `$ARGUMENTS`.

## 1. Baseline (before touching anything)

- Commit or stash everything; work on a branch (`upgrade/<what>`).
- Record the starting evidence: `node "<vibekeel>/scripts/gate.js" run upgrade-before --check "..."` with the
  project's real commands, or `vibekeel check --gate upgrade-before`. If the baseline already fails, stop and
  fix or record that first: otherwise you can't tell what the upgrade broke.
- Note current versions (lockfile, runtime) and what the app does at the edges you'll touch (a quick manual
  run of the main journey, or the e2e smoke test).

## 2. Plan the path

- List what's outdated and why it matters: `npm outdated`, `pnpm outdated`, `pip list --outdated`,
  `composer outdated`, security advisories (`npm audit --omit=dev`, `pip-audit`, `composer audit`).
- Prioritise: security fixes with a reachable vulnerable path first, then what's blocking you, then the rest.
- For each **major** jump (framework, ORM, auth, test runner, runtime), read the **official** upgrade guide and
  changelog for every version in between. List the breaking changes that apply to this code (search for each
  removed or renamed API).
- Order the steps: runtime and tooling first, then the framework, then libraries that depend on it. One major
  version at a time; never several majors in one jump.

## 3. Upgrade in small steps

For each step:

1. Change one thing (one package or one tightly coupled group) to an **explicit version**.
2. Apply the guide's required changes. Run official codemods if they exist, then **read their diff**: a codemod
   is a starting point, not a verification.
3. Run the full checks. Fix forward or roll back that one step.
4. Commit with the from → to versions in the message.

Rules:
- **Never use `npm audit fix --force`** (or the equivalent) as the fix. It can install versions outside your
  declared ranges, including new major versions with breaking changes. Upgrade the package deliberately instead.
- Don't loosen version ranges or delete the lockfile to make an install succeed.
- If a dependency is abandoned, propose a replacement; don't silently fork or vendor it.
- Keep the lockfile committed; CI must install from it (`npm ci`, `pnpm install --frozen-lockfile`, `uv sync --locked`).

## 4. Check compatibility

- Runtime: the version in `engines`, `.nvmrc`, `python_requires`, Docker images, CI and the host all match.
- Peer dependencies and plugins: no peer warnings left; plugins support the new major.
- Build output and bundle size (for web apps, compare before/after with `/vibekeel:perf-check`).
- Config defaults that changed (security headers, cookies, caching, strict modes): check each one from the guide.

## 5. After: prove it

- `vibekeel check --gate upgrade-after` (or the gate runner with the same checks as the baseline), plus the e2e
  smoke test or a manual run of the main journey.
- Report before → after: versions, which checks passed in each, what changed in behaviour, anything deferred.
- Deploy through staging first; watch errors for a day (`/vibekeel:operate`).

```
## Upgrade: <what> <from> → <to>
| Step | From → to | Guide followed | Code changes | Checks after |
## Evidence: upgrade-before (commit …) vs upgrade-after (commit …)
## Deferred (and why)
```
