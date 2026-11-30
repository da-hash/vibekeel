'use strict';
// The installer must never damage existing agent configuration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { main } = require('../scripts/install');

const quiet = () => {};
function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-preserve-'));
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  }
  return dir;
}
const read = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
const tmpLeft = (dir) => {
  const all = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else all.push(p); } };
  walk(dir);
  return all.filter((p) => p.endsWith('.tmp'));
};

test('a hook sharing a group with vibekeel\'s survives reinstall and uninstall (Codex)', () => {
  const mine = { type: 'command', command: 'node my-audit-hook.js' };
  const dir = project({ '.codex/hooks.json': { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [mine] }] } } });
  assert.equal(main(['install', '--target', 'codex', '--hooks-only', '--project', dir], quiet), 0);
  // Simulate an older vibekeel that put its hook in the same group as the user's hook.
  const cfg = read(dir, '.codex/hooks.json');
  const ours = cfg.hooks.PreToolUse.find((g) => g.hooks.some((h) => /guard\.js/.test(h.command))).hooks[0];
  cfg.hooks.PreToolUse = [{ matcher: 'Bash', hooks: [mine, ours] }];
  fs.writeFileSync(path.join(dir, '.codex/hooks.json'), JSON.stringify(cfg));

  assert.equal(main(['install', '--target', 'codex', '--hooks-only', '--project', dir], quiet), 0);
  let after = read(dir, '.codex/hooks.json').hooks.PreToolUse;
  assert.deepEqual(after[0], { matcher: 'Bash', hooks: [mine] }, 'user hook kept, our old entry removed from the shared group');
  assert.equal(after.filter((g) => g.hooks.some((h) => /guard\.js/.test(h.command))).length, 1, 'exactly one vibekeel entry');

  assert.equal(main(['uninstall', '--target', 'codex', '--project', dir], quiet), 0);
  after = read(dir, '.codex/hooks.json').hooks.PreToolUse;
  assert.deepEqual(after, [{ matcher: 'Bash', hooks: [mine] }]);
  assert.deepEqual(tmpLeft(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('existing Copilot hooks and settings are merged, not replaced', () => {
  const lint = { type: 'command', bash: './scripts/lint-hook.sh', timeoutSec: 5 };
  const dir = project({ '.github/hooks/vibekeel.json': { version: 1, description: 'team hooks', hooks: { preToolUse: [lint], sessionStart: [{ type: 'command', bash: 'echo hi' }] } } });
  assert.equal(main(['install', '--target', 'copilot', '--hooks-only', '--project', dir], quiet), 0);
  const cfg = read(dir, '.github/hooks/vibekeel.json');
  assert.equal(cfg.description, 'team hooks');
  assert.deepEqual(cfg.hooks.preToolUse[0], lint);
  assert.equal(cfg.hooks.preToolUse.length, 2);
  assert.ok(cfg.hooks.sessionStart);

  assert.equal(main(['uninstall', '--target', 'copilot', '--project', dir], quiet), 0);
  const left = read(dir, '.github/hooks/vibekeel.json');
  assert.deepEqual(left.hooks.preToolUse, [lint]);
  assert.ok(left.hooks.sessionStart);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a config file that can\'t be parsed is left alone and the run fails', () => {
  const original = '{ "hooks": { // a comment\n } }';
  const dir = project({ '.cursor/hooks.json': original });
  const lines = [];
  assert.equal(main(['install', '--target', 'cursor', '--project', dir], (l) => lines.push(l)), 1);
  assert.equal(fs.readFileSync(path.join(dir, '.cursor/hooks.json'), 'utf8'), original);
  assert.ok(lines.some((l) => /NOT active/.test(l)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a config that is valid JSON but not an object is refused', () => {
  const dir = project({ '.gemini/settings.json': '[1, 2, 3]' });
  assert.equal(main(['install', '--target', 'gemini', '--hooks-only', '--project', dir], quiet), 1);
  assert.equal(fs.readFileSync(path.join(dir, '.gemini/settings.json'), 'utf8'), '[1, 2, 3]');
  fs.rmSync(dir, { recursive: true, force: true });
});
