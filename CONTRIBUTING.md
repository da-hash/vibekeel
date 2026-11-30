# Contributing

Agent-neutral working rules for this repo are in [AGENTS.md](AGENTS.md).

vibekeel stays small on purpose. Before opening a PR, check your idea against the bar:

1. **It prevents a real mistake or saves real time.** Link an issue or describe the time Claude got it wrong.
2. **It isn't already in Claude Code.** No re-implementing `/code-review`, `/security-review`, plan mode, memory, `/init` or permissions.
3. **It's general.** It helps most projects, not one stack. Stack-specific packs belong in their own plugin.
4. **It's small and readable.** No dependencies. A new guard is one file with a pure `evaluate()` and tests.

## The quickest useful contribution: one bug, one blocked case, one allowed case

Found a guard that let something dangerous through, or blocked something normal?

1. **Reproduce it without running anything:** `npx github:da-hash/vibekeel explain -- "<the command>"`
   (secrets are redacted in the output, so you can paste it into the issue).
2. **Add two cases to `evals/cases.js`:** the command that must be caught (with `expected: 'deny'` or `'ask'`)
   and a similar command that must stay allowed. Without the second, a fix tends to over-block.
3. **Fix it** in the guard (usually through the shared parser in `hooks/lib/common.js`) and run
   `npm test && npm run eval`. Both must pass: 0 misses, 0 false blocks.

Verified vibekeel on an agent, OS or shell? Add a row to [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) with the
versions and date. Live results from Codex, Cursor, Copilot and Gemini sessions are the most wanted.

## Guards

- Read commands with `segments()` from `hooks/lib/common.js` (never split strings yourself), so paths, wrappers and
  inner shells are handled the same way everywhere.
- Add every case you fix to `evals/cases.js` (dangerous **and** must-stay-allowed) and run `npm run eval`.
  Sanitized payloads captured from real agent sessions are especially welcome.

- Return `null` (allow), `{ decision: 'ask', reason }` or `{ decision: 'deny', reason }`.
- **Prefer `ask` over `deny`** unless the action is catastrophic or never legitimate for an agent.
- Write the reason for Claude: what was blocked, and what to do instead.
- False positives cost trust. Add tests for the commands that must stay allowed, not only the ones you block.
- Never throw: `guard.js` treats errors as allow, but don't rely on it.
- Register it in `hooks/guard.js` and document it in the README table.

## Skills

- One job per skill, with a `description` that says what it does and when to use it.
- Instructions, not essays: steps Claude follows and rules it would otherwise get wrong.
- Put long reference material in `references/` next to `SKILL.md` and link to it.
- Set `disable-model-invocation: true` for anything that changes the repo (commits, releases).

## Checks

```bash
npm test
claude plugin validate .
```

CI runs the tests on Windows, macOS and Linux with Node 18 and 22. Changes to how another agent is supported go in `hooks/lib/agents.js` (hook formats) or `scripts/install.js` (file locations), with tests in `tests/agents.test.js`.

## Releasing (maintainers)

1. Put the changes under `## Unreleased` at the top of `CHANGELOG.md`, in plain words for users.
2. `npm run release -- patch` (or `minor`, `major`, or an exact version like `0.7.0`). Add `--dry-run` to preview.
   It bumps all four manifests and the reusable workflow's checker pin, renames the changelog section, runs the tests, then commits and tags.
3. `git push && git push origin v<version>`, then draft the GitHub release from the tag and paste the notes it printed.
