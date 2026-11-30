'use strict';
// The live crawl must stay on the site it was given: origin comparison (not string prefix), validated
// redirects, a request budget and a response size cap.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { scanUrl } = require('../skills/seo/scripts/scan-seo');

function serve(handler) {
  return new Promise((resolve) => {
    const hits = [];
    const server = http.createServer((req, res) => { hits.push(req.url); handler(req, res, server.address().port); });
    server.listen(0, '127.0.0.1', () => resolve({ server, hits, base: `http://127.0.0.1:${server.address().port}` }));
  });
}
const html = (title, body = '') => `<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="d"></head><body><h1>${title}</h1>${body}</body></html>`;

test('a sitemap URL that only starts with the origin string is not crawled', async () => {
  const { server, hits, base } = await serve((req, res, port) => {
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      return res.end(`<urlset><url><loc>http://127.0.0.1:${port}.evil.test/steal</loc></url><url><loc>http://127.0.0.1:${port}/ok</loc></url></urlset>`);
    }
    if (req.url === '/' || req.url === '/ok') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html(req.url)); }
    res.writeHead(404); res.end();
  });
  try {
    const r = await scanUrl(base, { pages: 10, delay: 0 });
    const crawled = r.pages.map((p) => p.url);
    assert.ok(crawled.every((u) => new URL(u).hostname === '127.0.0.1'), crawled.join(', '));
    assert.ok(crawled.some((u) => u.endsWith('/ok')));
    assert.ok(r.site.issues.some((i) => i.check === 'off-site' && /evil\.test/.test(i.detail)));
  } finally { server.close(); }
});

test('redirects to another site are not followed', async () => {
  const { server, base } = await serve((req, res) => {
    if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html('home', '<a href="/go">go</a>')); }
    if (req.url === '/go') { res.writeHead(302, { location: 'http://example.invalid/landing' }); return res.end(); }
    res.writeHead(404); res.end();
  });
  try {
    const r = await scanUrl(base, { pages: 10, delay: 0 });
    assert.ok(r.site.issues.some((i) => i.check === 'off-site' && /example\.invalid/.test(i.detail)));
    assert.ok(!r.site.issues.some((i) => i.check === 'broken' && /\/go/.test(i.detail)), 'an off-site redirect is reported, not counted as broken');
  } finally { server.close(); }
});

test('same-site redirects are followed', async () => {
  const { server, base } = await serve((req, res) => {
    if (req.url === '/') { res.writeHead(301, { location: '/home' }); return res.end(); }
    if (req.url === '/home') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html('home')); }
    res.writeHead(404); res.end();
  });
  try {
    const r = await scanUrl(base, { pages: 5, delay: 0 });
    assert.ok(r.pages.some((p) => p.url.endsWith('/home')));
  } finally { server.close(); }
});

test('the crawl stops at the request budget', async () => {
  const { server, hits, base } = await serve((req, res) => {
    const n = Number((req.url.match(/\/p(\d+)/) || [0, 0])[1]);
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html(`p${n}`, `<a href="/p${n + 1}">next</a><a href="/q${n + 1}">other</a>`));
  });
  try {
    await scanUrl(base, { pages: 1000, delay: 0, maxRequests: 12 });
    assert.ok(hits.length <= 12, `made ${hits.length} requests`);
  } finally { server.close(); }
});

test('huge responses are size-capped', async () => {
  const { server, base } = await serve((req, res) => {
    if (req.url !== '/') { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.write(html('big'));
    const chunk = 'x'.repeat(64 * 1024);
    let sent = 0;
    const pump = () => { while (sent < 6 * 1024 * 1024) { sent += chunk.length; if (!res.write(chunk)) return res.once('drain', pump); } res.end(); };
    pump();
  });
  try {
    const r = await scanUrl(base, { pages: 1, delay: 0 });
    assert.equal(r.pages.length, 1, 'the page is still analysed from the first 2 MB');
  } finally { server.close(); }
});
