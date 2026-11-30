#!/usr/bin/env node
'use strict';
// PreToolUse: stops commands that destroy work you can't get back.
// - Denies deleting the filesystem root, your home folder, or a drive.
// - Asks before recursive deletes outside the project, discarding uncommitted git work,
//   dropping database tables, and tearing down infrastructure.

const path = require('path');
const os = require('os');
const { run, shellSegments, policyWords, shellCommand } = require('./lib/common');

function words(seg) {
  return seg.split(/\s+/).map((x) => x.replace(/^["']|["']$/g, '')).filter(Boolean);
}

function expandHome(p) {
  if (p === '~' || p === '$HOME' || p === '${HOME}' || /^\$env:USERPROFILE$/i.test(p)) return os.homedir();
  if (/^~[\\/]/.test(p)) return path.join(os.homedir(), p.slice(2));
  return p;
}

function isCatastrophic(target) {
  const t = expandHome(target).replace(/[\\/]+$/, '');
  if (t === '' || t === '/' || t === '/*' || t === '*' || t === '.' || t === '..') return true;
  if (/^[A-Za-z]:$/.test(t) || /^[A-Za-z]:[\\/]\*?$/.test(t + '/')) return true;
  if (/^\/(mnt(\/[a-z])?|[a-z])$/i.test(t)) return true; // /mnt/c, /c (Git Bash drive roots)
  if (path.resolve(t) === path.resolve(os.homedir())) return true;
  return false;
}

function outsideProject(target, dir, cwd = dir) {
  const t = expandHome(target);
  if (!cwd || /[$`]/.test(t)) return true;
  if (!path.isAbsolute(t) && !/^[A-Za-z]:/.test(t)) {
    const rel = path.relative(dir, path.resolve(cwd, t));
    return rel.startsWith('..') || path.isAbsolute(rel);
  }
  const rel = path.relative(path.resolve(dir), path.resolve(t));
  return rel.startsWith('..') || path.isAbsolute(rel);
}

function checkDelete(w, dir, cwd = dir) {
  const prog = w[0].toLowerCase();
  let recursive = false;
  let targets = [];
  if (prog === 'rm' || prog === 'rmdir' || prog === 'unlink') {
    let endOfOptions = false;
    for (const a of w.slice(1)) {
      if (!endOfOptions && a === '--') { endOfOptions = true; continue; }
      if (!endOfOptions && (/^-[a-zA-Z]*r/i.test(a) || a === '--recursive' || a === '--dir')) recursive = true;
      else if (endOfOptions || !a.startsWith('-')) targets.push(a);
    }
    if (prog === 'rmdir') recursive = true;
  } else if (prog === 'find' && w.some((a) => a === '-delete' || a === '-exec' || a === '-execdir')) {
    const del = w.includes('-delete') || /-exec(dir)?\s+(\/\S*\/)?rm\b/.test(w.join(' '));
    if (!del) return null;
    recursive = true;
    for (const a of w.slice(1)) { if (a.startsWith('-') || a === '(' || a === '!') break; targets.push(a); }
    if (!targets.length) targets.push('.');
    // With filters (-name "*.tmp", -mtime +30 ...) it deletes selected files, not whole trees.
    if (w.some((a) => /^-(i?name|i?path|i?regex|newer\w*|[amc]time|[amc]min|size|empty|user|group|perm)$/.test(a))) {
      const wide = targets.find((t) => outsideProject(t, dir, cwd) || (isCatastrophic(t) && t !== '.' && t !== './'));
      return wide ? { decision: 'ask', reason: `find ... -delete would delete matching files in "${wide}", outside this project.` } : null;
    }
  } else if (['remove-item', 'ri', 'del', 'erase', 'rd'].includes(prog)) {
    for (let i = 1; i < w.length; i++) {
      const a = w[i];
      if (/^-r(ecurse)?$/i.test(a) || /^\/s$/i.test(a)) recursive = true;
      else if (/^-(path|literalpath)$/i.test(a)) { targets.push(w[i + 1]); i++; }
      else if (!a.startsWith('-') && !a.startsWith('/')) targets.push(a);
    }
    if (prog === 'rd') recursive = true;
  } else {
    return null;
  }
  if (!recursive) return null;
  targets = targets.filter(Boolean);
  const bad = targets.find(isCatastrophic);
  if (bad) return { decision: 'deny', reason: `Refusing to recursively delete "${bad}" (root, home or whole folder). Delete the specific files instead.` };
  const out = targets.find((t) => outsideProject(t, dir, cwd));
  if (out) return { decision: 'ask', reason: `Claude wants to recursively delete "${out}", which is outside this project.` };
  return null;
}

const ASK_PATTERNS = [
  [/\bgit\s+reset\s+.*--hard\b|\bgit\s+reset\s+--hard\b/, 'git reset --hard throws away uncommitted changes.'],
  [/\bgit\s+clean\s+(-\w*f|--force)/, 'git clean -f deletes untracked files for good.'],
  [/\bgit\s+checkout\s+(--\s+)?\.(\s|$)|\bgit\s+checkout\s+--\s+\S/, 'git checkout -- <path> discards uncommitted edits.'],
  [/\bgit\s+restore\s+(?!.*--staged)(\S+\s+)*\.(\s|$)/, 'git restore . discards uncommitted edits.'],
  [/\bgit\s+stash\s+(drop|clear)\b/, 'Dropping a stash deletes the work saved in it.'],
  [/\bgit\s+branch\s+.*-D\b/, 'git branch -D deletes a branch even if it was never merged.'],
  [/\bgit\s+push\s+.*(--delete|\s:\S)/, 'This deletes a branch on the remote.'],
  [/\b(drop\s+(table|database|schema)|truncate\s+table)\b/i, 'This drops or empties database data.'],
  [/\bdelete\s+from\s+\w+\s*(;|"|'|$)/i, 'DELETE without a WHERE clause empties the table.'],
  [/\bdocker\s+(system|volume)\s+prune\b|\bdocker\s+volume\s+rm\b/, 'This deletes Docker volumes or data.'],
  [/\bterraform\s+destroy\b|\bkubectl\s+delete\b|\bhelm\s+uninstall\b/, 'This tears down infrastructure.'],
  [/\bchmod\s+-R\s+777\b/, 'chmod -R 777 makes everything writable by everyone.'],
];

const DENY_PATTERNS = [
  [/\bmkfs(\.\w+)?\b|\bformat\s+[A-Za-z]:/i, 'Formatting a disk is never something Claude should do.'],
  [/\bdd\s+.*\bof=\/dev\//, 'Writing raw data to a device can destroy the disk.'],
  [/:\(\)\s*\{\s*:\|:&\s*\};:/, 'Fork bomb.'],
];

function evaluate(input, { dir }) {
  const cmd = shellCommand(input);
  if (!cmd) return null;
  for (const [re, why] of DENY_PATTERNS) if (re.test(cmd)) return { decision: 'deny', reason: why };
  // Parsed segments: executable paths (/bin/rm), wrappers (sudo, env, command, nohup, xargs) and inner shells
  // (bash -c "...") all resolve to the real program.
  for (const seg of shellSegments(input, dir)) {
    const normalized = policyWords(seg).join(' ');
    for (const [re, why] of DENY_PATTERNS) if (re.test(normalized)) return { decision: 'deny', reason: why };
    const r = checkDelete(seg.words, dir, seg.cwd);
    if (r) return r;
    for (const [re, why] of ASK_PATTERNS) if (re.test(normalized)) return { decision: 'ask', reason: why };
  }
  for (const [re, why] of ASK_PATTERNS) if (re.test(cmd)) return { decision: 'ask', reason: why };
  return null;
}

module.exports = { evaluate, isCatastrophic };
if (require.main === module) run('guard-destructive', evaluate);
