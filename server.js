import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, initDb, seed, cleanSessions, ensureDefaultAdmin } from './server/db.js';
import { handleApi } from './server/routes.js';
import { serveStatic } from './server/static.js';
import { log } from './server/lib/http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'roms.db');

const db = openDb(DB_PATH);
initDb(db);
seed(db);
ensureDefaultAdmin(db);
cleanSessions(db);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      const handled = await handleApi(db, req, res, url);
      if (handled === false) {
        res.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ error: 'Not found' }));
      }
      return;
    }
    serveStatic(__dirname, req, res, url);
  } catch (error) {
    log('error', 'request.failed', { method: req.method, path: url.pathname, message: error.message });
    if (!res.headersSent) {
      res.writeHead(error.status || 500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    }
    res.end(JSON.stringify({ error: error.message || 'Server error' }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ROMS server running on http://0.0.0.0:${PORT}`);
  console.log(`Local: http://localhost:${PORT}`);
  console.log(`DB: ${DB_PATH}`);
});
