# Examples

| Example | What it shows |
|---|---|
| [WALKTHROUGH.md](WALKTHROUGH.md) with [notes-app/](notes-app/) → [notes-app-fixed/](notes-app-fixed/) | A flawed app, its security / UI / SEO / legal findings, the fixes with regression tests, and the recorded evidence that clears a deploy |
| [monorepo/](monorepo/) | `vibekeel check` in a workspace: each package runs its own commands under its own profile (`apps/web` public, `packages/pricing` sensitive) |

Try them:

```bash
cd examples/notes-app-fixed && npm test
cd examples/monorepo && git init -q && git add -A && git commit -qm init && npx github:da-hash/vibekeel check
npx github:da-hash/vibekeel explain -- "rm -rf ~"        # from anywhere: what a guard would do, without running it
```
