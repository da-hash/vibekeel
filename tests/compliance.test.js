'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { scan } = require('../skills/legal-check/scripts/scan-compliance');

function makeApp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-legal-'));
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return dir;
}
const count = (r, cat, label) => r.signals[cat][label].length;

// The app from the video: every trap present.
const RISKY = {
  'index.html': '<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">\n<script src="https://static.hotjar.com/c/hotjar-1.js"></script>\n<img src="/hero.png">',
  'src/Signup.jsx': 'export function Signup() { return <form><h1>Create account</h1><input name="email"/><input type="password"/></form> }',
  'server/email.js': "const nodemailer = require('nodemailer');\nsendMail({ subject: 'We launched!', html: '<p>Hi</p>' });",
  'server/billing.js': "stripe.checkout.sessions.create({ mode: 'subscription', line_items: [{ price: 'price_pro' }] });",
  'server/upload.js': "const multer = require('multer');\napp.post('/avatar', multer().single('file'));",
  'node_modules/lib/index.js': 'fonts.googleapis.com unsubscribe dmca', // must be ignored
};

// The same app after fixing.
const FIXED = {
  'src/fonts.css': "@import '@fontsource/inter';",
  'src/analytics.js': "if (consent.analytics) posthog.init(KEY, { session_recording: { maskAllInputs: true } });\ncookieconsent.run();",
  'src/Signup.jsx': '<form><h1>Create account</h1><label>Date of birth<input name="dob"/></label></form>\n<a href="/privacy">Privacy policy</a> <a href="/terms">Terms of service</a>',
  'server/email.js': "const nodemailer = require('nodemailer');\nheaders: { 'List-Unsubscribe': '<mailto:u@x>' } // footer: unsubscribe + postal address",
  'src/Checkout.jsx': "<p>$19/month, renews automatically until you cancel. Cancel anytime in Billing.</p>\nstripe.billingPortal.sessions.create({ customer })",
  'server/billing.js': "stripe.checkout.sessions.create({ mode: 'subscription' })",
  'server/upload.js': "const multer = require('multer');",
  'src/Dmca.jsx': '<h1>DMCA policy</h1><p>Our designated agent: ...</p>',
  'src/Settings.jsx': '<button onClick={deleteAccount}>Delete my account</button>',
  'index.html': '<img src="/hero.png" alt="Product screenshot">',
};

test('scanner finds every trap from the video in the risky app', () => {
  const dir = makeApp(RISKY);
  const r = scan(dir);
  assert.ok(count(r, 'fonts', 'Google Fonts loaded from Google servers') >= 1);
  assert.ok(count(r, 'replay', 'Session replay / recording tool') >= 1);
  assert.equal(count(r, 'replay', 'Input masking configured'), 0);
  assert.equal(count(r, 'trackers', 'Cookie consent / consent mode'), 0);
  assert.ok(count(r, 'email', 'Email sending library / provider') >= 1);
  assert.equal(count(r, 'email', 'Unsubscribe link or header'), 0);
  assert.ok(count(r, 'subscriptions', 'Recurring billing') >= 1);
  assert.equal(count(r, 'subscriptions', 'Renewal / cancellation disclosure text'), 0);
  assert.equal(count(r, 'subscriptions', 'Self-serve cancellation'), 0);
  assert.ok(count(r, 'uploads', 'User file uploads') >= 1);
  assert.equal(count(r, 'uploads', 'DMCA / copyright notice'), 0);
  assert.ok(count(r, 'signup', 'Signup / registration') >= 1);
  assert.equal(count(r, 'signup', 'Age or date-of-birth check'), 0);
  assert.equal(count(r, 'policies', 'Privacy policy'), 0);
  assert.ok(count(r, 'accessibility', 'Images without alt text') >= 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scanner sees the fixes in the fixed app', () => {
  const dir = makeApp(FIXED);
  const r = scan(dir);
  assert.equal(count(r, 'fonts', 'Google Fonts loaded from Google servers'), 0);
  assert.ok(count(r, 'fonts', 'Self-hosted fonts (good)') >= 1);
  assert.ok(count(r, 'replay', 'Input masking configured') >= 1);
  assert.ok(count(r, 'trackers', 'Cookie consent / consent mode') >= 1);
  assert.ok(count(r, 'email', 'Unsubscribe link or header') >= 1);
  assert.ok(count(r, 'subscriptions', 'Renewal / cancellation disclosure text') >= 1);
  assert.ok(count(r, 'subscriptions', 'Self-serve cancellation') >= 1);
  assert.ok(count(r, 'uploads', 'DMCA / copyright notice') >= 1);
  assert.ok(count(r, 'signup', 'Age or date-of-birth check') >= 1);
  assert.ok(count(r, 'policies', 'Privacy policy') >= 1);
  assert.ok(count(r, 'data-rights', 'Account deletion') >= 1);
  assert.equal(count(r, 'accessibility', 'Images without alt text'), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scanner skips node_modules and reports file:line evidence', () => {
  const dir = makeApp(RISKY);
  const r = scan(dir);
  const all = Object.values(r.signals).flatMap((l) => Object.values(l).flat());
  assert.ok(all.every((h) => !h.file.includes('node_modules')));
  const font = r.signals.fonts['Google Fonts loaded from Google servers'][0];
  assert.equal(font.file, 'index.html');
  assert.equal(font.line, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scanner CLI prints text and JSON', () => {
  const dir = makeApp(RISKY);
  const script = path.join(__dirname, '..', 'skills', 'legal-check', 'scripts', 'scan-compliance.js');
  const text = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
  assert.equal(text.status, 0);
  assert.match(text.stdout, /## fonts/);
  const json = spawnSync(process.execPath, [script, dir, '--json'], { encoding: 'utf8' });
  assert.equal(JSON.parse(json.stdout).filesScanned, 5);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('scanner avoids common false positives', () => {
  const dir = makeApp({
    'docs/guide.md': 'A plausible risk is noted here. The team birthday calendar shows birthdays.',
    'server/plugins.js': 'app.register(require("./routes")); hooks.register("onRequest", fn);',
    'src/app.test.js': "test('signup works', () => createUser()); // fonts.googleapis.com",
  });
  const r = scan(dir);
  assert.equal(count(r, 'trackers', 'Analytics / ad tracker'), 0);
  assert.equal(count(r, 'signup', 'Signup / registration'), 0);
  assert.equal(count(r, 'signup', 'Age or date-of-birth check'), 0);
  assert.equal(count(r, 'fonts', 'Google Fonts loaded from Google servers'), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
