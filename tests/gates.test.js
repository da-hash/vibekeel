'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { DEFAULT_CONFIG } = require('../hooks/lib/common');
const { checkGate, checkLaunch } = require('../hooks/lib/gates');
const deploy = require('../hooks/guard-deploy-gate');

const GATE = path.join(__dirname, '..', 'scripts', 'gate.js');

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-gate-'));
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log(1)\n');
  g('add', '-A'); g('commit', '-q', '-m', 'one');
  return { dir, g };
}
const gate = (dir, ...args) => spawnSync(process.execPath, [GATE, ...args, '--cwd', dir], { encoding: 'utf8' });

test('gate run records evidence and passes only when every check passes', () => {
  const { dir } = repo();
  const ok = gate(dir, 'run', 'launch', '--check', 'node-ok::node -e "process.exit(0)"');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const rec = JSON.parse(fs.readFileSync(path.join(dir, '.vibekeel', 'gates', 'launch.json'), 'utf8'));
  assert.equal(rec.passed, true);
  assert.equal(rec.checks[0].name, 'node-ok');
  assert.equal(rec.checks[0].exitCode, 0);
  assert.match(rec.commit, /^[0-9a-f]{40}$/);
  assert.equal(checkGate(dir, 'launch').ok, true);

  const bad = gate(dir, 'run', 'launch', '--check', 'ok::node -e "0"', '--check', 'tests::node -e "console.log(\'boom\');process.exit(3)"');
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /FAIL \(exit 3\)/);
  assert.match(bad.stdout, /boom/);
  const r = checkGate(dir, 'launch');
  assert.equal(r.ok, false);
  assert.match(r.reason, /failed \(tests\)/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a gate goes stale after a new commit or uncommitted changes', () => {
  const { dir, g } = repo();
  gate(dir, 'run', 'launch', '--check', 'ok::node -e "0"');
  assert.equal(checkGate(dir, 'launch').ok, true);
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log(2)\n');
  assert.match(checkGate(dir, 'launch').reason, /uncommitted/);
  g('commit', '-qam', 'two');
  assert.match(checkGate(dir, 'launch').reason, /but the code is now at/);
  const v = gate(dir, 'verify', 'launch');
  assert.equal(v.status, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('gate output redacts secrets', () => {
  const { dir } = repo();
  const key = 'sk' + '_live_' + 'Zq81mXv0Lr7TnB4wPc29Hd6Ks';
  gate(dir, 'run', 'leaky', '--check', `echo::node -e "console.log('key ${key}'); process.exit(1)"`);
  const rec = fs.readFileSync(path.join(dir, '.vibekeel', 'gates', 'leaky.json'), 'utf8');
  assert.ok(!rec.includes(key));
  assert.match(rec, /REDACTED/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('deploy guard: production deploy commands ask without a fresh launch gate', () => {
  const c = (ok) => ({ dir: '/p', config: { ...DEFAULT_CONFIG }, check: () => ({ ok, reason: ok ? 'passed' : 'no "launch" gate has been recorded' }) });
  const d = (command, ctx) => { const r = deploy.evaluate({ tool_name: 'Bash', tool_input: { command } }, ctx); return r ? r.decision : 'allow'; };
  for (const cmd of ['vercel --prod', 'npx vercel deploy --prod', 'fly deploy', 'firebase deploy --only hosting', 'supabase db push', 'terraform apply -auto-approve', 'git push heroku main', 'npx wrangler deploy', 'npx prisma migrate deploy']) {
    assert.equal(d(cmd, c(false)), 'ask', cmd);
    assert.equal(d(cmd, c(true)), 'allow', cmd);
  }
  for (const cmd of ['vercel', 'vercel dev', 'netlify deploy', 'npm run build', 'terraform plan', 'git push origin feature/x', 'npx prisma migrate dev']) {
    assert.equal(d(cmd, c(false)), 'allow', cmd);
  }
  const off = { ...c(false), config: { ...DEFAULT_CONFIG, deployGate: false } };
  assert.equal(d('vercel --prod', off), 'allow');
});

