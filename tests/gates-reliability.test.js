'use strict';
// Evidence-gate correctness: the cases reproduced in review, plus the launch decision and redaction.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { DEFAULT_CONFIG } = require('../hooks/lib/common');
const { checkGate, checkLaunch } = require('../hooks/lib/gates');
const { redactText } = require('../hooks/lib/secret-patterns');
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
const okCheck = 'ok::node -e "0"';
// A check whose command is a node script file, so no shell quoting is involved.
function scriptCheck(dir, name, body) {
  const file = path.join(os.tmpdir(), `vibekeel-check-${process.pid}-${Math.random().toString(36).slice(2)}.js`);
  fs.writeFileSync(file, body);
  return `${name}::node "${file}"`;
}

test('evidence recorded against dirty code never counts, even after the code is restored', () => {
  const { dir } = repo();
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log("experiment")\n');
  gate(dir, 'run', 'launch', '--check', okCheck);
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log(1)\n'); // tree is clean again
  const r = checkGate(dir, 'launch');
  assert.equal(r.ok, false);
  assert.match(r.reason, /recorded against uncommitted changes/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('untracked application files make a gate stale', () => {
  const { dir } = repo();
  gate(dir, 'run', 'launch', '--check', okCheck);
  assert.equal(checkGate(dir, 'launch').ok, true);
  fs.writeFileSync(path.join(dir, 'new-feature.js'), 'module.exports = 1\n');
  const r = checkGate(dir, 'launch');
  assert.equal(r.ok, false);
  assert.match(r.reason, /new-feature\.js/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a gate file copied outside a git repository is rejected', () => {
  const { dir } = repo();
  gate(dir, 'run', 'launch', '--check', okCheck);
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-nogit-'));
  fs.mkdirSync(path.join(elsewhere, '.vibekeel', 'gates'), { recursive: true });
  fs.copyFileSync(path.join(dir, '.vibekeel', 'gates', 'launch.json'), path.join(elsewhere, '.vibekeel', 'gates', 'launch.json'));
  const r = checkGate(elsewhere, 'launch');
  assert.equal(r.ok, false);
  assert.match(r.reason, /no known git commit/);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(elsewhere, { recursive: true, force: true });
});

test('a gate whose checks change files is recorded as unstable and does not count', () => {
  const { dir } = repo();
  const out = gate(dir, 'run', 'launch', '--check', scriptCheck(dir, 'formatter', "require('fs').writeFileSync('app.js', 'changed')"));
  assert.equal(out.status, 0);
  assert.match(out.stdout, /does NOT count/);
  const r = checkGate(dir, 'launch');
  assert.equal(r.ok, false);
  assert.match(r.reason, /changed while/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('writing evidence into .vibekeel/ does not make the tree dirty', () => {
  const { dir } = repo();
  gate(dir, 'run', 'launch', '--check', okCheck);
  gate(dir, 'run', 'other', '--check', okCheck);
  assert.equal(checkGate(dir, 'launch').ok, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('deploy clearance needs passing checks AND a "go" decision for the same commit', () => {
  const { dir, g } = repo();
  gate(dir, 'run', 'launch', '--check', okCheck);
  assert.equal(checkGate(dir, 'launch').ok, true);
  let r = checkLaunch(dir, 'launch');
  assert.equal(r.ok, false);
  assert.match(r.reason, /no "launch" go\/no-go decision/);

  gate(dir, 'decide', 'launch', '--no-go', '--blocker', "any user can read other users' orders");
  assert.match(checkLaunch(dir, 'launch').reason, /decision is "no-go".*orders/);

  const refused = gate(dir, 'decide', 'launch', '--go', '--blocker', 'still open');
  assert.equal(refused.status, 2, 'a go with open blockers is refused');

  gate(dir, 'decide', 'launch', '--go', '--accept', 'no load test: fewer than 50 users at launch');
  r = checkLaunch(dir, 'launch');
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.decision.acceptedRisks, ['no load test: fewer than 50 users at launch']);
  assert.equal(gate(dir, 'verify', 'launch', '--decision').status, 0);
  assert.equal(deploy.evaluate({ tool_name: 'Bash', tool_input: { command: 'vercel --prod' } }, { dir, config: { ...DEFAULT_CONFIG } }), null);

  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log(3)\n');
  g('commit', '-qam', 'three');
  assert.equal(checkLaunch(dir, 'launch').ok, false, 'checks and decision are tied to their commit');
  const asked = deploy.evaluate({ tool_name: 'Bash', tool_input: { command: 'vercel --prod' } }, { dir, config: { ...DEFAULT_CONFIG } });
  assert.equal(asked.decision, 'ask');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('deployRequireDecision: false accepts the machine gate alone', () => {
  const { dir } = repo();
  gate(dir, 'run', 'launch', '--check', okCheck);
  const r = deploy.evaluate({ tool_name: 'Bash', tool_input: { command: 'fly deploy' } }, { dir, config: { ...DEFAULT_CONFIG, deployRequireDecision: false } });
  assert.equal(r, null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('redaction removes the exact detected secret: punctuation passwords, private keys, names, commands', () => {
  const { dir } = repo();
  const pw = ['Zq9', '#vL!', '2m@8'].join('') + 'xK';
  const conn = `postgres://admin:${pw}@db.example.test/app`;
  const pk = ['PRIVATE', 'KEY'].join(' '); // built from pieces so secret scanners don't flag this test
  const keyLines = [`-----BEGIN RSA ${pk}-----`, 'MIIEowIBAAKCAQEA1xQ9', 'b3BlbnNzaC1rZXktdjE', `-----END RSA ${pk}-----`];
  const body = `console.log(${JSON.stringify(conn)}); console.log(${JSON.stringify(keyLines.join('\n'))});`;
  gate(dir, 'run', 'leaky', '--check', scriptCheck(dir, `db ${conn}`, body));
  const rec = fs.readFileSync(path.join(dir, '.vibekeel', 'gates', 'leaky.json'), 'utf8');
  assert.ok(!rec.includes(pw), 'password removed everywhere');
  assert.ok(!rec.includes('MIIEowIBAAKCAQEA1xQ9') && !rec.includes('b3BlbnNzaC1rZXktdjE'), 'every line of the key block removed');
  assert.match(JSON.parse(rec).checks[0].name, /postgres:\/\/admin:\[REDACTED\]@db\.example\.test/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('redactText covers env assignments, CLI flags and auth headers but leaves references alone', () => {
  const key = ['h7Gk', '2pQx', '9wLm'].join('');
  assert.equal(redactText(`API_KEY=${key} npm test`), 'API_KEY=[REDACTED] npm test');
  assert.equal(redactText(`mysql --password=${key} -u root`), 'mysql --password=[REDACTED] -u root');
  assert.equal(redactText(`curl -H "Authorization: Bearer ${key}abcd"`), 'curl -H "Authorization: Bearer [REDACTED]"');
  assert.equal(redactText('DATABASE_URL=postgres://u:${PASS}@h/db'), 'DATABASE_URL=postgres://u:${PASS}@h/db');
  assert.equal(redactText('API_KEY=$API_KEY npm test'), 'API_KEY=$API_KEY npm test');
  assert.equal(redactText('npm test && echo done'), 'npm test && echo done');
});

test('stale reasons name the changed files correctly', () => {
  const { dir } = repo();
  gate(dir, 'run', 'launch', '--check', okCheck);
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log("edited")\n');
  assert.match(checkGate(dir, 'launch').reason, /\(app\.js\)/);
  fs.rmSync(dir, { recursive: true, force: true });
});
