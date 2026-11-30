# Security policy

vibekeel is a guardrail tool, so a way around a guard counts as a security bug.

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private reporting instead: go to the **Security** tab of this
repository and choose **Report a vulnerability**. Include:

- the guard or script involved, and the vibekeel version (`.claude-plugin/plugin.json`);
- the exact tool call or command that got through (use a fake secret, never a real one);
- your OS and shell (Bash, PowerShell, cmd).

You'll get a reply within 7 days. Fixes for confirmed bypasses ship as a patch release, and you'll be credited
in the changelog unless you'd rather not be.

## In scope

- A command or tool call that a guard should deny or ask about, but allows (for example, a way to read `.env`
  or commit to `main` that isn't caught).
- A scanner or the gate runner printing or storing a secret without redacting it.
- A guard or script that can be made to run code or touch files it shouldn't.

## Out of scope

- vibekeel is **not a sandbox**. A determined user, or an agent told to get around vibekeel on purpose, can disable it
  in config. Real isolation needs containers, scoped credentials and OS permissions.
- False positives (a guard blocking something legitimate). These matter too: please report them as normal
  issues using the false-positive template.
- Vulnerabilities in the third-party tools that skills suggest (nuclei, ZAP, Lighthouse and so on). Report those
  to their own projects.
