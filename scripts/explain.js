'use strict';
// vibekeel explain: what would the guards do with this action, and why? Evaluates without executing anything.
//
//   vibekeel explain -- "curl --request POST https://api.example.test/orders"
//   vibekeel explain --shell powershell -- "Get-Content .env"
//   vibekeel explain --read .env            (a file read)
//   vibekeel explain --write src/pay.js --content 'const k = "..."'
//   vibekeel explain --json -- "rm -rf ~"
// Uses the project's config (--project <dir>, default: current folder). Secrets in the command are redacted.

const path = require('path');
const { loadConfig, segments } = require('../hooks/lib/common');
const { GUARDS } = require('../hooks/guard');
const { redactText } = require('../hooks/lib/secret-patterns');

const NEXT = {
  'protect-secrets': 'Read the template (.env.example) or ask the person for the one value you need. To allow a specific file, add it to "allowFiles".',
  'block-hardcoded-secrets': 'Read the value from an environment variable and list its name in .env.example. A fake value in a test fixture: add the path to "secretScanIgnore".',
  'protect-branch': 'Create a branch first: git checkout -b feature/<name>. Push it and open a pull request.',
  'guard-destructive': 'Delete the specific files you mean, inside the project, or run it yourself if you are sure.',
  'guard-live-writes': 'Check the exact target (project, record, ID) and payload, then approve, or test against a sandbox host first.',
  'guard-pentest-scope': 'Only scan your own local or staging targets listed under pentest.targets in your vibekeel config, with explicit ports (-p 3000).',
  'guard-deploy-gate': 'Run /vibekeel:launch-check: it records the checks and the go/no-go decision for this commit.',
};

function parseArgs(argv) {
  const a = { project: process.cwd(), shell: 'bash', json: false, read: null, write: null, content: '', command: null };
  const dd = argv.indexOf('--');
  const opts = dd === -1 ? argv : argv.slice(0, dd);
  if (dd !== -1) a.command = argv.slice(dd + 1).join(' ');
  for (let i = 0; i < opts.length; i++) {
    const v = opts[i];
    if (v === '--project') a.project = path.resolve(opts[++i]);
    else if (v === '--shell') a.shell = String(opts[++i] || '').toLowerCase();
    else if (v === '--json') a.json = true;
    else if (v === '--read') a.read = opts[++i];
    else if (v === '--write') a.write = opts[++i];
    else if (v === '--content') a.content = opts[++i] || '';
    else if (!a.command && !v.startsWith('--')) a.command = v;
  }
  return a;
}

function explain(argv, log = console.log) {
  const a = parseArgs(argv);
  let input;
  if (a.read) input = { tool_name: 'Read', tool_input: { file_path: a.read } };
  else if (a.write) input = { tool_name: 'Write', tool_input: { file_path: a.write, content: a.content } };
  else if (a.command) input = { tool_name: a.shell === 'powershell' || a.shell === 'pwsh' ? 'PowerShell' : 'Bash', tool_input: { command: a.command } };
  else { log('Usage: vibekeel explain [--shell bash|powershell] -- "<command>"   |   --read <file>   |   --write <file> --content "<text>"'); return 2; }

  const config = loadConfig(a.project);
  const disabled = new Set(config.disabled || []);
  const ctx = { dir: a.project, config };
  const per = [];
  for (const [name, evaluate] of Object.entries(GUARDS)) {
    if (disabled.has(name)) { per.push({ guard: name, decision: 'disabled' }); continue; }
    let r = null;
    try { r = evaluate(input, ctx); } catch (e) { r = { decision: 'error', reason: e.message }; }
    per.push({ guard: name, decision: r ? r.decision : 'allow', reason: r ? redactText(r.reason) : null });
  }
  const deny = per.find((p) => p.decision === 'deny');
  const ask = per.find((p) => p.decision === 'ask');
  const final = deny || ask;
  const shown = input.tool_input.command ? redactText(input.tool_input.command) : (input.tool_input.file_path + (a.write ? ' (write)' : ' (read)'));
  const parsed = input.tool_input.command ? segments(input.tool_input.command).map((s) => redactText(s.words.join(' '))) : [];
  // Allowed only because something isn't configured? Say so, so "allow" isn't mistaken for "checked and safe".
  const notes = [];
  if (!final && input.tool_input.command) {
    const { isWriteRequest } = require('../hooks/guard-live-writes');
    if (segments(input.tool_input.command).some((s) => isWriteRequest(s)) && !(config.protectedHosts || []).length) {
      notes.push('This is a write request, but no "protectedHosts" are configured, so guard-live-writes has nothing to protect. Add your live API hosts to the vibekeel config.');
    }
  }
  const result = {
    action: shown, tool: input.tool_name, decision: final ? final.decision : 'allow', guard: final ? final.guard : null,
    reason: final ? final.reason : null, next: final ? NEXT[final.guard] : null, seenAs: parsed, guards: per, notes,
    note: 'Nothing was executed. Decisions use this project\'s vibekeel config.',
  };
  if (a.json) { log(JSON.stringify(result, null, 2)); return 0; }
  log(`Action:   ${result.tool}  ${shown}`);
  if (parsed.length) log(`Seen as:  ${parsed.join('  |  ')}`);
  log(`Decision: ${result.decision.toUpperCase()}${final ? `  (by ${final.guard})` : ''}`);
  if (final) { log(`Why:      ${final.reason}`); log(`Instead:  ${result.next}`); }
  for (const n of notes) log(`Note:     ${n}`);
  log('Guards:');
  for (const p of per) log(`  ${p.decision === 'allow' ? '·' : p.decision === 'deny' ? '✖' : p.decision === 'ask' ? '?' : '-'} ${p.guard.padEnd(24)} ${p.decision}`);
  log('Nothing was executed.');
  return 0;
}

module.exports = { explain, parseArgs };
