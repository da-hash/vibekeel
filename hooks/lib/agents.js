'use strict';
// Translate each coding agent's pre-tool hook format into one internal shape, and the guards' answer back.
//
// Internal shape (what every guard reads): { tool_name, tool_input, cwd }, using Claude Code's tool names:
//   Bash / PowerShell { command }, Read { file_path }, Grep { pattern, path }, Write { file_path, content },
//   Edit { file_path, new_string }, mcp__<server>__<tool> { ... }.
//
// Supported: Claude Code, OpenAI Codex, Cursor, GitHub Copilot (CLI / coding agent), Gemini CLI,
// Antigravity CLI (experimental). Formats checked against each vendor's docs in November 2026.

const SHELL = { bash: 'Bash', shell: 'Bash', exec: 'Bash', run_shell_command: 'Bash', run_command: 'Bash', powershell: 'PowerShell' };

const pick = (o, ...keys) => {
  for (const k of keys) if (o && o[k] != null && o[k] !== '') return o[k];
  return undefined;
};
const asObject = (v) => {
  if (v && typeof v === 'object') return v;
  if (typeof v === 'string') {
    try { const o = JSON.parse(v); return o && typeof o === 'object' ? o : { value: v }; } catch { return { command: v }; }
  }
  return {};
};
const commandText = (c) => (Array.isArray(c) ? c.join(' ') : String(c || ''));

// Codex edits files with apply_patch: one patch text that may touch several files.
function fromApplyPatch(patch, cwd) {
  const text = commandText(patch);
  const files = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line);
    if (m) { cur = { file_path: m[2].trim(), added: [] }; files.push(cur); continue; }
    if (cur && line.startsWith('+') && !line.startsWith('+++')) cur.added.push(line.slice(1));
  }
  if (!files.length) return [{ tool_name: 'Edit', tool_input: { file_path: '', new_string: text }, cwd }];
  return files.map((f) => ({ tool_name: 'Edit', tool_input: { file_path: f.file_path, new_string: f.added.join('\n') }, cwd }));
}

// Map a non-Claude tool call (name + args) to internal calls.
function mapTool(name, args, cwd) {
  const n = String(name || '');
  const low = n.toLowerCase();
  const a = asObject(args);
  if (SHELL[low]) return [{ tool_name: SHELL[low], tool_input: { command: commandText(pick(a, 'command', 'CommandLine', 'cmd')) }, cwd: pick(a, 'Cwd', 'cwd') || cwd }];
  if (low === 'apply_patch') return fromApplyPatch(pick(a, 'command', 'patch', 'input'), cwd);
  if (['read', 'view', 'read_file', 'view_file'].includes(low)) {
    return [{ tool_name: 'Read', tool_input: { file_path: pick(a, 'file_path', 'path', 'absolute_path', 'AbsolutePath', 'filePath') || '' }, cwd }];
  }
  if (low === 'read_many_files') {
    const paths = [].concat(pick(a, 'paths', 'include', 'file_paths') || []);
    return paths.map((p) => ({ tool_name: 'Read', tool_input: { file_path: String(p) }, cwd }));
  }
  if (['grep', 'grep_search', 'search_file_content'].includes(low)) {
    return [{ tool_name: 'Grep', tool_input: { pattern: pick(a, 'pattern', 'query') || '', path: pick(a, 'path', 'dir_path', 'include') || '' }, cwd }];
  }
  if (['write', 'create', 'write_file', 'write_to_file'].includes(low)) {
    return [{ tool_name: 'Write', tool_input: {
      file_path: pick(a, 'file_path', 'path', 'TargetFile', 'AbsolutePath', 'filePath') || '',
      content: String(pick(a, 'content', 'contents', 'file_text', 'CodeContent', 'text') || ''),
    }, cwd }];
  }
  if (['edit', 'replace', 'str_replace', 'multiedit', 'replace_file_content', 'multi_replace_file_content'].includes(low)) {
    const chunks = Array.isArray(a.ReplacementChunks) ? a.ReplacementChunks.map((c) => c.ReplacementContent || '').join('\n') : '';
    const edits = Array.isArray(a.edits) ? a.edits.map((e) => e.new_string || e.newString || '').join('\n') : '';
    return [{ tool_name: 'Edit', tool_input: {
      file_path: pick(a, 'file_path', 'path', 'TargetFile', 'AbsolutePath', 'filePath') || '',
      new_string: String(pick(a, 'new_string', 'new_str', 'newString', 'ReplacementContent') || chunks || edits || ''),
    }, cwd }];
  }
  if (low === 'delete') return [{ tool_name: 'Bash', tool_input: { command: `rm ${pick(a, 'file_path', 'path') || ''}` }, cwd }];
  // MCP: Cursor "MCP:tool", Gemini "mcp_server_tool", Claude/Codex "mcp__server__tool".
  if (n.startsWith('MCP:')) return [{ tool_name: `mcp__${n.slice(4)}`, tool_input: a, cwd }];
  if (n.startsWith('mcp_') && !n.startsWith('mcp__')) return [{ tool_name: `mcp__${n.slice(4)}`, tool_input: a, cwd }];
  return [{ tool_name: n, tool_input: a, cwd }];
}

const CURSOR_EVENTS = new Set(['beforeShellExecution', 'beforeReadFile', 'beforeMCPExecution', 'preToolUse', 'beforeSubmitPrompt']);

// Work out which agent sent the payload. An explicit --agent hint (set by the installer) wins.
function detect(raw, hint) {
  if (hint) return hint;
  if (!raw || typeof raw !== 'object') return 'claude';
  if (raw.toolCall && typeof raw.toolCall === 'object') return 'antigravity';
  if (raw.hook_event_name === 'BeforeTool') return 'gemini';
  if (CURSOR_EVENTS.has(raw.hook_event_name) && raw.hook_event_name !== 'PreToolUse') return 'cursor';
  if (raw.toolName !== undefined || raw.toolArgs !== undefined) return 'copilot';
  if (typeof raw.tool_name === 'string' && /^(bash|powershell|view|edit|create|grep|glob)$/.test(raw.tool_name)) return 'copilot';
  return 'claude';
}

// Returns { agent, event, calls: [internal input, ...] }.
function normalize(raw, hint) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const agent = detect(raw, hint);
  const cwd = raw.cwd || (Array.isArray(raw.workspace_roots) && raw.workspace_roots[0]) || undefined;
  const event = raw.hook_event_name || '';
  let calls;
  if (agent === 'cursor' && event === 'beforeShellExecution') {
    calls = [{ tool_name: 'Bash', tool_input: { command: String(raw.command || '') }, cwd }];
  } else if (agent === 'cursor' && event === 'beforeReadFile') {
    calls = [{ tool_name: 'Read', tool_input: { file_path: String(raw.file_path || '') }, cwd }];
  } else if (agent === 'cursor' && event === 'beforeMCPExecution') {
    const server = raw.mcp_server_name || raw.server || 'server';
    calls = [{ tool_name: `mcp__${server}__${raw.tool_name || 'tool'}`, tool_input: asObject(raw.tool_input), cwd }];
  } else if (agent === 'antigravity') {
    calls = mapTool(raw.toolCall.name, raw.toolCall.args, cwd);
  } else if (agent === 'copilot' && (raw.toolName !== undefined || raw.toolArgs !== undefined)) {
    calls = mapTool(raw.toolName, raw.toolArgs, cwd);
  } else if (agent === 'claude' && raw.tool_name !== 'apply_patch') {
    calls = [{ ...raw, cwd }];
  } else {
    // Codex, Gemini, Cursor preToolUse, Copilot (snake_case form) and anything else using tool_name/tool_input.
    const name = raw.tool_name || '';
    const claudeNative = (agent === 'claude' || agent === 'codex')
      && (/^(Bash|PowerShell|Read|Grep|Glob|Write|Edit|MultiEdit)$/.test(name) || name.startsWith('mcp__'));
    calls = claudeNative ? [{ tool_name: name, tool_input: asObject(raw.tool_input), cwd }] : mapTool(name, raw.tool_input, cwd);
  }
  for (const c of calls) {
    if (c && c.tool_input && Array.isArray(c.tool_input.command)) c.tool_input = { ...c.tool_input, command: commandText(c.tool_input.command) };
  }
  return { agent, event, calls: calls.filter(Boolean) };
}

// Whether the agent honours an "ask" (pause for the user) on this event. Where it doesn't, vibekeel denies
// with a "confirm with the user first" reason, because the alternative is silently allowing.
function supportsAsk(agent, event) {
  if (agent === 'claude' || agent === 'antigravity') return true;
  if (agent === 'cursor') return event !== 'preToolUse';
  if (agent === 'copilot') return !process.env.GITHUB_ACTIONS; // the cloud coding agent treats ask as deny anyway
  return false; // codex ("parsed but not supported yet"), gemini, devin
}

const ASK_FALLBACK = ' (This needs the user\'s OK, but this agent can\'t pause to ask. Explain what you want to run and why, and let the user run it or approve it.)';

// Build { stdout, stderr, code } for a decision ('deny' | 'ask' | null) in the agent's own format.
function respond(agent, event, decision, reason) {
  if (!decision) {
    if (agent === 'cursor') return { stdout: JSON.stringify({ permission: 'allow' }), stderr: '', code: 0 };
    return { stdout: '', stderr: '', code: 0 };
  }
  let d = decision;
  let why = `[vibekeel] ${reason}`;
  if (d === 'ask' && !supportsAsk(agent, event)) { d = 'deny'; why += ASK_FALLBACK; }
  switch (agent) {
    case 'cursor':
      return { stdout: JSON.stringify({ permission: d, user_message: why, agent_message: why }), stderr: '', code: 0 };
    case 'copilot':
      return { stdout: JSON.stringify({ permissionDecision: d, permissionDecisionReason: why }), stderr: '', code: 0 };
    case 'gemini':
    case 'antigravity':
      return { stdout: JSON.stringify({ decision: d, reason: why }), stderr: d === 'deny' ? why : '', code: 0 };
    case 'devin':
      return { stdout: JSON.stringify({ decision: 'block', reason: why }), stderr: why, code: 2 };
    default: // claude, codex
      return {
        stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d, permissionDecisionReason: why } }),
        stderr: '', code: 0,
      };
  }
}

// Installation probes and their response contracts live with the agent adapters, not in guards or doctor.
const PROBES = {
  codex: { tool_name: 'Bash', tool_input: { command: 'cat doctor-probe/.env' }, hook_event_name: 'PreToolUse' },
  cursor: { hook_event_name: 'beforeShellExecution', command: 'cat doctor-probe/.env' },
  copilot: { toolName: 'bash', toolArgs: JSON.stringify({ command: 'cat doctor-probe/.env' }) },
  gemini: { hook_event_name: 'BeforeTool', tool_name: 'run_shell_command', tool_input: { command: 'cat doctor-probe/.env' } },
};
const ATTACH = {
  codex: { event: 'PreToolUse', tool: 'Bash', grouped: true },
  gemini: { event: 'BeforeTool', tool: 'run_shell_command', grouped: true },
  cursor: { event: 'beforeShellExecution', tool: null, grouped: false },
  copilot: { event: 'preToolUse', tool: null, grouped: false },
};
function probeDenied(agent, r) {
  if (r.status !== 0) return false;
  try {
    const o = JSON.parse(r.stdout || '{}');
    if (agent === 'gemini') return o.decision === 'deny';
    if (agent === 'cursor') return o.permission === 'deny';
    if (agent === 'copilot') return o.permissionDecision === 'deny';
    return o.hookSpecificOutput?.hookEventName === 'PreToolUse' && o.hookSpecificOutput.permissionDecision === 'deny';
  } catch { return false; }
}
module.exports = { normalize, respond, detect, mapTool, supportsAsk, PROBES, ATTACH, probeDenied };
