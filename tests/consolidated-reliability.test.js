'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { check, buildPlan, discoverPackages } = require('../scripts/check');
const { recordGate } = require('../scripts/gate');
const { gatePath, decisionPath, checkGate } = require('../hooks/lib/gates');
const { DEFAULT_CONFIG, loadConfig } = require('../hooks/lib/common');
const { main: install } = require('../scripts/install');
const { doctor } = require('../scripts/doctor');
const F = require('../scripts/lib/findings');
const deploy = require('../hooks/guard-deploy-gate');
const destructive = require('../hooks/guard-destructive');
const branch = require('../hooks/protect-branch');
const { scanHistory } = require('../skills/security-audit/scripts/scan-secrets');
const { makeMatcher } = require('../hooks/protect-secrets');

const key = () => ['sk', 'live', 'Zx81Qw7Lp0Rt5Yv3Nb6Mk2Jh'].join('_');
function repo(t, files = {}, config = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-regression-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (f, v) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), typeof v === 'string' ? v : JSON.stringify(v)); };
  write('.gitignore', '.env\n.vibekeel/gates/\n');
  write('.vibekeel/config.json', { check: { profile: 'public', commands: [], scanners: [], ...config } });
  for (const [f, v] of Object.entries(files)) write(f, v);
  const git = (...args) => { const r = spawnSync('git', ['-c', 'user.name=review', '-c', 'user.email=review@example.test', ...args], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'fixture');
  return { dir, write, git };
}
function run(dir, ...args) {
  const lines = [];
  const code = check(['--project', dir, '--format', 'json', ...args], (s) => lines.push(s));
  let report;
  try { report = JSON.parse(lines.at(-1)); } catch { /* usage error */ }
  return { code, report, text: lines.join('\n') };
}
const shell = (command, tool_name = 'Bash') => ({ tool_name, tool_input: { command } });

test('check gates include scanner verdicts and reject scanner errors, while clean scans pass', (t) => {
  const p = repo(t, { 'app.js': `const k="${key()}";` }, { scanners: ['secrets'] });
  const bad = run(p.dir, '--gate', 'launch');
  assert.equal(bad.code, 1);
  assert.equal(bad.report.gate.passed, false);
  assert.equal(checkGate(p.dir, 'launch').ok, false);
  p.write('app.js', 'module.exports=1;'); p.git('commit', '-qam', 'fix');
  const good = run(p.dir, '--gate', 'launch');
  assert.equal(good.code, 0, good.text);
  assert.equal(checkGate(p.dir, 'launch').ok, true);
  const legacy = JSON.parse(fs.readFileSync(gatePath(p.dir, 'launch')));
  delete legacy.schemaVersion;
  fs.writeFileSync(gatePath(p.dir, 'launch'), JSON.stringify(legacy));
  assert.equal(checkGate(p.dir, 'launch').ok, false, 'old evidence cannot retain a false pass after upgrading');
  const error = run(p.dir, '--base', 'missing-branch', '--gate', 'launch');
  assert.equal(error.code, 1);
  assert.ok(error.report.scanErrors.length);
  assert.equal(checkGate(p.dir, 'launch').ok, false);
  assert.equal(run(p.dir, '--gate', '../config').code, 2);
});

test('check captures initial dirty state, even when a check restores the original file', (t) => {
  const p = repo(t, { 'app.js': 'original', 'restore.js': "require('fs').writeFileSync('app.js','original');" }, { commands: ['test'], commandsMap: { test: 'node restore.js' } });
  p.write('app.js', 'changed');
  const r = run(p.dir, '--gate', 'launch');
  assert.equal(r.report.gate.counts, false);
  assert.equal(JSON.parse(fs.readFileSync(gatePath(p.dir, 'launch'))).dirty, true);
  assert.equal(checkGate(p.dir, 'launch').ok, false);
});

test('gate identifiers cannot overwrite config, and normal gate names work', (t) => {
  const p = repo(t);
  const before = fs.readFileSync(path.join(p.dir, '.vibekeel/config.json'), 'utf8');
  for (const name of ['../config', '..\\config', '/tmp/out', 'x/y', 'x.decision']) {
    assert.throws(() => recordGate(name, [], p.dir), /Gate names/);
    assert.throws(() => decisionPath(p.dir, name), /Gate names/);
  }
  assert.equal(fs.readFileSync(path.join(p.dir, '.vibekeel/config.json'), 'utf8'), before);
  assert.match(gatePath(p.dir, 'upgrade-after_2'), /upgrade-after_2\.json$/);
});

test('staged findings count as changed, and untouched findings do not', (t) => {
  const p = repo(t, { 'old.js': `const k="${key()}";` }, { scanners: ['secrets'] });
  p.write('staged.js', `const k="${key()}";`); p.git('add', 'staged.js');
  const { report } = run(p.dir, '--base', 'HEAD');
  assert.equal(report.findings.find((f) => f.file === 'staged.js').inChange, true);
  assert.equal(report.findings.find((f) => f.file === 'old.js').inChange, false);
});

test('plans and UI excerpts redact complete secrets before truncating', (t) => {
  const p = repo(t, {}, { commands: ['test'], commandsMap: { test: `API_KEY=${key()} node -e "0"` } });
  const lines = [];
  assert.equal(check(['--project', p.dir, '--plan'], (s) => lines.push(s)), 0);
  assert.ok(!lines.join('\n').includes(key()));
  assert.match(lines.join('\n'), /REDACTED/);
  const pw = Array.from({ length: 20 }, () => ['H7m!', 'L2x#', 'Z9p@'].join(' ')).join(' ');
  const ui = repo(t, { 'public/index.html': `<meta name="viewport" content="maximum-scale=1"> const PASSWORD="${pw}";` }, { scanners: ['ui'] });
  const r = run(ui.dir);
  assert.ok(!r.text.includes(pw.slice(0, 24)));
  assert.match(r.text, /REDACTED/);
});

test('installer keeps similarly named guards owned by other tools', (t) => {
  const cmd = 'node "C:/another-tool/hooks/guard.js" --agent gemini';
  const p = repo(t, { '.gemini/settings.json': { hooks: { BeforeTool: [{ matcher: 'run_shell_command', hooks: [{ type: 'command', command: cmd }, { type: 'command', command: 'node hooks/guard.js --agent gemini' }] }] } } });
  for (const action of ['install', 'install', 'uninstall']) {
    assert.equal(install([action, '--project', p.dir, '--target', 'gemini', '--hooks-only'], () => {}), 0);
    assert.ok(fs.readFileSync(path.join(p.dir, '.gemini/settings.json'), 'utf8').includes('another-tool'));
    assert.ok(fs.readFileSync(path.join(p.dir, '.gemini/settings.json'), 'utf8').includes('node hooks/guard.js --agent gemini'));
  }
  const ours = `node "${path.resolve(__dirname, '../hooks/guard.js').split(path.sep).join('/')}" --agent copilot`;
  p.write('.github/hooks/vibekeel.json', { version: 1, hooks: { preToolUse: [{ type: 'command', bash: 'node custom-check.js', powershell: ours }] } });
  assert.equal(install(['uninstall', '--project', p.dir, '--target', 'copilot', '--hooks-only'], () => {}), 0);
  const mixed = JSON.parse(fs.readFileSync(path.join(p.dir, '.github/hooks/vibekeel.json'))).hooks.preToolUse[0];
  assert.equal(mixed.bash, 'node custom-check.js');
  assert.equal(mixed.powershell, undefined);
});

test('normal executable names, continuations and directory changes preserve guard decisions', () => {
  const dir = path.resolve('project');
  const ctx = { dir, config: DEFAULT_CONFIG };
  for (const cmd of ['git.exe reset --hard', 'git -C other reset --hard', 'rm \\\n-rf ~']) assert.ok(destructive.evaluate(shell(cmd), ctx), cmd);
  assert.equal(destructive.evaluate(shell('cd .. && rm -rf sibling'), ctx).decision, 'ask');
  assert.equal(destructive.evaluate(shell('cd "$DEST" && rm -rf build'), ctx).decision, 'ask');
  assert.equal(destructive.evaluate(shell('cd build && rm -rf cache'), ctx), null);
  assert.equal(destructive.evaluate(shell('git.exe status'), ctx), null);
  assert.equal(destructive.evaluate(shell('Remove-Item `\n-Recurse -Force C:\\', 'PowerShell'), ctx).decision, 'deny');
  for (const cmd of ['terraform.exe apply', 'flyctl.exe deploy', 'bundle exec rails db:migrate', 'alembic upgrade head']) assert.equal(deploy.evaluate(shell(cmd), { ...ctx, check: () => ({ ok: false, reason: 'missing' }) }).decision, 'ask', cmd);
  for (const cmd of ['terraform.exe plan', 'flyctl.exe status', 'alembic current', 'rails db:version', 'echo "fly deploy"']) assert.equal(deploy.evaluate(shell(cmd), ctx), null, cmd);
  let checked;
  branch.evaluate(shell('cd other && git commit -m change'), { ...ctx, branchOf: (d) => { checked = d; return 'main'; } });
  assert.equal(checked, path.join(dir, 'other'));
  branch.evaluate({ ...shell('git commit -m change'), cwd: path.join(dir, 'native') }, { ...ctx, branchOf: (d) => { checked = d; return 'main'; } });
  assert.equal(checked, path.join(dir, 'native'));
  assert.equal(deploy.evaluate(shell('fly deploy; cd ../other && fly deploy'), { ...ctx, check: (d) => ({ ok: d === dir, reason: 'other repo missing' }) }).decision, 'ask');
});

test('monorepo scans root files and applies the owning package secret policy', (t) => {
  const generic = ['h7Gk', '2pQx', '9wLm', '4rVz'].join('');
  const p = repo(t, { 'package.json': { workspaces: ['apps/*'] }, 'apps/web/package.json': {}, 'apps/web/app.js': `const apiKey="${generic}";`, 'index.html': '<meta name="viewport" content="maximum-scale=1">' }, { profile: 'prototype', scanners: ['secrets', 'ui'], packages: [{ path: 'apps/web', profile: 'public' }] });
  const r = run(p.dir);
  assert.equal(r.code, 1);
  assert.equal(r.report.findings.find((f) => f.file === 'apps/web/app.js').unit, 'apps/web');
  assert.ok(r.report.findings.some((f) => f.file === 'index.html' && f.ruleId === 'ui.zoom-disabled'));
});

test('workspace recursion, exclusions and partial package overrides work', (t) => {
  const p = repo(t, { 'package.json': { workspaces: ['packages/**', '!packages/legacy'] }, 'packages/legacy/package.json': {}, 'packages/group/nested/package.json': {} });
  assert.deepEqual(discoverPackages(p.dir, {}).map((p) => p.path), ['packages/group/nested']);
  p.write('.vibekeel/config.json', { check: { packages: [{ path: 'packages/group/nested', failOn: { new: [] } }] } });
  assert.deepEqual(buildPlan(p.dir, {}).units[1].profile.failOn.new, []);
});

test('history scanning a subproject excludes parent and sibling files', async (t) => {
  const p = repo(t, { 'outside.js': `const k="${key()}";`, 'apps/web/app.js': 'module.exports=1;' });
  const found = await scanHistory(path.join(p.dir, 'apps/web'), makeMatcher(DEFAULT_CONFIG), () => false);
  assert.deepEqual(found, []);
  p.write('apps/web/leak.js', `const k="${key()}";`); p.git('add', '.'); p.git('commit', '-qm', 'inside');
  const inside = await scanHistory(path.join(p.dir, 'apps/web'), makeMatcher(DEFAULT_CONFIG), () => false);
  assert.ok(inside.some((f) => f.file === 'leak.js'));
  assert.ok(inside.every((f) => !f.file.includes('outside')));
});

test('critical findings fail public checks', (t) => {
  const p = repo(t, { 'public/index.html': '<html lang="en"><head><title>A complete example page</title><meta name="description" content="A detailed example description for a local test page."><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://app.example.test/"></head><body><h1>Example</h1></body></html>', 'public/robots.txt': 'User-agent: Googlebot\nDisallow: /\nSitemap: https://app.example.test/sitemap.xml', 'public/sitemap.xml': '<urlset><url><loc>https://app.example.test/</loc></url></urlset>' }, { scanners: ['seo'] });
  const r = run(p.dir);
  assert.equal(r.code, 1);
  assert.ok(r.report.findings.some((f) => f.severity === 'critical'));
  assert.ok(r.report.summary.failing > 0);
});

test('unscanned baseline findings remain unverified, and overlapping scanners deduplicate', (t) => {
  const p = repo(t, { 'public/index.html': '<meta name="viewport" content="maximum-scale=1">' }, { scanners: ['ui'] });
  run(p.dir, '--update-baseline');
  p.write('.vibekeel/config.json', { check: { profile: 'prototype', commands: [], scanners: ['secrets'] } });
  const r = run(p.dir, '--update-baseline');
  assert.ok(!r.report.resolved.some((f) => f.ruleId === 'ui.zoom-disabled'));
  assert.ok(r.report.unverified.some((f) => f.ruleId === 'ui.zoom-disabled'));
  assert.ok(F.readBaseline(p.dir).findings.some((f) => f.ruleId === 'ui.zoom-disabled'));
  const leak = repo(t, { 'app.js': `const k="${key()}";` }, { scanners: ['secrets', 'secrets-history'] });
  const both = run(leak.dir).report.findings.filter((f) => f.file === 'app.js');
  assert.equal(both.length, 1);
});

test('invalid arguments, config and metadata fail before executing commands', (t) => {
  const p = repo(t, { 'marker.js': "require('fs').writeFileSync('ran-marker','1');" }, { commands: ['test'], commandsMap: { test: 'node marker.js' } });
  for (const args of [['--plna'], ['--format', 'bogus'], ['--project'], ['--gate', '../config']]) assert.equal(run(p.dir, ...args).code, 2);
  for (const bad of [{ scanners: ['secret'] }, { requireConfidence: null }, { failOn: { new: ['severe'] } }]) {
    p.write('.vibekeel/config.json', { check: { commands: ['test'], commandsMap: { test: 'node marker.js' }, ...bad } });
    assert.equal(run(p.dir).code, 2);
  }
  p.write('.vibekeel/config.json', { check: { commands: ['test'], scanners: [], commandsMap: { test: 'node marker.js' } } });
  p.write('.vibekeel/accepted.json', [{ ruleId: 'ui.tiny-text', reason: 'temporary', owner: 'review', reviewBy: 'never' }]);
  assert.equal(run(p.dir).code, 2);
  assert.equal(F.acceptanceFor({ ruleId: 'ui.tiny-text' }, [{ ruleId: 'ui.tiny-text', reason: 'temporary', owner: 'review', reviewBy: '2999-99-99' }]).invalid, true);
  fs.unlinkSync(path.join(p.dir, '.vibekeel/accepted.json'));
  p.write('.vibekeel/baseline.json', { findings: {} });
  assert.equal(run(p.dir).code, 2);
  assert.equal(fs.existsSync(path.join(p.dir, 'ran-marker')), false);
});

test('gate reports use ignored or external paths and stay fresh after writing', (t) => {
  const p = repo(t, { 'app.js': 'module.exports=1;' }, { scanners: ['secrets'] });
  assert.equal(run(p.dir, '--gate', 'launch', '--output', 'report.json').code, 2);
  const r = run(p.dir, '--gate', 'launch', '--output', '.vibekeel/reports/report.json', '--sarif', '.vibekeel/reports/report.sarif');
  assert.equal(r.code, 0, r.text);
  assert.equal(checkGate(p.dir, 'launch').ok, true);
});

test('progress notes do not stale gates, while policy edits and renames into source do', (t) => {
  const p = repo(t, { '.vibekeel/evidence/snippet.js': 'module.exports=1;' }, { scanners: ['secrets'] });
  assert.equal(run(p.dir, '--gate', 'launch').code, 0);
  p.write('.vibekeel/state.md', 'Phase: launch');
  assert.equal(checkGate(p.dir, 'launch').ok, true);
  p.write('.vibekeel/config.json', { check: { profile: 'sensitive' } });
  assert.equal(checkGate(p.dir, 'launch').ok, false);
  p.git('restore', '.vibekeel/config.json');
  p.git('mv', '.vibekeel/evidence/snippet.js', 'runtime.js');
  assert.equal(checkGate(p.dir, 'launch').ok, false);
});

test('persistent profile deployment settings reach guards with explicit overrides respected', (t) => {
  const p = repo(t, {}, { profile: 'prototype' });
  assert.equal(loadConfig(p.dir).deployRequireDecision, false);
  p.write('.vibekeel/config.json', { deployRequireDecision: true, check: { profile: 'prototype' } });
  assert.equal(loadConfig(p.dir).deployRequireDecision, true);
});

test('doctor rejects a hook returning another agent response contract', (t) => {
  const command = `node "${path.resolve(__dirname, '../hooks/guard.js').split(path.sep).join('/')}" --agent codex`;
  const p = repo(t, { '.gemini/settings.json': { hooks: { BeforeTool: [{ matcher: 'run_shell_command', hooks: [{ type: 'command', command }] }] } } });
  const lines = [];
  assert.equal(doctor({ project: p.dir }, (s) => lines.push(s)), 1);
  assert.ok(lines.some((s) => s.includes('Gemini CLI:') && s.includes('BROKEN')));
});
