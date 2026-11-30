'use strict';
// vibekeel doctor: is it installed, configured and actually enforcing? Distinguishes "skills installed"
// from "guards active" by running each installed hook command with a harmless probe (a request to read
// .env) and checking it is denied. Read-only: it never changes a file.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const KNOWN_KEYS = new Set(['disabled', 'protectedBranches', 'protectedHosts', 'protectedTools', 'secretFiles', 'secretScanIgnore',
  'allowFiles', 'pentest', 'deployGate', 'deployGateName', 'deployRequireDecision', 'check']);
const ARRAY_KEYS = ['disabled', 'protectedBranches', 'protectedHosts', 'protectedTools', 'secretFiles', 'secretScanIgnore', 'allowFiles'];

const { PROBES, ATTACH, probeDenied } = require('../hooks/lib/agents');
const { validateConfig, object } = require('../hooks/lib/config-schema');
function matcherCovers(matcher, tool) {
  if (!tool || matcher === undefined || matcher === null || matcher === '' || matcher === '*') return true;
  try { return new RegExp(`^(?:${matcher})$`).test(tool); } catch { return false; }
}

// Our guard commands attached where they will actually run, per ATTACH. Returns { attached: [cmd], elsewhere: [desc] }.
function attachedCommands(cfg, spec) {
  const hooks = (cfg && cfg.hooks) || {};
  const attached = [];
  const elsewhere = [];
  const ours = (h) => h && ['command', 'bash', 'powershell'].map((k) => h[k]).find((c) => typeof c === 'string' && /guard\.js"?\s+--agent\s+\w+/.test(c));
  for (const [event, list] of Object.entries(hooks)) {
    for (const entry of Array.isArray(list) ? list : []) {
      const inner = spec.grouped ? (Array.isArray(entry && entry.hooks) ? entry.hooks : []) : [entry];
      for (const h of inner) {
        const cmd = ours(h);
        if (!cmd) continue;
        const matcher = spec.grouped ? entry.matcher : h.matcher;
        if (event === spec.event && matcherCovers(matcher, spec.tool)) attached.push(cmd);
        else elsewhere.push(`${event}${matcher ? ` (matcher "${matcher}")` : ''}`);
      }
    }
  }
  return { attached, elsewhere };
}

function readJsonSafe(file) {
  try { return { value: JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { return { error: e.message }; }
}

function hookCommands(cfg) {
  const out = [];
  const visit = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(visit); return; }
    for (const k of ['command', 'bash', 'powershell']) if (typeof v[k] === 'string' && /guard\.js"?\s+--agent\s+\w+/.test(v[k])) out.push(v[k]);
    Object.values(v).forEach(visit);
  };
  visit(cfg && cfg.hooks);
  return [...new Set(out)];
}

function doctor({ project, global: globalScope }, log = console.log) {
  const install = require('./install');
  const { TARGETS, VERSION, SOURCE, MARKER } = install;
  let fails = 0;
  let warns = 0;
  const ok = (m) => log(`  ✔ ${m}`);
  const bad = (m) => { fails++; log(`  ✖ ${m}`); };
  const warn = (m) => { warns++; log(`  ! ${m}`); };
  const where = (loc) => (loc.startsWith('~/') ? path.join(os.homedir(), loc.slice(2)) : path.join(project, loc));

  log(`vibekeel ${VERSION} doctor · ${globalScope ? 'user-level install' : project}\n`);

  log('Runtime');
  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 18) ok(`Node ${process.versions.node}`); else bad(`Node ${process.versions.node}: vibekeel needs Node 18 or newer`);
  try {
    const { evaluateRaw } = require(path.join(SOURCE, 'hooks', 'guard.js'));
    const r = evaluateRaw({ tool_name: 'Read', tool_input: { file_path: 'doctor-probe/.env' } }, 'claude');
    if (probeDenied('claude', { stdout: r.stdout, status: r.code })) ok('guard engine loads and denies a .env read'); else bad('guard engine loaded but did not deny a .env read');
  } catch (e) { bad(`guard engine failed to load: ${e.message}`); }

  log('\nConfiguration');
  const cfgFile = [path.join(project, '.claude', 'vibekeel.json'), path.join(project, '.vibekeel', 'config.json')].find((f) => fs.existsSync(f));
  if (!cfgFile) warn('no .vibekeel/config.json or .claude/vibekeel.json: defaults apply (run the setup skill to tailor them)');
  else {
    const { value, error } = readJsonSafe(cfgFile);
    if (error) bad(`${path.relative(project, cfgFile)} is not valid JSON (${error}): guards fall back to defaults`);
    else if (!object(value)) bad('Configuration must be a JSON object');
    else {
      ok(`${path.relative(project, cfgFile)} parses`);
      try { validateConfig(value); } catch (e) { bad(e.message); }
      for (const k of Object.keys(value || {})) if (!KNOWN_KEYS.has(k)) warn(`unknown setting "${k}" (typo?) is ignored`);
      for (const k of ARRAY_KEYS) if (value && k in value && !Array.isArray(value[k])) bad(`"${k}" must be a list`);
      if (value && value.pentest && !Array.isArray(value.pentest.targets || [])) bad('"pentest.targets" must be a list');
      if (value && 'deployGate' in value && typeof value.deployGate !== 'boolean') bad('"deployGate" must be true or false');
      if (Array.isArray(value && value.disabled) && value.disabled.length) warn(`guards turned off: ${value.disabled.join(', ')}`);
    }
  }

  log('\nAgents');
  let anyGuards = false;
  for (const [name, t] of Object.entries(TARGETS)) {
    const skillsDir = where(t.skills[globalScope ? 1 : 0]);
    let skills = 0;
    try { skills = fs.readdirSync(skillsDir).filter((d) => d.startsWith('vibekeel-') && fs.existsSync(path.join(skillsDir, d, MARKER))).length; } catch { /* none */ }
    let guards = 'none';
    let detail = '';
    if (t.hooks) {
      const file = where(t.hooks.files[globalScope ? 1 : 0]);
      if (fs.existsSync(file)) {
        const { value, error } = readJsonSafe(file);
        if (error) { guards = 'broken'; detail = `${file} is not valid JSON`; } else {
          const spec = ATTACH[name];
          const { attached, elsewhere } = attachedCommands(value, spec);
          if (!attached.length && elsewhere.length) {
            // The command exists but the agent will never run it before a shell call.
            guards = 'broken';
            detail = `guard is configured on ${elsewhere.join(', ')}, but it must be on ${spec.event}${spec.tool ? ` with a matcher covering ${spec.tool}` : ''} to enforce anything (reinstall)`;
          } else if (attached.length) {
            const cmd = attached[0];
            const scriptPath = (cmd.match(/node\s+"([^"]+)"/) || [])[1];
            if (scriptPath && !fs.existsSync(scriptPath)) { guards = 'broken'; detail = `hook points to a missing file: ${scriptPath} (reinstall)`; } else {
              const r = spawnSync(cmd, { cwd: project, shell: true, input: JSON.stringify(PROBES[name] || PROBES.codex), encoding: 'utf8', timeout: 15000 });
              if (probeDenied(name, r)) { guards = 'active'; detail = `attached to ${spec.event}${spec.tool ? ` for ${spec.tool}` : ''}; probe ("cat .env") denied`; } else { guards = 'broken'; detail = `attached to ${spec.event}, but the probe was not denied (exit ${r.status}${r.stderr ? ', ' + r.stderr.trim().slice(0, 120) : ''})`; }
            }
          }
        }
      }
    }
    if (!skills && guards === 'none') continue;
    const label = `${t.label}: ${skills ? `${skills} skills installed` : 'no skills'} · guards ${guards === 'active' ? 'ACTIVE' : guards === 'broken' ? 'BROKEN' : t.hooks ? 'not installed' : 'not supported by this agent'}`;
    if (guards === 'broken') bad(`${label} (${detail})`);
    else if (guards === 'active') { anyGuards = true; ok(`${label} (${detail})`); } else if (t.hooks) warn(`${label}: run "vibekeel install --target ${name} --hooks-only"`); else ok(label);
  }
  const claudeDir = path.join(os.homedir(), '.claude', 'plugins');
  let claude = false;
  for (const f of ['installed_plugins.json', 'known_marketplaces.json']) {
    try { if (/vibekeel/.test(fs.readFileSync(path.join(claudeDir, f), 'utf8'))) claude = true; } catch { /* not there */ }
  }
  if (claude) warn('Claude Code: plugin metadata found; activation is not verified here (check with /plugin)'); else log('  - Claude Code: plugin not detected (best effort; if you use it, check with /plugin)');
  if (!anyGuards) warn('no agent has vibekeel guards active: skills alone are advice, not enforcement');

  log('\nProject');
  const gi = (() => { try { return fs.readFileSync(path.join(project, '.gitignore'), 'utf8'); } catch { return null; } })();
  if (gi === null) warn('no .gitignore');
  else {
    if (/^\.env\b/m.test(gi)) ok('.gitignore covers .env'); else bad('.gitignore does not list .env');
    if (/^\.vibekeel\/gates\/?$/m.test(gi) || /^\.vibekeel\/?$/m.test(gi)) ok('.gitignore keeps .vibekeel/gates/ out of git');
    else warn('add .vibekeel/gates/ to .gitignore: committed evidence goes stale immediately');
  }
  const { checkGate, checkDecision, readDecision } = require(path.join(SOURCE, 'hooks', 'lib', 'gates.js'));
  let gates = [];
  try { gates = fs.readdirSync(path.join(project, '.vibekeel', 'gates')).filter((f) => f.endsWith('.json') && !f.endsWith('.decision.json')); } catch { /* none */ }
  if (!gates.length) log('  - no evidence gates recorded yet');
  for (const f of gates) {
    const name = f.replace(/\.json$/, '');
    const g = checkGate(project, name);
    (g.ok ? ok : warn)(`gate "${name}": ${g.reason}`);
    if (readDecision(project, name)) { const d = checkDecision(project, name); (d.ok ? ok : warn)(`decision "${name}": ${d.reason}`); }
  }

  log(`\n${fails ? `${fails} problem(s)` : 'No problems'}${warns ? `, ${warns} warning(s)` : ''}.`);
  return fails ? 1 : 0;
}

module.exports = { doctor, PROBES, hookCommands };
