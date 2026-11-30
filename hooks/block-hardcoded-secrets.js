#!/usr/bin/env node
'use strict';
// PreToolUse: Claude never writes a real credential into source code.
// Checks the new content of Write / Edit / MultiEdit for API keys, tokens, private keys and
// passwords in connection strings. Secret files themselves (.env) are exempt: that is where they belong.
// Paths in `secretScanIgnore` (globs, relative to the project) are skipped, e.g. "tests/fixtures/*".

const path = require('path');
const { run, globToRegExp } = require('./lib/common');
const { findSecrets } = require('./lib/secret-patterns');
const { makeMatcher } = require('./protect-secrets');

function newContent(input) {
  const ti = input.tool_input || {};
  if (input.tool_name === 'Write') return ti.content || '';
  if (input.tool_name === 'Edit') return ti.new_string || '';
  if (input.tool_name === 'MultiEdit') return (ti.edits || []).map((e) => e.new_string || '').join('\n');
  return '';
}

function evaluate(input, { dir, config }) {
  if (!['Write', 'Edit', 'MultiEdit'].includes(input.tool_name)) return null;
  const file = (input.tool_input || {}).file_path || '';
  if (makeMatcher(config)(file)) return null; // writing into .env is the right place
  const rel = path.relative(dir, path.resolve(dir, file)).replace(/\\/g, '/');
  if ((config.secretScanIgnore || []).map(globToRegExp).some((r) => r.test(rel))) return null;

  const hits = findSecrets(newContent(input));
  if (!hits.length) return null;
  const list = hits.slice(0, 3).map((h) => `${h.type} (${h.match})`).join(', ');
  return {
    decision: 'deny',
    reason: `This would hardcode a credential in ${path.basename(file)}: ${list}. Read it from an environment variable instead (e.g. process.env.NAME / os.environ["NAME"]), add the name with an empty value to .env.example, and ask the person to put the real value in .env. If this is a fake value in a test fixture, add the path to "secretScanIgnore" in .claude/vibekeel.json.`,
  };
}

module.exports = { evaluate };
if (require.main === module) run('block-hardcoded-secrets', evaluate);
