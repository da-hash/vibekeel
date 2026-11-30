#!/usr/bin/env node
'use strict';
// Entry point for every vibekeel PreToolUse check, in one Node process per tool call (fast).
// Runs each enabled guard; the strictest answer wins: deny > ask > allow.

const { readStdin, projectDir, loadConfig } = require('./lib/common');
const { normalize, respond } = require('./lib/agents');

const GUARDS = {
  'protect-secrets': require('./protect-secrets').evaluate,
  'protect-branch': require('./protect-branch').evaluate,
  'guard-destructive': require('./guard-destructive').evaluate,
  'guard-live-writes': require('./guard-live-writes').evaluate,
  'block-hardcoded-secrets': require('./block-hardcoded-secrets').evaluate,
  'guard-pentest-scope': require('./guard-pentest-scope').evaluate,
  'guard-deploy-gate': require('./guard-deploy-gate').evaluate,
};

function decide(input, ctx, guards = GUARDS) {
  const disabled = new Set(ctx.config.disabled || []);
  let asked = null;
  for (const [name, evaluate] of Object.entries(guards)) {
    if (disabled.has(name)) continue;
    let r = null;
    try {
      r = evaluate(input, ctx);
    } catch (err) {
      process.stderr.write(`[vibekeel] ${name} error (ignored): ${err && err.message}\n`);
    }
    if (r && r.decision === 'deny') return r;
    if (r && r.decision === 'ask' && !asked) asked = r;
  }
  return asked;
}

// Evaluate a raw hook payload from any supported agent. Returns { stdout, stderr, code }.
function evaluateRaw(raw, agentHint) {
  const { agent, event, calls } = normalize(raw, agentHint);
  let result = null;
  for (const input of calls) {
    const dir = projectDir(input);
    const r = decide(input, { dir, config: loadConfig(dir) });
    if (r && r.decision === 'deny') { result = r; break; }
    if (r && r.decision === 'ask' && !result) result = r;
  }
  return respond(agent, event, result && result.decision, result && result.reason);
}

// Entry point. The agent comes from --agent <name> (written by the installer) or is detected from the payload.
function run(agentHint) {
  const i = process.argv.indexOf('--agent');
  const hint = agentHint || (i > 0 ? process.argv[i + 1] : undefined) || process.env.VIBEKEEL_AGENT;
  let out;
  try {
    out = evaluateRaw(readStdin(), hint);
  } catch (err) {
    process.stderr.write(`[vibekeel] error (allowed): ${err && err.message}\n`);
    process.exit(0);
  }
  if (out.stderr) process.stderr.write(out.stderr + '\n');
  if (out.stdout) process.stdout.write(out.stdout);
  process.exit(out.code);
}

module.exports = { decide, evaluateRaw, run, GUARDS };

if (require.main === module) run();
