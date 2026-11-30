'use strict';
// Regression tests for each finding in the walkthrough. Named checks.js (not *.test.js) so the vibekeel
// repo's own test run doesn't pick it up; run with `npm test` in this folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const { server } = require('./server');

let base;
test.before(() => new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => server.close());
const api = (p, user, opts = {}) => fetch(base + p, { ...opts, headers: { 'content-type': 'application/json', ...(user ? { 'x-user': user } : {}), ...(opts.headers || {}) } });

test('finding 1 (IDOR): a user cannot read another user\'s note by id', async () => {
  assert.equal((await api('/api/notes/2', 'ben')).status, 200, 'owner can read it');
  assert.equal((await api('/api/notes/2', 'ana')).status, 404, 'someone else gets "not found"');
  assert.equal((await api('/api/notes/2')).status, 401, 'signed out gets 401');
});

test('finding 2 (XSS): titles are validated on the server', async () => {
  assert.equal((await api('/api/notes', 'ana', { method: 'POST', body: JSON.stringify({ title: 'x'.repeat(201) }) })).status, 400);
  assert.equal((await api('/api/notes', 'ana', { method: 'POST', body: JSON.stringify({ title: '' }) })).status, 400);
  const ok = await api('/api/notes', 'ana', { method: 'POST', body: JSON.stringify({ title: '<img src=x onerror=alert(1)>' }) });
  assert.equal(ok.status, 201, 'stored as text; the page renders it with textContent');
});

test('finding 3: errors never send internals to the browser', async () => {
  const r = await api('/api/notes', 'ana', { method: 'POST', body: '{not json' });
  assert.equal(r.status, 400);
  assert.doesNotMatch(await r.text(), /at .*\.js:\d+/);
});

test('finding 4 (SEO/legal): robots.txt, sitemap and privacy page are served', async () => {
  for (const p of ['/robots.txt', '/sitemap.xml', '/privacy']) assert.equal((await fetch(base + p)).status, 200, p);
});
