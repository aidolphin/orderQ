import crypto, { pbkdf2Sync } from 'node:crypto';

export function now() { return new Date().toISOString(); }

export function uid(prefix) {
  return `${prefix}${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
}

export function safeNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  return Object.fromEntries(header.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const idx = part.indexOf('=');
    return idx === -1 ? [part, ''] : [decodeURIComponent(part.slice(0, idx)), decodeURIComponent(part.slice(idx + 1))];
  }));
}

export function isSecure(req) {
  return req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket?.encrypted);
}

export function signToken() { return crypto.randomBytes(32).toString('hex'); }
export function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function isScryptHash(stored) {
  return String(stored || '').startsWith('scrypt$');
}

export function verifyPassword(password, stored) {
  const value = String(stored || '');
  if (value.startsWith('scrypt$')) {
    const [scheme, salt, hash] = value.split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const actual = Buffer.from(hash, 'hex');
    const expected = crypto.scryptSync(password, salt, 64);
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }

  // Legacy hashes from the original app: PBKDF2-SHA256, 120k iterations, 32 bytes.
  if (value.startsWith('pbkdf2$')) {
    const [, salt, hash] = value.split('$');
    if (!salt || !hash) return false;
    try {
      const actual = Buffer.from(hash, 'hex');
      const expected = pbkdf2Sync(password, salt, 120_000, actual.length || 32, 'sha256');
      if (actual.length !== expected.length) return false;
      return crypto.timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  return false;
}
