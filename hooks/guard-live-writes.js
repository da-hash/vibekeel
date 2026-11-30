#!/usr/bin/env node
'use strict';
// PreToolUse: real systems change only when you say so.
// Asks before Claude:
// - sends a write request (POST/PUT/PATCH/DELETE) from the shell to a host in `protectedHosts`
//   (curl, wget, httpie, Invoke-RestMethod, Invoke-WebRequest);
// - calls a tool whose name matches `protectedTools` (for example MCP tools that create or change
//   tickets, pages or records).
// Reads are never blocked. Configure both lists in .claude/vibekeel.json.

const { run, segments, parseSegment, globToRegExp, shellCommand } = require('./lib/common');

const WRITE_METHOD = /^(post|put|patch|delete)$/i;

function hostMatches(host, patterns) {
  host = host.toLowerCase();
  return patterns.some((p) => {
    p = String(p).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (p.startsWith('*.')) return host === p.slice(2) || host.endsWith(p.slice(1));
    return host === p || host.endsWith('.' + p);
  });
}

function hostsIn(seg) {
  const out = [];
  const re = /https?:\/\/([^\/\s"'?:#]+)/gi;
  let m;
  while ((m = re.exec(seg))) out.push(m[1]);
  return out;
}

// Accepts a parsed segment ({ prog, args }) or a raw command segment string.
function isWriteRequest(segment) {
  const s = typeof segment === 'string' ? (parseSegment(segment)[0] || { prog: '', args: [] }) : segment;
  const { prog } = s;
  const w = s.args;
  if (prog === 'curl') {
    for (let i = 0; i < w.length; i++) {
      const a = w[i];
      if ((a === '-X' || a === '--request') && WRITE_METHOD.test(w[i + 1] || '')) return true;
      if (/^-X(post|put|patch|delete)$/i.test(a)) return true;
      if (/^(-d|--data(-raw|-binary|-urlencode|-ascii)?|-F|--form(-string)?|--json|-T|--upload-file)$/.test(a)) return true;
      if (/^-[dFT].+/.test(a)) return true; // attached value: -dfoo, -F@file
    }
    return false;
  }
  if (prog === 'wget') {
    for (let i = 0; i < w.length; i++) {
      if (w[i] === '--method' && WRITE_METHOD.test(w[i + 1] || '')) return true;
      if (/^--post-(data|file)$/.test(w[i]) || /^--body-(data|file)$/.test(w[i])) return true;
    }
    return false;
  }
  if (prog === 'http' || prog === 'https' || prog === 'xh' || prog === 'xhs') {
    const pos = w.filter((a) => !a.startsWith('-'));
    if (WRITE_METHOD.test(pos[0] || '')) return true;
    // httpie sends a POST when it has data items: field=value, field:=json, field@file (not header:value or q==x)
    return pos.slice(1).some((a) => /^[^=:@]+(=|:=|@)/.test(a) && !/^[^=]+==/.test(a)) || w.includes('--form') || w.includes('-f');
  }
  if (['invoke-restmethod', 'irm', 'invoke-webrequest', 'iwr'].includes(prog)) {
    for (let i = 0; i < w.length; i++) {
      if (/^-method$/i.test(w[i]) && WRITE_METHOD.test(w[i + 1] || '')) return true;
      if (/^-method:(post|put|patch|delete)$/i.test(w[i]) || /^-(body|infile|form)$/i.test(w[i])) return true;
    }
    return false;
  }
  return false;
}

function evaluate(input, { config }) {
  const tools = (config.protectedTools || []).map(globToRegExp);
  if (tools.length && tools.some((r) => r.test(input.tool_name || ''))) {
    return { decision: 'ask', reason: `${input.tool_name} changes data in a real system. Check the target and content before allowing.` };
  }
  const hosts = config.protectedHosts || [];
  const cmd = shellCommand(input);
  if (!cmd || !hosts.length) return null;
  for (const seg of segments(cmd)) {
    if (!isWriteRequest(seg)) continue;
    const hit = [...hostsIn(seg.raw), ...seg.args.flatMap(hostsIn), ...seg.args.filter((a) => hostMatches(a.replace(/[/:].*$/, ''), hosts))]
      .find((h) => hostMatches(h.replace(/[/:].*$/, ''), hosts));
    if (hit) {
      return { decision: 'ask', reason: `This sends a write request to ${hit}, a live system listed in .claude/vibekeel.json. Confirm the exact target (project, record, ID) before allowing.` };
    }
  }
  return null;
}

module.exports = { evaluate, isWriteRequest, hostMatches };
if (require.main === module) run('guard-live-writes', evaluate);
