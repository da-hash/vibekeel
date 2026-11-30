'use strict';
// Shared input validation. Hooks may fall back; CLIs report errors before running work.
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];
const SCANNERS = ['secrets', 'secrets-history', 'ui', 'seo', 'legal'];
const PROFILES = ['prototype', 'public', 'sensitive'];
const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const nonempty = (v) => typeof v === 'string' && !!v.trim();
function list(v, label, choices) {
  if (!Array.isArray(v) || v.some((x) => !nonempty(x) || (choices && !choices.includes(x)))) throw new Error(`${label} must be a list of ${choices ? choices.join(', ') : 'non-empty strings'}`);
}
function validateCheck(v, label = 'check', pkg = false) {
  if (!object(v)) throw new Error(`${label} must be an object`);
  const allowed = new Set(['profile', 'commands', 'scanners', 'failOn', 'requireConfidence', 'deployRequireDecision', 'commandsMap', ...(pkg ? ['path'] : ['packages'])]);
  for (const k of Object.keys(v)) if (!allowed.has(k)) throw new Error(`Unknown setting ${label}.${k}`);
  if ('profile' in v && !PROFILES.includes(v.profile)) throw new Error(`${label}.profile must be ${PROFILES.join(', ')}`);
  for (const k of ['commands', 'scanners', 'requireConfidence']) if (k in v) list(v[k], `${label}.${k}`, k === 'scanners' ? SCANNERS : k === 'requireConfidence' ? ['confirmed', 'heuristic', 'unverified'] : null);
  if ('deployRequireDecision' in v && typeof v.deployRequireDecision !== 'boolean') throw new Error(`${label}.deployRequireDecision must be true or false`);
  if ('failOn' in v) {
    if (!object(v.failOn)) throw new Error(`${label}.failOn must be an object`);
    for (const [k, a] of Object.entries(v.failOn)) {
      if (!['new', 'existing'].includes(k)) throw new Error(`Unknown setting ${label}.failOn.${k}`);
      list(a, `${label}.failOn.${k}`, SEVERITIES);
    }
  }
  if ('commandsMap' in v && (!object(v.commandsMap) || Object.entries(v.commandsMap).some(([k, s]) => !nonempty(k) || k.includes('::') || !nonempty(s)))) throw new Error(`${label}.commandsMap must map check names to non-empty commands`);
  if (pkg && !nonempty(v.path)) throw new Error(`${label}.path must name a package directory`);
  if ('packages' in v) {
    if (!Array.isArray(v.packages)) throw new Error(`${label}.packages must be a list`);
    v.packages.forEach((p, i) => { if (typeof p === 'string') { if (!nonempty(p)) throw new Error('Package paths must not be empty'); } else validateCheck(p, `${label}.packages[${i}]`, true); });
  }
  return v;
}
function validateConfig(v) {
  if (!object(v)) throw new Error('Configuration must be a JSON object');
  const arrays = ['disabled', 'protectedBranches', 'protectedHosts', 'protectedTools', 'secretFiles', 'secretScanIgnore', 'allowFiles'];
  const keys = new Set([...arrays, 'pentest', 'deployGate', 'deployGateName', 'deployRequireDecision', 'check']);
  for (const k of Object.keys(v)) if (!keys.has(k)) throw new Error(`Unknown setting ${k}`);
  for (const k of arrays) if (k in v) list(v[k], k);
  for (const k of ['deployGate', 'deployRequireDecision']) if (k in v && typeof v[k] !== 'boolean') throw new Error(`${k} must be true or false`);
  if ('deployGateName' in v) validateGateName(v.deployGateName);
  if ('pentest' in v) {
    if (!object(v.pentest)) throw new Error('pentest must be an object');
    for (const k of Object.keys(v.pentest)) { if (!['targets', 'production'].includes(k)) throw new Error(`Unknown setting pentest.${k}`); list(v.pentest[k], `pentest.${k}`); }
  }
  if ('check' in v) validateCheck(v.check);
  return v;
}
function validateGateName(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(name)) throw new Error('Gate names must contain only letters, numbers, underscores and hyphens (1-80 characters)');
  return name;
}
function validDate(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
}
module.exports = { SEVERITIES, SCANNERS, object, nonempty, validateConfig, validateCheck, validateGateName, validDate };
