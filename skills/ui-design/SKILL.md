---
name: ui-design
description: Build UI right from the start, or fix an existing UI at the root - a small token system (colours, type scale with a 12px floor, spacing, radii, z-index, breakpoints), theming that works in light and dark by construction, a handful of shared components (button, field, dialog, toast, confirm) with every state, accessibility built in, responsive patterns, domain profiles (POS/kiosk, RTL languages, dashboards, public sites), and a step-by-step path for retrofitting tokens into an app full of hard-coded colours and overrides. Use when creating pages or components, setting up styling, adding dark mode, or cleaning up inconsistent UI.
argument-hint: "[what you're building, or 'retrofit' for an existing app, or a profile: pos | rtl | dashboard | public]"
---

# UI design

Most UI problems come from the same few root causes: colours hard-coded everywhere (so dark
mode becomes patches), no type or spacing scale (so 9px text and 20 breakpoints creep in), and no shared
components (so every dialog, button and confirmation behaves differently). Fix the roots and the symptoms stop.
Input: `$ARGUMENTS`. Check the result with `/vibekeel:ui-check`.

## 1. Tokens first (one file, defined once)

Use what the project already has (Tailwind theme, CSS variables, a component library like shadcn); add only
what's missing. Every value a component uses comes from here:

```css
:root {
  /* colour: semantic names, never "blue-500" in components */
  --bg: #ffffff; --surface: #f7f7f8; --text: #16181d; --muted: #5b6270; --border: #e3e5ea;
  --primary: #2563eb; --primary-text: #ffffff; --danger: #dc2626; --success: #16a34a; --warning: #b45309;
  --focus: #2563eb;
  /* type: 12px floor; body 16px on mobile inputs (stops iOS zoom) */
  --text-xs: 12px; --text-sm: 14px; --text-md: 16px; --text-lg: 20px; --text-xl: 24px; --text-2xl: 32px;
  /* spacing (4px steps), radii, shadows */
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-6: 24px; --space-8: 32px;
  --radius-sm: 6px; --radius-md: 10px; --radius-lg: 16px;
  /* layers: one scale, no z-index: 9999 */
  --z-dropdown: 10; --z-sticky: 20; --z-overlay: 40; --z-modal: 50; --z-toast: 60;
}
/* breakpoints: 640 / 1024 / 1280 - three is enough */
```

Rules: no hex/rgb colours outside the token file; no font size below 12px (14px for body text); no `!important`
except utilities that must win by design; no z-index outside the scale. Enforce with a linter if the project
has one (stylelint `color-no-hex` outside the token file; ESLint `jsx-a11y`).

## 2. Theming that can't break

- Dark mode = **the same tokens with different values**, not override rules on components:
  ```css
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #0d0f13; --text: #e8eaee; ... } }
  :root[data-theme="dark"] { --bg: #0d0f13; --text: #e8eaee; ... }
  ```
- Default follows the device (`prefers-color-scheme`); a toggle stores the choice and sets `data-theme` on `<html>`
  **before first paint** (tiny inline script in `<head>`) so there's no flash.
- Set `color-scheme: light dark`, and update `<meta name="theme-color">` when the theme changes.
- Check every colour pair for contrast in **both** themes: text ≥ 4.5:1, large text and UI parts (borders of inputs,
  focus rings, icons that carry meaning) ≥ 3:1.
- If dark mode isn't wanted, don't ship half of one: delete unused `.dark` styles.

## 3. Shared components with every state

Build (or use the library's) once, reuse everywhere:

| Component | Must have |
|---|---|
| **Button** | variants primary / secondary / ghost / **danger**; loading (spinner + disabled, no double submit); disabled with a reason in a tooltip; icon-only buttons get `aria-label`; min 44×44 on touch |
| **Field** | visible `<label for>` (placeholder is a hint, not a label); help text; error message tied with `aria-describedby`, shown next to the field, saying how to fix it; required marked in text, not colour only |
| **Dialog** | native `<dialog>` or a library dialog: `role="dialog"`, `aria-modal`, title, focus moves in, **Escape closes**, focus returns to the trigger, background doesn't scroll |
| **Confirm** | for destructive actions: names the thing and the consequence ("Delete invoice #1042? This can't be undone."), the danger button says the action ("Delete invoice", not "OK"). For quick reversible actions prefer **Undo** in a toast. Never bare `confirm()` |
| **Toast** | `aria-live="polite"` (errors `assertive`); success may auto-dismiss, **errors stay until dismissed**; on the toast layer, above modals |
| **Empty / loading / error** | every list and page: worded empty state with the next action, skeleton or spinner after ~300ms, error with what happened and a retry |

Clickable things are `<button>` (actions) or `<a href>` (navigation) - never a `div` with `onClick`. Whole-row
clicks: put a real link in the row and let the row style follow it. Decorative icons get `aria-hidden="true"`.
Active navigation uses `aria-current="page"` plus a non-colour cue (bar, weight, icon). Toggles that expand use
`aria-expanded`.

## 4. Accessibility baseline

`<html lang="…">`; one `h1` per page and headings in order; visible focus everywhere (`:focus-visible` ring using
`--focus`, never `outline: none` without a replacement); **zoom allowed** (no `user-scalable=no` or `maximum-scale=1`);
images have `alt` (empty `alt=""` for decorative); colour never the only signal; motion respects
`prefers-reduced-motion`; forms work with keyboard only and announce errors.

## 5. Responsive patterns

Design phone-first at 390px wide. Tables become cards (or a horizontally scrollable wrapper with the first column
sticky) below 640px. Use safe-area insets for fixed bars (`env(safe-area-inset-bottom)`). Inputs 16px on mobile.
No fixed widths on containers; `min-width: 0` on flex children that hold text. Long words and URLs wrap
(`overflow-wrap: anywhere`).

## 6. Assets and loading

Self-host fonts (`@fontsource/*` or `next/font`), `font-display: swap`, preload the main one; never `@import` fonts in
CSS. Images at the displayed size in modern formats with width/height set. Favicons and icons small (SVG or
< 20 KB PNG). Build Tailwind (no Play CDN in production). Generate QR codes, charts and avatars locally, not via
third-party URLs (they fail offline and leak data).

## 7. Profiles

- **pos / kiosk**: 44-48px targets at **every** width (touchscreens can report a fine pointer), no hover-only
  affordances or hover transforms on tap targets, full keyboard/scanner flows with visible shortcuts, offline state
  always visible with pending count, receipt print CSS, big readable totals, destructive actions (void, refund,
  clear cart) confirmed or undoable and logged.
- **rtl** (Arabic, Persian, Hebrew and other right-to-left languages): mark mixed text with `lang` and `dir`
  (`<span lang="ar" dir="rtl">`), use logical CSS properties (`margin-inline-start`, `padding-inline`,
  `inset-inline-end`) so layouts mirror, a font with proper script support (e.g. the matching Noto family), slightly
  larger size and line height for complex scripts, and test numbers and dates in both directions.
- **dashboard / internal tool**: density is fine but the 12px floor still applies; 24px minimum targets on desktop;
  sticky table headers; filters that persist; numbers right-aligned in tabular figures (`font-variant-numeric:
  tabular-nums`); explain every icon and pill with a tooltip.
- **public / marketing**: server-rendered pages and per-page metadata (`/vibekeel:seo`), performance budgets
  (`/vibekeel:perf-check`), legal basics (`/vibekeel:legal-check`: fonts, consent), trust signals (contact, privacy, clear
  pricing), social preview tags.

## 8. Retrofit an existing app (`retrofit`)

Don't rewrite. Move the roots one step at a time, each step a small PR that changes nothing visually:

1. Run `node "<vibekeel>/skills/ui-check/scripts/scan-ui.js" .` and record the baseline numbers.
2. **Extract tokens**: list the distinct colours actually used (most apps have 15-40 that should be ~12), map each
   to a semantic token, define them in one file with light and dark values.
3. **Replace by file**, highest-traffic pages first: hex/palette classes → tokens. Delete the matching dark-mode
   override rules as each area moves over. Watch `!important` and duplicate-selector counts fall.
4. **Shared components**: introduce Button, Field, Dialog, Confirm, Toast; replace ad-hoc versions as you touch them.
   Replace bare `confirm()` and clickable divs here.
5. **Floors**: bump text below 12px, fix focus rings, re-enable zoom, label inputs - these are quick, high-value wins
   to do early.
6. Re-run the scan after each step and keep the before/after numbers in the PR description. Add a lint rule once an
   area is clean so it stays clean.
