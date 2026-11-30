'use strict';
// Evidence gates: each gate is a JSON file in .vibekeel/gates/<name>.json recording which checks ran, their exit
// codes and the exact repository state they ran against. Written by scripts/gate.js, read by the deploy guard.
//
// A gate counts ("fresh") only when ALL of these hold:
//   - the current folder is a git repository with a known commit, and the gate names that same commit;
//   - the gate was recorded against a clean tree (generated evidence and progress notes are excluded);
//   - the tree did not change while the checks ran;
//   - the current tree is clean too (untracked application files count: they are code the checks never saw).
// Launch also needs a recorded decision (<name>.decision.json): machine checks passing is not the same as "go".

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { validateGateName } = require('./config-schema');

function gitOut(dir, args) {
  try {
    return execFileSync('git', args, { cwd: dir, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

// { commit, dirty, changes, fingerprint }. dirty is null when unknown (not a repo, git missing).
// Untracked files count. Only generated evidence/reports and progress notes are exempt, not policy files.
function repoState(dir) {
  const commit = gitOut(dir, ['rev-parse', '--verify', '-q', 'HEAD']);
  const status = gitOut(dir, ['status', '--porcelain', '--untracked-files=all', '-z']);
  if (status === null) return { commit, dirty: null, changes: [], fingerprint: null };
  const generated = (p) => /^\.vibekeel\/(?:(?:gates|reports|evidence)\/|(?:state|progress)\.md$)/.test(p);
  const changes = [];
  const entries = status.split('\0');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const m = /^([ MADRCU?!]{1,2}) (.*)$/s.exec(entry);
    const paths = [m ? m[2] : entry];
    if (m && /[RC]/.test(m[1]) && entries[i + 1]) paths.push(entries[++i]);
    if (!paths.every(generated)) changes.push(entry);
  }
  return { commit: commit || null, dirty: changes.length > 0, changes, fingerprint: `${commit}|${changes.join('|')}` };
}

function gateDir(dir) { return path.join(dir, '.vibekeel', 'gates'); }
function gatePath(dir, name) { return path.join(gateDir(dir), `${validateGateName(name)}.json`); }
function decisionPath(dir, name) { return path.join(gateDir(dir), `${validateGateName(name)}.decision.json`); }

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
const readGate = (dir, name) => readJson(gatePath(dir, name));
const readDecision = (dir, name) => readJson(decisionPath(dir, name));

const short = (c) => String(c || 'unknown').slice(0, 7);
// Porcelain lines are "XY path"; the first line may have lost its leading space to trimming.
const changeList = (state) => state.changes.slice(0, 5).map((l) => l.replace(/^\s*[^\s]{1,2}\s+/, '')).join(', ') + (state.changes.length > 5 ? ', ...' : '');

// Shared freshness rules for anything recorded against a commit (gates and decisions).
function freshness(record, label, state) {
  if (!state.commit) return `the current folder has no known git commit, so the ${label} can't be tied to this code`;
  if (!record.commit) return `the ${label} was recorded without a git commit`;
  if (record.dirty !== false) return `the ${label} was recorded against uncommitted changes, so it doesn't describe any commit`;
  if (record.commit !== state.commit) return `the ${label} is for commit ${short(record.commit)}, but the code is now at ${short(state.commit)}`;
  if (state.dirty === null) return 'git status could not be read';
  if (state.dirty) return `there are uncommitted or untracked changes since the ${label} (${changeList(state)})`;
  return null;
}

// Returns { ok, reason, gate } for whether this gate passed for the current code.
function checkGate(dir, name, state = repoState(dir)) {
  const gate = readGate(dir, name);
  if (!gate) return { ok: false, reason: `no "${name}" gate has been recorded`, gate: null };
  if (!gate.passed) {
    const failed = (gate.checks || []).filter((c) => c.exitCode !== 0).map((c) => c.name);
    return { ok: false, reason: `the "${name}" gate failed (${failed.join(', ') || 'see .vibekeel/gates/' + name + '.json'})`, gate };
  }
  if (gate.schemaVersion !== 2) return { ok: false, reason: `the "${name}" gate uses an older evidence format; rerun the checks`, gate };
  if (gate.stable === false) return { ok: false, reason: `the code changed while the "${name}" gate was running, so its results don't describe one state`, gate };
  const why = freshness(gate, `"${name}" gate`, state);
  if (why) return { ok: false, reason: why, gate };
  return { ok: true, reason: `the "${name}" gate passed for commit ${short(state.commit)}`, gate };
}

// Returns { ok, reason, decision }: a recorded "go" for this exact commit.
function checkDecision(dir, name, state = repoState(dir)) {
  const d = readDecision(dir, name);
  if (!d) return { ok: false, reason: `no "${name}" go/no-go decision has been recorded`, decision: null };
  if (d.decision !== 'go') return { ok: false, reason: `the "${name}" decision is "${d.decision}"${d.blockers && d.blockers.length ? ` (blockers: ${d.blockers.join('; ')})` : ''}`, decision: d };
  const why = freshness(d, `"${name}" decision`, state);
  if (why) return { ok: false, reason: why, decision: d };
  return { ok: true, reason: `"${name}" is a go for commit ${short(state.commit)}`, decision: d };
}

// Deploy clearance: machine checks passed AND a go decision, both for the current clean commit.
function checkLaunch(dir, name, { requireDecision = true } = {}, state = repoState(dir)) {
  const g = checkGate(dir, name, state);
  if (!g.ok) return g;
  if (!requireDecision) return g;
  const d = checkDecision(dir, name, state);
  if (!d.ok) return { ok: false, reason: `${g.reason}, but ${d.reason}`, gate: g.gate, decision: d.decision };
  return { ok: true, reason: `${g.reason} and ${d.reason}`, gate: g.gate, decision: d.decision };
}

module.exports = { repoState, readGate, readDecision, checkGate, checkDecision, checkLaunch, gatePath, decisionPath, gateDir };
