'use strict';
// vibekeel check: one command for everyday checks. Discovers the project's own commands (lint, type check, tests,
// build, audit) and vibekeel's scanners, shows the plan, runs it, and prints one report with findings marked
// new / existing / resolved / accepted. Same behaviour locally and in CI.
//
//   vibekeel check                         run with the configured profile (default: public)
//   vibekeel check --base origin/main      also mark which findings are in files this change touched
//   vibekeel check --format json|markdown  machine / PR-friendly output (default: text)
//   vibekeel check --sarif vibekeel.sarif  also write security findings as SARIF (GitHub code scanning)
//   vibekeel check --gate launch           record the command results as an evidence gate
//   vibekeel check --update-baseline       accept today's findings as "existing" (commit .vibekeel/baseline.json)
//   vibekeel check --plan                  show what would run, run nothing
// Exit: 0 pass, 1 fail, 2 usage error.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { loadConfig } = require('../hooks/lib/common');
const { runCheck, recordGate } = require('./gate');
const F = require('./lib/findings');
const { resolveProfile } = require('./lib/profiles');
const { validateGateName } = require('../hooks/lib/config-schema');
const { repoState } = require('../hooks/lib/gates');
const { redactText } = require('../hooks/lib/secret-patterns');
const { expandWorkspaces } = require('./lib/workspaces');

const SOURCE = path.resolve(__dirname, '..');
const VERSION = require(path.join(SOURCE, 'package.json')).version;
const SCANNER_SCRIPTS = {
  secrets: ['skills/security-audit/scripts/scan-secrets.js', []],
  'secrets-history': ['skills/security-audit/scripts/scan-secrets.js', ['--history']],
  ui: ['skills/ui-check/scripts/scan-ui.js', ['--all']],
  seo: ['skills/seo/scripts/scan-seo.js', []],
  legal: ['skills/legal-check/scripts/scan-compliance.js', ['--all']],
};
const ROOT_ONLY = new Set(['secrets', 'secrets-history']);

function parseArgs(argv) {
  const a = { project: process.cwd(), format: 'text', base: null, sarif: null, output: null, gate: null, updateBaseline: false, plan: false, profile: null };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (['--project', '--base', '--format', '--sarif', '--output', '-o', '--gate', '--profile'].includes(v) && (!argv[i + 1] || argv[i + 1].startsWith('--'))) throw new Error(`${v} requires a value`);
    if (v === '--project') a.project = path.resolve(argv[++i]);
    else if (v === '--base') a.base = argv[++i];
    else if (v === '--format') a.format = argv[++i];
    else if (v === '--sarif') a.sarif = argv[++i];
    else if (v === '--output' || v === '-o') a.output = argv[++i];
    else if (v === '--gate') a.gate = argv[++i];
    else if (v === '--profile') a.profile = argv[++i];
    else if (v === '--update-baseline') a.updateBaseline = true;
    else if (v === '--plan' || v === '--dry-run') a.plan = true;
    else if (v === '--verbose' || v === '-v') a.verbose = true;
    else throw new Error(`Unknown option: ${v}`);
  }
  if (!['text', 'json', 'markdown', 'sarif'].includes(a.format)) throw new Error('Format must be text, json, markdown or sarif');
  if (a.gate) validateGateName(a.gate);
  return a;
}

// ---------- discovery ----------

const readJson = (f) => { if (!fs.existsSync(f)) return null; try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw new Error(`${f} must contain valid JSON`); } };
const exists = (d, f) => fs.existsSync(path.join(d, f));

function packageManager(dir, root) {
  for (const d of [dir, root]) {
    if (exists(d, 'pnpm-lock.yaml')) return 'pnpm';
    if (exists(d, 'yarn.lock')) return 'yarn';
    if (exists(d, 'bun.lockb') || exists(d, 'bun.lock')) return 'bun';
  }
  return 'npm';
}

// Logical check name -> command, from what the project already has.
function discoverCommands(dir, root) {
  const out = {};
  const pkg = readJson(path.join(dir, 'package.json'));
  if (pkg && pkg.scripts) {
    const pm = packageManager(dir, root);
    const run = (s) => (pm === 'npm' ? (s === 'test' ? 'npm test' : `npm run ${s}`) : pm === 'yarn' ? `yarn ${s}` : `${pm} run ${s}`);
    const pick = (...names) => names.find((n) => pkg.scripts[n]);
    const lint = pick('lint');
    const types = pick('typecheck', 'type-check', 'check-types', 'types', 'tsc');
    const test = pkg.scripts.test && !/no test specified/.test(pkg.scripts.test) ? 'test' : null;
    const build = pick('build');
    if (lint) out.lint = run(lint);
    if (types) out.typecheck = run(types);
    if (test) out.test = run(test);
    if (build) out.build = run(build);
    if (exists(dir, 'package-lock.json') || exists(root, 'package-lock.json')) out.audit = 'npm audit --omit=dev --audit-level=high';
    else if (pm === 'pnpm') out.audit = 'pnpm audit --prod --audit-level high';
  }
  if (exists(dir, 'pyproject.toml') || exists(dir, 'requirements.txt')) {
    const py = fs.existsSync(path.join(dir, 'pyproject.toml')) ? fs.readFileSync(path.join(dir, 'pyproject.toml'), 'utf8') : '';
    const uv = exists(dir, 'uv.lock') ? 'uv run ' : '';
    if (!out.lint && /\[tool\.ruff/.test(py)) out.lint = `${uv}ruff check .`;
    if (!out.typecheck && /\[tool\.mypy/.test(py)) out.typecheck = `${uv}mypy .`;
    if (!out.test && (exists(dir, 'tests') || /pytest/.test(py))) out.test = `${uv}pytest -q`;
    if (!out.audit && exists(dir, 'uv.lock')) out.audit = 'uvx pip-audit';
  }
  const composer = readJson(path.join(dir, 'composer.json'));
  if (composer) {
    if (!out.test && composer.scripts && composer.scripts.test) out.test = 'composer test';
    else if (!out.test && exists(dir, 'vendor/bin/phpunit')) out.test = 'vendor/bin/phpunit';
    if (!out.audit) out.audit = 'composer audit';
  }
  if (exists(dir, 'go.mod')) { out.test = out.test || 'go test ./...'; out.lint = out.lint || 'go vet ./...'; }
  if (exists(dir, 'Cargo.toml')) { out.test = out.test || 'cargo test'; out.lint = out.lint || 'cargo clippy -- -D warnings'; }
  return out;
}

// Monorepo packages: from config ("check.packages") or workspaces (package.json / pnpm-workspace.yaml).
function discoverPackages(root, cfgCheck) {
  if (Array.isArray(cfgCheck.packages) && cfgCheck.packages.length) {
    return cfgCheck.packages.map((p) => (typeof p === 'string' ? { path: p } : p));
  }
  const globs = [];
  const pkg = readJson(path.join(root, 'package.json'));
  if (pkg && pkg.workspaces) globs.push(...(Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces.packages || []));
  if (exists(root, 'pnpm-workspace.yaml')) {
    let packages = false;
    for (const line of fs.readFileSync(path.join(root, 'pnpm-workspace.yaml'), 'utf8').split(/\r?\n/)) {
      if (/^packages:\s*(?:#.*)?$/.test(line)) { packages = true; continue; }
      if (/^\S/.test(line) && !line.startsWith('#')) packages = false;
      if (packages) { const m = /^\s*-\s*['"]?([^'"\n#]+?)['"]?\s*(?:#.*)?$/.exec(line); if (m) globs.push(m[1]); }
    }
  }
  return expandWorkspaces(root, globs);
}

function buildPlan(root, args) {
  const config = loadConfig(root, { strict: true });
  const cfgCheck = config.check || {};
  const rootProfile = resolveProfile(args.profile || cfgCheck.profile || 'public', cfgCheck);
  const units = [];
  const packages = discoverPackages(root, cfgCheck);
  const addUnit = (rel, overrides) => {
    const dir = path.join(root, rel);
    if (path.relative(root, dir).startsWith('..') || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`Package path must name a directory inside the project: ${rel}`);
    const combined = { ...cfgCheck, ...overrides, failOn: { ...cfgCheck.failOn, ...(overrides || {}).failOn } };
    delete combined.packages;
    const profile = overrides ? resolveProfile(overrides.profile || rootProfile.name, combined) : rootProfile;
    const found = { ...discoverCommands(dir, root), ...((overrides && overrides.commandsMap) || {}), ...(rel === '.' ? cfgCheck.commandsMap || {} : {}) };
    const commands = profile.commands.filter((n) => found[n]).map((n) => ({ name: rel === '.' ? n : `${rel}:${n}`, command: found[n], cwd: dir }));
    const missing = profile.commands.filter((n) => !found[n] && n !== 'audit');
    units.push({ rel, dir, profile, commands, missing });
  };
  if (packages.length) { addUnit('.', null); for (const p of packages) addUnit(p.path, p); } else addUnit('.', null);
  // Root has no commands of its own in most monorepos: don't report them as missing there.
  if (packages.length && !units[0].commands.length) units[0].missing = [];
  return { config, rootProfile, units };
}

// ---------- scanners ----------

function runScanner(name, dir) {
  const [script, extra] = SCANNER_SCRIPTS[name];
  const r = spawnSync(process.execPath, [path.join(SOURCE, script), dir, ...extra, '--json'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600000 });
  if (r.error || r.status === null || r.status > 1 || (r.status === 1 && !ROOT_ONLY.has(name))) return { error: redactText((r.stderr || (r.error && r.error.message) || `scanner exited ${r.status}`).trim().slice(0, 300)) };
  try { return { json: JSON.parse(r.stdout) }; } catch { return { error: (r.stderr || r.stdout || 'no output').trim().slice(0, 300) }; }
}

function changedFiles(root, base) {
  const out = new Set();
  const add = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean).forEach((x) => out.add(x));
  const d = spawnSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: root, encoding: 'utf8' });
  if (d.status !== 0) return { error: `git couldn't compare with "${base}" (fetch it first: git fetch origin)` };
  add(d.stdout);
  add(spawnSync('git', ['diff', '--name-only'], { cwd: root, encoding: 'utf8' }).stdout);
  add(spawnSync('git', ['diff', '--cached', '--name-only'], { cwd: root, encoding: 'utf8' }).stdout);
  add(spawnSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).stdout);
  return { files: out };
}

// ---------- run ----------

function check(argv, log = console.log) {
  try { return executeCheck(argv, log); } catch (e) { log(redactText(e.message)); return 2; }
}
function executeCheck(argv, log) {
  const args = parseArgs(argv);
  const root = args.project;
  let plan;
  try { plan = buildPlan(root, args); } catch (e) { log(e.message); return 2; }
  const { rootProfile, units } = plan;
  // Validate metadata and output locations before any project command can run.
  const baseline = F.readBaseline(root);
  const acceptances = F.readAcceptances(root);
  for (const output of [args.output, args.sarif].filter(Boolean)) {
    const rel = path.relative(root, path.resolve(root, output)).replace(/\\/g, '/');
    if (args.gate && !rel.startsWith('../') && !path.isAbsolute(rel) && !rel.startsWith('.vibekeel/')) {
      const ignored = spawnSync('git', ['check-ignore', '-q', '--', rel], { cwd: root });
      if (ignored.status !== 0) throw new Error('With --gate, write reports outside the project or under .vibekeel/reports/ (or a git-ignored path)');
    }
  }
  const initialState = repoState(root);
  const startedAt = new Date().toISOString();

  if (args.plan || args.format === 'text') {
    log(`vibekeel check · profile ${rootProfile.name}${args.base ? ` · base ${args.base}` : ''}`);
    log(`Plan:`);
    for (const u of units) {
      const label = u.rel === '.' ? 'repo root' : u.rel;
      for (const c of u.commands) log(redactText(`  run    ${c.name.padEnd(22)} ${c.command}${u.rel !== '.' ? `   (in ${label})` : ''}`));
      for (const m of u.missing) log(`  skip   ${(u.rel === '.' ? m : `${u.rel}:${m}`).padEnd(22)} no "${m}" script found (add one, or set check.commandsMap.${m})`);
    }
    const scanList = [...new Set(units.flatMap((u) => u.profile.scanners))];
    log(`  scan   ${scanList.join(', ')}${units.length > 1 ? ' (per package; secrets once at the root)' : ''}`);
    if (args.plan) return 0;
    log('');
  }

  // Commands
  const results = [];
  for (const u of units) {
    for (const c of u.commands) {
      const r = runCheck(`${c.name}::${c.command}`, c.cwd, 900);
      results.push({ ...r, cwd: path.relative(root, c.cwd) || '.' });
      if (args.format === 'text') log(`  ${r.exitCode === 0 ? '✓' : '✗'} ${r.name.padEnd(22)} ${r.exitCode === 0 ? `${(r.durationMs / 1000).toFixed(1)}s` : `exit ${r.exitCode}`}`);
    }
  }

  // Scanners
  let findings = [];
  const scanErrors = [];
  const coverage = new Set();
  const ranRootOnly = new Set();
  const owner = (file, fallback = units[0]) => units.filter((u) => u.rel !== '.' && (file === u.rel || file.startsWith(`${u.rel}/`))).sort((a, b) => b.rel.length - a.rel.length)[0] || fallback;
  const treeFile = (file) => (file || '').replace(/ \(git history.*$/, '');
  const tasks = units.flatMap((u) => u.profile.scanners.map((s) => ({ u, s })));
  for (const { u, s } of tasks) {
    if (ROOT_ONLY.has(s) && ranRootOnly.has(s)) continue;
    const dir = ROOT_ONLY.has(s) ? root : u.dir;
    if (ROOT_ONLY.has(s)) ranRootOnly.add(s);
    const r = runScanner(s, dir);
    if (r.error) { scanErrors.push(`${s}${u.rel !== '.' ? ` (${u.rel})` : ''}: ${r.error}`); continue; }
    if (ROOT_ONLY.has(s)) {
      for (const unit of units) if (unit.profile.scanners.includes(s)) coverage.add(`${unit.rel}|${s}`);
    } else coverage.add(`${u.rel}|${s}`);
    const prefix = ROOT_ONLY.has(s) || u.rel === '.' ? '' : `${u.rel}/`;
    const normalized = [];
    for (const f of F.normalize(s.replace('-history', ''), r.json)) {
      if (prefix && f.file) f.file = prefix + f.file;
      const owning = owner(treeFile(f.file), ROOT_ONLY.has(s) ? units[0] : u);
      if (!owning.profile.scanners.includes(s)) continue;
      f.unit = owning.rel;
      normalized.push(f);
    }
    // Number identical occurrences within ONE scan, then deduplicate across overlapping scans.
    findings.push(...F.fingerprintAll(normalized));
  }
  // Same fingerprint from secrets + secrets-history: keep one.
  const uniq = new Map();
  for (const f of findings) if (!uniq.has(f.fingerprint)) uniq.set(f.fingerprint, f);
  findings = [...uniq.values()];

  const covered = (f) => {
    const unit = f.unit || owner(treeFile(f.file)).rel;
    const scanner = / \(git history/.test(f.file || '') ? 'secrets-history' : f.scanner || f.ruleId.split('.')[0];
    return coverage.has(`${unit}|${scanner}`) || (scanner === 'secrets' && coverage.has(`${unit}|secrets-history`));
  };
  const { resolved, unverified } = F.classify(findings, { baseline, acceptances, covered });
  let changed = null;
  if (args.base) {
    const c = changedFiles(root, args.base);
    if (c.error) scanErrors.push(c.error); else { changed = c.files; for (const f of findings) f.inChange = changed.has(f.file.replace(/ \(git history.*$/, '')); }
  }

  // Verdict: every command must pass; findings fail by the unit's profile (status x severity x confidence).
  const unitProfile = Object.fromEntries(units.map((u) => [u.rel, u.profile]));
  const failing = findings.filter((f) => {
    if (f.status === 'accepted') return false;
    const p = unitProfile[f.unit] || rootProfile;
    const sev = f.status === 'new' ? p.failOn.new : p.failOn.existing;
    return sev.includes(f.severity) && p.requireConfidence.includes(f.confidence);
  });
  const failedCommands = results.filter((r) => r.exitCode !== 0);
  if (args.gate && !results.length && !coverage.size) scanErrors.push('No commands or scanners ran: an empty check cannot record passing evidence');
  const passed = !failedCommands.length && !failing.length && !scanErrors.length;

  if (args.updateBaseline) {
    const file = F.writeBaseline(root, findings.filter((f) => f.status !== 'accepted'), unverified);
    if (args.format === 'text') log(`Baseline written: ${path.relative(root, file)} (${findings.length} findings now count as existing). Commit it.`);
  }

  let gateInfo = null;
  if (args.gate) {
    const policy = { name: 'scanner-policy', command: 'vibekeel scanners and configured finding thresholds', exitCode: failing.length || scanErrors.length ? 1 : 0, durationMs: 0, outputTail: redactText([...scanErrors, ...failing.map((f) => `${f.ruleId}: ${f.file}`)].join('\n')) };
    const { gate, stable } = recordGate(args.gate, [], root, { precomputed: [...results, policy], before: initialState, startedAt, verdict: passed, log: () => {} });
    gateInfo = { name: args.gate, passed: gate.passed, commit: gate.commit, counts: gate.passed && stable && gate.dirty === false && !!gate.commit };
  }

  const report = {
    tool: 'vibekeel', version: VERSION, profile: rootProfile.name, base: args.base, passed,
    commands: results.map((r) => ({ name: r.name, command: r.command, cwd: r.cwd, exitCode: r.exitCode, durationMs: r.durationMs, outputTail: r.exitCode ? r.outputTail : undefined })),
    findings, resolved, unverified, scanErrors, coverage: [...coverage].sort(), gate: gateInfo, verbose: args.verbose || undefined,
    summary: {
      new: findings.filter((f) => f.status === 'new').length,
      existing: findings.filter((f) => f.status === 'existing').length,
      accepted: findings.filter((f) => f.status === 'accepted').length,
      resolved: resolved.length,
      inChange: changed ? findings.filter((f) => f.inChange && f.status !== 'accepted').length : null,
      failing: failing.length, failedCommands: failedCommands.map((r) => r.name),
    },
  };

  const writeOutput = (file, text) => { const dest = path.resolve(root, file); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, text + '\n'); };
  if (args.sarif) writeOutput(args.sarif, JSON.stringify(F.toSarif(findings, { version: VERSION }), null, 2));
  const md = toMarkdown(report, failing);
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n'); } catch { /* not fatal */ } }

  let text;
  if (args.format === 'json') text = JSON.stringify(report, null, 2);
  else if (args.format === 'markdown') text = md;
  else if (args.format === 'sarif') text = JSON.stringify(F.toSarif(findings, { version: VERSION }), null, 2);
  else text = toText(report, failing);
  if (args.output) writeOutput(args.output, text); else log(text);
  return passed ? 0 : 1;
}

const ORDER = { critical: -1, high: 0, medium: 1, low: 2, info: 3 };
const sortF = (a, b) => (a.status === 'new' ? 0 : 1) - (b.status === 'new' ? 0 : 1) || ORDER[a.severity] - ORDER[b.severity] || a.ruleId.localeCompare(b.ruleId);
const where = (f) => (f.file ? `${f.file}${f.line ? ':' + f.line : ''}` : '(project)');

function verdictLine(r, failing) {
  if (r.passed) return 'PASS';
  const why = [];
  if (r.summary.failedCommands.length) why.push(`${r.summary.failedCommands.join(', ')} failed`);
  if (failing.length) why.push(`${failing.length} finding(s) over the "${r.profile}" profile's limit`);
  if (r.scanErrors.length) why.push(`${r.scanErrors.length} scan error(s)`);
  return `FAIL: ${why.join('; ')}`;
}

function toText(r, failing) {
  const s = r.summary;
  const lines = [];
  lines.push(`Findings: ${s.new} new${s.inChange !== null ? ` (${s.inChange} in files this change touched)` : ''} · ${s.existing} existing · ${s.resolved} resolved · ${s.accepted} accepted`);
  const fail = new Set(failing.map((f) => f.fingerprint));
  // New findings, failing ones and anything in this change are listed in full; other existing findings collapse
  // into one summary line (that's what the baseline is for). --verbose lists everything.
  const all = r.findings.filter((f) => f.status !== 'accepted').sort(sortF);
  const shown = r.verbose ? all : all.filter((f) => f.status === 'new' || fail.has(f.fingerprint) || f.inChange);
  const collapsed = all.filter((f) => !shown.includes(f));
  for (const f of shown.slice(0, 40)) {
    lines.push(`  ${fail.has(f.fingerprint) ? '✗' : ' '} ${f.status.toUpperCase().padEnd(8)} ${f.severity.padEnd(6)} ${f.confidence.padEnd(10)} ${f.ruleId}  ${where(f)}${f.inChange ? '  [this change]' : ''}`);
    lines.push(`      ${f.title}${f.evidence && f.evidence !== f.title ? ` · ${f.evidence.slice(0, 90)}` : ''}`);
  }
  if (shown.length > 40) lines.push(`  … ${shown.length - 40} more (use --format json)`);
  if (collapsed.length) {
    const byRule = {};
    for (const f of collapsed) byRule[f.ruleId] = (byRule[f.ruleId] || 0) + 1;
    const parts = Object.entries(byRule).sort((a, b) => b[1] - a[1]).map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
    lines.push(`    ${collapsed.length} existing, not failing: ${parts.slice(0, 6).join(', ')}${parts.length > 6 ? ', …' : ''} (--verbose to list)`);
  }
  for (const x of r.resolved.slice(0, 10)) lines.push(`  ✓ RESOLVED ${x.ruleId}  ${x.file || ''}`);
  if (r.unverified.length) lines.push(`  ${r.unverified.length} baseline finding(s) not checked by this scan; retained, not resolved`);
  for (const e of r.scanErrors) lines.push(`  ! ${e}`);
  for (const c of r.commands.filter((x) => x.exitCode)) lines.push(`\n--- ${c.name} (exit ${c.exitCode}) ---\n${c.outputTail || ''}`);
  if (r.gate) lines.push(`\nGate "${r.gate.name}" recorded for ${String(r.gate.commit || 'no commit').slice(0, 7)}: ${r.gate.passed ? 'passed' : 'failed'}${r.gate.passed && !r.gate.counts ? ' (does not count: commit a clean tree first)' : ''}`);
  lines.push(`\nResult: ${verdictLine(r, failing)}`);
  return lines.join('\n');
}

function toMarkdown(r, failing) {
  const s = r.summary;
  const fail = new Set(failing.map((f) => f.fingerprint));
  const out = [`## vibekeel check: ${r.passed ? '✅ pass' : '❌ fail'}`, '',
    `Profile **${r.profile}**${r.base ? ` · compared with \`${r.base}\`` : ''} · vibekeel ${r.version}`, '',
    '| Check | Result | Time |', '|---|---|---|',
    ...r.commands.map((c) => `| \`${c.name}\` | ${c.exitCode === 0 ? '✅ pass' : `❌ exit ${c.exitCode}`} | ${(c.durationMs / 1000).toFixed(1)}s |`), '',
    `**Findings:** ${s.new} new${s.inChange !== null ? ` (${s.inChange} in this change)` : ''} · ${s.existing} existing · ${s.resolved} resolved · ${s.accepted} accepted`, ''];
  const shown = r.findings.filter((f) => f.status !== 'accepted').sort(sortF).slice(0, 25);
  if (shown.length) {
    out.push('| | Status | Severity | Confidence | Rule | Where | What |', '|---|---|---|---|---|---|---|');
    for (const f of shown) out.push(`| ${fail.has(f.fingerprint) ? '❌' : ''} | ${f.status}${f.inChange ? ' (this change)' : ''} | ${f.severity} | ${f.confidence} | \`${f.ruleId}\` | \`${where(f)}\` | ${f.title.replace(/\|/g, '\\|').slice(0, 100)} |`);
    out.push('');
  }
  if (r.scanErrors.length) out.push(...r.scanErrors.map((e) => `> ⚠️ ${e}`), '');
  out.push(`**Result:** ${verdictLine(r, failing)}`);
  return out.join('\n');
}

module.exports = { check, discoverCommands, discoverPackages, buildPlan, parseArgs };
