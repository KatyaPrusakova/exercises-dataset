#!/usr/bin/env node
// Local dev server — serves static files + runs API handlers in-process.
// Usage: node scripts/serve.js  (or npm run dev)
require('dotenv').config();
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const PORT = process.env.PORT || 3000;
const ROOT = process.cwd();

// ── Build derived data files first ────────────────────────────────
console.log('Building data files…');
execSync('node scripts/build-api-data.mjs', { stdio: 'inherit' });

// ── Load API handlers ─────────────────────────────────────────────
const HANDLERS = {
  '/api/exercises':          require('../api/exercises'),
  '/api/facets':             require('../api/facets'),
  '/api/workouts':           require('../api/workouts'),
  '/api/training-programs':  require('../api/training-programs'),
  '/api/admin':              require('../api/admin'),
};
// Dynamic-route handlers
const DYNAMIC = [
  { pattern: /^\/api\/exercises\/(.+)$/, file: '../api/exercises/[id]', param: 'id' },
  { pattern: /^\/api\/workouts\/(.+)$/,  file: '../api/workouts/[id]',  param: 'id' },
  { pattern: /^\/api\/training-programs\/(.+)$/, file: '../api/training-programs/[id]', param: 'id' },
];
DYNAMIC.forEach(d => { d.handler = require(d.file); });

// ── MIME map ──────────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'text/javascript',
  '.css':  'text/css',
  '.json': 'application/json',
  '.gif':  'image/gif',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png':  'image/png',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.woff2':'font/woff2',
};

// ── Express-like res wrapper ──────────────────────────────────────
function makeRes(nodeRes) {
  let code = 200;
  const extra = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization,Content-Type' };
  return {
    _nodeRes: nodeRes,
    status(c) { code = c; return this; },
    setHeader(k, v) { extra[k] = v; return this; },
    json(data) {
      const body = JSON.stringify(data);
      nodeRes.writeHead(code, { ...extra, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
      nodeRes.end(body);
    },
    end(body) {
      nodeRes.writeHead(code, extra);
      nodeRes.end(body || '');
    },
  };
}

// ── Server ────────────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;

  // CORS pre-flight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Authorization,Content-Type' });
    return res.end();
  }

  // ── API routes ──────────────────────────────────────────────────
  if (p.startsWith('/api/')) {
    let handler = HANDLERS[p];
    req.query = Object.fromEntries(url.searchParams);
    req.headers.host = `localhost:${PORT}`;

    if (!handler) {
      for (const d of DYNAMIC) {
        const m = p.match(d.pattern);
        if (m) { handler = d.handler; req.query[d.param] = m[1]; break; }
      }
    }

    if (!handler) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'not_found' }));
    }

    const wrapped = makeRes(res);
    try {
      const r = handler(req, wrapped);
      if (r && typeof r.catch === 'function') r.catch(e => { res.writeHead(500); res.end(e.message); });
    } catch (e) {
      res.writeHead(500); res.end(e.message);
    }
    return;
  }

  // ── Static files ────────────────────────────────────────────────
  let filePath = p === '/' ? 'admin.html' : p.replace(/^\//, '');
  filePath = path.join(ROOT, filePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found: ' + p);
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`\n  Ready!  http://localhost:${PORT}\n`);
  console.log(`  Admin:  http://localhost:${PORT}/admin.html`);
  console.log(`  Browse: http://localhost:${PORT}/index.html\n`);
});
