#!/usr/bin/env node
'use strict';
// PreToolUse: one branch per change.
// - Denies `git commit` while on a protected branch (main/master by default).
// - Asks before `git push` to a protected branch; denies any force push to one.
// - Denies --no-verify (skipping the project's git hooks).

const { execFileSync } = require('child_process');
const path = require('path');
const { run, shellSegments, parseSegment, shellCommand } = require('./lib/common');

// symbolic-ref also works in a new repo before the first commit; it fails on a detached HEAD (no branch).
function currentBranch(dir) {
  try {
    return execFileSync('git', ['symbolic-ref', '--short', '-q', 'HEAD'], {
      cwd: dir, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() || null;
  } catch {
    return null;
  }
}

// Returns { sub, args, cwdOverride } for a git segment, or null.
// Accepts a parsed segment from lib/common segments() (wrappers, paths and inner shells already resolved)
// or a raw string.
function parseGit(segment) {
  const s = typeof segment === 'string' ? parseSegment(segment)[0] : segment;
  if (!s || s.prog !== 'git') return null;
  const t = s.words;
  let i = 1;
  let cwdOverride = null;
  while (i < t.length && t[i].startsWith('-')) {
    if (t[i] === '-C') { cwdOverride = cwdOverride && !path.isAbsolute(t[i + 1]) ? path.join(cwdOverride, t[i + 1]) : t[i + 1]; i += 2; continue; }
    if (t[i] === '-c') { i += 2; continue; }
    i++;
  }
  return { sub: t[i], args: t.slice(i + 1), cwdOverride };
}

function evaluate(input, { dir, config, branchOf = currentBranch }) {
  const cmd = shellCommand(input);
  if (!cmd) return null;
  const protectedSet = new Set(config.protectedBranches || []);
  if (!protectedSet.size) return null;

  for (const seg of shellSegments(input, dir)) {
    const g = parseGit(seg);
    if (!g || !g.sub) continue;
    if (!seg.cwd && ['commit', 'push'].includes(g.sub)) return { decision: 'ask', reason: 'The working directory for this git operation cannot be resolved. Confirm the repository first.' };
    const where = g.cwdOverride ? path.resolve(seg.cwd || dir, g.cwdOverride) : seg.cwd;

    if ((g.sub === 'commit' || g.sub === 'push') && g.args.includes('--no-verify')) {
      return { decision: 'deny', reason: '--no-verify skips the project\'s checks. Fix what the hook reports instead.' };
    }

    if (g.sub === 'commit') {
      const b = branchOf(where);
      if (b && protectedSet.has(b)) {
        return { decision: 'deny', reason: `You are on "${b}", which is protected. Create a branch first: git checkout -b feature/<short-name> (or fix/..., docs/...), then commit there.` };
      }
    }

    if (g.sub === 'push') {
      const force = g.args.some((a) => a === '-f' || a === '--force' || a.startsWith('--force-with-lease') || /^\+/.test(a));
      const positional = g.args.filter((a) => !a.startsWith('-'));
      // git push [remote] [refspec...]
      const refspecs = positional.slice(1).map((r) => r.replace(/^\+/, ''));
      let targets = refspecs.map((r) => (r.includes(':') ? r.split(':')[1] : r)).map((r) => r.replace(/^refs\/heads\//, ''));
      if (!refspecs.length) {
        const b = branchOf(where);
        targets = b ? [b] : [];
      } else if (targets.includes('HEAD')) {
        const b = branchOf(where);
        targets = targets.map((x) => (x === 'HEAD' ? b : x));
      }
      const hit = targets.find((x) => x && protectedSet.has(x));
      if (hit && force) {
        return { decision: 'deny', reason: `Force-pushing to "${hit}" rewrites history everyone shares. Not allowed.` };
      }
      if (hit) {
        // Some teams fast-forward main themselves after review, so this asks rather than blocks.
        return { decision: 'ask', reason: `Claude wants to push straight to "${hit}". Allow only if this change was reviewed and you meant to release it.` };
      }
    }
  }
  return null;
}

module.exports = { evaluate, parseGit, currentBranch };
if (require.main === module) run('protect-branch', evaluate);
