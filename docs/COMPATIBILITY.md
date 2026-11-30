# Compatibility record

What has actually been verified, where, and how. "Simulated" means the agent's documented hook payloads were fed
to the guards (see `tests/agents.test.js` and `npm run eval`); "live" means a real session of that agent.
**Please add a row** when you verify an agent, OS or shell, or when something breaks (see CONTRIBUTING.md).

| Agent (version) | OS | Shell | What was verified | How | Date | Result |
|---|---|---|---|---|---|---|
| Claude Code 2.1.332 | Windows 11 | Git Bash 5.2, PowerShell 5.1 | Guards deny `.env` reads, `cat .env`, hardcoded keys, commits on `main`, out-of-scope nuclei; deploy gate asks | live headless sessions | 2026-11-29 | ✅ |
| Claude Code 2.1.332 | Windows 11 | - | `claude plugin validate .` (skills, agents, hooks, manifests) | live | 2026-11-30 | ✅ |
| (any) | Windows 11 | Node 26.13 | 134 unit tests; eval 63/63 caught, 0/60 false blocks, 295/295 cross-format agreement | `npm test`, `npm run eval` | 2026-11-30 | ✅ |
| (any) | Ubuntu, macOS, Windows | Node 18, 22 | unit tests + eval | GitHub Actions matrix | per push | see CI |
| OpenAI Codex | - | - | hook payloads (`Bash`, `apply_patch`, MCP), output format, ask → deny | simulated | 2026-11-30 | ✅ simulated, live **not yet verified** |
| Cursor | - | - | `beforeShellExecution`, `beforeReadFile`, `beforeMCPExecution`, `preToolUse` | simulated | 2026-11-30 | ✅ simulated, live **not yet verified** |
| GitHub Copilot CLI | - | - | camelCase and snake_case payloads, top-level `permissionDecision` | simulated | 2026-11-30 | ✅ simulated, live **not yet verified** |
| Gemini CLI | - | - | `BeforeTool` payloads, `decision` output | simulated | 2026-11-30 | ✅ simulated, live **not yet verified** |
| Antigravity CLI | - | - | `toolCall` payloads | simulated | 2026-11-30 | 🧪 hooks not installed by the installer |

Hook formats were taken from each vendor's documentation in November 2026. `vibekeel doctor` re-checks an install
on your machine: it verifies the hook is attached to the right event and matcher, then probes it.
