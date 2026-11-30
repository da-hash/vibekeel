'use strict';
// One finding model for every vibekeel scanner, plus baselines, risk acceptances and SARIF.
//
// Finding: { ruleId, title, severity: high|medium|low|info, confidence: confirmed|heuristic|unverified,
//            category, security, file, line, evidence, remediation, fingerprint, status? }
//   confirmed  = a deterministic rule matched (a known key format, a missing file, zoom disabled)
//   heuristic  = a pattern signal that needs a human look (a hard-coded colour, a tracker without consent)
//   unverified = a concern the code alone can't settle (no privacy policy found: it may live elsewhere)
// Status between runs: new | existing | accepted | (resolved: in the baseline, gone now).
// Fingerprints ignore line numbers, so moving code doesn't turn an old finding into a "new" one.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { redactText } = require('../../hooks/lib/secret-patterns');
const { SEVERITIES, object, nonempty, validDate } = require('../../hooks/lib/config-schema');

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 200);
const posix = (p) => String(p || '').split(path.sep).join('/');

function fingerprintAll(findings) {
  const seen = {};
  for (const f of findings) {
    const base = `${f.ruleId}|${posix(f.file)}|${norm(f.evidence)}`;
    seen[base] = (seen[base] || 0) + 1; // identical lines in one file: tell them apart by order
    f.fingerprint = crypto.createHash('sha1').update(`${base}|${seen[base]}`).digest('hex').slice(0, 16);
  }
  return findings;
}

// ---------- scanner adapters ----------

const SECRET_FIX = 'Move the value to an environment variable (add the name, empty, to .env.example), rotate the key, and purge it from git history.';
function fromSecrets(json) {
  return (json.findings || []).map((x) => {
    const generic = /^Hardcoded /i.test(x.type);
    const meta = /\.gitignore/.test(x.type);
    return {
      ruleId: `secrets.${slug(meta ? 'no-gitignore' : generic ? 'hardcoded-credential' : x.type)}`,
      title: x.type, severity: meta ? 'medium' : 'high', confidence: generic ? 'heuristic' : 'confirmed',
      category: 'secrets', security: true, file: x.where === 'history' ? `${x.file} (git history ${x.commit || ''})`.trim() : x.file,
      line: x.line || 0, evidence: x.match || '', remediation: meta ? 'Add a .gitignore that lists .env, .env.*, key files and build output.' : SECRET_FIX,
    };
  });
}

const UI_CONFIRMED = new Set(['zoomDisabled', 'htmlNoLang', 'tailwindCdn', 'focusRemoved', 'nativeConfirm']);
const UI_SECURITY = new Set(['innerHtml']);
const UI_FIX = {
  hardcodedColors: 'Use the design tokens (CSS variables / theme) instead of literal colours; see /vibekeel:ui-design retrofit.',
  inputsNoLabel: 'Give every input a visible <label for> (or aria-label for icon-only fields).',
  tinyText: 'Raise text to at least 12px (14px for body text).',
  zoomDisabled: 'Remove maximum-scale / user-scalable=no from the viewport meta tag.',
  innerHtml: 'Render user data with textContent (or the framework\'s escaping), never innerHTML.',
  htmlNoLang: 'Add lang="…" to <html>.',
};
function fromUi(json) {
  const out = [];
  for (const [key, c] of Object.entries(json.checks || {})) {
    if (!c.count || ['zIndexValues', 'breakpoints'].includes(key)) continue;
    for (const ex of c.examples || []) {
      out.push({
        ruleId: `ui.${slug(key.replace(/([A-Z])/g, '-$1'))}`, title: c.label, severity: c.severity || 'low',
        confidence: UI_CONFIRMED.has(key) ? 'confirmed' : 'heuristic', category: 'ui', security: UI_SECURITY.has(key),
        file: ex.file, line: ex.line || 0, evidence: ex.text || '', remediation: UI_FIX[key] || 'See /vibekeel:ui-check for the fix.',
      });
    }
  }
  return out;
}

const SEO_HEURISTIC = new Set(['thin-content', 'structured-data', 'social', 'question-headings', 'images-alt']);
function fromSeo(json) {
  // Not a website (no HTML pages, no web framework): SEO findings would be noise.
  if (json.mode === 'project' && !(json.pages || []).length && !json.framework) return [];
  const out = [];
  for (const i of (json.site && json.site.issues) || []) {
    out.push({ ruleId: `seo.${slug(i.check)}`, title: i.detail, severity: i.severity, confidence: 'confirmed', category: 'seo', security: false, file: '', line: 0, evidence: i.check, remediation: 'See /vibekeel:seo.' });
  }
  for (const p of json.pages || []) {
    for (const i of p.issues || []) {
      out.push({ ruleId: `seo.${slug(i.check)}`, title: i.detail, severity: i.severity, confidence: SEO_HEURISTIC.has(i.check) ? 'heuristic' : 'confirmed', category: 'seo', security: false, file: p.url, line: 0, evidence: i.check, remediation: 'See /vibekeel:seo.' });
    }
  }
  return out.filter((f) => f.severity !== 'info');
}

// Legal: risk = a feature is present AND its safeguard is missing.
const LEGAL_RULES = [
  ['legal.google-fonts', 'Google Fonts loaded from Google servers', null, 'Google-hosted fonts send visitor IPs to Google (an EU court fined this)', 'Self-host the fonts (@fontsource or next/font).', 'heuristic'],
  ['legal.replay-without-masking', 'Session replay / recording tool', 'Input masking configured', 'Session replay without input masking can record what users type', 'Turn on input masking (or remove replay) and disclose it in the privacy policy.', 'heuristic'],
  ['legal.tracker-without-consent', 'Analytics / ad tracker', 'Cookie consent / consent mode', 'Analytics or ads load without a consent mechanism', 'Load trackers only after consent (consent mode / a CMP).', 'heuristic'],
  ['legal.email-without-unsubscribe', 'Email sending library / provider', 'Unsubscribe link or header', 'Email is sent but no unsubscribe link or header was found', 'Add an unsubscribe link and List-Unsubscribe header to marketing email.', 'heuristic'],
  ['legal.billing-without-renewal-terms', 'Recurring billing', 'Renewal / cancellation disclosure text', 'Recurring billing without clear renewal and cancellation terms', 'Show renewal price, frequency and how to cancel before checkout.', 'heuristic'],
  ['legal.uploads-without-dmca', 'User file uploads', 'DMCA / copyright notice', 'User uploads without a copyright / DMCA process', 'Publish a copyright policy with a takedown contact (and register a DMCA agent if in the US).', 'heuristic'],
  ['legal.signup-without-age-check', 'Signup / registration', 'Age or date-of-birth check', 'Signup without any age check', 'Add an age gate if children could sign up (COPPA / GDPR-K).', 'heuristic'],
  ['legal.no-privacy-policy', 'Signup / registration', 'Privacy policy', 'The app collects accounts but no privacy policy was found', 'Publish a privacy policy and link it from signup and the footer.', 'unverified'],
];
function fromLegal(json) {
  const all = {};
  for (const cat of Object.values(json.signals || {})) Object.assign(all, cat);
  const out = [];
  for (const [ruleId, present, safeguard, title, remediation, confidence] of LEGAL_RULES) {
    const hits = all[present] || [];
    if (!hits.length || (safeguard && (all[safeguard] || []).length)) continue;
    const list = safeguard ? hits.slice(0, 1) : hits; // a missing safeguard is one finding, not one per file
    for (const h of list) out.push({ ruleId, title, severity: 'medium', confidence, category: 'legal', security: false, file: h.file, line: h.line || 0, evidence: safeguard ? `${present}; no "${safeguard}" found` : h.match, remediation });
  }
  return out;
}

const ADAPTERS = { secrets: fromSecrets, ui: fromUi, seo: fromSeo, legal: fromLegal };

function normalize(scanner, json) {
  const list = (ADAPTERS[scanner] || (() => []))(json || {});
  for (const f of list) {
    if (!SEVERITIES.includes(f.severity)) throw new Error(`Unknown finding severity: ${f.severity}`);
    f.evidence = norm(redactText(f.evidence));
    f.title = redactText(f.title);
    f.file = posix(f.file);
    f.scanner = scanner;
  }
  return list;
}

// ---------- baseline and acceptances ----------

const BASELINE = (dir) => path.join(dir, '.vibekeel', 'baseline.json');
const ACCEPTED = (dir) => path.join(dir, '.vibekeel', 'accepted.json');
const readJson = (f, d) => { if (!fs.existsSync(f)) return d; try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw new Error(`${f} must contain valid JSON`); } };

function readBaseline(dir) {
  const b = readJson(BASELINE(dir), null);
  if (b === null && fs.existsSync(BASELINE(dir))) throw new Error('baseline.json must contain a findings object, not null');
  if (b !== null && (!object(b) || !Array.isArray(b.findings) || b.findings.some((f) => !object(f) || !nonempty(f.fingerprint) || !nonempty(f.ruleId) || typeof f.file !== 'string'))) throw new Error('baseline.json must contain a findings list with fingerprint, ruleId and file');
  return b;
}
function validAcceptance(a) {
  return object(a) && (nonempty(a.fingerprint) || nonempty(a.ruleId)) && nonempty(a.reason) && nonempty(a.owner) && validDate(a.reviewBy) && (a.path === undefined || nonempty(a.path));
}
function readAcceptances(dir) {
  const a = readJson(ACCEPTED(dir), []);
  const list = Array.isArray(a) ? a : object(a) ? a.accepted : null;
  if (!Array.isArray(list) || list.some((x) => !validAcceptance(x))) throw new Error('accepted.json entries require a ruleId or fingerprint, reason, owner and valid YYYY-MM-DD reviewBy date');
  return list;
}

// An acceptance matches by fingerprint, or by ruleId (+ optional path glob). It must have a reason, an owner and
// a review date; once the review date passes, the finding counts again.
function acceptanceFor(f, acceptances, today = new Date().toISOString().slice(0, 10)) {
  for (const a of acceptances) {
    if (!object(a)) continue;
    const hit = (a.fingerprint && a.fingerprint === f.fingerprint)
      || (a.ruleId && a.ruleId === f.ruleId && (!a.path || (typeof a.path === 'string' && new RegExp(`^${a.path.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/§/g, '.*')}$`).test(f.file))));
    if (!hit) continue;
    if (!validAcceptance(a)) return { invalid: true, acceptance: a };
    return { expired: a.reviewBy < today, acceptance: a };
  }
  return null;
}

// Mark each finding new / existing / accepted and list resolved ones.
function classify(findings, { baseline, acceptances = [], covered = () => true }) {
  const known = new Set(((baseline && baseline.findings) || []).map((x) => x.fingerprint));
  for (const f of findings) {
    const acc = acceptanceFor(f, acceptances);
    if (acc && !acc.expired && !acc.invalid) { f.status = 'accepted'; f.acceptance = acc.acceptance; continue; }
    if (acc && acc.expired) f.acceptanceExpired = acc.acceptance.reviewBy;
    f.status = baseline ? (known.has(f.fingerprint) ? 'existing' : 'new') : 'new';
  }
  const now = new Set(findings.map((f) => f.fingerprint));
  const absent = ((baseline && baseline.findings) || []).filter((x) => !now.has(x.fingerprint));
  const resolved = absent.filter(covered);
  const unverified = absent.filter((x) => !covered(x));
  return { findings, resolved, unverified };
}

function writeBaseline(dir, findings, unverified = []) {
  const file = BASELINE(dir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const data = {
    note: 'vibekeel findings baseline: existing findings are reported as "existing", not "new". Update with: vibekeel check --update-baseline',
    createdAt: new Date().toISOString(),
    findings: [...findings, ...unverified].map((f) => ({ fingerprint: f.fingerprint, ruleId: f.ruleId, file: f.file, title: redactText(f.title), scanner: f.scanner, unit: f.unit })),
  };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
  return file;
}

// ---------- SARIF 2.1.0 (security findings, for GitHub code scanning) ----------

function toSarif(findings, { version, onlySecurity = true } = {}) {
  const list = findings.filter((f) => (!onlySecurity || f.security) && f.status !== 'accepted');
  const rules = {};
  for (const f of list) rules[f.ruleId] = rules[f.ruleId] || { id: f.ruleId, name: f.ruleId, shortDescription: { text: f.title.slice(0, 120) }, help: { text: f.remediation }, properties: { tags: ['security', f.category], precision: f.confidence === 'confirmed' ? 'high' : 'medium' } };
  const level = (s) => (s === 'critical' || s === 'high' ? 'error' : s === 'medium' ? 'warning' : 'note');
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'vibekeel', version, informationUri: 'https://github.com/da-hash/vibekeel', rules: Object.values(rules) } },
      results: list.map((f) => ({
        ruleId: f.ruleId, level: level(f.severity),
        message: { text: `${f.title}${f.evidence ? `: ${f.evidence}` : ''}. Fix: ${f.remediation}` },
        locations: f.file && !/\(git history/.test(f.file) ? [{ physicalLocation: { artifactLocation: { uri: f.file }, region: { startLine: Math.max(1, f.line || 1) } } }] : [],
        partialFingerprints: { 'vibekeel/v1': f.fingerprint },
        properties: { confidence: f.confidence, status: f.status },
      })),
    }],
  };
}

module.exports = { normalize, fingerprintAll, classify, readBaseline, readAcceptances, writeBaseline, acceptanceFor, toSarif, SEVERITIES, LEGAL_RULES };
