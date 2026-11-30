---
name: release
description: Release the current change - add a plain-language "what's new" entry, bump the version, run the full checks, and commit with the project's release message. Stops if any check fails. Use only when the person asks to release, ship or bump the version.
disable-model-invocation: true
argument-hint: "[patch | minor | major] [optional: app folder in a monorepo]"
---

# Release

Arguments: `$ARGUMENTS` (bump level and/or app folder). Follow the project's own release steps in CLAUDE.md
if it has them; they win over this skill. Otherwise:

## 1. Find how this project releases

- **Version source**: `package.json`, `pyproject.toml`, `Cargo.toml`, `*.csproj`, `VERSION`, a version constant. In a monorepo, each app may have its own; bump only the app(s) that changed.
- **Changelog**: `CHANGELOG.md`, a "what's new" list in the code, `docs/releases/`, GitHub release notes. Copy the existing format exactly.
- **Release commit format**: look at `git log --oneline -50` for previous release commits.
- **Checks**: the full check command from CLAUDE.md or CI.

If there is no changelog and no version, say so and ask whether to add them; don't invent a process.

## 2. Decide the bump

Use the argument if given. Otherwise: **patch** for fixes and small changes, **minor** for a new feature,
page or command, **major** only for breaking changes, and only if the person confirms.

## 3. Write the entry for the people who use it

Read the commits and diff since the last release. Write what changed **for the user**, not for developers:

- Plain words a user understands: what changed and what to do. "Exports now include the date column", not "refactor ExportService".
- Start a line with **"Action needed:"** if they must do something (new setting, re-login, migration).
- Leave out internal refactors and test changes unless they change behaviour.
- Put the entry at the top, in the file's existing format and quoting style.

## 4. Bump and check

1. Bump using the ecosystem's tool when there is one (`npm version <level> --no-git-tag-version`, `poetry version <level>`, `cargo set-version --bump <level>`), otherwise edit the version line.
2. Run the full checks, and any test that ties the changelog to the version.
3. **If anything fails, stop.** Report the failure output. Don't commit, don't push, don't "fix" by skipping a test.

### Documentation check

Before committing the release, check that users won't trip over stale docs:
- The README's install and usage commands still work as written (run them, or run the examples they show).
- New settings, environment variables, flags and commands are documented, with defaults.
- Anything removed or renamed is listed under **Action needed** with what to do instead.
- Version numbers in docs, badges and example snippets match the new version.
- Links in the changed docs resolve (no moved files, no dead anchors).

## 5. Commit

Commit the version, changelog and release-only changes with the project's format (default:
`Version X.Y.Z: <short summary>`). Don't push, tag or merge unless the person asks; then follow CLAUDE.md
for how (fast-forward, PR, tag).

## 6. Report

Old → new version, the entry as written, checks run with results, and the commit SHA. List anything
that still needs a human: docs or guides to update, screenshots to retake, announcements.
