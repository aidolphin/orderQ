import fs from 'node:fs';
import path from 'node:path';
import { securityHeaders } from './lib/http.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const PUBLIC_EXT = new Set(['.html', '.css', '.js', '.json', '.webmanifest', '.svg', '.png', '.jpg', '.jpeg', '.ico', '.txt']);

export function serveStatic(rootDir, req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  const safePath = path.normalize(pathname).replace(/^([.][.][/\\])+/, '');
  if (safePath.includes('..')) { res.writeHead(400); res.end('Bad request'); return; }

  const blocked = new Set(['/server.js', '/package.json', '/package-lock.json', '/.env', '/.gitignore', '/README.md']);
  const blockedPrefixes = ['/data/', '/.git/', '/node_modules/', '/server/'];
  if (blocked.has(safePath) || blockedPrefixes.some((p) => safePath.startsWith(p))) {
    res.writeHead(404, { ...securityHeaders(req) }); res.end('Not found'); return;
  }

  const filePath = path.join(rootDir, safePath);
  if (!filePath.startsWith(rootDir)) { res.writeHead(403); res.end('Forbidden'); return; }

  let finalPath = filePath;
  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) finalPath = path.join(filePath, 'index.html');
  } catch {}

  const ext = path.extname(finalPath).toLowerCase();
  if (!PUBLIC_EXT.has(ext)) { res.writeHead(404, { ...securityHeaders(req) }); res.end('Not found'); return; }

  fs.readFile(finalPath, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...securityHeaders(req) }); res.end('Not found'); return; }
    const headers = {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      ...securityHeaders(req),
    };
    if (ext === '.html') headers['content-security-policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'self'; frame-ancestors 'none'";
    res.writeHead(200, headers);
    res.end(data);
  });
}
