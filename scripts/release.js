#!/usr/bin/env node
'use strict';
// Cut a vibekeel release: bump the version everywhere, name the changelog section, test, commit and tag.
//
//   npm run release -- 0.7.0            # or: npm run release -- patch | minor | major
//   npm run release -- 0.7.0 --dry-run  # show what would change, touch nothing
//
// Before running: put the changes under "## Unreleased" (or "## 0.7.0") at the top of CHANGELOG.md.
// It never pushes. It prints the push command and the release notes to paste into GitHub.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const VERSION_FILES = [
  ['package.json', (j, v) => { j.version = v; }],
  ['.claude-plugin/plugin.json', (j, v) => { j.version = v; }],
  ['.codex-plugin/plugin.json', (j, v) => { j.version = v; }],
  ['.agents/plugins/marketplace.json', (j, v) => { for (const p of j.plugins || []) p.version = v; }],
];
const WORKFLOW_FILE = '.github/workflows/vibekeel-check.yml';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const cmp = (a, b) => {
  const x = SEMVER.exec(a).slice(1).map(Number);
  const y = SEMVER.exec(b).slice(1).map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

function nextVersion(current, arg) {
  const [ma, mi, pa] = SEMVER.exec(current).slice(1).map(Number);
  if (arg === 'patch') return `${ma}.${mi}.${pa + 1}`;
  if (arg === 'minor') return `${ma}.${mi + 1}.0`;
  if (arg === 'major') return `${ma + 1}.0.0`;
  return arg;
}

// Returns the new changelog text and the notes for this version, or throws with a plain reason.
function updateChangelog(text, version) {
  const esc = version.replace(/\./g, '\\.');
  const heading = new RegExp(`^## (Unreleased|${esc})[^\\n]*$`, 'mi');
  const m = heading.exec(text);
  if (!m) throw new Error(`CHANGELOG.md has no "## Unreleased" or "## ${version}" section. Add one with the changes first.`);
  const rest = text.slice(m.index + m[0].length);
  const next = rest.search(/^## /m);
  const notes = (next === -1 ? rest : rest.slice(0, next)).trim();
  if (!notes) throw new Error(`The "${m[0]}" section in CHANGELOG.md is empty. Write what changed first.`);
  const updated = text.slice(0, m.index) + `## ${version}` + text.slice(m.index + m[0].length);
  return { updated, notes };
}

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

function release(argv, { cwd = path.resolve(__dirname, '..'), log = console.log, runTests = true } = {}) {
  const dry = argv.includes('--dry-run');
  const arg = argv.find((a) => !a.startsWith('--'));
  const current = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8')).version;
  if (!arg) { log(`Usage: npm run release -- <version | patch | minor | major> [--dry-run]   (current: ${current})`); return 1; }
  const version = nextVersion(current, arg);
  if (!SEMVER.test(version)) { log(`"${arg}" isn't a version like 1.2.3 (or patch / minor / major).`); return 1; }
  if (cmp(version, current) <= 0) { log(`${version} must be higher than the current version ${current}.`); return 1; }

  const status = git(cwd, 'status', '--porcelain');
  if (!status.ok) { log('This folder is not a git repository.'); return 1; }
  if (status.out && !dry) { log('Commit or stash your changes first; a release should contain only the version bump.\n' + status.out); return 1; }
  if (git(cwd, 'rev-parse', '-q', '--verify', `refs/tags/v${version}`).ok) { log(`Tag v${version} already exists.`); return 1; }

  const changelogPath = path.join(cwd, 'CHANGELOG.md');
  let changelog;
  try { changelog = updateChangelog(fs.readFileSync(changelogPath, 'utf8'), version); } catch (e) { log(e.message); return 1; }

  log(`Release ${current} -> ${version}${dry ? ' (dry run, nothing changed)' : ''}`);
  for (const [file] of VERSION_FILES) log(`  version: ${file}`);
  log('  CHANGELOG.md: section renamed to ## ' + version);
  if (dry) { log('\nRelease notes:\n' + changelog.notes); return 0; }

  if (runTests) {
    log('Running tests...');
    const t = spawnSync('npm test', { cwd, encoding: 'utf8', shell: true });
    if (t.status !== 0) { log((t.stdout || '') + (t.stderr || '') + '\nTests failed: nothing was changed.'); return 1; }
  }

  for (const [file, set] of VERSION_FILES) {
    const p = path.join(cwd, file);
    if (!fs.existsSync(p)) continue;
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    set(j, version);
    fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
  }
  fs.writeFileSync(changelogPath, changelog.updated);

  // The reusable workflow must run the checker from its own release, not an older default.
  const workflowPath = path.join(cwd, WORKFLOW_FILE);
  if (fs.existsSync(workflowPath)) {
    const text = fs.readFileSync(workflowPath, 'utf8');
    fs.writeFileSync(workflowPath, text.replace(/(vibekeel-ref:[\s\S]*?default:\s*)v\d+\.\d+\.\d+/, `$1v${version}`));
  }

  const files = [...VERSION_FILES.map(([f]) => f).filter((f) => fs.existsSync(path.join(cwd, f))), 'CHANGELOG.md', ...(fs.existsSync(workflowPath) ? [WORKFLOW_FILE] : [])];
  const add = git(cwd, 'add', ...files);
  const commit = add.ok && git(cwd, 'commit', '-m', `Release v${version}`);
  const tag = commit && commit.ok && git(cwd, 'tag', '-a', `v${version}`, '-m', `vibekeel ${version}\n\n${changelog.notes}`);
  if (!tag || !tag.ok) { log('git failed: ' + ((tag && tag.err) || (commit && commit.err) || add.err)); return 1; }

  log(`\nCommitted and tagged v${version}. Nothing was pushed. When you're ready:\n`);
  log(`  git push && git push origin v${version}\n`);
  log(`Then on GitHub: Releases -> Draft a new release -> tag v${version}, and paste these notes:\n`);
  log(changelog.notes);
  return 0;
}

module.exports = { release, nextVersion, updateChangelog };

if (require.main === module) process.exitCode = release(process.argv.slice(2));
