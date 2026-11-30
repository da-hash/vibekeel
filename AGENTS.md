# Working on vibekeel

Instructions for any coding agent (and human) changing this repository.

## What this is
A plugin of skills (`skills/<name>/SKILL.md`), pre-tool guards (`hooks/`), an evidence-gate runner
(`scripts/gate.js`), an installer for other agents (`scripts/install.js`) and dependency-free scanners
(`skills/*/scripts/`). Node 18+, **no npm dependencies**: keep it that way.

## Checks (run before every commit)
```bash
npm test                    # node:test, must pass on Windows, macOS and Linux
claude plugin validate .    # if Claude Code is installed
```

## Rules
- Guards must **fail open** (never throw, never block on their own errors) and stay fast: one process per tool call.
- Every guard change needs tests for what it blocks **and** for what must stay allowed.
- Agent formats live only in `hooks/lib/agents.js`. Guards read one internal shape (Claude Code tool names);
  add new agents there, with tests in `tests/agents.test.js`.
- Skills: one job each, steps not essays, long material in `references/`. Refer to other skills as
  `/vibekeel:<skill>` and to the plugin root as `<vibekeel>`: the installer rewrites both for each agent.
- Never put real secrets in tests: build fake keys from pieces at runtime (see `tests/secrets.test.js`).
- No personal data, company names or private project details in code, tests or examples.
- Releases: `npm run release -- <version>` (see CONTRIBUTING.md); never bump versions by hand.
- Update `CHANGELOG.md` under `## Unreleased` (plain language, user-facing) and the README when users will notice a change.
