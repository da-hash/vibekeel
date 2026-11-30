'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { normalize, respond } = require('../hooks/lib/agents');
const { evaluateRaw } = require('../hooks/guard');
const { main } = require('../scripts/install');
const { probeDenied } = require('../hooks/lib/agents');

test('installation probes accept only their own agent response contract', () => {
  const native = {
    codex: { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny' } },
    cursor: { permission: 'deny' }, copilot: { permissionDecision: 'deny' }, gemini: { decision: 'deny' },
  };
  for (const [agent, payload] of Object.entries(native)) {
    assert.equal(probeDenied(agent, { status: 0, stdout: JSON.stringify(payload) }), true);
    assert.equal(probeDenied(agent, { status: 2, stdout: '' }), false);
    for (const [other, wrong] of Object.entries(native)) if (agent !== other) assert.equal(probeDenied(agent, { status: 0, stdout: JSON.stringify(wrong) }), false);
  }
});

const GUARD = path.join(__dirname, '..', 'hooks', 'guard.js');
const fakeKey = () => ['sk', 'live', 'Zx81Qw7Lp0Rt5Yv3Nb6Mk2Jh'].join('_');
const decisionOf = (out) => {
  if (!out.stdout) return 'allow';
  const o = JSON.parse(out.stdout);
  return (o.hookSpecificOutput && o.hookSpecificOutput.permissionDecision) || o.permission || o.permissionDecision || o.decision;
};

test('each agent payload maps to the internal tool shape', () => {
  assert.deepEqual(normalize({ hook_event_name: 'beforeShellExecution', command: 'ls' }).calls[0].tool_name, 'Bash');
  assert.equal(normalize({ hook_event_name: 'beforeReadFile', file_path: 'a/.env' }).calls[0].tool_input.file_path, 'a/.env');
  assert.equal(normalize({ hook_event_name: 'beforeMCPExecution', tool_name: 'create_issue', mcp_server_name: 'jira', tool_input: '{}' }).calls[0].tool_name, 'mcp__jira__create_issue');
  assert.equal(normalize({ toolName: 'bash', toolArgs: '{"command":"ls"}' }).calls[0].tool_input.command, 'ls');
  assert.equal(normalize({ toolName: 'create', toolArgs: { path: 'x.js', file_text: 'hi' } }).calls[0].tool_name, 'Write');
  assert.equal(normalize({ hook_event_name: 'BeforeTool', tool_name: 'replace', tool_input: { file_path: 'x', new_string: 'y' } }).calls[0].tool_name, 'Edit');
  assert.equal(normalize({ hook_event_name: 'BeforeTool', tool_name: 'mcp_github_create_pr', tool_input: {} }).calls[0].tool_name, 'mcp__github_create_pr');
  assert.equal(normalize({ toolCall: { name: 'view_file', args: { AbsolutePath: '/p/.env' } } }).calls[0].tool_name, 'Read');
  assert.equal(normalize({ tool_name: 'Bash', tool_input: { command: ['git', 'status'] } }, 'codex').calls[0].tool_input.command, 'git status');
});

test('codex apply_patch is checked file by file', () => {
  const patch = `*** Begin Patch\n*** Add File: src/ok.js\n+const a = 1;\n*** Update File: src/pay.js\n+const k = "${fakeKey()}";\n*** End Patch`;
  const n = normalize({ tool_name: 'apply_patch', tool_input: { command: patch } }, 'codex');
  assert.deepEqual(n.calls.map((c) => c.tool_input.file_path), ['src/ok.js', 'src/pay.js']);
  assert.equal(decisionOf(evaluateRaw({ tool_name: 'apply_patch', tool_input: { command: patch } }, 'codex')), 'deny');
});

test('the same dangerous action is blocked in every agent format', () => {
  const cases = [
    [{ tool_name: 'Read', tool_input: { file_path: '.env' } }, undefined],
    [{ hook_event_name: 'beforeReadFile', file_path: '.env' }, undefined],
    [{ toolName: 'view', toolArgs: { path: '.env' } }, undefined],
    [{ hook_event_name: 'BeforeTool', tool_name: 'read_file', tool_input: { file_path: '.env' } }, undefined],
    [{ toolCall: { name: 'view_file', args: { AbsolutePath: '.env' } } }, undefined],
    [{ tool_name: 'Bash', tool_input: { command: 'cat .env' } }, 'codex'],
  ];
  for (const [raw, hint] of cases) assert.equal(decisionOf(evaluateRaw(raw, hint)), 'deny', JSON.stringify(raw));
});

test('harmless actions stay allowed in every agent format', () => {
  const cases = [
    { tool_name: 'Bash', tool_input: { command: 'npm test' } },
    { hook_event_name: 'beforeShellExecution', command: 'npm test' },
    { toolName: 'bash', toolArgs: { command: 'npm test' } },
    { hook_event_name: 'BeforeTool', tool_name: 'read_file', tool_input: { file_path: 'README.md' } },
    { toolCall: { name: 'run_command', args: { CommandLine: 'npm test' } } },
  ];
  for (const raw of cases) assert.equal(decisionOf(evaluateRaw(raw)), 'allow', JSON.stringify(raw));
});

test('"ask" becomes a clear deny where the agent cannot pause', () => {
  const codex = respond('codex', 'PreToolUse', 'ask', 'git reset --hard throws away work.');
  assert.equal(JSON.parse(codex.stdout).hookSpecificOutput.permissionDecision, 'deny');
  assert.match(JSON.parse(codex.stdout).hookSpecificOutput.permissionDecisionReason, /can't pause/);
  assert.equal(JSON.parse(respond('claude', 'PreToolUse', 'ask', 'x').stdout).hookSpecificOutput.permissionDecision, 'ask');
  assert.equal(JSON.parse(respond('cursor', 'beforeShellExecution', 'ask', 'x').stdout).permission, 'ask');
  assert.equal(JSON.parse(respond('cursor', 'preToolUse', 'ask', 'x').stdout).permission, 'deny');
  assert.equal(JSON.parse(respond('gemini', 'BeforeTool', 'ask', 'x').stdout).decision, 'deny');
});

test('guard.js --agent flag picks the output format', () => {
  const r = spawnSync(process.execPath, [GUARD, '--agent', 'gemini'], {
    input: JSON.stringify({ hook_event_name: 'BeforeTool', tool_name: 'run_shell_command', tool_input: { command: 'printenv' } }), encoding: 'utf8',
  });
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).decision, 'deny');
});

test('installer: install, reinstall, keep user config, uninstall', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-inst-'));
  fs.mkdirSync(path.join(dir, '.gemini'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.gemini', 'settings.json'), JSON.stringify({ theme: 'dark' }));
  fs.mkdirSync(path.join(dir, '.cursor', 'skills', 'vibekeel-mine'), { recursive: true }); // not ours: must survive
  const quiet = () => {};
  const run = (...args) => main([...args, '--project', dir], quiet);

  assert.equal(run('install', '--target', 'all'), 0);
  assert.equal(run('install', '--target', 'cursor,codex,gemini,copilot'), 0); // reinstall must not duplicate
  const cursor = JSON.parse(fs.readFileSync(path.join(dir, '.cursor', 'hooks.json'), 'utf8'));
  assert.equal(cursor.hooks.beforeShellExecution.length, 1);
  const gemini = JSON.parse(fs.readFileSync(path.join(dir, '.gemini', 'settings.json'), 'utf8'));
  assert.equal(gemini.theme, 'dark');
  assert.equal(gemini.hooks.BeforeTool.length, 1);
  assert.ok(fs.existsSync(path.join(dir, '.github', 'hooks', 'vibekeel.json')));
  const codexSkill = fs.readFileSync(path.join(dir, '.agents', 'skills', 'vibekeel-start', 'SKILL.md'), 'utf8');
  assert.match(codexSkill, /^name: vibekeel-start$/m);
  assert.match(codexSkill, /\$vibekeel-plan/, 'Codex copy uses $skill (first target wins on the shared folder)');
  assert.doesNotMatch(codexSkill, /<vibekeel>|\/vibekeel:/);
  assert.ok(fs.existsSync(path.join(dir, '.agents', 'skills', 'vibekeel-pentest', 'agents', 'openai.yaml')));
  const cursorSkill = fs.readFileSync(path.join(dir, '.cursor', 'skills', 'vibekeel-ui-check', 'SKILL.md'), 'utf8');
  assert.match(cursorSkill, /skills\/ui-check\/scripts\/scan-ui\.js/);
  assert.doesNotMatch(cursorSkill, /<this skill's folder>/);

  assert.equal(run('uninstall', '--target', 'all'), 0);
  assert.ok(!fs.existsSync(path.join(dir, '.cursor', 'skills', 'vibekeel-start')));
  assert.ok(fs.existsSync(path.join(dir, '.cursor', 'skills', 'vibekeel-mine')), 'skills vibekeel did not install are kept');
  assert.ok(!fs.existsSync(path.join(dir, '.github', 'hooks', 'vibekeel.json')));
  assert.ok(!fs.existsSync(path.join(dir, '.cursor', 'hooks.json')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '.gemini', 'settings.json'), 'utf8')), { theme: 'dark' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('installer refuses to rewrite a config file it cannot parse', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-inst-'));
  fs.mkdirSync(path.join(dir, '.gemini'), { recursive: true });
  const original = '{ // my comments\n "theme": "dark" }';
  fs.writeFileSync(path.join(dir, '.gemini', 'settings.json'), original);
  const lines = [];
  main(['install', '--target', 'gemini', '--project', dir], (l) => lines.push(l));
  assert.equal(fs.readFileSync(path.join(dir, '.gemini', 'settings.json'), 'utf8'), original);
  assert.ok(lines.some((l) => /isn't plain JSON/.test(l)));
  fs.rmSync(dir, { recursive: true, force: true });
});
