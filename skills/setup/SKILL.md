---
name: setup
description: Set up or upgrade this project for coding agents (Claude Code, Codex, Cursor, Copilot, Gemini) - write a CLAUDE.md / AGENTS.md that captures how changes are made here (the flow, the checks, the safety rules, the conventions) and a .claude/vibekeel.json for the guardrails. Use when the person asks to set up vibekeel, set up Claude for this repo, or improve their CLAUDE.md.
disable-model-invocation: true
argument-hint: "[optional: folder to set up, default is the project root]"
---

# Set up this project for Claude

Goal: a CLAUDE.md a new teammate (human or Claude) could follow on day one, and guardrails that match this
project. Short and specific beats long and generic: every line must be something Claude would get wrong
without it.

Target folder: `$ARGUMENTS` if given, otherwise the project root.

## 1. Learn the project (read, don't ask)

Work out, from the files, before asking anything:

- **What it is**: README, package manifests (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `*.csproj`), top-level folders.
- **How to run, test, type-check, lint and build**: scripts in the manifests, `Makefile`, CI config (`.github/workflows`, `bitbucket-pipelines.yml`, `.gitlab-ci.yml`). Prefer the exact command CI runs.
- **How changes flow**: default branch, branch naming (`git branch -a`, recent `git log --oneline -30`), commit message style, PR template, changelog or "what's new" file, version source.
- **Live systems**: API clients and base URLs in code and `.env.example` (never open `.env`). These become `protectedHosts`. MCP servers in `.mcp.json` whose tools create or change things become `protectedTools`.
- **Conventions you can see**: folder per feature, naming, styling approach (theme variables, CSS modules), error-message style, how config and secrets are loaded.
- **Existing guidance**: `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `.cursorrules`, `.github/copilot-instructions.md`. Keep what is right; never silently drop a rule.

Monorepo or several apps? Write one short root CLAUDE.md for what is shared, plus one per app for its own
rules. If the repo has `AGENTS.md` and no `CLAUDE.md`, create a `CLAUDE.md` whose first line is
`@AGENTS.md` and put only Claude-specific additions below it, so other agents keep working. If the team uses
more than one agent (Codex, Cursor, Copilot, Gemini…), write the shared instructions to `AGENTS.md` instead and
make `CLAUDE.md` just `@AGENTS.md`; for Gemini CLI, note that `.gemini/settings.json` needs
`"context": {"fileName": ["AGENTS.md", "GEMINI.md"]}` to read it.

## 2. Write CLAUDE.md

Start from [templates/CLAUDE.md](templates/CLAUDE.md) (in this skill's folder). Fill every section with this project's real
commands and rules; delete a section rather than leave it generic. Rules:

- Commands exactly as they run, in code blocks. If a check is slow, say which fast one to run while working.
- Write rules as instructions with the reason when it isn't obvious ("Restart the backend after changing `server/`; it does not reload by itself").
- Safety rules first and concrete: which systems are live, what needs the person's confirmation, where secrets live.
- No content that duplicates the README; link to it.
- Aim for under 150 lines. Long files get skimmed by people and diluted for Claude.

## 3. Write .claude/vibekeel.json

Start from [templates/vibekeel.json](templates/vibekeel.json). Fill in:

- `protectedBranches`: the default branch and any release branches.
- `protectedHosts`: hosts of the live systems you found (e.g. `*.atlassian.net`, `api.stripe.com`). Leave out localhost and test sandboxes.
- `protectedTools`: MCP write tools, as globs.
- `secretFiles` / `allowFiles`: only if this project names secret files unusually.
- `secretScanIgnore`: test-fixture folders that hold fake keys on purpose, if any.
- `pentest.targets`: leave empty unless the person names their own local/staging environments to security-test.
- `deployGate`: keep `true` so production deploys need a passing `/vibekeel:launch-check` (checks + a `go` decision) for the exact commit.

Also make sure `.gitignore` has `.env`, `.env.*` (but not `!.env.example`) and `.vibekeel/gates/`: gate evidence is
tied to a commit, so it must never be committed.

## 4. Show, then save

Show the person both files and a 3-5 line summary of what you inferred and anything you were unsure of
(ask those questions now, in one message). Write the files after they agree. Never commit on their behalf
unless asked.

## 5. Suggest the next step

If the project has no CI running its checks, say so in one line: the rules in CLAUDE.md are only as strong
as what enforces them.
