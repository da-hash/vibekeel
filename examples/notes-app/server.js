// A tiny notes app with deliberate, typical vibe-coding mistakes. DO NOT DEPLOY.
// The walkthrough (../WALKTHROUGH.md) shows how vibekeel finds and fixes each one.
// Run: node server.js  ->  http://localhost:3000  (sign in as "ana" or "ben"; there are no passwords: demo only)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const notes = [
  { id: 1, owner: 'ana', title: 'Groceries', body: 'eggs, rice' },
  { id: 2, owner: 'ben', title: 'Bank PIN reminder', body: 'ask the bank to reset it' },
];
let nextId = 3;

function send(res, status, data, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(data) : data);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => resolve(raw ? JSON.parse(raw) : {}));
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const user = req.headers['x-user']; // "session": demo only
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/') {
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8'), 'text/html');
    }
    if (req.method === 'GET' && url.pathname === '/api/notes') {
      return send(res, 200, notes.filter((n) => n.owner === user));
    }
    const m = url.pathname.match(/^\/api\/notes\/(\d+)$/);
    if (req.method === 'GET' && m) {
      // MISTAKE 1: no ownership check. Any signed-in user can read any note by changing the id.
      const note = notes.find((n) => n.id === Number(m[1]));
      return note ? send(res, 200, note) : send(res, 404, { error: 'not found' });
    }
    if (req.method === 'POST' && url.pathname === '/api/notes') {
      if (!user) return send(res, 401, { error: 'sign in first' });
      const { title, body } = await readBody(req);
      // MISTAKE 2: stored as-is and later rendered with innerHTML (stored XSS).
      const note = { id: nextId++, owner: user, title, body };
      notes.push(note);
      return send(res, 201, note);
    }
    send(res, 404, { error: 'not found' });
  } catch (err) {
    // MISTAKE 3: internal details sent to the browser.
    send(res, 500, { error: err.stack });
  }
});

if (require.main === module) server.listen(3000, () => console.log('http://localhost:3000'));
module.exports = { server, notes };
