'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { DEFAULT_CONFIG } = require('../hooks/lib/common');
const { findSecrets } = require('../hooks/lib/secret-patterns');
const hardcoded = require('../hooks/block-hardcoded-secrets');
const secrets = require('../hooks/protect-secrets');

// Fake credentials assembled at runtime so this file never contains a key-shaped literal.
const FAKE = {
  aws: 'AKIA' + 'Z7Q2M4N8K1P5R3T6',
  github: 'ghp' + '_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8',
  stripe: 'sk' + '_live_' + '4eC39HqLyjWDarjtT1zdp7dc9X2',
  pem: '-----BEGIN ' + 'RSA PRIVATE KEY-----',
  random: 'q8Zr' + '2LxV9mTpK4wB7nYc',
};

const DIR = path.resolve(os.tmpdir(), 'vibekeel-project');
const ctx = (extra = {}) => ({ dir: DIR, config: { ...DEFAULT_CONFIG, ...extra } });
const decision = (r) => (r ? r.decision : 'allow');
const types = (text) => findSecrets(text).map((f) => f.type);

test('findSecrets detects provider keys', () => {
  assert.deepEqual(types(`const k = "${FAKE.aws}"`), ['AWS access key']);
  assert.deepEqual(types(`token=${FAKE.github}`).slice(0, 1), ['GitHub token']);
  assert.ok(types(`stripe(${JSON.stringify(FAKE.stripe)})`).includes('Stripe live key'));
  assert.ok(types(`${FAKE.pem}\nMIIE...`).includes('Private key'));
});

test('findSecrets detects hardcoded assignments and connection strings', () => {
  assert.ok(types(`const apiKey = "${FAKE.random}";`).some((t) => t.startsWith('Hardcoded')));
  assert.ok(types(`DB_PASSWORD: '${FAKE.random}'`).some((t) => t.startsWith('Hardcoded')));
  assert.ok(types(`postgres://app:${FAKE.random}@db.internal:5432/app`).includes('Connection string with password'));
});

test('findSecrets ignores placeholders and env lookups', () => {
  assert.deepEqual(types('const apiKey = process.env.API_KEY;'), []);
  assert.deepEqual(types('apiKey: "your-api-key-here"'), []);
  assert.deepEqual(types('password = "changeme"'), []);
  assert.deepEqual(types('password: "password123"'), []);
  assert.deepEqual(types('token = "${TOKEN}"'), []);
  assert.deepEqual(types('secret_name = "stripe-webhook-secret"'), []);
  assert.deepEqual(types('postgres://user:${DB_PASS}@localhost/db'), []);
  assert.deepEqual(types('const tokenizer = new Tokenizer("abc");'), []);
});

test('findSecrets returns redacted matches only', () => {
  const [f] = findSecrets(`k = "${FAKE.aws}"`);
  assert.ok(!f.match.includes(FAKE.aws));
  assert.match(f.match, /\*\*\*\*/);
});

test('block-hardcoded-secrets: denies credentials in source, allows .env and ignored paths', () => {
  const write = (file_path, content, c = ctx()) => decision(hardcoded.evaluate({ tool_name: 'Write', tool_input: { file_path, content } }, c));
  assert.equal(write(path.join(DIR, 'src/pay.js'), `const s = "${FAKE.stripe}"`), 'deny');
  assert.equal(write(path.join(DIR, 'src/pay.js'), 'const s = process.env.STRIPE_KEY'), 'allow');
  assert.equal(write(path.join(DIR, '.env'), `STRIPE_KEY=${FAKE.stripe}`), 'allow');
  assert.equal(write(path.join(DIR, 'tests/fixtures/keys.js'), `"${FAKE.aws}"`, ctx({ secretScanIgnore: ['tests/fixtures/*'] })), 'allow');
  const edit = hardcoded.evaluate({ tool_name: 'Edit', tool_input: { file_path: path.join(DIR, 'a.py'), old_string: 'x', new_string: `KEY = "${FAKE.github}"` } }, ctx());
  assert.equal(decision(edit), 'deny');
  assert.match(edit.reason, /environment variable/);
});

test('protect-secrets: git add of a secret file is denied', () => {
  const d = (command) => decision(secrets.evaluate({ tool_name: 'Bash', tool_input: { command } }, ctx()));
  assert.equal(d('git add .env'), 'deny');
  assert.equal(d('git add -f config/.env.production'), 'deny');
  assert.equal(d('git add .env.example src/'), 'allow');
  assert.equal(d('git add -A'), 'allow');
});

test('scan-secrets: finds secrets in the tree, committed .env, and in history after removal', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-scan-'));
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'config.js'), `module.exports = { key: "${FAKE.aws}" };\n`);
  fs.writeFileSync(path.join(repo, '.env'), 'X=1\n');
  g('add', '-A'); g('commit', '-q', '-m', 'one');
  fs.writeFileSync(path.join(repo, 'config.js'), 'module.exports = { key: process.env.KEY };\n');
  g('rm', '-q', '--cached', '.env');
  fs.writeFileSync(path.join(repo, '.gitignore'), '.env\n');
  g('add', '-A'); g('commit', '-q', '-m', 'two');

  const script = path.join(__dirname, '..', 'skills', 'security-audit', 'scripts', 'scan-secrets.js');
  const treeOnly = spawnSync(process.execPath, [script, repo, '--json'], { encoding: 'utf8' });
  assert.equal(treeOnly.status, 0, treeOnly.stdout + treeOnly.stderr);

  const full = spawnSync(process.execPath, [script, repo, '--history', '--json'], { encoding: 'utf8' });
  assert.equal(full.status, 1);
  const out = JSON.parse(full.stdout);
  const kinds = out.findings.map((f) => `${f.where}:${f.type}`);
  assert.ok(kinds.includes('history:AWS access key'), kinds.join(', '));
  assert.ok(kinds.includes('history:Secret file was committed at some point'), kinds.join(', '));
  assert.ok(!full.stdout.includes(FAKE.aws), 'scanner output must be redacted');
  fs.rmSync(repo, { recursive: true, force: true });
});

test('scan-secrets: flags a committed .env in the current tree', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-scan-'));
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, '.env'), 'X=1\n');
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n');
  g('add', '-A'); g('commit', '-q', '-m', 'one');
  const script = path.join(__dirname, '..', 'skills', 'security-audit', 'scripts', 'scan-secrets.js');
  const r = spawnSync(process.execPath, [script, repo, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.ok(JSON.parse(r.stdout).findings.some((f) => f.type === 'Secret file is committed to git'));
  fs.rmSync(repo, { recursive: true, force: true });
});

test('file paths under secret-sounding keys are not credentials', () => {
  const { findSecrets } = require('../hooks/lib/secret-patterns');
  assert.deepEqual(findSecrets("const S = { secrets: 'skills/security-audit/scripts/scan-secrets.js' };"), []);
  assert.deepEqual(findSecrets('apiKeyFile: "./config/keys/api-key.json"'), []);
  const real = 'api_key = "' + ['Zx81', 'Qw7L', 'p0Rt', '5Yv3'].join('') + '"';
  assert.equal(findSecrets(real).length, 1, 'a real-looking value is still caught');
});
