# Walkthrough: a flawed app, its findings, the fixes, and the evidence

One small app taken through the vibekeel loop: find → fix → prove. Everything below was produced by running
the commands shown (output trimmed only where marked). Both apps are plain Node with no dependencies.

- [`notes-app/`](notes-app/): a tiny notes app with mistakes that vibe-coded apps commonly ship with.
- [`notes-app-fixed/`](notes-app-fixed/): the same app after the fixes, with a regression test for each finding.

## 1. Find

### Security review (`/vibekeel:security-audit`, `/vibekeel:pentest` on localhost)

These came from reading the code and probing the running app on `localhost` (in scope):

| # | Finding | Evidence | Severity |
|---|---|---|---|
| 1 | **Any signed-in user can read anyone's note** by changing the id (IDOR) | `server.js:42` looks the note up by id only. Probe: as `ana`, `GET /api/notes/2` → `200 "Bank PIN reminder"` (Ben's note) | High |
| 2 | **Stored XSS**: a note title is saved as-is and shown with `innerHTML` | `server.js:49-51`, `public/index.html:29` (`li.innerHTML = '<b>' + n.title + '</b>'`) | High |
| 3 | **One malformed request crashes the whole server** | `POST /api/notes` with body `{bad` → `SyntaxError` thrown in `readBody`, outside the `try`: the process exits | High |
| 4 | Errors send stack traces to the browser | `server.js:56` returns `err.stack` | Medium |

### Scanners (`npx github:da-hash/vibekeel scan ui|seo|legal notes-app`)

```
$ vibekeel scan ui notes-app
Colours: 3 hard-coded + 0 raw palette classes vs 0 token uses (100% hard-coded - move to tokens)
[high] Zoom disabled in viewport meta: 1
[high] Inputs without a label or aria-label: 1
[medium] Hard-coded colours outside token definitions: 3
[medium] Focus outline removed (outline: none/0, outline-none): 2
[medium] Text smaller than 12px: 1
[medium] innerHTML / dangerouslySetInnerHTML with dynamic values: 1
[medium] <html> without lang: 1

$ vibekeel scan seo notes-app
Pages checked: 1 · score 76/100 · low 4, medium 5, info 2
- [medium] sitemap: no sitemap.xml found
- [low] robots.txt: no robots.txt

$ vibekeel scan legal notes-app
- Google Fonts loaded from Google servers: 1
- Privacy policy: none found
```

The UI scanner's `innerHTML` finding points at the same line as security finding 2: two independent checks
agreeing.

## 2. Fix

| # | Fix | Where |
|---|---|---|
| 1 | The owner is part of the lookup; someone else's note returns the same 404 as a missing one | `notes-app-fixed/server.js` (`n.id === id && n.owner === user`), and every `/api/` route needs a user |
| 2 | Titles validated on the server (1-200 chars); the page renders with `textContent` | `server.js`, `public/index.html` |
| 3 | Body size limit and JSON parsing inside the error path: bad input → `400`, never a crash | `readBody` in `server.js` |
| 4 | Details logged on the server; the browser gets "something went wrong" | error handler in `server.js` |
| UI | Labels for every input, icon button named, zoom allowed, `lang`, 14px+ text, visible focus, colour tokens with dark mode | `public/index.html` |
| SEO / legal | `robots.txt`, `sitemap.xml`, title/description/canonical, a privacy page, system font instead of Google-hosted | `public/` |

Each finding got a regression test that fails on the old code (`notes-app-fixed/checks.js`).

## 3. Prove

```
$ vibekeel scan ui notes-app-fixed
Colours: 0 hard-coded + 0 raw palette classes vs 4 token uses (0% hard-coded)
(no findings)

$ vibekeel scan seo notes-app-fixed
Pages checked: 2 · score 95/100 · info 3, low 7, medium 1      (was 76; what's left: no og:image / JSON-LD,
                                                                short text, a missing canonical on /privacy)
$ vibekeel scan legal notes-app-fixed
- Google Fonts loaded from Google servers: none found
```

Then the evidence gate, on a clean commit (`/vibekeel:launch-check` runs this):

```
$ node <vibekeel>/scripts/gate.js run launch --check "tests::npm test" --check "secrets::node <vibekeel>/skills/security-audit/scripts/scan-secrets.js . --history"
- tests ... pass (1s)
- secrets ... pass (1s)

Gate "launch": PASSED for 0373414
Evidence: .vibekeel/gates/launch.json

$ node <vibekeel>/scripts/gate.js decide launch --go \
    --accept "SEO low items (no og:image, no JSON-LD): private app, not marketed" \
    --accept "demo sign-in via header: replace with real auth before any real users"
Decision "launch": GO for 0373414
Accepted risks:
  - SEO low items (no og:image, no JSON-LD): private app, not marketed
  - demo sign-in via header: replace with real auth before any real users

$ node <vibekeel>/scripts/gate.js verify launch --decision
OK: the "launch" gate passed for commit 0373414 and "launch" is a go for commit 0373414
```

Now a production deploy command runs without the guard asking. Change one file and the clearance is gone:

```
$ echo "// tweak" >> server.js
$ node <vibekeel>/scripts/gate.js verify launch --decision
NOT OK: there are uncommitted or untracked changes since the "launch" gate (server.js)
```

The recorded evidence (`.vibekeel/gates/launch.json`, trimmed) keeps the exact commit, whether the tree was
clean and stable, each command, its exit code and the last lines of output, with secrets redacted:

```json
{
  "gate": "launch", "passed": true, "commit": "037341461837eb259ea5719336e41f3310e1fd3c",
  "branch": "release", "dirty": false, "stable": true,
  "checks": [
    { "name": "tests", "command": "npm test", "exitCode": 0, "durationMs": 1251,
      "outputTail": "✔ finding 1 (IDOR): a user cannot read another user's note by id ..." }
  ]
}
```

## Try it

```bash
cd examples/notes-app && node server.js          # the flawed version on http://localhost:3000
cd examples/notes-app-fixed && npm test          # the four regression checks
```
