---
name: ui-check
description: Check a web UI the way users experience it - a code scan for the mistakes that keep recurring (hard-coded colours, dark mode that is bolted on or can't turn on, tiny text, zoom disabled, clickable divs, unlabelled inputs, unnamed icon buttons, removed focus rings, unconfirmed destructive actions), then real browser checks in light, dark and phone width (screenshots, touch-target sizes, computed font sizes, keyboard focus, dialogs, accessibility scan). Use after changing a page, component or styles, before launch, or when asked how something looks.
argument-hint: "[URL or route; 'scan' for the code scan only; default: the app's local dev URL]"
---

# UI check

Claude can't see a page by reading its code, and screenshots alone miss what keyboard and screen-reader
users hit. So: scan the code, then check the rendered page. Input: `$ARGUMENTS`.
For building UI the right way from the start, see `/vibekeel:ui-design`.

## 1. Code scan

```bash
node "<this skill's folder>/scripts/scan-ui.js" .      # --json for machine-readable output
```

It reports counts with file:line examples. Read each example in context before acting: it's pattern
matching. What the numbers mean:
- **Hard-coded colour share** above ~10% → dark mode and theming will keep breaking. Move colours to tokens.
- **"Dark mode can never turn on"** → dark styles exist but nothing switches them on: wire up a toggle plus
  `prefers-color-scheme`, or delete the dead code.
- **Dark-mode override rules / many `!important` / repeated selectors** → dark mode was bolted on as patches.
  Every new colour will create a new gap. Fix at the root with semantic tokens.
- **z-index or breakpoint sprawl** → define a scale (e.g. z: base 0, dropdown 10, sticky 20, overlay 40,
  modal 50, toast 60; breakpoints: 640 / 1024 / 1280).

## 2. Browser checks

Start the app if it isn't running (stop it after if you started it). Save output in a git-ignored or scratch
folder, never in the source tree. Use the project's Playwright if it has one, otherwise `npx -y playwright@latest`.

**Screenshots**, four per key page:
```bash
npx -y playwright@latest screenshot --full-page --viewport-size=1440,900 --color-scheme=light <url> light-desktop.png
npx -y playwright@latest screenshot --full-page --viewport-size=1440,900 --color-scheme=dark  <url> dark-desktop.png
npx -y playwright@latest screenshot --full-page --viewport-size=390,844  --color-scheme=light <url> light-phone.png
npx -y playwright@latest screenshot --full-page --viewport-size=390,844  --color-scheme=dark  <url> dark-phone.png
```
If the app switches theme with its own setting instead of `prefers-color-scheme`, set it in a short script first
(localStorage key, `data-theme`, `.dark` class or the toggle). If the dark screenshot looks the same as light,
that's a finding.

**Measurements**: run [references/browser-checks.js](references/browser-checks.js) in the page at phone width
(Playwright `page.evaluate`) to list:
- touch targets under 44×44 px (24×24 for dense desktop-only tables);
- text whose computed size is under 12 px;
- buttons and links with no accessible name; inputs with no label;
- images without alt; elements with a click handler that can't be reached with Tab.

**Keyboard**: press Tab through the main flow. Every interactive element must be reachable, in a sensible order,
with a **visible** focus ring (contrast ≥ 3:1 against its background). Open each dialog: focus moves into it,
Escape closes it, focus returns to the trigger.

**Automated accessibility**: `npx -y @axe-core/cli <url> --exit` (it catches roughly a third of issues; the
checks above cover more).

**States**: if the change touches them, capture loading, empty, error and success states (mock or trigger them),
and a long-content case (long names, 100 rows, missing images).

## 3. Look at every screenshot (open them with Read)

Report only what you actually see:
- **Layout**: overlap, cut-off text, horizontal scroll on phone, things off-screen, misalignment.
- **Dark mode**: white boxes, dark-on-dark text, invisible borders or icons, logos without a dark version.
- **Readability**: low contrast, tiny text, truncated labels without a tooltip.
- **Hierarchy**: is the main action obvious? Destructive actions visually distinct and away from primary ones?
- **Consistency**: different button styles or spacing for the same thing on one screen.

## 4. Report

```
## UI check: <page(s)> · <date>
Code scan: <key numbers + top issues with file:line>
| Check | Light desktop | Dark desktop | Light phone | Dark phone |
Findings (high first): problem · where (file:line or screenshot + element) · who it affects · fix
Passed: <what was checked and fine>
```

Fix only if asked; then re-run the same checks to prove it. Rules for fixes are in `/vibekeel:ui-design`.
