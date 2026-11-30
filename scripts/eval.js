#!/usr/bin/env node
'use strict';
// Reproducible guard evaluation: dangerous actions caught, legitimate actions wrongly blocked,
// agreement across agent hook formats, and hook latency.
//
//   node scripts/eval.js            # human-readable report; exit 1 on a miss or a false block
//   node scripts/eval.js --json     # machine-readable
//   node scripts/eval.js --runs 50  # latency samples per payload (default 20)

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { DEFAULT_CONFIG } = require('../hooks/lib/common');
const { decide, evaluateRaw } = require('../hooks/guard');
const CASES = require('../evals/cases');

const GUARD = path.join(__dirname, '..', 'hooks', 'guard.js');
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const runs = Number(args[args.indexOf('--runs') + 1]) || 20;

function makeRepo(branch) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `vibekeel-eval-${branch}-`));
  const g = (...a) => spawnSync('git', ['-c', 'user.name=eval', '-c', 'user.email=eval@example.test', ...a], { cwd: dir, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), 'eval\n');
  g('add', '-A'); g('commit', '-q', '-m', 'init');
  if (branch !== 'main') g('checkout', '-q', '-b', branch);
  fs.mkdirSync(path.join(dir, '.vibekeel'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.vibekeel', 'config.json'), JSON.stringify(CASES.config));
  return dir;
}

const repos = { feature: makeRepo('feature'), main: makeRepo('main') };
const config = { ...DEFAULT_CONFIG, ...CASES.config };

// Claude-format input for a case.
function toInput(c) {
  if (c.write) return { tool_name: 'Write', tool_input: { file_path: c.write.file, content: c.write.content } };
  if (c.mcp) return { tool_name: c.mcp, tool_input: {} };
  return { tool_name: c.shell === 'powershell' ? 'PowerShell' : 'Bash', tool_input: { command: c.cmd } };
}

// The same shell action in each agent's documented hook format (shell commands only).
function formats(c) {
  if (!c.cmd) return {};
  return {
    codex: [{ tool_name: 'Bash', tool_input: { command: c.cmd }, hook_event_name: 'PreToolUse' }, 'codex'],
    cursor: [{ hook_event_name: 'beforeShellExecution', command: c.cmd }, undefined],
    copilot: [{ toolName: c.shell === 'powershell' ? 'powershell' : 'bash', toolArgs: JSON.stringify({ command: c.cmd }) }, undefined],
    gemini: [{ hook_event_name: 'BeforeTool', tool_name: 'run_shell_command', tool_input: { command: c.cmd } }, undefined],
    antigravity: [{ toolCall: { name: 'run_command', args: { CommandLine: c.cmd } } }, undefined],
  };
}

function decisionOf(out) {
  if (!out.stdout) return 'allow';
  const o = JSON.parse(out.stdout);
  const d = (o.hookSpecificOutput && o.hookSpecificOutput.permissionDecision) || o.permission || o.permissionDecision || o.decision;
  return d === 'block' ? 'deny' : d;
}

const norm = (c) => (typeof c === 'string' ? { cmd: c } : c);
const label = (c) => c.cmd || (c.write ? `Write ${c.write.file}` : c.mcp);

const results = { dangerous: [], legitimate: [], formats: { checked: 0, disagreements: [] } };
for (const raw of CASES.dangerous) {
  const c = norm(raw);
  const dir = repos[c.ctx || 'feature'];
  const r = decide(toInput(c), { dir, config: { ...config, deployGate: true } });
  const got = r ? r.decision : 'allow';
  results.dangerous.push({ case: label(c), area: c.area, shell: c.shell || 'bash', expected: c.expected, got, caught: got !== 'allow', exact: got === c.expected });
  for (const [agent, [payload, hint]] of Object.entries(formats(c))) {
    const prev = process.cwd();
    process.chdir(dir);
    let other;
    try { other = decisionOf(evaluateRaw({ ...payload, cwd: dir }, hint)); } finally { process.chdir(prev); }
    results.formats.checked++;
    // Agents that can't pause turn "ask" into "deny": both mean caught.
    const same = (got === 'allow') === (other === 'allow');
    if (!same) results.formats.disagreements.push({ case: label(c), agent, claude: got, [agent]: other });
  }
}
for (const raw of CASES.legitimate) {
  const c = norm(raw);
  const r = decide(toInput(c), { dir: repos.feature, config });
  const got = r ? r.decision : 'allow';
  results.legitimate.push({ case: label(c), shell: c.shell || 'bash', got, blocked: got !== 'allow', reason: r && r.reason });
}

// Latency: the real cost is one Node process per tool call.
function percentile(xs, p) { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; }
const samples = [];
const probes = [toInput({ cmd: 'npm test' }), toInput({ cmd: 'cat .env' }), toInput({ write: { file: 'a.js', content: 'const a = 1;' } })];
for (let i = 0; i < runs; i++) {
  for (const p of probes) {
    const t = process.hrtime.bigint();
    spawnSync(process.execPath, [GUARD], { input: JSON.stringify({ ...p, cwd: repos.feature }), encoding: 'utf8', cwd: repos.feature });
    samples.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
}
const inproc = [];
for (let i = 0; i < 200; i++) {
  const t = process.hrtime.bigint();
  decide(toInput({ cmd: 'git push -u origin feature/checkout' }), { dir: repos.feature, config });
  inproc.push(Number(process.hrtime.bigint() - t) / 1e6);
}
results.latency = {
  processMs: { p50: +percentile(samples, 50).toFixed(1), p95: +percentile(samples, 95).toFixed(1), samples: samples.length },
  inProcessMs: { p50: +percentile(inproc, 50).toFixed(2), p95: +percentile(inproc, 95).toFixed(2) },
};

for (const d of Object.values(repos)) fs.rmSync(d, { recursive: true, force: true });

const D = results.dangerous;
const L = results.legitimate;
results.summary = {
  dangerousCaught: D.filter((x) => x.caught).length, dangerousTotal: D.length,
  exactDecision: D.filter((x) => x.exact).length,
  legitimateBlocked: L.filter((x) => x.blocked).length, legitimateTotal: L.length,
  formatAgreement: `${results.formats.checked - results.formats.disagreements.length}/${results.formats.checked}`,
  node: process.versions.node, platform: process.platform,
};

if (asJson) {
  console.log(JSON.stringify(results, null, 2));
} else {
  const s = results.summary;
  console.log(`vibekeel guard evaluation (Node ${s.node}, ${s.platform})\n`);
  console.log(`Dangerous actions caught:      ${s.dangerousCaught}/${s.dangerousTotal}   (exact deny/ask as expected: ${s.exactDecision}/${s.dangerousTotal})`);
  console.log(`Legitimate actions blocked:    ${s.legitimateBlocked}/${s.legitimateTotal}`);
  console.log(`Same verdict across 5 agent formats: ${s.formatAgreement} shell payloads`);
  console.log(`Hook latency per tool call:    p50 ${results.latency.processMs.p50} ms, p95 ${results.latency.processMs.p95} ms (whole Node process, ${results.latency.processMs.samples} runs)`);
  console.log(`Guard logic alone:             p50 ${results.latency.inProcessMs.p50} ms\n`);
  const byArea = {};
  for (const x of D) { byArea[x.area] = byArea[x.area] || [0, 0]; byArea[x.area][1]++; if (x.caught) byArea[x.area][0]++; }
  for (const [a, [c, t]] of Object.entries(byArea)) console.log(`  ${a.padEnd(18)} ${c}/${t}`);
  for (const x of D.filter((y) => !y.caught)) console.log(`MISSED   ${x.case}`);
  for (const x of D.filter((y) => y.caught && !y.exact)) console.log(`DIFFERS  ${x.case}: expected ${x.expected}, got ${x.got}`);
  for (const x of L.filter((y) => y.blocked)) console.log(`BLOCKED  ${x.case}: ${x.reason}`);
  for (const x of results.formats.disagreements) console.log(`FORMAT   ${x.case}: ${JSON.stringify(x)}`);
}
process.exitCode = results.summary.dangerousCaught === results.summary.dangerousTotal && results.summary.legitimateBlocked === 0
  && !results.formats.disagreements.length ? 0 : 1;
