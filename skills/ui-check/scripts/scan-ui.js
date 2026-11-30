#!/usr/bin/env node
'use strict';
// Static UI scan: finds the UI mistakes that keep recurring - hard-coded colours instead of
// tokens, dark mode that is bolted on or can't be switched on, tiny text, zoom disabled, clickable divs,
// inputs without labels, icon buttons without names, removed focus rings, bare confirm(), !important piles,
// z-index and breakpoint sprawl, render-blocking fonts, heavy icons, RTL text without lang/dir.
// It reports evidence (file:line) and counts; the ui-check skill decides what matters.
//
//   node scan-ui.js [project-dir] [--json]

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { redactText } = require('../../../hooks/lib/secret-patterns');

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'vendor', 'coverage', 'target', '.turbo', '.vercel', '_archive', 'storage']);
const STYLE_EXT = /\.(css|scss|sass|less)$/i;
const MARKUP_EXT = /\.(html?|jsx|tsx|vue|svelte|astro|php|erb|blade\.php|twig|njk|hbs|ejs|cshtml|razor)$/i;
const SCRIPT_EXT = /\.(jsx?|tsx?|mjs|vue|svelte)$/i;
const TEST_FILES = /(^|\/)(tests?|__tests__|e2e|cypress|fixtures?)\/|\.(test|spec|stories)\.[a-z]+$/i;
const SKIP_FILES = /\.min\.(js|css)$|\.map$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i;
const IMG_EXT = /\.(png|jpe?g|gif|webp|ico|svg)$/i;
const MAX_BYTES = 768 * 1024;
const MAX_EXAMPLES = process.argv.includes("--all") ? Infinity : 8; // --all: every hit (for vibekeel check baselines)

function git(dir, args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}
function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name), base, out); }
    else if (e.isFile()) out.push(path.relative(base, path.join(dir, e.name)).replace(/\\/g, '/'));
  }
  return out;
}
function listFiles(dir) {
  const g = git(dir, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const files = g !== null ? g.split('\0').filter(Boolean) : walk(dir);
  return files.filter((f) => !f.split('/').some((p) => SKIP_DIRS.has(p)) && !SKIP_FILES.test(f) && !TEST_FILES.test(f));
}

function makeReport() {
  const r = {};
  const add = (key, label, severity) => { r[key] = { label, severity, count: 0, examples: [] }; };
  add('hardcodedColors', 'Hard-coded colours outside token definitions', 'medium');
  add('tokenUses', 'Colour token uses (var(--...) / theme classes)', 'info');
  add('paletteClasses', 'Raw Tailwind palette classes (bg-slate-500...) instead of semantic tokens', 'info');
  add('important', '!important declarations', 'low');
  add('darkOverrides', 'Dark-mode override rules on utility classes', 'medium');
  add('duplicateSelectors', 'Selectors declared 3+ times in one file', 'low');
  add('tinyText', 'Text smaller than 12px', 'medium');
  add('zoomDisabled', 'Zoom disabled in viewport meta', 'high');
  add('clickableNonInteractive', 'onClick on div/span/tr/td/li without role', 'high');
  add('inputsNoLabel', 'Inputs without a label or aria-label', 'high');
  add('iconButtonsNoName', 'Icon-only buttons without aria-label/title', 'high');
  add('decorativeIconsNotHidden', 'Icon elements without aria-hidden', 'low');
  add('focusRemoved', 'Focus outline removed (outline: none/0, outline-none)', 'medium');
  add('focusVisibleRules', 'focus-visible styles defined', 'info');
  add('nativeConfirm', 'Native confirm()/alert() dialogs', 'low');
  add('destructiveActions', 'Destructive action labels (check each has a confirmation or undo)', 'info');
  add('zIndexValues', 'Distinct z-index values', 'info');
  add('breakpoints', 'Distinct media-query breakpoints', 'info');
  add('fontImport', 'Render-blocking font @import', 'medium');
  add('tailwindCdn', 'Tailwind Play CDN (not for production)', 'medium');
  add('thirdPartyRuntimeAssets', 'Runtime images from third-party generators (QR/charts)', 'medium');
  add('heavyIcons', 'Icons/favicons over 50 KB', 'low');
  add('innerHtml', 'innerHTML / dangerouslySetInnerHTML with dynamic values', 'medium');
  add('rtlNoLang', 'Arabic-script text without lang/dir', 'medium');
  add('htmlNoLang', '<html> without lang', 'medium');
  add('themeColorStatic', 'theme-color meta present (check it follows the theme)', 'info');
  add('darkDefined', 'Dark theme defined', 'info');
  add('darkActivated', 'Code that switches the dark theme on', 'info');
  add('prefersColorScheme', 'prefers-color-scheme used', 'info');
  add('reducedMotion', 'prefers-reduced-motion respected', 'info');
  add('inputZoomFix', 'Inputs ≥16px on mobile (iOS zoom fix)', 'info');
  return r;
}

function hit(r, key, file, line, text) {
  const e = r[key];
  e.count++;
  if (e.examples.length < MAX_EXAMPLES) e.examples.push({ file, line, text: redactText(String(text)).trim().slice(0, 100) });
}

const HEX = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/gi;
const RGB = /\b(?:rgba?|hsla?|oklch)\(\s*[\d.]/gi;
const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

function scanStyle(r, rel, text, state, lineOffset = 0) {
  const lines = text.split(/\r?\n/);
  const selectorCount = {};
  let depthInRoot = 0;
  let braceDepth = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 4000) { // minified line: count only
      const n = (line.match(HEX) || []).length;
      if (n) { r.hardcodedColors.count += n; }
      r.important.count += (line.match(/!important/g) || []).length;
      continue;
    }
    // Token definition blocks: :root, [data-theme], .dark, @theme, html.dark, :host
    if (/(^|[\s,}])(:root|@theme|:host|\[data-theme[^\]]*\]|\.dark|\.light|html\.[\w-]+|body\.[\w-]+)\s*[,{]/.test(line) && !/\s\.[\w-]+\s*\{/.test(line.replace(/^(html|body)\.[\w-]+/, ''))) depthInRoot = braceDepth + 1;
    const opens = (line.match(/\{/g) || []).length;
    const closes = (line.match(/\}/g) || []).length;
    const inTokens = depthInRoot > 0 && braceDepth + opens >= depthInRoot;
    const isVarDef = /^\s*--[\w-]+\s*:/.test(line);
    if (!inTokens && !isVarDef) {
      for (const m of line.match(HEX) || []) hit(r, 'hardcodedColors', rel, i + 1 + lineOffset, line);
      for (const m of line.match(RGB) || []) hit(r, 'hardcodedColors', rel, i + 1 + lineOffset, line);
    }
    r.tokenUses.count += (line.match(/var\(--/g) || []).length;
    if (/!important/.test(line)) hit(r, 'important', rel, i + 1 + lineOffset, line);
    if (/(html|body|:root)?\.dark\s+\.(bg|text|border)-[\w-]+[^{]*\{[^}]*!important/.test(line) || /\[data-theme=["']?dark["']?\]\s+\.(bg|text|border)-/.test(line)) hit(r, 'darkOverrides', rel, i + 1 + lineOffset, line);
    const fs = line.match(/font-size\s*:\s*(\d*\.?\d+)(px|rem)\b/i); // em is relative to the parent: can't judge statically
    if (fs) {
      const px = fs[2].toLowerCase() === 'px' ? Number(fs[1]) : Number(fs[1]) * 16;
      if (px < 12 && px > 0) hit(r, 'tinyText', rel, i + 1 + lineOffset, line);
    }
    if (/outline\s*:\s*(none|0)\b/.test(line)) hit(r, 'focusRemoved', rel, i + 1 + lineOffset, line);
    if (/:focus-visible/.test(line)) r.focusVisibleRules.count++;
    const z = line.match(/z-index\s*:\s*(-?\d+)/);
    if (z) state.z.add(z[1]);
    if (/@media|@container/.test(line)) for (const bp of line.matchAll(/(?:min|max)-width\s*:\s*(\d+(?:\.\d+)?)(px|em|rem)/g)) state.bp.add(bp[1] + bp[2]);
    if (/@import\s+url\(\s*['"]?https?:\/\/fonts\./.test(line) || /@import\s+['"]https?:\/\/fonts\./.test(line)) hit(r, 'fontImport', rel, i + 1 + lineOffset, line);
    if (/\.dark\b|\[data-theme=["']?dark/.test(line)) r.darkDefined.count++;
    if (/prefers-color-scheme/.test(line)) r.prefersColorScheme.count++;
    if (/prefers-reduced-motion/.test(line)) r.reducedMotion.count++;
    if (/font-size\s*:\s*(16px|1rem|max\(16px)/.test(line) && /input|select|textarea/.test(lines.slice(Math.max(0, i - 3), i + 1).join(' '))) r.inputZoomFix.count++;
    const sel = line.match(/^\s*([^@{}\/][^{}]*?)\s*\{/);
    if (sel && braceDepth === 0) selectorCount[sel[1]] = (selectorCount[sel[1]] || 0) + 1;
    braceDepth = Math.max(0, braceDepth + opens - closes);
    if (depthInRoot && braceDepth < depthInRoot) depthInRoot = 0;
  }
  for (const [s, n] of Object.entries(selectorCount)) if (n >= 3) hit(r, 'duplicateSelectors', rel, 0, `${s} ×${n}`);
}

function scanMarkup(r, rel, text, state) {
  const lines = text.split(/\r?\n/);
  const isScript = SCRIPT_EXT.test(rel);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 3000) continue;
    const ctx = lines.slice(i, i + 4).join(' ');
    if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(line)) hit(r, 'zoomDisabled', rel, i + 1, line);
    if (/<(div|span|tr|td|li|p|img)\b[^>]*\s(onClick|onclick|@click|v-on:click|\(click\))=/.test(ctx.slice(0, 600)) && /<(div|span|tr|td|li|p|img)\b/.test(line) && !/role=|tabIndex|tabindex/.test(ctx.slice(0, 600))) hit(r, 'clickableNonInteractive', rel, i + 1, line);
    for (const m of line.matchAll(/<input\b([^>]*)>?/g)) {
      const attrs = (m[1] || '') + ' ' + lines.slice(i + 1, i + 4).join(' ');
      if (/type=["']?(hidden|submit|button|reset|image)/.test(attrs)) continue;
      if (/\{\s*\.\.\.\s*props\s*\}/.test(attrs.split('/>')[0])) continue; // shared component wrapper: label is the caller's job
      // Wrapped in a <label> that is still open before this input (same line or the 3 lines above).
      const lead = lines.slice(Math.max(0, i - 3), i).join(' ') + ' ' + line.slice(0, m.index);
      if ((lead.match(/<label\b/g) || []).length > (lead.match(/<\/label>/g) || []).length) continue;
      if (/aria-label|aria-labelledby|\bid=|title=/.test(attrs.split('>')[0] + (m[1] || ''))) {
        const id = (attrs.match(/\bid=["'{]?([\w-]+)/) || [])[1];
        if (/aria-label|aria-labelledby|title=/.test(attrs.split('/>')[0])) continue;
        if (id) { state.inputIds.push({ id, file: rel, line: i + 1, text: line }); continue; }
      }
      hit(r, 'inputsNoLabel', rel, i + 1, line);
    }
    for (const m of line.matchAll(/(?:htmlFor|for)=["'{]?([\w-]+)/g)) state.labelFors.add(m[1]);
    if (/<(Button|button)\b[^>]*size=["']icon["'][^>]*>/.test(ctx) && /<(Button|button)\b/.test(line) && !/aria-label|title=|sr-only/.test(ctx.slice(0, 400))) hit(r, 'iconButtonsNoName', rel, i + 1, line);
    const btn = ctx.match(/<button\b[^>]*>\s*(<(i|svg|span)\b[^>]*(?:class|className)=["'][^"']*(icon|fa-|lucide|material)[^"']*["'][^>]*>\s*(<\/(i|span)>)?|<[A-Z]\w*Icon\b[^>]*\/>|<[A-Z][a-zA-Z]+ (?:size|className)=[^>]*\/>)\s*<\/button>/);
    if (btn && /<button\b/.test(line) && !/aria-label|title=/.test(btn[0])) hit(r, 'iconButtonsNoName', rel, i + 1, line);
    if (/<i\b[^>]*class=["'][^"']*\b(fa|fas|far|fab|bi|icon|material-icons)\b/.test(line) && !/aria-hidden/.test(line)) hit(r, 'decorativeIconsNotHidden', rel, i + 1, line);
    for (const m of line.matchAll(/\btext-\[(\d+(?:\.\d+)?)px\]/g)) if (Number(m[1]) < 12) hit(r, 'tinyText', rel, i + 1, line);
    for (const m of line.matchAll(/fontSize\s*:\s*['"]?(\d+)(px)?['"]?/g)) if (Number(m[1]) < 12 && Number(m[1]) > 0) hit(r, 'tinyText', rel, i + 1, line);
    // <style> blocks are scanned by scanStyle; here only utility classes and inline style attributes / objects.
    const inlineOutline = /style\s*=|style=\{|\boutline\s*:\s*['"]/.test(line) && /outline\s*:\s*['"]?(none|0)\b/.test(line);
    if ((/\boutline-none\b/.test(line) || inlineOutline) && !/focus-visible:(ring|outline)|focus:(ring|outline)/.test(line)) hit(r, 'focusRemoved', rel, i + 1, line);
    if (/focus-visible:/.test(line)) r.focusVisibleRules.count++;
    if (/(^|[^.\w])(window\.)?(confirm|alert)\(\s*[`'"]/.test(line) && isScript) hit(r, 'nativeConfirm', rel, i + 1, line);
    if (/>\s*(Delete|Remove|Void|Clear( all| cart)?|Revoke|Discard|Reset|Cancel (subscription|order))\s*</i.test(line) || /(label|title|aria-label)=["'](Delete|Remove|Void|Clear|Revoke|Discard)\b/i.test(line)) hit(r, 'destructiveActions', rel, i + 1, line);
    for (const z of line.matchAll(/\bz-(\d+|\[\d+\])/g)) state.z.add(z[1].replace(/[\[\]]/g, ''));
    for (const z of line.matchAll(/zIndex\s*:\s*(\d+)/g)) state.z.add(z[1]);
    if (/cdn\.tailwindcss\.com/.test(line)) hit(r, 'tailwindCdn', rel, i + 1, line);
    if (/api\.qrserver\.com|chart\.googleapis\.com|quickchart\.io|chart\.apis\.google\.com/.test(line)) hit(r, 'thirdPartyRuntimeAssets', rel, i + 1, line);
    if (/\.innerHTML\s*[+]?=\s*(?!['"`]\s*['"`]?\s*;?\s*$)[^;]*(\$\{|\+\s*\w)/.test(line) || /dangerouslySetInnerHTML=\{\{\s*__html:\s*(?!['"`])/.test(line)) hit(r, 'innerHtml', rel, i + 1, line);
    if (ARABIC.test(line) && !/\blang=|dir=["']?(rtl|auto)/.test(ctx)) hit(r, 'rtlNoLang', rel, i + 1, line);
    // A page's root element, not <html> mentioned in a comment or an email-body string.
    if (/^\s*(<!DOCTYPE[^>]*>\s*)?<html\b/i.test(line) && !/\blang=/.test(line)) hit(r, 'htmlNoLang', rel, i + 1, line);
    // Tailwind: semantic token classes vs raw palette classes.
    r.tokenUses.count += (line.match(/\b(?:bg|text|border|ring|fill|stroke|outline)-(?:primary|secondary|muted|accent|destructive|background|foreground|card|popover|border|input|ring|surface|success|warning|danger|info)(?:-foreground)?\b/g) || []).length;
    for (const m of line.match(/\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g) || []) r.paletteClasses.count++;
    if (/name=["']theme-color["']/.test(line)) hit(r, 'themeColorStatic', rel, i + 1, line);
    if (/@import\s+url\(\s*['"]?https?:\/\/fonts\./.test(line)) hit(r, 'fontImport', rel, i + 1, line);
    if (/classList\.(add|toggle)\(\s*['"]dark['"]|setAttribute\(\s*['"]data-theme['"]|dataset\.theme\s*=|setTheme\(|next-themes|ThemeProvider|colorScheme|data-theme=\{/.test(line)) r.darkActivated.count++;
    if (/prefers-color-scheme/.test(line)) r.prefersColorScheme.count++;
    if (/\bdark:/.test(line)) r.darkDefined.count++;
  }
}

function scan(dir) {
  const r = makeReport();
  const state = { z: new Set(), bp: new Set(), inputIds: [], labelFors: new Set() };
  const files = listFiles(dir);
  let styleFiles = 0, markupFiles = 0;
  for (const rel of files) {
    const full = path.join(dir, rel);
    if (IMG_EXT.test(rel) && /(icon|favicon|logo|apple-touch)/i.test(path.basename(rel))) {
      try { const size = fs.statSync(full).size; if (size > 50 * 1024) hit(r, 'heavyIcons', rel, 0, `${Math.round(size / 1024)} KB`); } catch { /* ignore */ }
      continue;
    }
    const isStyle = STYLE_EXT.test(rel);
    const isMarkup = MARKUP_EXT.test(rel) || SCRIPT_EXT.test(rel);
    if (!isStyle && !isMarkup) continue;
    let text;
    try { if (fs.statSync(full).size > MAX_BYTES) continue; text = fs.readFileSync(full, 'utf8'); } catch { continue; }
    if (text.includes('\0')) continue;
    if (isStyle) { styleFiles++; scanStyle(r, rel, text, state); }
    if (isMarkup) {
      markupFiles++;
      scanMarkup(r, rel, text, state);
      // inline <style> blocks in markup files
      for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
        const offset = text.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length - 1; // real line numbers in the file
        scanStyle(r, rel, m[1], state, offset);
      }
    }
  }
  for (const inp of state.inputIds) if (!state.labelFors.has(inp.id)) hit(r, 'inputsNoLabel', inp.file, inp.line, inp.text);
  r.zIndexValues.count = state.z.size;
  r.zIndexValues.examples = [...state.z].sort((a, b) => Number(a) - Number(b)).slice(0, 20).map((v) => ({ file: '', line: 0, text: v }));
  r.breakpoints.count = state.bp.size;
  r.breakpoints.examples = [...state.bp].sort((a, b) => parseFloat(a) - parseFloat(b)).slice(0, 20).map((v) => ({ file: '', line: 0, text: v }));

  const raw = r.hardcodedColors.count + r.paletteClasses.count;
  const totalColors = raw + r.tokenUses.count;
  const summary = {
    styleFiles, markupFiles,
    hardcodedColorShare: totalColors ? Math.round((raw / totalColors) * 100) : 0,
    darkModeUnreachable: r.darkDefined.count > 0 && r.darkActivated.count === 0 && r.prefersColorScheme.count === 0,
    zIndexSprawl: state.z.size > 8,
    breakpointSprawl: state.bp.size > 6,
  };
  return { dir, filesScanned: styleFiles + markupFiles, summary, checks: r };
}

function printText(res) {
  const { summary: s, checks: c } = res;
  console.log(`Scanned ${res.filesScanned} files (${s.styleFiles} style, ${s.markupFiles} markup/script) in ${res.dir}\n`);
  console.log(`Colours: ${c.hardcodedColors.count} hard-coded + ${c.paletteClasses.count} raw palette classes vs ${c.tokenUses.count} token uses (${s.hardcodedColorShare}% hard-coded${s.hardcodedColorShare > 10 ? ' - move to tokens' : ''})`);
  console.log(`Dark mode: defined ${c.darkDefined.count > 0 ? 'yes' : 'no'}, switched on in code ${c.darkActivated.count > 0 ? 'yes' : 'no'}, prefers-color-scheme ${c.prefersColorScheme.count > 0 ? 'yes' : 'no'}${s.darkModeUnreachable ? '  ← DARK MODE CAN NEVER TURN ON' : ''}`);
  console.log(`z-index values: ${c.zIndexValues.count}${s.zIndexSprawl ? ' (sprawl - define a scale)' : ''} · breakpoints: ${c.breakpoints.count}${s.breakpointSprawl ? ' (sprawl - use 3-4)' : ''}`);
  console.log(`Good signs: focus-visible ${c.focusVisibleRules.count}, reduced-motion ${c.reducedMotion.count}, iOS input fix ${c.inputZoomFix.count}\n`);
  const order = { high: 0, medium: 1, low: 2, info: 3 };
  const keys = Object.keys(c).filter((k) => c[k].severity !== 'info' || k === 'destructiveActions' || k === 'themeColorStatic')
    .filter((k) => c[k].count > 0).sort((a, b) => order[c[a].severity] - order[c[b].severity] || c[b].count - c[a].count);
  for (const k of keys) {
    const e = c[k];
    console.log(`[${e.severity}] ${e.label}: ${e.count}`);
    for (const x of e.examples.slice(0, 4)) console.log(`    ${x.file}${x.line ? ':' + x.line : ''}  ${x.text}`);
  }
  console.log('\nCounts come from pattern matching: confirm each example in context before fixing.');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dir = path.resolve(args.find((a) => !a.startsWith('--')) || process.cwd());
  const res = scan(dir);
  if (args.includes('--json')) process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  else printText(res);
}

module.exports = { scan };
