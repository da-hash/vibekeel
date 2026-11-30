// The notes app after vibekeel's findings were fixed. Still a demo (no real sign-in): the point is the fixes.
// Run: node server.js  ->  http://localhost:3000      Tests: npm test
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const notes = [
  { id: 1, owner: 'ana', title: 'Groceries', body: 'eggs, rice' },
  { id: 2, owner: 'ben', title: 'Bank PIN reminder', body: 'ask the bank to reset it' },
];
let nextId = 3;
const MAX_BODY = 10 * 1024;
const PUBLIC = path.join(__dirname, 'public');
const STATIC = { '/': 'index.html', '/privacy': 'privacy.html', '/robots.txt': 'robots.txt', '/sitemap.xml': 'sitemap.xml' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain', '.xml': 'application/xml' };

function send(res, status, data, type = 'application/json') {
  res.writeHead(status, {
    'content-type': type,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'",
  });
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > MAX_BODY) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(Object.assign(new Error('bad json'), { status: 400 })); } });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const user = req.headers['x-user'];
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && STATIC[url.pathname]) {
      const file = STATIC[url.pathname];
      return send(res, 200, fs.readFileSync(path.join(PUBLIC, file), 'utf8'), TYPES[path.extname(file)]);
    }
    if (url.pathname.startsWith('/api/') && !user) return send(res, 401, { error: 'sign in first' });
    if (req.method === 'GET' && url.pathname === '/api/notes') {
      return send(res, 200, notes.filter((n) => n.owner === user));
    }
    const m = url.pathname.match(/^\/api\/notes\/(\d+)$/);
    if (req.method === 'GET' && m) {
      // FIX 1: the owner is part of the lookup; someone else's note looks exactly like a missing one.
      const note = notes.find((n) => n.id === Number(m[1]) && n.owner === user);
      return note ? send(res, 200, note) : send(res, 404, { error: 'not found' });
    }
    if (req.method === 'POST' && url.pathname === '/api/notes') {
      const { title, body } = await readBody(req);
      // FIX 2: validate on the server (the client also renders with textContent, never innerHTML).
      if (typeof title !== 'string' || !title.trim() || title.length > 200) return send(res, 400, { error: 'title must be 1-200 characters' });
      const note = { id: nextId++, owner: user, title: title.trim(), body: String(body || '').slice(0, 5000) };
      notes.push(note);
      return send(res, 201, note);
    }
    send(res, 404, { error: 'not found' });
  } catch (err) {
    // FIX 3: log the details on the server; the browser gets a plain message.
    if (!err.status) console.error(err);
    send(res, err.status || 500, { error: err.status ? err.message : 'something went wrong' });
  }
});

if (require.main === module) server.listen(3000, () => console.log('http://localhost:3000'));
module.exports = { server, notes };
