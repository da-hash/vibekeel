'use strict';
const fs = require('fs');
const path = require('path');

function patternRegex(pattern) {
  const s = String(pattern).replace(/\\/g, '/').replace(/\/$/, '');
  if (!s || s.startsWith('/') || s.split('/').includes('..') || /[\[\]{}]/.test(s)) throw new Error(`Unsupported workspace pattern: ${pattern}. Use *, **, ? or explicit check.packages paths.`);
  let out = '^';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '*' && s[i + 1] === '*') {
      i++;
      if (s[i + 1] === '/') { out += '(?:.*/)?'; i++; } else out += '.*';
    } else if (s[i] === '*') out += '[^/]*';
    else if (s[i] === '?') out += '[^/]';
    else out += s[i].replace(/[.+^$()|\\]/g, '\\$&');
  }
  return new RegExp(out + '$');
}

function expandWorkspaces(root, patterns) {
  const include = [], exclude = [];
  for (const p of patterns) {
    if (typeof p !== 'string') throw new Error('Workspace patterns must be strings');
    (p.startsWith('!') ? exclude : include).push(patternRegex(p.startsWith('!') ? p.slice(1) : p));
  }
  if (!include.length) return [];
  const out = [];
  function walk(dir, rel = '', depth = 0) {
    if (depth > 32) throw new Error('Workspace nesting exceeds 32 directories; use explicit check.packages');
    if (rel && fs.existsSync(path.join(dir, 'package.json')) && include.some((r) => r.test(rel)) && !exclude.some((r) => r.test(rel))) out.push(rel);
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && !['node_modules', '.git'].includes(e.name)) walk(path.join(dir, e.name), rel ? `${rel}/${e.name}` : e.name, depth + 1);
    }
  }
  walk(root);
  return out.sort().map((p) => ({ path: p }));
}
module.exports = { expandWorkspaces };
