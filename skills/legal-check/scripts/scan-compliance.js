#!/usr/bin/env node
'use strict';
// Finds code signals for common legal/compliance risks in a web app: third-party fonts, session replay,
// trackers and consent, marketing email, subscriptions and renewal terms, user uploads and DMCA,
// signup and age checks, policy pages, account deletion. It reports evidence (file:line), not verdicts:
// the legal-check skill decides what the signals mean.
//
//   node scan-compliance.js [project-dir] [--json]

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'vendor', '.venv', 'venv', '__pycache__', 'coverage', 'target', '.turbo', '.vercel']);
const TEXT_EXT = /\.(html?|jsx?|tsx?|mjs|cjs|vue|svelte|astro|css|scss|sass|less|php|py|rb|erb|haml|go|java|kt|cs|cshtml|razor|ex|exs|heex|json|ya?ml|toml|md|mdx|liquid|njk|hbs|ejs|pug|twig|txt)$/i;
// Tests describe behaviour, they aren't the app's behaviour.
const TEST_FILES = /(^|\/)(tests?|__tests__|spec|e2e|cypress|fixtures?)\/|\.(test|spec)\.[a-z]+$/i;
const SKIP_FILES = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|Gemfile\.lock|poetry\.lock|CHANGELOG\.md)$|\.min\.(js|css)$|\.map$/i;
const MAX_BYTES = 512 * 1024;
const MAX_HITS = process.argv.includes("--all") ? Infinity : 15; // --all: every hit (for vibekeel check baselines)

// [category, label, regex]. Categories group what the skill checks together.
const SIGNALS = [
  ['fonts', 'Google Fonts loaded from Google servers', /fonts\.googleapis\.com|fonts\.gstatic\.com/i],
  ['fonts', 'Adobe Fonts loaded from Adobe servers', /use\.typekit\.net|p\.typekit\.net/i],
  ['fonts', 'Self-hosted fonts (good)', /next\/font\/(google|local)|@fontsource\/|@font-face\s*\{/i],

  ['replay', 'Session replay / recording tool', /static\.hotjar\.com|hotjar|fullstory|\bFS\.identify|edge\.fullstory|logrocket|LogRocket\.init|clarity\.ms|@microsoft\/clarity|smartlook|mouseflow|inspectlet|luckyorange|replayIntegration|Sentry\.Replay|replaysSessionSampleRate|sessionReplaySampleRate|session_recording|startSessionRecording|rrweb/i],
  ['replay', 'Input masking configured', /maskAllInputs|maskAllText|maskInputOptions|data-hj-suppress|data-private|fs-exclude|fs-mask|ph-no-capture|data-sentry-mask|blockAllMedia|maskTextSelector/i],

  ['trackers', 'Analytics / ad tracker', /googletagmanager\.com|google-analytics\.com|\bgtag\(|\bfbq\(|connect\.facebook\.net|analytics\.tiktok\.com|ttq\.load|snap\.licdn\.com|static\.ads-twitter\.com|posthog|mixpanel|amplitude|segment\.(com|io)|analytics\.js|heapanalytics|heap\.load|widget\.intercom\.io|hs-scripts\.com|plausible\.io|umami\.is|cdn\.usefathom\.com/i],
  ['trackers', 'Cookie consent / consent mode', /cookieconsent|cookie-consent|onetrust|cookiebot|klaro|osano|usercentrics|iubenda|termly|didomi|gtag\(\s*['"]consent['"]|consent_mode|ad_storage|analytics_storage/i],

  ['email', 'Email sending library / provider', /nodemailer|from ['"]resend['"]|require\(['"]resend['"]\)|new Resend\(|@sendgrid\/mail|postmark|mailgun|@aws-sdk\/client-ses|sesv2|sendinblue|brevo|mailchimp|@react-email|loops\.so|sendEmail\(|send_mail\(|ActionMailer|Mail::|smtplib/i],
  ['email', 'Unsubscribe link or header', /unsubscribe|List-Unsubscribe|opt[- ]?out/i],

  ['subscriptions', 'Recurring billing', /mode:\s*['"]subscription['"]|subscriptions\.create|recurring:\s*\{|interval:\s*['"](month|year)['"]|billing_cycle|paddle|lemonsqueezy|chargebee|recurly|SubscriptionPlan|per month|\/mo(nth)?\b/i],
  ['subscriptions', 'Renewal / cancellation disclosure text', /auto(matically)?[- ]?renew|renews (automatically|every|each|monthly|annually|yearly)|cancel (any ?time|before)|recurring (charge|billing|payment)|until (you )?cancel/i],
  ['subscriptions', 'Self-serve cancellation', /billingPortal\.sessions\.create|customer[-_ ]?portal|cancel[-_ ]?subscription|subscriptions\.(cancel|del|update)\(|cancel_at_period_end/i],

  ['uploads', 'User file uploads', /multer|formidable|busboy|express-fileupload|uploadthing|type=["']file["']|FileInterceptor|UploadFile|request\.files|ActiveStorage|has_one_attached|getSignedUrl|createPresignedPost|presigned/i],
  ['uploads', 'DMCA / copyright notice', /\bdmca\b|copyright agent|designated agent|notice[- ]and[- ]takedown|copyright infringement/i],

  ['signup', 'Signup / registration', /sign[ -]?up\b|signUp|\/register\b|register(User|Account)\b|create (an |your )?account|createUser\b|createUserWithEmailAndPassword|@clerk\/|supabase\.auth\.signUp/i],
  ['signup', 'Age or date-of-birth check', /date[ _-]?of[ _-]?birth|\bdob\b|birth[ _-]?date|age[ _-]?gate|age[ _-]?verification|at least 1[368]|over 1[368]|1[368] (years|or older)|minimum age/i],

  ['policies', 'Privacy policy', /privacy[-_ ]?policy|\/privacy\b/i],
  ['policies', 'Terms of service', /terms[-_ ]?(of[-_ ]?(service|use)|and[-_ ]?conditions)|\/terms\b|\/tos\b/i],
  ['policies', '"Do Not Sell or Share" link', /do not sell|do-not-sell|your privacy choices|opt[- ]out of (sale|sharing)/i],

  ['data-rights', 'Account deletion', /delete (my |your )?account|deleteAccount|delete_account|account[-_ ]deletion|deleteUser|close (my |your )?account/i],
  ['data-rights', 'Data export', /export (my |your )?data|download (my |your )?data|data[-_ ]export|exportUserData/i],

  ['accessibility', 'Images without alt text', /<img(?![^>]*\balt=)[^>]*>/i],
  ['accessibility', 'Accessibility testing', /axe-core|@axe-core|jest-axe|pa11y|lighthouse|eslint-plugin-jsx-a11y|vuejs-accessibility/i],
];

function git(dir, args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name), base, out); }
    else if (e.isFile()) out.push(path.relative(base, path.join(dir, e.name)).replace(/\\/g, '/'));
  }
  return out;
}

function listFiles(dir) {
  const tracked = git(dir, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const files = tracked !== null ? tracked.split('\0').filter(Boolean) : walk(dir);
  return files.filter((f) => TEXT_EXT.test(f) && !SKIP_FILES.test(f) && !TEST_FILES.test(f) && !f.split('/').some((p) => SKIP_DIRS.has(p)));
}

function scan(dir) {
  const results = {};
  for (const [cat, label] of SIGNALS) {
    results[cat] = results[cat] || {};
    results[cat][label] = [];
  }
  const files = listFiles(dir);
  for (const rel of files) {
    let text;
    try {
      const full = path.join(dir, rel);
      if (fs.statSync(full).size > MAX_BYTES) continue;
      text = fs.readFileSync(full, 'utf8');
    } catch { continue; }
    if (text.includes('\0')) continue;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length > 1500) continue;
      for (const [cat, label, re] of SIGNALS) {
        const hits = results[cat][label];
        if (hits.length >= MAX_HITS) continue;
        const m = line.match(re);
        if (m) hits.push({ file: rel, line: i + 1, match: m[0].slice(0, 80) });
      }
    }
  }
  return { dir, filesScanned: files.length, signals: results };
}

function printText(r) {
  console.log(`Scanned ${r.filesScanned} files in ${r.dir}\n`);
  for (const [cat, labels] of Object.entries(r.signals)) {
    console.log(`## ${cat}`);
    for (const [label, hits] of Object.entries(labels)) {
      if (!hits.length) { console.log(`- ${label}: none found`); continue; }
      console.log(`- ${label}: ${hits.length}${hits.length >= MAX_HITS ? '+' : ''}`);
      for (const h of hits.slice(0, 5)) console.log(`    ${h.file}:${h.line}  ${h.match}`);
    }
    console.log('');
  }
  console.log('Signals are evidence to check, not verdicts. "None found" can mean the feature lives outside this repo (CMS, email platform, hosted checkout).');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dir = path.resolve(args.find((a) => !a.startsWith('--')) || process.cwd());
  const r = scan(dir);
  if (args.includes('--json')) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  else printText(r);
}

module.exports = { scan, SIGNALS };
