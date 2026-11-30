'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { main } = require('../scripts/install');
const { doctor } = require('../scripts/doctor');

const CLI = path.join(__dirname, '..', 'scripts', 'install.js');

test('doctor separates "skills installed" from "guards active" using a live probe', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-doctor-'));
  fs.writeFileSync(path.join(dir, '.gitignore'), '.env\n.vibekeel/gates/\n');
  let lines = [];
  assert.equal(doctor({ project: dir }, (l) => lines.push(l)), 0);
  assert.ok(lines.some((l) => /no agent has vibekeel guards active/.test(l)));

  main(['install', '--target', 'cursor,gemini', '--project', dir], () => {});
  main(['install', '--target', 'opencode', '--project', dir], () => {});
  lines = [];
  assert.equal(doctor({ project: dir }, (l) => lines.push(l)), 0);
  assert.ok(lines.some((l) => /Cursor: \d+ skills installed · guards ACTIVE/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /Gemini CLI: .*guards ACTIVE/.test(l)));
  assert.ok(lines.some((l) => /OpenCode: \d+ skills installed · guards not supported/.test(l)));

  // Break the Cursor hook: point it at a missing file.
  const f = path.join(dir, '.cursor', 'hooks.json');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/hooks\/guard\.js/g, 'hooks/missing-guard.js'));
  lines = [];
  assert.equal(doctor({ project: dir }, (l) => lines.push(l)), 1);
  assert.ok(lines.some((l) => /Cursor: .*guards BROKEN/.test(l)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('doctor flags invalid config and a .gitignore without .vibekeel/gates/', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-doctor-'));
  fs.writeFileSync(path.join(dir, '.gitignore'), '.env\n');
  fs.mkdirSync(path.join(dir, '.vibekeel'));
  fs.writeFileSync(path.join(dir, '.vibekeel', 'config.json'), JSON.stringify({ protectedHost: ['x'], protectedBranches: 'main' }));
  const lines = [];
  assert.equal(doctor({ project: dir }, (l) => lines.push(l)), 1);
  assert.ok(lines.some((l) => /unknown setting "protectedHost"/.test(l)));
  assert.ok(lines.some((l) => /"protectedBranches" must be a list/.test(l)));
  assert.ok(lines.some((l) => /add \.vibekeel\/gates\/ to \.gitignore/.test(l)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('vibekeel scan runs a scanner and passes its exit code through', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-scan-'));
  fs.writeFileSync(path.join(dir, 'app.js'), 'module.exports = process.env.KEY;\n');
  const ok = spawnSync(process.execPath, [CLI, 'scan', 'secrets', dir], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /No leaked credentials/);
  const bad = spawnSync(process.execPath, [CLI, 'scan', 'nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the guard evaluation has no misses and no false blocks', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'eval.js'), '--json', '--runs', '1'], { encoding: 'utf8' });
  const out = JSON.parse(r.stdout);
  assert.equal(out.summary.dangerousCaught, out.summary.dangerousTotal, JSON.stringify(out.dangerous.filter((x) => !x.caught)));
  assert.equal(out.summary.legitimateBlocked, 0, JSON.stringify(out.legitimate.filter((x) => x.blocked)));
  assert.deepEqual(out.formats.disagreements, []);
  assert.equal(r.status, 0);
});
