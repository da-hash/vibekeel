'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { release, nextVersion, updateChangelog } = require('../scripts/release');

const g = (cwd, ...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' });

function makeRepo(changelog) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-rel-'));
  const write = (rel, data) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), data); };
  write('package.json', JSON.stringify({ name: 'x', version: '0.6.0' }, null, 2) + '\n');
  write('.claude-plugin/plugin.json', JSON.stringify({ name: 'x', version: '0.6.0' }, null, 2) + '\n');
  write('.codex-plugin/plugin.json', JSON.stringify({ name: 'x', version: '0.6.0' }, null, 2) + '\n');
  write('.agents/plugins/marketplace.json', JSON.stringify({ plugins: [{ name: 'x', version: '0.6.0' }] }, null, 2) + '\n');
  write('CHANGELOG.md', changelog);
  write('.github/workflows/vibekeel-check.yml', 'inputs:\n  vibekeel-ref:\n    default: v0.6.0\n');
  g(dir, 'init', '-q', '-b', 'main');
  g(dir, 'add', '-A');
  g(dir, 'commit', '-qm', 'init');
  return dir;
}
const ver = (dir, f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

test('nextVersion handles keywords and explicit versions', () => {
  assert.equal(nextVersion('0.6.0', 'patch'), '0.6.1');
  assert.equal(nextVersion('0.6.3', 'minor'), '0.7.0');
  assert.equal(nextVersion('0.6.3', 'major'), '1.0.0');
  assert.equal(nextVersion('0.6.3', '0.9.0'), '0.9.0');
});

test('updateChangelog renames Unreleased and returns its notes', () => {
  const { updated, notes } = updateChangelog('# Changelog\n\n## Unreleased\n- New thing\n\n## 0.6.0\n- Old\n', '0.7.0');
  assert.match(updated, /^## 0\.7\.0$/m);
  assert.doesNotMatch(updated, /Unreleased/);
  assert.equal(notes, '- New thing');
  assert.throws(() => updateChangelog('# Changelog\n\n## 0.6.0\n- Old\n', '0.7.0'), /no "## Unreleased"/);
  assert.throws(() => updateChangelog('## Unreleased\n\n## 0.6.0\n- Old\n', '0.7.0'), /is empty/);
});

test('release bumps every version file, commits and tags', () => {
  const dir = makeRepo('# Changelog\n\n## Unreleased\n- Added a thing\n\n## 0.6.0\n- Old\n');
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const saved = { ...process.env };
  Object.assign(process.env, env);
  const lines = [];
  try {
    assert.equal(release(['minor'], { cwd: dir, log: (l) => lines.push(l), runTests: false }), 0);
  } finally {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
  for (const f of ['package.json', '.claude-plugin/plugin.json', '.codex-plugin/plugin.json']) assert.equal(ver(dir, f).version, '0.7.0', f);
  assert.equal(ver(dir, '.agents/plugins/marketplace.json').plugins[0].version, '0.7.0');
  assert.match(fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8'), /^## 0\.7\.0$/m);
  assert.match(fs.readFileSync(path.join(dir, '.github/workflows/vibekeel-check.yml'), 'utf8'), /default: v0\.7\.0/);
  assert.equal(g(dir, 'tag', '--list').stdout.trim(), 'v0.7.0');
  assert.equal(g(dir, 'log', '-1', '--format=%s').stdout.trim(), 'Release v0.7.0');
  assert.equal(g(dir, 'status', '--porcelain').stdout.trim(), '');
  assert.ok(lines.some((l) => /Nothing was pushed/.test(l)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('release refuses a dirty tree, a lower version and a missing changelog section', () => {
  const quiet = () => {};
  const dir = makeRepo('# Changelog\n\n## 0.6.0\n- Old\n');
  assert.equal(release(['0.7.0'], { cwd: dir, log: quiet, runTests: false }), 1, 'no Unreleased section');
  assert.equal(release(['0.5.0'], { cwd: dir, log: quiet, runTests: false }), 1, 'lower version');
  fs.writeFileSync(path.join(dir, 'stray.txt'), 'x');
  assert.equal(release(['0.7.0'], { cwd: dir, log: quiet, runTests: false }), 1, 'dirty tree');
  assert.equal(ver(dir, 'package.json').version, '0.6.0', 'nothing changed');
  fs.rmSync(dir, { recursive: true, force: true });
});
