#!/usr/bin/env node
'use strict';
// Runs a phase gate and records the evidence, so "it passes" is a fact, not a claim.
//
//   node gate.js run <gate> --check "tests::npm test" --check "types::npx tsc --noEmit" [--cwd <dir>] [--timeout <sec>]
//   node gate.js decide <gate> --go | --no-go [--blocker "text"]... [--accept "risk: why it's acceptable"]... [--note "text"]
//   node gate.js status            # every recorded gate and decision, and whether each is fresh for the current code
//   node gate.js verify <gate> [--decision]   # exit 0 only if the gate (and, with --decision, a "go") holds for this commit
//
// Evidence goes to .vibekeel/gates/<gate>.json (machine results) and <gate>.decision.json (the judgement).
// A gate only counts for a clean tree at a known commit that didn't change while the checks ran.
// Keep .vibekeel/gates/ out of git: it's local evidence (in CI, upload it as a build artifact instead).

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { repoState, readGate, readDecision, checkGate, checkDecision, checkLaunch, gatePath, decisionPath, gateDir } = require('../hooks/lib/gates');
const { redactText } = require('../hooks/lib/secret-patterns');
const { validateGateName } = require('../hooks/lib/config-schema');

const TAIL_LINES = 40;

function parseArgs(argv) {
  const out = { _: [], checks: [], blockers: [], accepted: [], notes: [], cwd: process.cwd(), timeout: 900, decision: null, requireDecision: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (['--check', '--cwd', '--timeout', '--blocker', '--accept', '--note'].includes(a) && (!argv[i + 1] || argv[i + 1].startsWith('--'))) throw new Error(`${a} requires a value`);
    if (a === '--check') out.checks.push(argv[++i]);
    else if (a === '--cwd') out.cwd = path.resolve(argv[++i]);
    else if (a === '--timeout') out.timeout = Number(argv[++i]);
    else if (a === '--go') out.decision = 'go';
    else if (a === '--no-go') out.decision = 'no-go';
    else if (a === '--blocker') out.blockers.push(argv[++i]);
    else if (a === '--accept') out.accepted.push(argv[++i]);
    else if (a === '--note') out.notes.push(argv[++i]);
    else if (a === '--decision') out.requireDecision = true;
    else if (a.startsWith('--')) throw new Error(`Unknown option: ${a}`);
    else out._.push(a);
  }
  if (!Number.isFinite(out.timeout) || out.timeout <= 0) throw new Error('--timeout must be a positive number');
  if (out._.length > 2) throw new Error('Unexpected gate arguments');
  return out;
}

// Write via a temp file + rename so a crash never leaves half a JSON file behind.
function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

function runCheck(spec, cwd, timeoutSec) {
  const idx = spec.indexOf('::');
  const name = idx > 0 ? spec.slice(0, idx).trim() : spec.trim();
  const command = idx > 0 ? spec.slice(idx + 2).trim() : spec.trim();
  const started = Date.now();
  const r = spawnSync(command, { cwd, shell: true, encoding: 'utf8', timeout: timeoutSec * 1000, maxBuffer: 64 * 1024 * 1024, env: process.env });
  const output = `${r.stdout || ''}${r.stderr || ''}`;
  // Redact the whole output first (a private key can span many lines), then take the tail.
  const tail = redactText(output).split(/\r?\n/).slice(-TAIL_LINES).join('\n');
  const exitCode = r.error && r.error.code === 'ETIMEDOUT' ? 124 : (r.status === null ? 1 : r.status);
  return { name: redactText(name), command: redactText(command), exitCode, durationMs: Date.now() - started, outputTail: tail, timedOut: exitCode === 124 };
}

// Runs the checks and writes .vibekeel/gates/<name>.json. specs: ["name::command" | { name, command, cwd }].
// Returns { gate, file, before }. Used by `gate.js run` and `vibekeel check --gate`.
function recordGate(name, specs, cwd, { timeout = 900, log = console.log, precomputed, before: initialState, startedAt: initialTime, verdict = true } = {}) {
  validateGateName(name);
  if (precomputed && !initialState) throw new Error('Precomputed gate results require the repository state captured before the checks');
  const before = initialState || repoState(cwd);
  const branch = (spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, encoding: 'utf8' }).stdout || '').trim() || null;
  if (!before.commit) log('Note: no git commit here, so this gate is recorded but will never count as fresh.');
  else if (before.dirty) log(`Note: uncommitted or untracked changes (${before.changes.length}), so this gate won't count as fresh. Commit first for evidence that counts.`);
  const startedAt = initialTime || new Date().toISOString();
  const checks = precomputed ? precomputed.slice() : [];
  if (!precomputed) {
    for (const spec of specs) {
      const s = typeof spec === 'string' ? spec : `${spec.name}::${spec.command}`;
      const c = runCheck(s, (spec && spec.cwd) || cwd, timeout);
      log(`- ${c.name} ... ${c.exitCode === 0 ? `pass (${Math.round(c.durationMs / 1000)}s)` : `FAIL (exit ${c.exitCode})`}`);
      checks.push(c);
    }
  }
  const after = repoState(cwd);
  const stable = before.fingerprint !== null && before.fingerprint === after.fingerprint;
  const gate = {
    schemaVersion: 2, gate: name, passed: verdict && checks.length > 0 && checks.every((c) => c.exitCode === 0), commit: before.commit, branch, dirty: before.dirty, stable,
    changedDuringRun: stable ? [] : after.changes.slice(0, 20), startedAt, finishedAt: new Date().toISOString(), checks,
  };
  const file = gatePath(cwd, name);
  writeJsonAtomic(file, gate);
  return { gate, file, before, stable };
}

function cmdRun(args) {
  const name = args._[1];
  if (!name || !args.checks.length) {
    console.error('usage: gate.js run <gate> --check "name::command" [--check ...]');
    process.exit(2);
  }
  const { gate, file, before, stable } = recordGate(name, args.checks, args.cwd, { timeout: args.timeout });
  const checks = gate.checks;
  const counts = gate.passed && stable && before.dirty === false && before.commit;
  console.log(`\nGate "${name}": ${gate.passed ? 'PASSED' : 'FAILED'} for ${before.commit ? before.commit.slice(0, 7) : 'no commit'}${gate.passed && !counts ? ' (recorded, but it does NOT count: ' + (!stable ? 'files changed while the checks ran' : 'the tree was not clean') + ')' : ''}`);
  console.log(`Evidence: ${path.relative(args.cwd, file)}`);
  for (const c of checks.filter((x) => x.exitCode !== 0)) console.log(`\n--- ${c.name} (exit ${c.exitCode}) ---\n${c.outputTail}`);
  process.exit(gate.passed ? 0 : 1);
}

function cmdDecide(args) {
  const name = args._[1];
  validateGateName(name);
  if (!name || !args.decision) {
    console.error('usage: gate.js decide <gate> --go | --no-go [--blocker "..."]... [--accept "risk: why"]... [--note "..."]');
    process.exit(2);
  }
  if (args.decision === 'go' && args.blockers.length) {
    console.error('A "go" can\'t have open blockers. Fix them, record --no-go, or (if truly acceptable) record them with --accept and a reason.');
    process.exit(2);
  }
  const state = repoState(args.cwd);
  const decision = {
    gate: name, decision: args.decision, commit: state.commit, dirty: state.dirty,
    blockers: args.blockers.map(redactText), acceptedRisks: args.accepted.map(redactText), notes: args.notes.map(redactText),
    decidedAt: new Date().toISOString(),
  };
  writeJsonAtomic(decisionPath(args.cwd, name), decision);
  const g = checkGate(args.cwd, name, state);
  console.log(`Decision "${name}": ${args.decision.toUpperCase()} for ${state.commit ? state.commit.slice(0, 7) : 'no commit'}${state.dirty ? ' (uncommitted changes: it will not count)' : ''}`);
  if (args.decision === 'go' && !g.ok) console.log(`Note: deploys stay blocked until the machine gate holds too: ${g.reason}.`);
  if (decision.acceptedRisks.length) console.log(`Accepted risks:\n${decision.acceptedRisks.map((r) => `  - ${r}`).join('\n')}`);
}

function cmdStatus(args) {
  let files = [];
  try { files = fs.readdirSync(gateDir(args.cwd)).filter((f) => f.endsWith('.json') && !f.endsWith('.decision.json')); } catch { /* none */ }
  if (!files.length) { console.log('No gates recorded yet.'); return; }
  const state = repoState(args.cwd);
  for (const f of files.sort()) {
    const name = f.replace(/\.json$/, '');
    const r = checkGate(args.cwd, name, state);
    const g = readGate(args.cwd, name);
    console.log(`${r.ok ? 'OK   ' : 'STALE'} ${name.padEnd(14)} ${g && g.finishedAt ? g.finishedAt : ''}  ${r.ok ? '' : r.reason}`);
    if (readDecision(args.cwd, name)) {
      const d = checkDecision(args.cwd, name, state);
      console.log(`      ${'decision'.padEnd(14)} ${d.ok ? 'GO (fresh)' : d.reason}`);
    }
  }
}

function cmdVerify(args) {
  const name = args._[1];
  const r = args.requireDecision ? checkLaunch(args.cwd, name) : checkGate(args.cwd, name);
  console.log(r.ok ? `OK: ${r.reason}` : `NOT OK: ${r.reason}`);
  process.exit(r.ok ? 0 : 1);
}

if (require.main === module) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const cmd = args._[0];
    if (cmd === 'run') cmdRun(args);
    else if (cmd === 'decide') cmdDecide(args);
    else if (cmd === 'status') cmdStatus(args);
    else if (cmd === 'verify') cmdVerify(args);
    else { console.error('usage: gate.js run|decide|status|verify ...'); process.exit(2); }
  } catch (e) { console.error(redactText(e.message)); process.exitCode = 2; }
}

module.exports = { runCheck, parseArgs, writeJsonAtomic, recordGate };
