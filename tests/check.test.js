'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { check, discoverCommands, discoverPackages } = require('../scripts/check');
const { explain } = require('../scripts/explain');
const F = require('../scripts/lib/findings');
const { PROFILES, resolveProfile } = require('../scripts/lib/profiles');

const CLI = path.join(__dirname, '..', 'scripts', 'install.js');
const fakeKey = () => ['sk', 'live', 'Zx81Qw7Lp0Rt5Yv3Nb6Mk2Jh'].join('_');

function repo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-check-'));
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  }
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  g('init', '-q', '-b', 'main'); g('add', '-A'); g('commit', '-qm', 'init');
  return { dir, g };
}
const run = (dir, ...args) => { const lines = []; const code = check(['--project', dir, ...args], (l) => lines.push(l)); return { code, out: lines.join('\n') }; };
const json = (dir, ...args) => { const r = run(dir, '--format', 'json', ...args); return { code: r.code, report: JSON.parse(r.out) }; };

const APP = {
  'package.json': { name: 'app', scripts: { test: 'node -e "process.exit(0)"', lint: 'node -e "process.exit(0)"' } },
  '.gitignore': 'node_modules/\n.env\n',
  'src/app.js': 'module.exports = process.env.KEY;\n',
};

test('discovers the project\'s own commands from package.json, Python, PHP, Go', () => {
  const { dir } = repo({ 'package.json': { scripts: { lint: 'eslint .', 'type-check': 'tsc', test: 'vitest run', build: 'vite build' } }, 'pnpm-lock.yaml': '' });
  assert.deepEqual(discoverCommands(dir, dir), { lint: 'pnpm run lint', typecheck: 'pnpm run type-check', test: 'pnpm run test', build: 'pnpm run build', audit: 'pnpm audit --prod --audit-level high' });
  const py = repo({ 'pyproject.toml': '[tool.ruff]\n[tool.pytest.ini_options]\n', 'uv.lock': '' });
  assert.equal(discoverCommands(py.dir, py.dir).test, 'uv run pytest -q');
  assert.equal(discoverCommands(py.dir, py.dir).lint, 'uv run ruff check .');
  const npmDefault = repo({ 'package.json': { scripts: { test: 'echo "Error: no test specified" && exit 1' } } });
  assert.equal(discoverCommands(npmDefault.dir, npmDefault.dir).test, undefined, 'npm\'s placeholder test script is not a test');
  for (const r of [py, npmDefault]) fs.rmSync(r.dir, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('--plan shows what would run and runs nothing', () => {
  const { dir } = repo({ ...APP, 'package.json': { scripts: { test: 'node -e "require(\'fs\').writeFileSync(\'ran\', \'1\')"' } } });
  const r = run(dir, '--plan');
  assert.equal(r.code, 0);
  assert.match(r.out, /run {4}test/);
  assert.match(r.out, /skip {3}lint/);
  assert.ok(!fs.existsSync(path.join(dir, 'ran')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('passes on a clean project, fails when a command fails', () => {
  const { dir } = repo(APP);
  assert.equal(run(dir, '--profile', 'prototype').code, 0);
  const bad = repo({ ...APP, 'package.json': { scripts: { test: 'node -e "console.log(\'boom\');process.exit(3)"' } } });
  const r = run(bad.dir, '--profile', 'prototype');
  assert.equal(r.code, 1);
  assert.match(r.out, /✗ test/);
  assert.match(r.out, /boom/);
  assert.match(r.out, /Result: FAIL: test failed/);
  for (const d of [dir, bad.dir]) fs.rmSync(d, { recursive: true, force: true });
});

test('findings carry rule ids, severity, confidence, evidence (redacted) and stable fingerprints', () => {
  const { dir, g } = repo({ ...APP, 'src/pay.js': `const k = "${fakeKey()}";\n` });
  const { code, report } = json(dir, '--profile', 'prototype');
  assert.equal(code, 1);
  const f = report.findings.find((x) => x.ruleId === 'secrets.stripe-live-key');
  assert.ok(f, JSON.stringify(report.findings.map((x) => x.ruleId)));
  assert.equal(f.severity, 'high');
  assert.equal(f.confidence, 'confirmed');
  assert.equal(f.file, 'src/pay.js');
  assert.ok(!JSON.stringify(report).includes(fakeKey()), 'the key never appears in the report');
  assert.match(f.fingerprint, /^[0-9a-f]{16}$/);
  // Moving the line doesn't change the fingerprint.
  fs.writeFileSync(path.join(dir, 'src/pay.js'), `// moved\n\nconst k = "${fakeKey()}";\n`);
  g('commit', '-qam', 'move');
  const again = json(dir, '--profile', 'prototype').report.findings.find((x) => x.ruleId === 'secrets.stripe-live-key');
  assert.equal(again.fingerprint, f.fingerprint);
  assert.notEqual(again.line, f.line);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('baseline: existing findings stop failing, new ones still fail, fixed ones show as resolved', () => {
  const { dir, g } = repo({ ...APP, 'public/index.html': '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, maximum-scale=1"><title>A good page title</title></head><body><h1>x</h1></body></html>\n' });
  const first = json(dir, '--profile', 'public');
  assert.equal(first.code, 1);
  assert.ok(first.report.findings.some((f) => f.ruleId === 'ui.zoom-disabled' && f.status === 'new'));
  assert.equal(run(dir, '--profile', 'public', '--update-baseline').code, 1);
  // A medium "existing" finding doesn't fail "public" (it fails on existing high only)...
  const cfg = { check: { failOn: { existing: [] } } };
  fs.mkdirSync(path.join(dir, '.vibekeel'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.vibekeel', 'config.json'), JSON.stringify(cfg));
  g('add', '-A'); g('commit', '-qm', 'baseline');
  const second = json(dir, '--profile', 'public');
  assert.equal(second.report.summary.new, 0);
  assert.equal(second.code, 0, JSON.stringify(second.report.summary));
  // ...a new finding does...
  fs.writeFileSync(path.join(dir, 'src/pay.js'), `const k = "${fakeKey()}";\n`);
  const third = json(dir, '--profile', 'public');
  assert.equal(third.code, 1);
  assert.equal(third.report.findings.find((f) => f.ruleId === 'secrets.stripe-live-key').status, 'new');
  // ...and fixing the zoom issue shows it as resolved.
  fs.rmSync(path.join(dir, 'src/pay.js'));
  fs.writeFileSync(path.join(dir, 'public/index.html'), '<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>A good page title</title></head><body><h1>x</h1></body></html>\n');
  const fourth = json(dir, '--profile', 'public');
  assert.ok(fourth.report.resolved.some((x) => x.ruleId === 'ui.zoom-disabled'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('risk acceptances need a reason, owner and review date, and expire', () => {
  const f = { ruleId: 'ui.tiny-text', file: 'admin/table.css', fingerprint: 'abc' };
  assert.equal(F.acceptanceFor(f, [{ ruleId: 'ui.tiny-text', path: 'admin/**', reason: 'dense internal table', owner: 'ana', reviewBy: '2999-01-01' }]).expired, false);
  assert.equal(F.acceptanceFor(f, [{ ruleId: 'ui.tiny-text', path: 'admin/**', reason: 'x', owner: 'ana', reviewBy: '2000-01-01' }]).expired, true);
  assert.equal(F.acceptanceFor(f, [{ fingerprint: 'abc' }]).invalid, true, 'no reason/owner/date: not accepted');
  assert.equal(F.acceptanceFor(f, [{ ruleId: 'ui.tiny-text', path: 'public/**', reason: 'x', owner: 'a', reviewBy: '2999-01-01' }]), null);
  const { findings } = F.classify([{ ...f }], { baseline: null, acceptances: [{ ruleId: 'ui.tiny-text', reason: 'x', owner: 'a', reviewBy: '2000-01-01' }] });
  assert.equal(findings[0].status, 'new', 'an expired acceptance counts again');
  assert.equal(findings[0].acceptanceExpired, '2000-01-01');
});

test('--base marks findings in files the change touched', () => {
  const { dir, g } = repo(APP);
  g('checkout', '-qb', 'feature');
  fs.writeFileSync(path.join(dir, 'src/pay.js'), `const k = "${fakeKey()}";\n`);
  g('add', '-A'); g('commit', '-qm', 'pay');
  const { report } = json(dir, '--profile', 'prototype', '--base', 'main');
  const f = report.findings.find((x) => x.ruleId === 'secrets.stripe-live-key');
  assert.equal(f.inChange, true);
  assert.equal(report.summary.inChange, 1);
  const bad = json(dir, '--profile', 'prototype', '--base', 'no-such-branch');
  assert.match(bad.report.scanErrors.join(' '), /couldn't compare/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('SARIF output holds only security findings, with fingerprints and locations', () => {
  const { dir } = repo({ ...APP, 'src/pay.js': `const k = "${fakeKey()}";\n`, 'public/index.html': '<!DOCTYPE html><html><head><title>A good page title</title></head><body><h1>x</h1></body></html>\n' });
  run(dir, '--profile', 'public', '--sarif', 'out.sarif');
  const sarif = JSON.parse(fs.readFileSync(path.join(dir, 'out.sarif'), 'utf8'));
  assert.equal(sarif.version, '2.1.0');
  const results = sarif.runs[0].results;
  assert.ok(results.length >= 1);
  assert.ok(results.every((r) => /^(secrets|ui\.inner-html)/.test(r.ruleId)), results.map((r) => r.ruleId).join(','));
  const s = results.find((r) => r.ruleId === 'secrets.stripe-live-key');
  assert.equal(s.level, 'error');
  assert.equal(s.locations[0].physicalLocation.artifactLocation.uri, 'src/pay.js');
  assert.match(s.partialFingerprints['vibekeel/v1'], /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(sarif).includes(fakeKey()));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('monorepo: workspaces are found and each package runs its own commands', () => {
  const ok = 'node -e "process.exit(0)"';
  const { dir } = repo({
    'package.json': { name: 'mono', private: true, workspaces: ['apps/*', 'packages/*'] },
    '.gitignore': '.env\n',
    'apps/web/package.json': { name: 'web', scripts: { test: ok, build: ok } },
    'packages/ui/package.json': { name: 'ui', scripts: { test: 'node -e "process.exit(1)"' } },
  });
  assert.deepEqual(discoverPackages(dir, {}).map((p) => p.path), ['apps/web', 'packages/ui']);
  const { code, report } = json(dir, '--profile', 'prototype');
  assert.deepEqual(report.commands.map((c) => `${c.name}:${c.exitCode}`).sort(), ['apps/web:test:0', 'packages/ui:test:1']);
  assert.equal(code, 1);
  // Per-package profile override from config.
  fs.mkdirSync(path.join(dir, '.vibekeel'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.vibekeel', 'config.json'), JSON.stringify({ check: { profile: 'prototype', packages: [{ path: 'apps/web', profile: 'public' }] } }));
  const r2 = json(dir);
  assert.deepEqual(r2.report.commands.map((c) => c.name), ['apps/web:test', 'apps/web:build']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('--gate records the command results as evidence', () => {
  const { dir } = repo(APP);
  fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n.env\n.vibekeel/gates/\n');
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'ignore gates'], { cwd: dir });
  const { report } = json(dir, '--profile', 'prototype', '--gate', 'launch');
  assert.equal(report.gate.passed, true);
  assert.equal(report.gate.counts, true);
  const gate = JSON.parse(fs.readFileSync(path.join(dir, '.vibekeel', 'gates', 'launch.json'), 'utf8'));
  assert.deepEqual(gate.checks.map((c) => c.name), ['lint', 'test', 'scanner-policy']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('explain shows the matching guard, the reason and a next step, and runs nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-explain-'));
  fs.mkdirSync(path.join(dir, '.vibekeel'));
  fs.writeFileSync(path.join(dir, '.vibekeel', 'config.json'), JSON.stringify({ protectedHosts: ['api.example.test'] }));
  const lines = [];
  explain(['--project', dir, '--json', '--', 'curl --request POST https://api.example.test/orders'], (l) => lines.push(l));
  const r = JSON.parse(lines.join(''));
  assert.equal(r.decision, 'ask');
  assert.equal(r.guard, 'guard-live-writes');
  assert.match(r.next, /target/);
  const l2 = [];
  explain(['--project', dir, '--json', '--', `API_KEY=${fakeKey()} rm -rf ~`], (l) => l2.push(l));
  const r2 = JSON.parse(l2.join(''));
  assert.equal(r2.decision, 'deny');
  assert.ok(!JSON.stringify(r2).includes(fakeKey()), 'secrets in the explained command are redacted');
  const l3 = [];
  explain(['--project', fs.mkdtempSync(path.join(os.tmpdir(), 'vk-')), '--json', '--', 'curl -X POST https://api.example.test'], (l) => l3.push(l));
  assert.match(JSON.parse(l3.join('')).notes.join(' '), /no "protectedHosts" are configured/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('profiles are inspectable and overridable', () => {
  assert.deepEqual(Object.keys(PROFILES), ['prototype', 'public', 'sensitive']);
  const p = resolveProfile('public', { scanners: ['secrets'], failOn: { new: ['high'] } });
  assert.deepEqual(p.scanners, ['secrets']);
  assert.deepEqual(p.failOn, { new: ['high'], existing: ['critical', 'high'] });
  assert.throws(() => resolveProfile('nope'), /unknown profile/);
  const out = spawnSync(process.execPath, [CLI, 'profile', 'show', 'sensitive'], { encoding: 'utf8' }).stdout;
  assert.match(out, /scanners: secrets, secrets-history, ui, seo, legal/);
});

test('the reusable workflow pins every action to a full commit SHA and limits permissions', () => {
  for (const f of ['vibekeel-check.yml', 'test.yml']) {
    const yml = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', f), 'utf8');
    const uses = [...yml.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    assert.ok(uses.length, f);
    for (const u of uses) assert.match(u, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/, `${f}: ${u} is not pinned to a commit SHA`);
    assert.match(yml, /^permissions:\s*\n\s+contents: read/m, `${f}: top-level permissions should be read-only`);
  }
});
