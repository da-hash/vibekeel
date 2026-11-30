#!/usr/bin/env node
'use strict';
// PreToolUse: keeps secrets out of Claude's context.
// - Denies reading secret files (.env, private keys, credential files) with Read or Grep.
// - Asks before Claude edits or overwrites one.
// - Denies shell commands that print a secret file, dump environment variables holding secrets,
//   or stage a secret file with git add.
// Templates such as .env.example stay readable.

const path = require('path');
const { run, segments, globToRegExp, shellCommand, withoutSingleQuoted } = require('./lib/common');

const SECRET_FILES = [
  '.env', '.env.*', '*.env',
  '*.pem', '*.key', '*.p12', '*.pfx', '*.jks', '*.keystore',
  'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519',
  '.netrc', '_netrc', '.pgpass', '.git-credentials',
  'credentials', 'credentials.json', 'service-account*.json', '*-credentials.json',
  'secrets.json', 'secrets.yml', 'secrets.yaml',
];
const SAFE_FILES = [
  '.env.example', '.env.sample', '.env.template', '.env.dist', '.env.defaults',
  '*.example', '*.sample', '*.template', '*.pub',
];

// Programs that print or copy file contents.
const READERS = new Set([
  'cat', 'tac', 'type', 'more', 'less', 'head', 'tail', 'bat', 'nl', 'od', 'xxd', 'hexdump', 'strings',
  'base64', 'sed', 'awk', 'grep', 'egrep', 'rg', 'ag', 'findstr', 'cut', 'sort', 'uniq', 'jq', 'yq',
  'get-content', 'gc', 'select-string', 'sls', 'import-csv', 'curl', 'wget', 'http',
  'node', 'python', 'python3', 'ruby', 'perl', 'php', 'openssl', 'diff', 'vim', 'vi', 'nano', 'code',
]);

const SECRET_VAR = /(TOKEN|SECRET|PASSWORD|PASSWD|PWD_|API_?KEY|PRIVATE_?KEY|CREDENTIAL|AUTH)/i;

function compile(list) { return list.map(globToRegExp); }

function makeMatcher(config) {
  const secret = compile([...SECRET_FILES, ...(config.secretFiles || [])]);
  const safe = compile([...SAFE_FILES, ...(config.allowFiles || [])]);
  return (p) => {
    if (!p) return false;
    const base = path.basename(String(p).replace(/\\/g, '/').replace(/^["'<>]+|["']+$/g, ''));
    if (!base) return false;
    if (safe.some((r) => r.test(base))) return false;
    return secret.some((r) => r.test(base));
  };
}

function clean(t) {
  return t.replace(/^["'<>(@]+|["'),;]+$/g, '');
}

const envName = (x) => String(x || '').replace(/^\$(?:env:)?\{?|\}$/gi, '').replace(/^env:\\?/i, '');

function checkShell(cmd, isSecret) {
  for (const s of segments(cmd)) {
    const prog = s.prog;
    const args = s.args.map(clean).filter(Boolean);
    const seg = s.raw;

    // Environment dumps, and printing one named secret variable.
    if (['printenv', 'env', 'export'].includes(prog) && (!args.length || args[0] === '-p')) {
      return 'Dumping all environment variables would put secrets into the conversation. Read the one non-secret variable you need, or ask the person.';
    }
    if (prog === 'printenv' && args.some((a) => SECRET_VAR.test(a))) {
      return 'This would print a secret environment variable. Check that it is set without printing it, e.g. [ -n "$VAR" ] && echo set.';
    }
    if (prog === 'set' && !args.length) {
      return 'Running "set" with no arguments prints every variable, including secrets.';
    }
    if (['get-childitem', 'gci', 'ls', 'dir', 'get-item', 'gi'].includes(prog)) {
      const envArgs = args.filter((x) => /^env:/i.test(x));
      if (envArgs.some((x) => /^env:\\?\*?$/i.test(x))) return 'Listing env: would print secrets. Read the one non-secret variable you need.';
      if (envArgs.some((x) => SECRET_VAR.test(envName(x)))) return 'This would print a secret environment variable. Check that it is set without printing its value.';
    }
    if (/^\$env:/i.test(prog) && SECRET_VAR.test(envName(prog))) {
      return 'This would print a secret environment variable. Check that it is set without printing its value.';
    }
    if (/GetEnvironmentVariable\(\s*["'][^"']*(TOKEN|SECRET|PASSWORD|API_?KEY|PRIVATE_?KEY|CREDENTIAL|AUTH)/i.test(seg)) {
      return 'This would print a secret environment variable. Check that it is set without printing its value.';
    }
    if (['echo', 'write-output', 'write-host', 'printf', 'print', 'cat'].includes(prog)) {
      // '$API_KEY' in single quotes is printed literally, so only look outside single quotes.
      const v = withoutSingleQuoted(seg).match(/\$(?:env:)?\{?([A-Za-z_][A-Za-z0-9_]*)/g) || [];
      if (v.some((x) => SECRET_VAR.test(x))) {
        return 'This would print a secret environment variable. Check that it is set without printing it, e.g. [ -n "$VAR" ] && echo set.';
      }
    }

    // Committing a secret file.
    if (prog === 'git' && args.includes('add') && args.slice(args.indexOf('add') + 1).some(isSecret)) {
      return 'This would stage a secret file for commit. Secret files stay out of git: make sure it is in .gitignore and commit the template (.env.example) instead.';
    }

    // Reading a secret file.
    if (READERS.has(prog) && args.some(isSecret)) {
      return `"${seg.slice(0, 80)}" would read a secret file into the conversation. Use the template (.env.example) or ask the person for the specific non-secret value.`;
    }
    // Redirection like: something < .env
    if (/<\s*\S+/.test(seg) && isSecret((seg.match(/<\s*(\S+)/) || [])[1])) {
      return 'This command reads a secret file through input redirection.';
    }
  }
  return null;
}

function evaluate(input, { config }) {
  const isSecret = makeMatcher(config);
  const tool = input.tool_name;
  const ti = input.tool_input || {};

  if (tool === 'Read' && isSecret(ti.file_path)) {
    return { decision: 'deny', reason: `${path.basename(ti.file_path)} holds secrets, so vibekeel keeps it out of the conversation. Read the template (e.g. .env.example) instead, or ask the person which value you need.` };
  }
  if (tool === 'Grep' && isSecret(ti.path)) {
    return { decision: 'deny', reason: `Searching inside ${path.basename(ti.path)} would expose secrets.` };
  }
  if ((tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit') && isSecret(ti.file_path)) {
    return { decision: 'ask', reason: `Claude wants to change the secret file ${path.basename(ti.file_path)}. Allow only if you expect this.` };
  }
  const cmd = shellCommand(input);
  if (cmd) {
    const why = checkShell(cmd, isSecret);
    if (why) return { decision: 'deny', reason: why };
  }
  return null;
}

module.exports = { evaluate, makeMatcher, checkShell };
if (require.main === module) run('protect-secrets', evaluate);
