#!/usr/bin/env node
'use strict';
// vibekeel installer for coding agents other than Claude Code (Claude Code uses the plugin marketplace).
//
//   npx github:da-hash/vibekeel install --target cursor          # this project
//   npx github:da-hash/vibekeel install --target codex,gemini --global
//   npx github:da-hash/vibekeel uninstall --target cursor
//   npx github:da-hash/vibekeel list
//
// Options: --project <dir> (default: current folder), --global (user-level), --dry-run, --skills-only, --hooks-only.
// Skills are copied as vibekeel-<skill> so they never clash with other skills named "test" or "plan".
// Existing agent config is merged, never replaced; only entries vibekeel wrote are touched on reinstall or uninstall.

const fs = require('fs');
const os = require('os');
const path = require('path');

const SOURCE = path.resolve(__dirname, '..');
const VERSION = require(path.join(SOURCE, 'package.json')).version;
const MARKER = '.installed-by-vibekeel';
const USER_ONLY = new Set(['pentest', 'release', 'setup']); // skills the agent shouldn't start on its own

// Where each agent reads skills and hooks. Checked against vendor docs, November 2026.
const TARGETS = {
  codex: {
    label: 'OpenAI Codex', invoke: '$', skills: ['.agents/skills', '~/.agents/skills'],
    hooks: { kind: 'claude-like', event: 'PreToolUse', matcher: 'Bash|apply_patch|Edit|Write|mcp__.*', files: ['.codex/hooks.json', '~/.codex/hooks.json'] },
    note: 'Codex asks you to review and trust the hooks (/hooks) before they run. Prefer the native plugin: codex plugin marketplace add da-hash/vibekeel',
  },
  cursor: {
    label: 'Cursor', invoke: '/', skills: ['.cursor/skills', '~/.cursor/skills'],
    hooks: { kind: 'cursor', files: ['.cursor/hooks.json', '~/.cursor/hooks.json'] },
  },
  copilot: {
    label: 'GitHub Copilot (CLI, VS Code, coding agent)', invoke: '/', skills: ['.github/skills', '~/.copilot/skills'],
    hooks: { kind: 'copilot', files: ['.github/hooks/vibekeel.json', '~/.copilot/hooks/vibekeel.json'] },
  },
  gemini: {
    label: 'Gemini CLI', invoke: '/', skills: ['.gemini/skills', '~/.gemini/skills'],
    hooks: { kind: 'claude-like', event: 'BeforeTool', matcher: 'run_shell_command|read_file|read_many_files|grep_search|write_file|replace|mcp_.*', files: ['.gemini/settings.json', '~/.gemini/settings.json'] },
  },
  antigravity: {
    label: 'Antigravity CLI', invoke: '/', skills: ['.agents/skills', '~/.gemini/antigravity-cli/skills'],
    note: 'Skills only. The guard understands Antigravity\'s hook payload (experimental): to wire it yourself, add a PreToolUse command hook running  node "<vibekeel>/hooks/guard.js" --agent antigravity',
  },
  opencode: {
    label: 'OpenCode', invoke: '/', skills: ['.opencode/skills', '~/.config/opencode/skills'],
    note: 'Skills only: OpenCode has no command hooks (it uses JS plugins), so the guards are not active there.',
  },
  windsurf: {
    label: 'Windsurf / Devin Desktop', invoke: '/', skills: ['.devin/skills', '~/.config/devin/skills'],
    note: 'Skills only for now: guard hooks are not wired for Windsurf / Devin yet.',
  },
  agents: {
    label: 'Any other Agent Skills tool (.agents/skills)', invoke: '/', skills: ['.agents/skills', '~/.agents/skills'],
  },
};

// ---------- helpers ----------
const slash = (p) => p.split(path.sep).join('/');
function resolveLoc(loc, base) {
  if (loc.startsWith('~/')) return path.join(os.homedir(), loc.slice(2));
  return path.join(base, loc);
}
function readJson(file) {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  try { return JSON.parse(text); } catch {
    throw new Error(`${file} isn't plain JSON (comments?). Add the vibekeel hook by hand or fix the file, then rerun.`);
  }
}
function copyDir(src, dst, skip) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip && skip(e.name)) continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d, skip); else fs.copyFileSync(s, d);
  }
}

// A runtime that outlives the npx cache: hooks and scanners must keep working after npx cleans up.
function stableRoot(dry) {
  const inCache = /[\\/](_npx|npm-cache|\.npm)[\\/]/i.test(SOURCE);
  if (!inCache) return SOURCE;
  const dest = path.join(os.homedir(), '.vibekeel', 'runtime');
  if (!dry) {
    fs.rmSync(dest, { recursive: true, force: true });
    copyDir(SOURCE, dest, (n) => n === 'node_modules' || n === '.git' || n === 'tests');
  }
  return dest;
}

// ---------- skills ----------
function transformSkill(text, name, target, root) {
  const r = slash(root);
  const prefix = target.invoke === '$' ? '$vibekeel-' : '/vibekeel-';
  // Function replacers everywhere: a plain replacement string would treat "$" specially.
  return text
    .replace(/^name:\s*.+$/m, () => `name: vibekeel-${name}`)
    .replace(/\s*\(`<vibekeel>` = two folders up\s+from this skill's folder\)/g, () => '')
    .replace(/<this skill's folder>\/scripts\//g, () => `${r}/skills/${name}/scripts/`)
    .replace(/<vibekeel>/g, () => r)
    .replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, () => r)
    .replace(/\/vibekeel:/g, () => prefix);
}

function installSkills(target, dir, root, log, dry) {
  const names = fs.readdirSync(path.join(SOURCE, 'skills')).filter((n) => fs.existsSync(path.join(SOURCE, 'skills', n, 'SKILL.md')));
  for (const name of names) {
    const dst = path.join(dir, `vibekeel-${name}`);
    if (fs.existsSync(dst) && !fs.existsSync(path.join(dst, MARKER))) {
      log(`  skip ${slash(dst)} (exists and wasn't installed by vibekeel)`);
      continue;
    }
    if (dry) continue;
    fs.rmSync(dst, { recursive: true, force: true });
    copyDir(path.join(SOURCE, 'skills', name), dst, (n) => n === 'scripts');
    const file = path.join(dst, 'SKILL.md');
    fs.writeFileSync(file, transformSkill(fs.readFileSync(file, 'utf8'), name, target, root));
    if (target.invoke === '$' && USER_ONLY.has(name)) {
      fs.mkdirSync(path.join(dst, 'agents'), { recursive: true });
      fs.writeFileSync(path.join(dst, 'agents', 'openai.yaml'), 'policy:\n  allow_implicit_invocation: false\n');
    }
    fs.writeFileSync(path.join(dst, MARKER), `vibekeel ${VERSION}\n`);
  }
  log(`  ${dry ? 'would install' : 'installed'} ${names.length} skills in ${slash(dir)} (as vibekeel-<skill>)`);
}

function removeSkills(dir, log, dry) {
  if (!fs.existsSync(dir)) return;
  let n = 0;
  for (const e of fs.readdirSync(dir)) {
    const d = path.join(dir, e);
    if (e.startsWith('vibekeel-') && fs.existsSync(path.join(d, MARKER))) { n++; if (!dry) fs.rmSync(d, { recursive: true, force: true }); }
  }
  log(`  ${dry ? 'would remove' : 'removed'} ${n} skills from ${slash(dir)}`);
}

// ---------- hooks ----------
function isOurs(cmd) {
  if (typeof cmd !== 'string') return false;
  const m = /^\s*(?:node(?:\.exe)?|"[^"]*[\\/]node(?:\.exe)?")\s+(?:"([^"]+)"|'([^']+)'|(\S+))\s+--agent\s+[a-z]+\s*$/i.exec(cmd);
  if (!m) return false;
  const scriptArg = m[1] || m[2] || m[3];
  if (!path.isAbsolute(scriptArg)) return false; // generated hook paths are always absolute
  const script = path.resolve(scriptArg);
  if (path.basename(script) !== 'guard.js' || path.basename(path.dirname(script)) !== 'hooks') return false;
  const root = path.dirname(path.dirname(script));
  if (root === SOURCE || root === path.join(os.homedir(), '.vibekeel', 'runtime')) return true;
  try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name === 'vibekeel'; } catch { return false; }
}
const guardCommand = (root, agent) => `node "${slash(root)}/hooks/guard.js" --agent ${agent}`;

const entryIsOurs = (h) => !!h && (isOurs(h.command) || isOurs(h.bash) || isOurs(h.powershell));
function keepForeignFields(h) {
  if (!entryIsOurs(h)) return h;
  const kept = { ...h };
  for (const field of ['command', 'bash', 'powershell']) if (isOurs(kept[field])) delete kept[field];
  return ['command', 'bash', 'powershell'].some((field) => typeof kept[field] === 'string') ? kept : null;
}

// Returns the new config object, or null when the file should be deleted (only ever when nothing but
// vibekeel's own entries were in it). Only entries vibekeel wrote are removed: anything else, including
// other hooks that share a group with ours, is kept exactly as it was.
function mergeHooks(kind, file, root, agentName, spec, remove) {
  const existed = fs.existsSync(file);
  const cfg = readJson(file);
  if (Array.isArray(cfg) || typeof cfg !== 'object') throw new Error(`${file} doesn't hold a JSON object; not touching it.`);
  cfg.hooks = cfg.hooks && typeof cfg.hooks === 'object' && !Array.isArray(cfg.hooks) ? cfg.hooks : {};

  if (kind === 'copilot' || kind === 'cursor') {
    // Flat lists: hooks[event] = [ { command | bash/powershell, ... }, ... ]
    const events = kind === 'copilot'
      ? { preToolUse: null }
      : { beforeShellExecution: null, beforeReadFile: null, beforeMCPExecution: null, preToolUse: 'Write|Delete' };
    cfg.version = cfg.version || 1;
    for (const [ev, matcher] of Object.entries(events)) {
      const list = (Array.isArray(cfg.hooks[ev]) ? cfg.hooks[ev] : []).map(keepForeignFields).filter((h) => h !== null);
      if (!remove) {
        const cmd = guardCommand(root, agentName);
        list.push(kind === 'copilot'
          ? { type: 'command', bash: cmd, powershell: cmd, timeoutSec: 10 }
          : { command: cmd, timeout: 10, ...(matcher ? { matcher } : {}) });
      }
      if (list.length) cfg.hooks[ev] = list; else delete cfg.hooks[ev];
    }
  } else {
    // Grouped (Codex, Gemini): hooks[event] = [ { matcher, hooks: [ { type, command } ] } ]
    const ev = spec.event;
    const groups = [];
    for (const g of (Array.isArray(cfg.hooks[ev]) ? cfg.hooks[ev] : [])) {
      if (!g || !Array.isArray(g.hooks)) { groups.push(g); continue; }
      const kept = g.hooks.map(keepForeignFields).filter((h) => h !== null);
      if (kept.length === g.hooks.length) groups.push(g);
      else if (kept.length) groups.push({ ...g, hooks: kept }); // siblings of our hook survive
    }
    if (!remove) {
      const hook = { type: 'command', command: guardCommand(root, agentName) };
      if (agentName === 'codex') hook.timeout = 10;
      groups.push({ matcher: spec.matcher, hooks: [hook] });
    }
    if (groups.length) cfg.hooks[ev] = groups; else delete cfg.hooks[ev];
  }

  if (!Object.keys(cfg.hooks).length) delete cfg.hooks;
  if (remove) {
    const rest = Object.keys(cfg).filter((k) => !(k === 'version' && cfg.version === 1));
    if (!rest.length) return existed ? null : undefined;
  }
  return cfg;
}

// Write via temp file + rename, so an interrupted install never leaves a half-written config.
function writeFileAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.vibekeel-${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  try { fs.renameSync(tmp, file); } catch (err) { fs.rmSync(tmp, { force: true }); throw err; }
}

function applyHooks(agentName, target, base, globalScope, root, log, dry, remove) {
  const spec = target.hooks;
  if (!spec) return;
  const file = resolveLoc(spec.files[globalScope ? 1 : 0], base);
  const next = mergeHooks(spec.kind, file, root, agentName, spec, remove);
  if (next === undefined) return;
  if (dry) { log(`  would ${remove ? 'remove guard hooks from' : 'add guard hooks to'} ${slash(file)}`); return; }
  if (next === null) { if (fs.existsSync(file)) fs.rmSync(file); } else writeFileAtomic(file, JSON.stringify(next, null, 2) + '\n');
  if (!remove) {
    // Read it back: "guards active" only if our entry is really there.
    const back = JSON.stringify(readJson(file));
    if (!/guard\.js\\?"?\s+--agent/.test(back)) throw new Error(`hook entry not found in ${slash(file)} after writing it`);
  }
  log(`  ${remove ? 'removed guard hooks from' : 'guard hooks added to'} ${slash(file)}`);
}

// ---------- CLI ----------
function parseArgs(argv) {
  const a = { cmd: argv[0] || 'help', targets: [], project: process.cwd(), global: false, dry: false, skills: true, hooks: true };
  for (let i = 1; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--target' || v === '-t') a.targets.push(...String(argv[++i] || '').split(',').filter(Boolean));
    else if (v === '--project') a.project = path.resolve(argv[++i] || '.');
    else if (v === '--global') a.global = true;
    else if (v === '--dry-run') a.dry = true;
    else if (v === '--skills-only') a.hooks = false;
    else if (v === '--hooks-only') a.skills = false;
  }
  if (a.targets.includes('all')) a.targets = Object.keys(TARGETS).filter((t) => t !== 'agents');
  return a;
}

function help(log) {
  log(`vibekeel ${VERSION}: skills, guardrails and evidence for taking an app to production.

Everyday:
  vibekeel check   [--base origin/main] [--format text|json|markdown] [--sarif file] [--gate name] [--profile p] [--plan]
                   run the project's own checks + vibekeel's scanners; one report, findings new/existing/resolved
  vibekeel explain -- "<command>"   |   --read <file>   what the guards would do with it, and why (runs nothing)
  vibekeel profile [show <prototype | public | sensitive>]   exactly what each readiness profile enables

Claude Code:  /plugin marketplace add da-hash/vibekeel  then  /plugin install vibekeel@vibekeel

Other agents:
  vibekeel install   --target <agent>[,<agent>] [--global] [--project <dir>] [--dry-run] [--skills-only | --hooks-only]
  vibekeel uninstall --target <agent>[,<agent>] [--global] [--project <dir>]
  vibekeel list
  vibekeel doctor   [--global] [--project <dir>]   check skills, guards (live probe), config and gates
  vibekeel scan     <secrets | legal | ui | seo> [path] [--json]   run a scanner (works in CI)

Agents: ${Object.keys(TARGETS).join(', ')}, all`);
}

const SCANNERS = {
  secrets: 'skills/security-audit/scripts/scan-secrets.js',
  legal: 'skills/legal-check/scripts/scan-compliance.js',
  ui: 'skills/ui-check/scripts/scan-ui.js',
  seo: 'skills/seo/scripts/scan-seo.js',
};

function main(argv, log = console.log) {
  if (argv[0] === 'check') return require('./check').check(argv.slice(1), log);
  if (argv[0] === 'explain') return require('./explain').explain(argv.slice(1), log);
  if (argv[0] === 'profile' || argv[0] === 'profiles') {
    const { PROFILES } = require('./lib/profiles');
    const name = argv[1] === 'show' ? argv[2] : argv[1];
    if (name && !PROFILES[name]) { log(`Unknown profile "${name}". Profiles: ${Object.keys(PROFILES).join(', ')}`); return 2; }
    for (const [k, p] of Object.entries(PROFILES)) {
      if (name && k !== name) continue;
      log(`${k}: ${p.description}`);
      log(`  commands (when the project has them): ${p.commands.join(', ')}`);
      log(`  scanners: ${p.scanners.join(', ')}`);
      log(`  fails on new findings of severity: ${p.failOn.new.join(', ') || 'none'} · existing: ${p.failOn.existing.join(', ') || 'none'}`);
      log(`  confidence levels that can fail the check: ${p.requireConfidence.join(', ')}`);
      log(`  deploys need a recorded go decision: ${p.deployRequireDecision ? 'yes' : 'no'}`);
      if (name) log(`\nOverride any of these in .vibekeel/config.json, e.g. { "check": { "profile": "${k}", "scanners": ["secrets", "ui"], "failOn": { "new": ["high"] } } }`);
    }
    return 0;
  }
  if (argv[0] === 'scan') {
    const script = SCANNERS[argv[1]];
    if (!script) { log(`Usage: vibekeel scan <${Object.keys(SCANNERS).join(' | ')}> [path] [options]`); return 2; }
    const r = require('child_process').spawnSync(process.execPath, [path.join(SOURCE, script), ...argv.slice(2)], { stdio: 'inherit' });
    return r.status === null ? 1 : r.status;
  }
  const a = parseArgs(argv);
  if (a.cmd === 'doctor') return require('./doctor').doctor({ project: a.project, global: a.global }, log);
  if (a.cmd === 'list') {
    for (const [k, t] of Object.entries(TARGETS)) log(`${k.padEnd(12)} ${t.label}: skills${t.hooks ? ' + guard hooks' : ' only'}`);
    log(`claude       Claude Code: use the plugin (full support)`);
    return 0;
  }
  if (!['install', 'uninstall'].includes(a.cmd) || !a.targets.length) { help(log); return a.cmd === 'help' ? 0 : 1; }
  const unknown = a.targets.filter((t) => !TARGETS[t] && t !== 'claude');
  if (unknown.length) { log(`Unknown agent: ${unknown.join(', ')}. Run "vibekeel list".`); return 1; }
  const remove = a.cmd === 'uninstall';
  const root = remove ? SOURCE : stableRoot(a.dry);
  if (!remove && root !== SOURCE) log(`Runtime copied to ${slash(root)} (so hooks keep working after npx cleans its cache).`);
  const failures = [];
  const doneSkillDirs = new Set(); // Codex and Antigravity share .agents/skills: install it once (first target wins)
  for (const name of a.targets) {
    if (name === 'claude') { log('Claude Code: /plugin marketplace add da-hash/vibekeel, then /plugin install vibekeel@vibekeel'); continue; }
    const t = TARGETS[name];
    log(`${t.label} (${a.global ? 'user-level' : slash(a.project)}):`);
    const skillsDir = resolveLoc(t.skills[a.global ? 1 : 0], a.project);
    if (a.skills && doneSkillDirs.has(skillsDir)) log(`  skills in ${slash(skillsDir)} already handled (folder shared with another agent)`);
    else if (a.skills) {
      doneSkillDirs.add(skillsDir);
      if (remove) removeSkills(skillsDir, log, a.dry); else installSkills(t, skillsDir, root, log, a.dry);
    }
    if (a.hooks) {
      try { applyHooks(name, t, a.project, a.global, root, log, a.dry, remove); } catch (err) {
        failures.push(`${t.label}: ${err.message}`);
        log(`  ! guard hooks NOT ${remove ? 'removed' : 'installed'}: ${err.message}`);
      }
    }
    if (t.note && !remove) log(`  note: ${t.note}`);
    if (!remove && a.skills) { const p = t.invoke === '$' ? '$' : '/'; log(`  try: ${p}vibekeel-new (empty folder) or ${p}vibekeel-start (existing app)`); }
  }
  if (failures.length) {
    log(`\nFAILED: guard hooks could not be ${remove ? 'removed' : 'installed'} for:\n${failures.map((x) => `  - ${x}`).join('\n')}`);
    log('Skills may be installed, but the guards are NOT active there. Fix the file and rerun, or run "vibekeel doctor".');
    return 1;
  }
  if (!remove && !a.dry) log('\nGuard settings live in .vibekeel/config.json (or .claude/vibekeel.json). Run the setup skill to create one.');
  return 0;
}

module.exports = { main, transformSkill, mergeHooks, TARGETS, VERSION, SOURCE, MARKER, isOurs };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
