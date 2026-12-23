import { now } from './util.js';

const rateBuckets = new Map();

export function log(level, message, meta = {}) {
  const payload = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  console[level](`[${now()}] ${message}${payload}`);
}

export function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function rateLimit(req, { key, limit, windowMs }) {
  const ip = clientIp(req);
  const bucketKey = `${key}:${ip}`;
  const current = rateBuckets.get(bucketKey);
  const t = Date.now();
  if (!current || current.resetAt <= t) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: t + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

export function securityHeaders(req) {
  const isSecure = req.headers['x-forwarded-proto'] === 'https' || req.socket?.encrypted || /localhost|127\.0\.0\.1/.test(req.headers.host || '');
  const headers = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  };
  if (isSecure) {
    headers['cross-origin-opener-policy'] = 'same-origin';
    headers['cross-origin-resource-policy'] = 'same-origin';
    headers['strict-transport-security'] = 'max-age=31536000; includeSubDomains';
  }
  return headers;
}

export function json(res, status, body, headers = {}, req = null) {
  const base = req ? securityHeaders(req) : { 'x-content-type-options': 'nosniff' };
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...base, ...headers });
  res.end(JSON.stringify(body));
}

export async function readBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1_000_000) throw Object.assign(new Error('Payload too large'), { status: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON body'), { status: 400 }); }
}
