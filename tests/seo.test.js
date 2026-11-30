'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { analyzePage, parseRobots, botAccess, scanProject, scanUrl } = require('../skills/seo/scripts/scan-seo');

const checks = (page) => page.issues.map((i) => `${i.severity}:${i.check}`);

const GOOD = `<!DOCTYPE html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invoice templates for freelancers | Billfast</title>
<meta name="description" content="Free invoice templates for freelancers: fill in, download as PDF and get paid faster. No sign-up needed.">
<link rel="canonical" href="https://billfast.example/invoice-templates">
<meta property="og:title" content="Invoice templates"><meta property="og:description" content="Free templates"><meta property="og:image" content="https://billfast.example/og.png">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Invoice templates"}</script>
</head><body><h1>Invoice templates for freelancers</h1>
<h2>What should an invoice include?</h2><p>${'An invoice needs your details, the client, line items, totals and payment terms. '.repeat(30)}</p>
<img src="/a.png" alt="Sample invoice" width="600" height="400"><a href="/pricing">Pricing</a></body></html>`;

const SPA = `<!DOCTYPE html><html><head><title>App</title><script type="module" src="/assets/index.js"></script></head><body><div id="root"></div></body></html>`;

test('a good page has no high or medium issues and AEO signals are counted', () => {
  const p = analyzePage(GOOD, 'https://billfast.example/invoice-templates');
  assert.deepEqual(checks(p).filter((c) => /^(critical|high|medium):/.test(c)), []);
  assert.equal(p.questionHeadings, 1);
  assert.deepEqual(p.schemaTypes, ['Article']);
  assert.ok(p.words > 200);
});

test('a client-rendered SPA shell is flagged as invisible to crawlers', () => {
  const c = checks(analyzePage(SPA, 'https://x.example/'));
  assert.ok(c.includes('high:rendering'), c.join(', '));
  assert.ok(c.includes('medium:description'));
  assert.ok(c.includes('medium:canonical'));
  assert.ok(c.includes('medium:lang'));
  assert.ok(c.includes('medium:h1'));
});

test('noindex, broken JSON-LD, missing alt and FAQ markup are reported', () => {
  const html = GOOD.replace('<meta name="twitter:card"', '<meta name="robots" content="noindex"><meta name="twitter:card"')
    .replace('"headline":"Invoice templates"}', '"headline":}')
    .replace('alt="Sample invoice" ', '')
    + '<script type="application/ld+json">{"@type":"FAQPage"}</script>';
  const c = checks(analyzePage(html, 'https://x.example/'));
  assert.ok(c.includes('high:robots-meta'));
  assert.ok(c.includes('high:structured-data'));
  assert.ok(c.includes('medium:img-alt'));
  assert.ok(c.includes('info:structured-data'));
});

test('robots.txt: AI crawler access is read per bot, with * fallback', () => {
  const robots = parseRobots(`User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\n\nSitemap: https://x.example/sitemap.xml`);
  assert.equal(botAccess(robots, 'GPTBot').access, 'blocked');
  assert.equal(botAccess(robots, 'CCBot').access, 'blocked');
  assert.equal(botAccess(robots, 'OAI-SearchBot').access, 'partly blocked');
  assert.equal(botAccess(robots, 'Googlebot').via, '*');
  assert.deepEqual(robots.sitemaps, ['https://x.example/sitemap.xml']);
  const all = parseRobots('User-agent: *\nDisallow: /');
  assert.equal(botAccess(all, 'Googlebot').access, 'blocked');
});

test('project mode: finds built HTML, robots, sitemap and flags a Vite SPA', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-seo-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { react: '18', vite: '5' } }));
  fs.mkdirSync(path.join(dir, 'public'));
  fs.writeFileSync(path.join(dir, 'public', 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  fs.writeFileSync(path.join(dir, 'index.html'), SPA);
  const r = scanProject(dir);
  const site = r.site.issues.map((i) => `${i.severity}:${i.check}`);
  assert.equal(r.framework, 'vite-spa');
  assert.ok(site.includes('critical:robots.txt'), site.join(', '));
  assert.ok(site.includes('medium:sitemap'));
  assert.ok(site.includes('high:rendering'));
  assert.equal(r.pages.length, 1);
  assert.ok(r.score < 60);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('url mode: crawls only the same site, respects robots.txt, reports broken links and duplicates', async () => {
  const pages = {
    '/robots.txt': ['text/plain', 'User-agent: *\nDisallow: /private\nSitemap: http://HOST/sitemap.xml'],
    '/sitemap.xml': ['application/xml', '<urlset><url><loc>http://HOST/</loc></url><url><loc>http://HOST/about</loc></url></urlset>'],
    '/': ['text/html', GOOD.replace('</body>', '<a href="/about">About</a><a href="/missing">Old</a><a href="/private/x">P</a><a href="https://other.example/">Ext</a></body>')],
    '/about': ['text/html', GOOD],
  };
  const server = http.createServer((req, res) => {
    const host = req.headers.host;
    const p = pages[req.url];
    if (req.url.startsWith('/private')) { res.writeHead(500); return res.end('should not be crawled'); }
    if (!p) { res.writeHead(404, { 'content-type': 'text/html' }); return res.end('nope'); }
    res.writeHead(200, { 'content-type': p[0] });
    res.end(p[1].replace(/HOST/g, host));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  try {
    const r = await scanUrl(base, { pages: 10, delay: 0 });
    const urls = r.pages.map((p) => new URL(p.url).pathname).sort();
    assert.deepEqual(urls, ['/', '/about']);
    const site = r.site.issues.map((i) => `${i.check}:${i.detail}`);
    assert.ok(site.some((s) => s.startsWith('broken:') && s.includes('/missing')), site.join('\n'));
    assert.ok(!site.some((s) => s.includes('/private')), 'robots.txt Disallow respected');
    assert.ok(site.some((s) => s.startsWith('duplicate-title')));
    assert.ok(r.site.bots.length > 10);
  } finally {
    server.close();
  }
});

test('SSR frameworks built on Vite are not mistaken for client-side SPAs; no pages means no score', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-seo-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { react: '19', vite: '7', '@tanstack/react-start': '1' } }));
  const r = scanProject(dir);
  assert.equal(r.framework, 'tanstack-start');
  assert.ok(!r.site.issues.some((i) => i.check === 'rendering' && i.severity === 'high'));
  assert.equal(r.score, null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('source checks: hash routing, noindex left in code, onClick navigation', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibekeel-seo-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { next: '15' } }));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'router.jsx'), 'const r = createHashRouter(routes);');
  fs.writeFileSync(path.join(dir, 'src', 'meta.ts'), 'export const metadata = { robots: { index: false, follow: false } };');
  fs.writeFileSync(path.join(dir, 'src', 'Nav.jsx'), Array(5).fill('<div onClick={() => router.push("/x")}>x</div>').join('\n'));
  const r = scanProject(dir);
  const c = r.site.issues.map((i) => `${i.severity}:${i.check}`);
  assert.ok(c.includes('high:routing'), c.join(', '));
  assert.ok(c.includes('medium:robots-meta'));
  assert.ok(c.includes('low:links'));
  fs.rmSync(dir, { recursive: true, force: true });
});
