'use strict';
// Regression tests for the second review round: each test reproduces one reported issue.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { DEFAULT_CONFIG, substitutions, withoutSingleQuoted } = require('../hooks/lib/common');
const { redactText } = require('../hooks/lib/secret-patterns');
const scope = require('../hooks/guard-pentest-scope');
const secrets = require('../hooks/protect-secrets');
const { doctor } = require('../scripts/doctor');
const { scanUrl } = require('../skills/seo/scripts/scan-seo');

const passphrase = ['correct', 'horse', 'battery', 'staple'].join(' ');

test('1. quoted passphrases with spaces are redacted in assignments, flags and config', () => {
  for (const [input, expected] of [
    [`PASSWORD="${passphrase}" npm test`, 'PASSWORD="[REDACTED]" npm test'],
    [`mysql --password "${passphrase}" -u root`, 'mysql --password "[REDACTED]" -u root'],
    [`export DB_PASS='${passphrase}'`, "export DB_PASS='[REDACTED]'"],
    [`db_password: "${passphrase}"`, 'db_password: "[REDACTED]"'],
    [`--passphrase="${passphrase}"`, '--passphrase="[REDACTED]"'],
  ]) assert.equal(redactText(input), expected, input);
  // References and placeholders stay readable.
  assert.equal(redactText('PASSWORD="${DB_PASS}" npm test'), 'PASSWORD="${DB_PASS}" npm test');
  assert.equal(redactText('API_KEY=$API_KEY npm test'), 'API_KEY=$API_KEY npm test');
  assert.equal(redactText('PASSWORD="your-password-here"'), 'PASSWORD="your-password-here"');
});

test('2. a scan touching any production port asks, even mixed with staging ports', () => {
  const run = (pentest, command) => {
    const r = scope.evaluate({ tool_name: 'Bash', tool_input: { command } }, { config: { ...DEFAULT_CONFIG, pentest } });
    return r ? r.decision : 'allow';
  };
  const A = { targets: ['localhost'], production: ['localhost:443'] };
  assert.equal(run(A, 'nmap -p 443 localhost'), 'ask');
  assert.equal(run(A, 'nmap -p 3000,443 localhost'), 'ask', 'mixed ports still touch production');
  assert.equal(run(A, 'nmap localhost'), 'ask', 'a full port scan includes the production port');
  assert.equal(run(A, 'nmap -p 3000 localhost'), 'allow');
  const B = { targets: ['localhost:3000'], production: ['localhost:443'] };
  assert.equal(run(B, 'nmap -p 3000,443 localhost'), 'ask', 'each port covered by one list: in scope, production asks');
  assert.equal(run(B, 'nmap -p 3000,8080 localhost'), 'deny', '8080 is in neither list');
});

test('3. single-quoted and escaped examples are literal text, not commands', () => {
  const d = (command) => { const r = secrets.evaluate({ tool_name: 'Bash', tool_input: { command } }, { config: DEFAULT_CONFIG }); return r ? r.decision : 'allow'; };
  assert.equal(d("printf '%s\\n' '$(cat .env)'"), 'allow');
  assert.equal(d("echo 'run $(cat .env) to see it'"), 'allow');
  assert.equal(d("echo '`cat .env`'"), 'allow');
  assert.equal(d("echo 'export API_KEY=$API_KEY'"), 'allow');
  assert.equal(d('echo \\$(cat .env)'), 'allow', 'backslash-escaped substitution is literal');
  // Real substitutions still run, so they are still denied.
  assert.equal(d('echo $(cat .env)'), 'deny');
  assert.equal(d('echo "$(cat .env)"'), 'deny', 'double quotes still run substitutions');
  assert.equal(d('echo `cat .env`'), 'deny');
  assert.equal(d('x=$(echo $(cat .env))'), 'deny', 'nested substitution');
  assert.equal(d('echo "$API_KEY"'), 'deny');
  assert.deepEqual(substitutions("a '$(x)' \"$(y)\" `z` \\$(w) $(echo $(v))"), ['y', 'z', 'echo $(v)']);
  assert.equal(withoutSingleQuoted("a '$B' \"$C\""), 'a \'  \' "$C"');
});

test('4. doctor only reports guards ACTIVE when they are attached where the agent runs them', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-doctor2-'));
  fs.mkdirSync(path.join(dir, '.gemini'));
  const guard = path.join(__dirname, '..', 'hooks', 'guard.js').split(path.sep).join('/');
  const cmd = `node "${guard}" --agent gemini`;
  const write = (cfg) => fs.writeFileSync(path.join(dir, '.gemini', 'settings.json'), JSON.stringify(cfg));
  const report = () => { const lines = []; const code = doctor({ project: dir }, (l) => lines.push(l)); return { code, text: lines.join('\n') }; };

  write({ hooks: { AfterTool: [{ matcher: 'web_fetch', hooks: [{ type: 'command', command: cmd }] }] } });
  let r = report();
  assert.equal(r.code, 1);
  assert.match(r.text, /Gemini CLI: .*guards BROKEN .*AfterTool/);

  write({ hooks: { BeforeTool: [{ matcher: 'web_fetch', hooks: [{ type: 'command', command: cmd }] }] } });
  r = report();
  assert.equal(r.code, 1);
  assert.match(r.text, /guards BROKEN .*matcher covering run_shell_command/);

  write({ hooks: { BeforeTool: [{ matcher: 'run_shell_command|read_file', hooks: [{ type: 'command', command: cmd }] }] } });
  r = report();
  assert.match(r.text, /Gemini CLI: .*guards ACTIVE \(attached to BeforeTool for run_shell_command/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('5. the crawl ends as soon as the request budget is used up', async () => {
  let hits = 0;
  const server = http.createServer((req, res) => {
    hits++;
    const port = server.address().port;
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      return res.end(`<urlset>${Array.from({ length: 100 }, (_, i) => `<url><loc>http://127.0.0.1:${port}/p${i}</loc></url>`).join('')}</urlset>`);
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><html lang="en"><head><title>x</title></head><body><h1>x</h1></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const started = Date.now();
    const r = await scanUrl(`http://127.0.0.1:${server.address().port}/`, { pages: 200, delay: 50, maxRequests: 5 });
    assert.ok(hits <= 5, `${hits} requests`);
    assert.ok(Date.now() - started < 1500, `took ${Date.now() - started} ms: it kept waiting on URLs it would never fetch`);
    assert.equal(r.budgetExhausted, true);
    assert.ok(r.site.issues.some((i) => i.check === 'budget'));
    assert.ok(!r.site.issues.some((i) => i.check === 'broken'), 'unfetched URLs are not reported as broken');
  } finally { server.close(); }
});
