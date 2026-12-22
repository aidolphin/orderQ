import { hashToken, signToken, isSecure, parseCookies, now } from './util.js';

const SESSION_COOKIE = 'roms_session';
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || 12);

export function sessionTtlHours() { return SESSION_TTL_HOURS; }

export function clearSessionCookie(req) {
  const secure = isSecure(req) ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function setSessionCookie(req, token) {
  const secure = isSecure(req) ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_HOURS * 3600}${secure}`;
}

export function getAuth(db, req) {
  const token = parseCookies(req)[SESSION_COOKIE] || null;
  if (!token) return null;
  const session = db.prepare(`
    SELECT s.id as session_id, s.user_id, s.expires_at, u.username, u.role, u.name
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?`).get(hashToken(token));
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(session.session_id);
    return null;
  }
  return { id: session.user_id, username: session.username, role: session.role, name: session.name, sessionId: session.session_id };
}

export function requireAuth(db, req, res, json, roles = null) {
  const auth = getAuth(db, req);
  if (!auth) { json(res, 401, { error: 'Authentication required' }, {}, req); return null; }
  if (roles && !roles.includes(auth.role)) { json(res, 403, { error: 'Forbidden' }, {}, req); return null; }
  return auth;
}

export function makeSession(db, userId) {
  const token = signToken();
  const sessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(sessionId, userId, hashToken(token), now(), expiresAt);
  return { token, expiresAt };
}
