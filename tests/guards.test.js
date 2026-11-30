'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const { DEFAULT_CONFIG, splitCommands } = require('../hooks/lib/common');
const secrets = require('../hooks/protect-secrets');
const branch = require('../hooks/protect-branch');
const destructive = require('../hooks/guard-destructive');
const live = require('../hooks/guard-live-writes');
const { decide } = require('../hooks/guard');

const DIR = path.resolve(os.tmpdir(), 'vibekeel-project');
const ctx = (extra = {}) => ({ dir: DIR, config: { ...DEFAULT_CONFIG, ...extra } });
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const ps = (command) => ({ tool_name: 'PowerShell', tool_input: { command } });
const decision = (r) => (r ? r.decision : 'allow');

test('splitCommands splits on separators but not inside quotes', () => {
  assert.deepEqual(splitCommands('a && b || c; d | e'), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(splitCommands('echo "a && b"'), ['echo "a && b"']);
});

test('protect-secrets: Read of secret files is denied, templates allowed', () => {
  const read = (file_path) => decision(secrets.evaluate({ tool_name: 'Read', tool_input: { file_path } }, ctx()));
  assert.equal(read('/repo/.env'), 'deny');
  assert.equal(read('C:\\repo\\.env.local'), 'deny');
  assert.equal(read('/repo/.env.production'), 'deny');
  assert.equal(read('/home/me/.ssh/id_ed25519'), 'deny');
  assert.equal(read('/repo/certs/server.pem'), 'deny');
  assert.equal(read('/repo/.env.example'), 'allow');
  assert.equal(read('/repo/.env.sample'), 'allow');
  assert.equal(read('/home/me/.ssh/id_ed25519.pub'), 'allow');
  assert.equal(read('/repo/src/env.ts'), 'allow');
  assert.equal(read('/repo/README.md'), 'allow');
});

test('protect-secrets: config can add and allow files', () => {
  const c = ctx({ secretFiles: ['config.prod.json'], allowFiles: ['.env.test'] });
  const read = (file_path) => decision(secrets.evaluate({ tool_name: 'Read', tool_input: { file_path } }, c));
  assert.equal(read('/r/config.prod.json'), 'deny');
  assert.equal(read('/r/.env.test'), 'allow');
});

test('protect-secrets: editing a secret file asks', () => {
  assert.equal(decision(secrets.evaluate({ tool_name: 'Edit', tool_input: { file_path: '/r/.env' } }, ctx())), 'ask');
  assert.equal(decision(secrets.evaluate({ tool_name: 'Write', tool_input: { file_path: '/r/app.js' } }, ctx())), 'allow');
});

test('protect-secrets: shell reads and env dumps are denied', () => {
  const d = (c) => decision(secrets.evaluate(bash(c), ctx()));
  assert.equal(d('cat .env'), 'deny');
  assert.equal(d('cd app && cat ./config/.env.local'), 'deny');
  assert.equal(d('grep TOKEN .env'), 'deny');
  assert.equal(d('node -e "x" < .env'), 'deny');
  assert.equal(d('printenv'), 'deny');
  assert.equal(d('env'), 'deny');
  assert.equal(d('echo $GITHUB_TOKEN'), 'deny');
  assert.equal(d('echo "$API_KEY"'), 'deny');
  assert.equal(decision(secrets.evaluate(ps('Get-Content .env'), ctx())), 'deny');
  assert.equal(decision(secrets.evaluate(ps('gci env:'), ctx())), 'deny');
  assert.equal(decision(secrets.evaluate(ps('Write-Output $env:STRIPE_API_KEY'), ctx())), 'deny');
});

test('protect-secrets: ordinary shell use is allowed', () => {
  const d = (c) => decision(secrets.evaluate(bash(c), ctx()));
  assert.equal(d('cat .env.example'), 'allow');
  assert.equal(d('cp .env.example .env'), 'allow');
  assert.equal(d('echo $PATH'), 'allow');
  assert.equal(d('npm test'), 'allow');
  assert.equal(d('env NODE_ENV=test npm test'), 'allow');
  assert.equal(d('ls -la'), 'allow');
  assert.equal(d('git status'), 'allow');
});

test('protect-branch: commit on main denied, on feature allowed', () => {
  const onMain = { ...ctx(), branchOf: () => 'main' };
  const onFeat = { ...ctx(), branchOf: () => 'feature/x' };
  assert.equal(decision(branch.evaluate(bash('git commit -m "x"'), onMain)), 'deny');
  assert.equal(decision(branch.evaluate(bash('git add . && git commit -m "x"'), onMain)), 'deny');
  assert.equal(decision(branch.evaluate(bash('git commit -m "x"'), onFeat)), 'allow');
  assert.equal(decision(branch.evaluate(bash('git status'), onMain)), 'allow');
});

test('protect-branch: pushes to protected branches ask, force pushes deny', () => {
  const onFeat = { ...ctx(), branchOf: () => 'feature/x' };
  const onMain = { ...ctx(), branchOf: () => 'main' };
  assert.equal(decision(branch.evaluate(bash('git push -u origin feature/x'), onFeat)), 'allow');
  assert.equal(decision(branch.evaluate(bash('git push'), onFeat)), 'allow');
  assert.equal(decision(branch.evaluate(bash('git push origin main'), onFeat)), 'ask');
  assert.equal(decision(branch.evaluate(bash('git push origin HEAD:main'), onFeat)), 'ask');
  assert.equal(decision(branch.evaluate(bash('git push'), onMain)), 'ask');
  assert.equal(decision(branch.evaluate(bash('git push --force origin main'), onFeat)), 'deny');
  assert.equal(decision(branch.evaluate(bash('git push origin +main'), onFeat)), 'deny');
  assert.equal(decision(branch.evaluate(bash('git push --force origin feature/x'), onFeat)), 'allow');
});

test('protect-branch: --no-verify denied; custom branches respected', () => {
  const onFeat = { ...ctx(), branchOf: () => 'feature/x' };
  assert.equal(decision(branch.evaluate(bash('git commit --no-verify -m x'), onFeat)), 'deny');
  const dev = { ...ctx({ protectedBranches: ['develop'] }), branchOf: () => 'develop' };
  assert.equal(decision(branch.evaluate(bash('git commit -m x'), dev)), 'deny');
  const none = { ...ctx({ protectedBranches: [] }), branchOf: () => 'main' };
  assert.equal(decision(branch.evaluate(bash('git commit -m x'), none)), 'allow');
});

test('protect-branch: currentBranch works in a new repo before the first commit', () => {
  const fs = require('fs');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-git-'));
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  assert.equal(branch.currentBranch(repo), 'main');
  const r = branch.evaluate(bash('git commit -m x'), { dir: repo, config: { ...DEFAULT_CONFIG } });
  assert.equal(decision(r), 'deny');
  fs.rmSync(repo, { recursive: true, force: true });
});

test('guard-destructive: catastrophic deletes denied', () => {
  const d = (c) => decision(destructive.evaluate(bash(c), ctx()));
  assert.equal(d('rm -rf /'), 'deny');
  assert.equal(d('rm -rf ~'), 'deny');
  assert.equal(d('sudo rm -rf /*'), 'deny');
  assert.equal(d('rm -fr $HOME'), 'deny');
  assert.equal(d('rm -rf .'), 'deny');
  assert.equal(decision(destructive.evaluate(ps('Remove-Item -Recurse -Force C:\\'), ctx())), 'deny');
});

test('guard-destructive: deletes outside the project ask, inside are allowed', () => {
  const d = (c) => decision(destructive.evaluate(bash(c), ctx()));
  assert.equal(d('rm -rf node_modules'), 'allow');
  assert.equal(d('rm -rf ./dist build'), 'allow');
  assert.equal(d(`rm -rf ${path.join(DIR, 'tmp')}`), 'allow');
  assert.equal(d('rm -rf ../other-project'), 'ask');
  assert.equal(d('rm -rf /var/lib/data'), 'ask');
  assert.equal(d('rm file.txt'), 'allow');
});

test('guard-destructive: discarding work asks', () => {
  const d = (c) => decision(destructive.evaluate(bash(c), ctx()));
  assert.equal(d('git reset --hard HEAD~1'), 'ask');
  assert.equal(d('git clean -fdx'), 'ask');
  assert.equal(d('git checkout -- .'), 'ask');
  assert.equal(d('git restore .'), 'ask');
  assert.equal(d('git stash drop'), 'ask');
  assert.equal(d('git branch -D old'), 'ask');
  assert.equal(d('psql -c "DROP TABLE users"'), 'ask');
  assert.equal(d('terraform destroy'), 'ask');
  assert.equal(d('git restore --staged .'), 'allow');
  assert.equal(d('git checkout -b feature/x'), 'allow');
  assert.equal(d('git reset HEAD file'), 'allow');
  assert.equal(d('npm run build'), 'allow');
});

test('guard-live-writes: write requests to protected hosts ask, reads allowed', () => {
  const c = ctx({ protectedHosts: ['*.atlassian.net', 'api.example.com'] });
  const d = (cmd, tool = bash) => decision(live.evaluate(tool(cmd), c));
  assert.equal(d('curl -X POST https://acme.atlassian.net/rest/api/3/issue -d @x.json'), 'ask');
  assert.equal(d('curl https://api.example.com/v1/items --data "a=1"'), 'ask');
  assert.equal(d('curl -XDELETE https://api.example.com/v1/items/3'), 'ask');
  assert.equal(d('Invoke-RestMethod -Method Post -Uri https://acme.atlassian.net/x', ps), 'ask');
  assert.equal(d('curl https://acme.atlassian.net/rest/api/3/issue/X-1'), 'allow');
  assert.equal(d('curl -X POST https://localhost:3000/api'), 'allow');
  assert.equal(d('curl -X POST https://evil-atlassian.net/x'), 'allow');
});

test('guard-live-writes: protected tools ask', () => {
  const c = ctx({ protectedTools: ['mcp__*__create*', 'mcp__jira__*'] });
  assert.equal(decision(live.evaluate({ tool_name: 'mcp__github__create_issue', tool_input: {} }, c)), 'ask');
  assert.equal(decision(live.evaluate({ tool_name: 'mcp__jira__get_issue', tool_input: {} }, c)), 'ask');
  assert.equal(decision(live.evaluate({ tool_name: 'mcp__github__get_issue', tool_input: {} }, c)), 'allow');
  assert.equal(decision(live.evaluate({ tool_name: 'mcp__github__create_issue', tool_input: {} }, ctx())), 'allow');
});

test('guard: deny beats ask, disabled guards are skipped', () => {
  const c = { ...ctx(), branchOf: () => 'main' };
  // git reset --hard (ask) together with cat .env (deny) -> deny
  assert.equal(decision(decide(bash('git reset --hard && cat .env'), c)), 'deny');
  assert.equal(decision(decide(bash('git reset --hard'), c)), 'ask');
  const off = { ...ctx({ disabled: ['guard-destructive'] }) };
  assert.equal(decision(decide(bash('git reset --hard'), off)), 'allow');
});

test('guard.js end to end: reads stdin, prints a deny decision', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'hooks', 'guard.js')], {
    input: JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '/x/.env' }, cwd: DIR }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: DIR },
  });
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /^\[vibekeel\]/);
});

test('guard.js end to end: allowed calls print nothing; bad input never blocks', () => {
  const g = path.join(__dirname, '..', 'hooks', 'guard.js');
  const ok = spawnSync(process.execPath, [g], { input: JSON.stringify(bash('npm test')), encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout, '');
  const junk = spawnSync(process.execPath, [g], { input: 'not json', encoding: 'utf8' });
  assert.equal(junk.status, 0);
  assert.equal(junk.stdout, '');
});
