'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scan } = require('../skills/ui-check/scripts/scan-ui');

function makeApp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-ui-'));
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return dir;
}
const n = (r, k) => r.checks[k].count;

// Common UI mistakes in one small app.
const BAD = {
  'index.html': '<!DOCTYPE html>\n<html>\n<head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">\n<script src="https://cdn.tailwindcss.com"></script>\n<meta name="theme-color" content="#0B1120"></head>',
  'src/styles.css': ':root { --bg: #ffffff; --text: #111111; }\n.dark { --bg: #000; }\n@import url("https://fonts.googleapis.com/css2?family=Inter");\n.card { background: #f8fafc; color: #334155; font-size: 10px; }\n.badge { font-size: .6rem; }\nbutton:focus { outline: none; }\n.a { z-index: 10 }\n.b { z-index: 50 }\n.c { z-index: 999 }\n@media (max-width: 760px) { .x { color: red } }\n@media (max-width: 761px) { .y { color: blue } }\n.box { max-width: 1200px; }',
  'src/App.jsx': [
    '<div className="row" onClick={() => open(item)}>{item.name}</div>',
    '<input placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />',
    '<Button size="icon" variant="ghost"><Trash2 /></Button>',
    '<button onClick={() => { if (confirm("Delete?")) remove() }}>Delete</button>',
    '<i class="fa fa-home"></i>',
    '<p className="text-[9px]">tiny</p>',
    '<span>مرحبا</span>',
    'el.innerHTML = "<b>" + item.label + "</b>";',
  ].join('\n'),
  'public/favicon.png': Buffer.alloc(80 * 1024, 1),
};

// The same app done right.
const GOOD = {
  'index.html': '<!DOCTYPE html>\n<html lang="en">\n<head><meta name="viewport" content="width=device-width, initial-scale=1"></head>',
  'src/styles.css': ':root { --bg: #ffffff; --text: #111111; --z-modal: 50; }\n@media (prefers-color-scheme: dark) { :root { --bg: #0b0b0b; } }\n.card { background: var(--bg); color: var(--text); font-size: 14px; }\nbutton:focus-visible { outline: 2px solid var(--text); }\n@media (prefers-reduced-motion: reduce) { * { animation: none } }',
  'src/App.jsx': [
    '<button className="row" onClick={() => open(item)}>{item.name}</button>',
    '<label htmlFor="q">Search</label><input id="q" value={q} onChange={e => setQ(e.target.value)} />',
    '<label>Email<input type="email" name="email" /></label>',
    '<Button size="icon" variant="ghost" aria-label="Delete invoice"><Trash2 /></Button>',
    '<span lang="ar" dir="rtl">مرحبا</span>',
    "document.documentElement.classList.toggle('dark', isDark);",
    '// The app zooms <html> with CSS',
  ].join('\n'),
  'src/ui/input.tsx': 'export const Input = (props) => <input {...props} />;',
};

test('ui scan catches the recurring mistakes', () => {
  const dir = makeApp(BAD);
  const r = scan(dir);
  assert.ok(n(r, 'zoomDisabled') >= 1);
  assert.ok(n(r, 'tailwindCdn') >= 1);
  assert.ok(n(r, 'htmlNoLang') >= 1);
  assert.ok(n(r, 'hardcodedColors') >= 2, 'colours outside :root');
  assert.ok(n(r, 'tinyText') >= 3, '10px, .6rem and text-[9px]');
  assert.ok(n(r, 'focusRemoved') >= 1);
  assert.ok(n(r, 'fontImport') >= 1);
  assert.ok(n(r, 'clickableNonInteractive') >= 1);
  assert.ok(n(r, 'inputsNoLabel') >= 1);
  assert.ok(n(r, 'iconButtonsNoName') >= 1);
  assert.ok(n(r, 'nativeConfirm') >= 1);
  assert.ok(n(r, 'destructiveActions') >= 1);
  assert.ok(n(r, 'decorativeIconsNotHidden') >= 1);
  assert.ok(n(r, 'rtlNoLang') >= 1);
  assert.ok(n(r, 'innerHtml') >= 1);
  assert.ok(n(r, 'heavyIcons') >= 1);
  assert.equal(r.summary.darkModeUnreachable, true, '.dark defined but never switched on');
  assert.equal(r.checks.breakpoints.count, 2, 'only @media widths count, not max-width declarations');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ui scan stays quiet on the fixed app (no false positives)', () => {
  const dir = makeApp(GOOD);
  const r = scan(dir);
  for (const k of ['zoomDisabled', 'tailwindCdn', 'htmlNoLang', 'hardcodedColors', 'tinyText', 'focusRemoved', 'fontImport',
    'clickableNonInteractive', 'inputsNoLabel', 'iconButtonsNoName', 'nativeConfirm', 'rtlNoLang', 'innerHtml', 'heavyIcons']) {
    assert.equal(n(r, k), 0, `${k}: ${JSON.stringify(r.checks[k].examples)}`);
  }
  assert.equal(r.summary.darkModeUnreachable, false);
  assert.ok(n(r, 'focusVisibleRules') >= 1);
  assert.ok(n(r, 'reducedMotion') >= 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('tailwind token classes count as tokens, raw palette classes as hard-coded', () => {
  const dir = makeApp({ 'src/A.tsx': '<div className="bg-background text-foreground border-border"><p className="text-slate-500 bg-emerald-600">x</p></div>' });
  const r = scan(dir);
  assert.equal(n(r, 'tokenUses'), 3);
  assert.equal(n(r, 'paletteClasses'), 2);
  assert.equal(r.summary.hardcodedColorShare, 40);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('inline <style> findings report real line numbers, once', () => {
  const dir = makeApp({ 'index.html': '<!DOCTYPE html>\n<html lang="en">\n<head>\n<style>\n  .a { color: #123456; }\n  button:focus { outline: none; }\n</style>\n</head>\n</html>\n' });
  const r = scan(dir);
  assert.deepEqual(r.checks.hardcodedColors.examples.map((e) => e.line), [5]);
  assert.equal(r.checks.focusRemoved.count, 1, 'not double-counted by the markup pass');
  assert.equal(r.checks.focusRemoved.examples[0].line, 6);
  fs.rmSync(dir, { recursive: true, force: true });
});
