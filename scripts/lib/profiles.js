'use strict';
const { validateCheck } = require('../../hooks/lib/config-schema');
// Readiness profiles: small, inspectable presets. `vibekeel profile show <name>` prints exactly what each enables.
// Override any setting in .vibekeel/config.json under "check" (or per package under "check.packages").

const PROFILES = {
  prototype: {
    description: 'Level 1: just you or friends, no money, no sensitive data. Fast feedback, only the mistakes you can\'t undo block.',
    commands: ['lint', 'typecheck', 'test'],          // project scripts to run when they exist
    scanners: ['secrets'],
    failOn: { new: ['critical', 'high'], existing: [] }, // severities that fail the check
    requireConfidence: ['confirmed'],                 // only these confidence levels can fail the check
    deployRequireDecision: false,
  },
  public: {
    description: 'Level 2: real users, payments or personal data. Everyday checks plus UI, SEO and legal-risk scans.',
    commands: ['lint', 'typecheck', 'test', 'build'],
    scanners: ['secrets', 'ui', 'seo', 'legal'],
    failOn: { new: ['critical', 'high', 'medium'], existing: ['critical', 'high'] },
    requireConfidence: ['confirmed', 'heuristic'],
    deployRequireDecision: true,
  },
  sensitive: {
    description: 'Level 3: money at volume, health, children or financial data. Everything in "public", stricter: secret history scan, dependency audit, no new findings of any severity.',
    commands: ['lint', 'typecheck', 'test', 'build', 'audit'],
    scanners: ['secrets', 'secrets-history', 'ui', 'seo', 'legal'],
    failOn: { new: ['critical', 'high', 'medium', 'low'], existing: ['critical', 'high', 'medium'] },
    requireConfidence: ['confirmed', 'heuristic', 'unverified'],
    deployRequireDecision: true,
  },
};

// Merge a profile with overrides from config ("check": { ... }).
function resolveProfile(name, overrides = {}) {
  validateCheck(overrides, 'check', Object.prototype.hasOwnProperty.call(overrides, 'path'));
  const base = PROFILES[name];
  if (!base) throw new Error(`unknown profile "${name}" (use: ${Object.keys(PROFILES).join(', ')})`);
  const out = JSON.parse(JSON.stringify(base));
  for (const [k, v] of Object.entries(overrides || {})) {
    if (['profile', 'packages', 'commandsMap'].includes(k)) continue;
    if (k === 'failOn' && v && typeof v === 'object') out.failOn = { ...out.failOn, ...v };
    else out[k] = v;
  }
  out.name = name;
  return out;
}

module.exports = { PROFILES, resolveProfile };
