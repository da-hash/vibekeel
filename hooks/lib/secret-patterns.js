'use strict';
// Patterns for credentials that should never be in source code or git history.
// Provider-specific patterns are precise; the generic ones add an entropy and placeholder check
// to keep false positives low. Used by the block-hardcoded-secrets guard and scan-secrets.js.

const PROVIDER_PATTERNS = [
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{50,}\b/g],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}\b/g],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g],
  ['Slack webhook', /https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9_]+\/B[A-Za-z0-9_]+\/[A-Za-z0-9_]+/g],
  ['Stripe live key', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{32,}\b/g],
  ['OpenAI API key', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}\b/g],
  ['Twilio API key', /\bSK[0-9a-fA-F]{32}\b/g],
  ['SendGrid API key', /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['Private key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/g],
];

// key = "value" style assignments of secret-looking names.
const ASSIGNMENT = /\b([A-Za-z0-9_.-]*(?:api[_-]?key|secret|token|passw(?:or)?d|pwd|private[_-]?key|client[_-]?secret|access[_-]?key)[A-Za-z0-9_]*)\b["']?\s*[:=]\s*["'`]([^"'`\s]{12,})["'`]/gi;
// scheme://user:password@host
const CONN_STRING = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql):\/\/[^:\s/@]+:([^@\s/]{4,})@[^\s"'`]+/gi;

const PLACEHOLDER = /^(?:x+|\*+|\.+|<.*>|\{.*\}|\$\{?.*|%.*%|(?:your|my|the|some|fake|dummy|test|sample|example|placeholder|changeme|change[_-]?me|todo|redacted|secret|password|token|xxx|none|null|undefined)[\w-]*)$/i;
const CODE_REF = /(?:process\.env|import\.meta\.env|os\.environ|getenv|ENV\[|System\.getenv|config\.|settings\.|\$\{|\{\{)/;

function entropy(s) {
  const counts = {};
  for (const c of s) counts[c] = (counts[c] || 0) + 1;
  let h = 0;
  for (const n of Object.values(counts)) { const p = n / s.length; h -= p * Math.log2(p); }
  return h;
}

function looksReal(value) {
  if (!value || PLACEHOLDER.test(value) || CODE_REF.test(value)) return false;
  if (/^[a-z]+(?:[-_][a-z]+)*$/.test(value)) return false;   // plain words like "my-secret-name"
  if (/^(?:https?:)?\/\//.test(value) && !/@/.test(value)) return false;
  // File paths ("skills/x/scan-secrets.js", "./config/secrets.yml") are references, not credentials.
  if (/^(?:\.{0,2}\/)?[\w.@-]+(?:\/[\w.@-]+)+\.[a-z]{1,5}$/i.test(value) || /^\.{1,2}\/[\w./-]+$/.test(value)) return false;
  return value.length >= 16 ? entropy(value) >= 3.3 : entropy(value) >= 3.0 && /\d/.test(value) && /[a-zA-Z]/.test(value);
}

function redact(s) {
  return s.length <= 8 ? '****' : `${s.slice(0, 4)}****${s.slice(-2)}`;
}

// Returns [{ type, match (redacted), index, line }] for the given text.
function findSecrets(text) {
  if (!text) return [];
  const found = [];
  const lineOf = (i) => text.slice(0, i).split('\n').length;
  for (const [type, re] of PROVIDER_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) found.push({ type, match: redact(m[0]), index: m.index, line: lineOf(m.index) });
  }
  ASSIGNMENT.lastIndex = 0;
  let m;
  while ((m = ASSIGNMENT.exec(text))) {
    if (looksReal(m[2]) && !found.some((f) => Math.abs(f.index - m.index) < m[0].length)) {
      found.push({ type: `Hardcoded ${m[1]}`, match: redact(m[2]), index: m.index, line: lineOf(m.index) });
    }
  }
  CONN_STRING.lastIndex = 0;
  while ((m = CONN_STRING.exec(text))) {
    if (looksReal(m[1]) || (m[1].length >= 6 && !PLACEHOLDER.test(m[1]) && !CODE_REF.test(m[1]))) {
      found.push({ type: 'Connection string with password', match: redact(m[0]), index: m.index, line: lineOf(m.index) });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

// ---------- redaction: replace the exact secret spans, not "long-looking words" ----------

const PRIVATE_KEY_BLOCK = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/g;
// Secrets in command lines, logs and config: API_KEY=..., --password=..., --token ..., password: "...", auth headers.
// Each value is either quoted (anything up to the matching quote, spaces included: passphrases) or a bare token.
const VALUE = String.raw`(?:"([^"\r\n]{4,})"|'([^'\r\n]{4,})'|(?!\$)([^\s"']{4,}))`;
const SECRET_NAME = String.raw`[A-Za-z0-9_.-]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PASS|PWD|PASSPHRASE|CREDENTIALS?)[A-Za-z0-9_]*`;
const ENV_ASSIGN = new RegExp(String.raw`\b${SECRET_NAME}["']?\s*[:=]\s*${VALUE}`, 'gi');
const CLI_FLAG = new RegExp(String.raw`(?:^|\s)--?(?:password|passwd|pass|passphrase|token|secret|api[-_]?key|access[-_]?key|client[-_]?secret|auth)(?:=|\s+)${VALUE}`, 'gi');
const AUTH_HEADER = /\b(?:authorization|x-api-key|api-key)\s*:\s*(?:bearer\s+|basic\s+|token\s+)?([^\s"']{8,})/gi;

function secretSpans(text) {
  const spans = [];
  const add = (start, end) => { if (end > start) spans.push([start, end]); };
  for (const [, re] of PROVIDER_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) add(m.index, m.index + m[0].length);
  }
  let m;
  PRIVATE_KEY_BLOCK.lastIndex = 0;
  while ((m = PRIVATE_KEY_BLOCK.exec(text))) add(m.index, m.index + m[0].length);
  ASSIGNMENT.lastIndex = 0;
  while ((m = ASSIGNMENT.exec(text))) {
    if (!looksReal(m[2])) continue;
    const at = m.index + m[0].lastIndexOf(m[2]);
    add(at, at + m[2].length);
  }
  // Connection strings: everything between "scheme://user:" and the LAST "@" before the host
  // (passwords may themselves contain "@", "#", "!" ...).
  const CONN = /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql):\/\/[^:\s/@]+:(\S+)@[^\s@"'`]+/gi;
  while ((m = CONN.exec(text))) {
    const credStart = m.index + m[0].indexOf(':', m[0].indexOf('://') + 3) + 1;
    const credEnd = m.index + m[0].lastIndexOf('@');
    if (!PLACEHOLDER.test(text.slice(credStart, credEnd)) && !CODE_REF.test(text.slice(credStart, credEnd))) add(credStart, credEnd);
  }
  for (const re of [ENV_ASSIGN, CLI_FLAG]) {
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      const v = m[1] ?? m[2] ?? m[3];
      if (!v || PLACEHOLDER.test(v.trim()) || CODE_REF.test(v)) continue;
      if (m[3] !== undefined && m[3].length < 6 && !/--?\w/.test(m[0].trim().slice(0, 2))) continue; // bare KEY=abc is too short to matter
      const at = m.index + m[0].lastIndexOf(v);
      add(at, at + v.length);
    }
  }
  AUTH_HEADER.lastIndex = 0;
  while ((m = AUTH_HEADER.exec(text))) {
    if (PLACEHOLDER.test(m[1])) continue;
    const at = m.index + m[0].lastIndexOf(m[1]);
    add(at, at + m[1].length);
  }
  // merge overlaps
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else merged.push([...s]);
  }
  return merged;
}

// Returns text with every detected secret replaced by [REDACTED].
function redactText(text) {
  if (!text) return text;
  const s = String(text);
  let out = '';
  let pos = 0;
  for (const [a, b] of secretSpans(s)) { out += s.slice(pos, a) + '[REDACTED]'; pos = b; }
  return out + s.slice(pos);
}

module.exports = { findSecrets, looksReal, redact, redactText, secretSpans, entropy, PROVIDER_PATTERNS };
