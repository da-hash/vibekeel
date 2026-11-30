'use strict';
// Shared helpers for vibekeel hooks. Zero dependencies, Node 18+, Windows/macOS/Linux.

const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  // Hooks to turn off by name: "protect-secrets", "protect-branch", "guard-destructive", "guard-live-writes", "block-hardcoded-secrets", "guard-pentest-scope", "guard-deploy-gate".
  disabled: [],
  // Branches Claude may not commit to or push to directly.
  protectedBranches: ['main', 'master'],
  // Hosts where a write request (POST/PUT/PATCH/DELETE) from Claude's shell needs your OK first.
  protectedHosts: [],
  // Tool names (globs) that need your OK first, e.g. "mcp__*__create*" or "mcp__jira__*".
  protectedTools: [],
  // Extra file patterns (globs on the file name) that count as secrets. Defaults are in protect-secrets.js.
  secretFiles: [],
  // Paths (globs, relative to the project) the hardcoded-secret check skips, e.g. "tests/fixtures/*".
  secretScanIgnore: [],
  // File names that look like secrets but are safe to read (templates).
  allowFiles: [],
  // Security testing scope: only these targets may be scanned. production entries ask every time.
  pentest: { targets: [], production: [] },
  // Ask before production deploys unless this gate passed for the current commit (see scripts/gate.js).
  deployGate: true,
  deployGateName: 'launch',
};

function readStdin() {
  try {
    return JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

function projectDir(input) {
  return process.env.CLAUDE_PROJECT_DIR || process.env.GEMINI_PROJECT_DIR || (input && input.cwd)
    || process.env.CURSOR_PROJECT_DIR || process.cwd();
}

// Config: .claude/vibekeel.json (Claude Code users) or .vibekeel/config.json (any agent). First one found wins.
const CONFIG_FILES = [['.claude', 'vibekeel.json'], ['.vibekeel', 'config.json']];

function loadConfig(dir, { strict = false } = {}) {
  for (const parts of CONFIG_FILES) {
    const file = path.join(dir, ...parts);
    try {
      if (!fs.existsSync(file)) continue;
      const user = JSON.parse(fs.readFileSync(file, 'utf8'));
      require('./config-schema').validateConfig(user);
      const configured = user.check || {};
      const deployRequireDecision = user.deployRequireDecision ?? configured.deployRequireDecision ?? (configured.profile !== 'prototype');
      return { ...DEFAULT_CONFIG, ...user, pentest: { ...DEFAULT_CONFIG.pentest, ...user.pentest }, deployRequireDecision };
    } catch (e) { if (strict) throw new Error(`${file}: ${e.message}`); /* hooks retain their default fallback */ }
  }
  return { ...DEFAULT_CONFIG };
}

// Block the tool call. Claude sees the reason and can adjust.
function deny(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: `[vibekeel] ${reason}`,
    },
  }));
  process.exit(0);
}

// Pause and ask the person, even in modes that would otherwise auto-approve.
function ask(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: `[vibekeel] ${reason}`,
    },
  }));
  process.exit(0);
}

function allow() {
  process.exit(0);
}

// Split a shell command line into simple segments on ; && || | and newlines,
// ignoring separators inside quotes. Good enough for policy checks, not a full parser.
function splitCommands(cmd) {
  const out = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote) {
      if (c === quote) quote = null;
      cur += c;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === ';' || c === '\n' || c === '|' || c === '&') {
      // treat && || | & ; as separators
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function globToRegExp(glob) {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${esc}$`, 'i');
}

// Run a hook. `evaluate(input, ctx)` returns null (allow) or { decision: 'deny' | 'ask', reason }.
// Crash guard: a broken hook must never block work, so errors allow the call and print a note.
function run(name, evaluate) {
  const input = readStdin();
  const dir = projectDir(input);
  const config = loadConfig(dir);
  if ((config.disabled || []).includes(name)) allow();
  let result = null;
  try {
    result = evaluate(input, { dir, config });
  } catch (err) {
    process.stderr.write(`[vibekeel] ${name} hook error (allowed the call): ${err && err.message}\n`);
  }
  if (result && result.decision === 'deny') deny(result.reason);
  if (result && result.decision === 'ask') ask(result.reason);
  allow();
}

// Tool input helpers.
// ---------- shared command normalization (every guard reads commands the same way) ----------

// Split one command segment into words, honouring quotes and backslash escapes; quotes are removed.
function shellWords(seg) {
  const out = [];
  let cur = '';
  let quote = null;
  let has = false;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (quote) {
      if (c === quote) quote = null; else cur += c;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; has = true; continue; }
    if (c === '\\' && i + 1 < seg.length && /[\s"'\\]/.test(seg[i + 1])) { cur += seg[++i]; has = true; continue; }
    if (/\s/.test(c)) { if (cur || has) out.push(cur); cur = ''; has = false; continue; }
    cur += c; has = true;
  }
  if (cur || has) out.push(cur);
  return out;
}

const progBase = (w) => String(w || '').replace(/^.*[\\/]/, '').toLowerCase().replace(/\.(exe|cmd|bat|com)$/, '');

// Wrappers that run another command: name -> options that take a value.
const WRAPPERS = {
  sudo: ['-u', '-g', '-C', '-D', '-h', '-p', '-r', '-t', '-U', '--user', '--group', '--prompt'],
  doas: ['-u', '-C'],
  env: ['-u', '--unset', '-C', '--chdir', '-S', '--split-string'],
  command: [], builtin: [], exec: ['-a'], nohup: [], time: ['-f', '-o'], nice: ['-n', '--adjustment'],
  ionice: ['-c', '-n', '-p'], stdbuf: ['-i', '-o', '-e'], timeout: ['-s', '--signal', '-k', '--kill-after'],
  xargs: ['-I', '-n', '-P', '-L', '-d', '-E', '-s', '-a'], busybox: [], chronic: [], unbuffer: [],
};
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish', 'ash']);
const POWERSHELLS = new Set(['powershell', 'pwsh']);

// Parse one segment into { prog, args, words, raw, assignments }. Strips leading VAR=value assignments,
// wrapper programs (sudo, env, command, nohup, timeout N, xargs ...) and executable paths (/bin/rm -> rm),
// and splits --option=value into two words. Returns [] for an empty segment, or several entries when the
// segment runs an inner command line (bash -c "...", powershell -Command "...", cmd /c ...).
function parseSegment(seg, depth = 0, expand = true) {
  let w = shellWords(seg);
  const assignments = [];
  for (let guard = 0; guard < 10 && w.length; guard++) {
    while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) assignments.push(w.shift());
    const p = progBase(w[0]);
    if (!Object.prototype.hasOwnProperty.call(WRAPPERS, p)) break;
    // A wrapper with no command after it (e.g. plain `env`, `env -0`) is the command itself.
    const takes = WRAPPERS[p];
    let k = 1;
    while (k < w.length && (w[k].startsWith('-') || (p === 'env' && /^[A-Za-z_]\w*=/.test(w[k])))) k += takes.includes(w[k]) ? 2 : 1;
    if (k >= w.length) break;
    w.shift();
    const takesValue = WRAPPERS[p];
    while (w.length && (w[0].startsWith('-') || (p === 'env' && /^[A-Za-z_]\w*=/.test(w[0])))) {
      const opt = w.shift();
      if (opt === '--') break;
      if (takesValue.includes(opt)) w.shift();
    }
    if (p === 'timeout' && w.length && /^\d+(\.\d+)?[smhd]?$/.test(w[0])) w.shift();
    if (p === 'nice' && w.length && /^-?\d+$/.test(w[0])) w.shift();
  }
  if (!w.length) return [];
  const prog = progBase(w[0]);
  const args = [];
  for (const a of w.slice(1)) {
    const m = /^(--[A-Za-z0-9][\w-]*)=(.*)$/.exec(a);
    if (m) args.push(m[1], m[2]); else args.push(a);
  }
  const entry = { prog, args, words: [prog, ...args], raw: seg, assignments };
  if (depth > 3) return [entry];
  let inner = null;
  if (SHELLS.has(prog)) {
    const i = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
    if (i !== -1 && args[i + 1] !== undefined) inner = args[i + 1];
  } else if (POWERSHELLS.has(prog)) {
    const i = args.findIndex((a) => /^-(c|command)$/i.test(a));
    if (i !== -1) inner = args.slice(i + 1).join(' ');
  } else if (prog === 'cmd') {
    const i = args.findIndex((a) => /^\/[ck]$/i.test(a));
    if (i !== -1) inner = args.slice(i + 1).join(' ');
  }
  entry.inner = inner;
  return inner && expand ? [entry, ...segments(inner, depth + 1)] : [entry];
}

// Remove actual shell continuations, without changing literal text inside single quotes.
function continuations(text, shell = 'bash') {
  let out = '', quote = null;
  const escape = shell === 'powershell' ? '`' : '\\';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === escape && quote !== "'") {
      if (text[i + 1] === '\n') { i++; continue; }
      if (text[i + 1] === '\r' && text[i + 2] === '\n') { i += 2; continue; }
      out += c;
      if (i + 1 < text.length) out += text[++i];
      continue;
    }
    if (c === quote) quote = null;
    else if (!quote && (c === "'" || c === '"')) quote = c;
    out += c;
  }
  return out;
}

function resolveDirectory(base, target) {
  if (!base || !target || /[$`]/.test(target) || target === '-') return null;
  if (target === '~') return require('os').homedir();
  return path.resolve(base, target);
}

// Track explicit directory changes; inner shell changes do not escape to the parent shell.
function shellSegments(input, dir) {
  function visit(cmd, cwd, depth = 0) {
    const out = [];
    for (const raw of splitCommands(cmd)) {
      const s = parseSegment(raw, depth, false)[0];
      if (!s) continue;
      if (['cd', 'chdir', 'set-location', 'sl'].includes(s.prog)) {
        const args = s.args.filter((a) => !/^(-literalpath|-path|\/d)$/i.test(a));
        cwd = args.length === 1 ? resolveDirectory(cwd, args[0]) : null;
        continue;
      }
      s.cwd = cwd;
      out.push(s);
      if (s.inner && depth < 4) out.push(...visit(s.inner, cwd, depth + 1));
    }
    return out;
  }
  return visit(shellCommand(input), input.cwd || dir);
}

function policyWords(s) {
  if (s.prog !== 'git') return s.words;
  let i = 0;
  while (i < s.args.length && s.args[i].startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree'].includes(s.args[i]) ? 2 : 1;
  return ['git', ...s.args.slice(i)];
}

// All command segments in a command line, including $(...) / `...` substitutions and inner shells.
// Command substitutions that the shell would really run: $(...) (nested parentheses allowed) and `...`,
// outside single quotes and not backslash-escaped. Inside double quotes they still run, as in Bash and PowerShell.
// '$(cat .env)' in single quotes is literal text, so it is not returned.
function substitutions(text) {
  const out = [];
  let single = false;
  let double = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && !single) { i++; continue; }
    if (c === "'" && !double) { single = !single; continue; }
    if (single) continue;
    if (c === '"') { double = !double; continue; }
    if (c === '$' && text[i + 1] === '(') {
      let depth = 0;
      let j = i + 1;
      for (; j < text.length; j++) {
        if (text[j] === '(') depth++;
        else if (text[j] === ')' && --depth === 0) break;
      }
      out.push(text.slice(i + 2, j));
      i = j;
      continue;
    }
    if (c === '`') {
      const j = text.indexOf('`', i + 1);
      if (j === -1) break;
      out.push(text.slice(i + 1, j));
      i = j;
    }
  }
  return out;
}

// Text with single-quoted parts blanked out (they are literal in Bash and PowerShell), for checks like "does this
// print $API_KEY". Keeps positions so other checks are unaffected.
function withoutSingleQuoted(text) {
  let out = '';
  let single = false;
  let double = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && !single && i + 1 < text.length) { out += c + text[++i]; continue; }
    if (c === "'" && !double) { single = !single; out += c; continue; }
    if (c === '"' && !single) double = !double;
    out += single ? ' ' : c;
  }
  return out;
}

function segments(cmd, depth = 0) {
  const text = continuations(String(cmd || ''));
  const out = [];
  for (const seg of splitCommands(text)) out.push(...parseSegment(seg, depth));
  if (depth <= 3) for (const inner of substitutions(text)) out.push(...segments(inner, depth + 1));
  return out;
}

const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
function shellCommand(input) {
  return SHELL_TOOLS.has(input.tool_name) && input.tool_input ? continuations(String(input.tool_input.command || ''), input.tool_name === 'PowerShell' ? 'powershell' : 'bash') : '';
}

module.exports = {
  DEFAULT_CONFIG, readStdin, projectDir, loadConfig, deny, ask, allow,
  splitCommands, globToRegExp, run, shellCommand, shellWords, parseSegment, segments, progBase, substitutions, withoutSingleQuoted,
  shellSegments, policyWords, continuations, resolveDirectory,
};
