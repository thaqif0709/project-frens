'use strict';
// Single-process server: static files over HTTP + game traffic over WebSocket (same port).

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { handleConnection, rooms } = require('./rooms');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.join(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const THREE_FILES = new Set(['three.module.js', 'three.core.js']);

function serveFile(res, baseDir, relPath, cacheable) {
  const file = path.normalize(path.join(baseDir, relPath));
  if (!file.startsWith(baseDir + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cacheable ? 'public, max-age=86400' : 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { pathname = '/'; }
  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, rooms: rooms.size }));
  } else if (pathname.startsWith('/vendor/three/')) {
    // three.js straight from node_modules: no CDN and no build step
    const file = pathname.slice('/vendor/three/'.length);
    if (!THREE_FILES.has(file)) { res.writeHead(404).end('Not found'); return; }
    serveFile(res, path.join(ROOT, 'node_modules', 'three', 'build'), file, true);
  } else if (pathname.startsWith('/shared/')) {
    serveFile(res, path.join(ROOT, 'shared'), pathname.slice('/shared/'.length));
  } else {
    serveFile(res, path.join(ROOT, 'public'), pathname === '/' ? 'index.html' : pathname.slice(1));
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', handleConnection);

server.listen(PORT, () => {
  console.log(`Ship Happens is afloat on http://localhost:${PORT}`);
});
