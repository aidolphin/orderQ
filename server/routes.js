import { json, readBody, rateLimit, log, clientIp } from './lib/http.js';
import { clearSessionCookie, getAuth, makeSession, requireAuth, setSessionCookie } from './lib/auth.js';
import { hashPassword, hashToken, isScryptHash, now, parseCookies, safeNumber, uid, verifyPassword } from './lib/util.js';
import { bumpRevision, getPublicMenu, getState, mapOrder } from './state.js';
import { createOrderRecord } from './orders.js';
import { seed, tx } from './db.js';
import { audit } from './audit.js';
import { getSettings, setSetting } from './settings.js';

const sseClients = new Set();

export function broadcastStateEvent(db, event) {
  const meta = bumpRevision(db, event);
  const payload = `event: sync\ndata: ${JSON.stringify({ type: 'sync', event, ...meta })}\n\n`;
  for (const client of sseClients) {
    try { client.write(payload); } catch {}
  }
  return meta;
}

function getStatePayload(db) {
  return getState(db);
}

export async function handleApi(db, req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, { ok: true, time: now() }, {}, req);
  }
  const isPublic = url.pathname.startsWith('/api/public/');
  const isAuth = url.pathname === '/api/login';
  const limit = isAuth ? 30 : isPublic ? 120 : 600;
  if (!rateLimit(req, { key: isPublic ? 'public-api' : isAuth ? 'auth-api' : 'api', limit, windowMs: 60_000 })) {
    return json(res, 429, { error: 'Too many requests. Please slow down.' }, {}, req);
  }

  if (url.pathname === '/api/public/menu' && req.method === 'GET') {
    return json(res, 200, getPublicMenu(db), {}, req);
  }

  if (url.pathname === '/api/public/orders' && req.method === 'POST') {
    if (!rateLimit(req, { key: 'public-order', limit: 20, windowMs: 60_000 })) {
      return json(res, 429, { error: 'Too many order attempts. Please try again shortly.' }, {}, req);
    }
    try {
      const body = await readBody(req);
      const id = tx(db, () => createOrderRecord(db, body, null));
      const event = `New self-order ${id}`;
      broadcastStateEvent(db, event);
      const order = db.prepare(`
        SELECT o.*, COALESCE(json_group_array(json_object('id', oi.item_id, 'name', oi.name, 'qty', oi.qty, 'price', oi.price, 'note', oi.note)), '[]') as items_json
        FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE o.id = ? GROUP BY o.id`).get(id);
      log('info', 'public.order.created', { id, ip: clientIp(req) });
      audit(db, req, { action: 'order.public_created', entityType: 'order', entityId: id, details: { branch: order.branch_id, amount: order.amount } });
      return json(res, 201, { order: mapOrder(order) }, {}, req);
    } catch (error) {
      return json(res, error.status || 400, { error: error.message || 'Invalid order' }, {}, req);
    }
  }

  if (url.pathname.startsWith('/api/public/orders/') && req.method === 'GET') {
    const id = url.pathname.split('/').pop();
    const phone = String(url.searchParams.get('phone') || '').trim();
    if (!phone) return json(res, 400, { error: 'Phone is required' }, {}, req);
    const row = db.prepare(`
      SELECT o.*, COALESCE(json_group_array(json_object('id', oi.item_id, 'name', oi.name, 'qty', oi.qty, 'price', oi.price, 'note', oi.note)), '[]') as items_json
      FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE o.id = ? GROUP BY o.id`).get(id);
    if (!row || row.phone !== phone) return json(res, 404, { error: 'Order not found' }, {}, req);
    return json(res, 200, { order: mapOrder(row) }, {}, req);
  }

  if (req.method === 'POST' && url.pathname === '/api/login') {
    if (!rateLimit(req, { key: 'login', limit: 20, windowMs: 10 * 60_000 })) {
      audit(db, req, { action: 'auth.login.rate_limited', details: {} });
      return json(res, 429, { error: 'Too many login attempts. Please try again later.' }, {}, req);
    }
    const body = await readBody(req);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(username);
    const passwordOk = Boolean(user) && verifyPassword(password, user.password_hash);
    if (!user || !user.active || !passwordOk) {
      log('warn', 'auth.login.failed', { username, ip: clientIp(req) });
      audit(db, req, { action: 'auth.login.failed', details: { username } });
      return json(res, 401, { error: 'Invalid username or password' }, {}, req);
    }
    if (!isScryptHash(user.password_hash)) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), user.id);
    }
    const { token } = makeSession(db, user.id);
    log('info', 'auth.login.success', { username: user.username, role: user.role, ip: clientIp(req) });
    audit(db, req, { action: 'auth.login.success', entityType: 'user', entityId: user.id, user: { id: user.id, username: user.username, role: user.role }, details: { username: user.username } });
    return json(res, 200, { user: { id: user.id, username: user.username, role: user.role, name: user.name } }, { 'set-cookie': setSessionCookie(req, token) }, req);
  }

  if (req.method === 'POST' && url.pathname === '/api/logout') {
    const auth = getAuth(db, req);
    const token = parseCookies(req).roms_session;
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    if (auth) audit(db, req, { action: 'auth.logout', entityType: 'user', entityId: auth.id, user: auth, details: {} });
    return json(res, 200, { ok: true }, { 'set-cookie': clearSessionCookie(req) }, req);
  }

  if (req.method === 'GET' && url.pathname === '/api/me') {
    const auth = getAuth(db, req);
    if (!auth) return json(res, 200, { user: null }, {}, req);
    return json(res, 200, { user: { id: auth.id, username: auth.username, role: auth.role, name: auth.name } }, {}, req);
  }

  if (req.method === 'POST' && url.pathname === '/api/change-password') {
    const auth = requireAuth(db, req, res, json);
    if (!auth) return;
    const body = await readBody(req);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 8) return json(res, 400, { error: 'New password must be at least 8 characters' }, {}, req);
    const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(auth.id);
    if (!user || !verifyPassword(currentPassword, user.password_hash)) {
      audit(db, req, { action: 'auth.password_change.failed', entityType: 'user', entityId: auth.id, user: auth, details: {} });
      return json(res, 400, { error: 'Current password is incorrect' }, {}, req);
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), auth.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(auth.id, auth.sessionId);
    log('info', 'auth.password.changed', { userId: auth.id, username: auth.username });
    audit(db, req, { action: 'auth.password.changed', entityType: 'user', entityId: auth.id, user: auth, details: {} });
    return json(res, 200, { ok: true }, {}, req);
  }

  if (req.method === 'GET' && url.pathname === '/api/events') {
    const auth = getAuth(db, req);
    if (!auth) return json(res, 401, { error: 'Authentication required' }, {}, req);
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    });
    res.write(`event: ready\ndata: ${JSON.stringify({ ok: true, time: now() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    const auth = requireAuth(db, req, res, json);
    if (!auth) return;
    return handleAuthedApi(db, req, res, url, auth);
  }

  return false;
}

function requireRole(auth, res, req, roles) {
  if (!roles.includes(auth.role)) { json(res, 403, { error: 'Forbidden' }, {}, req); return false; }
  return true;
}

function safeUser(row) {
  return { id: row.id, username: row.username, role: row.role, name: row.name, active: Boolean(row.active), createdAt: row.created_at };
}

function safeJson(value, fallback) {
  try { return JSON.parse(value || ''); } catch { return fallback; }
}

async function handleAuthedApi(db, req, res, url, auth) {
  if (req.method === 'GET' && url.pathname === '/api/state') {
    return json(res, 200, getStatePayload(db), {}, req);
  }

  if (req.method === 'GET' && url.pathname === '/api/settings') {
    return json(res, 200, { settings: getSettings(db) }, {}, req);
  }

  if (req.method === 'PATCH' && url.pathname === '/api/settings') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const body = await readBody(req);
    const current = getSettings(db);
    const next = {
      serviceChargePct: Math.max(0, Math.min(100, safeNumber(body.serviceChargePct, current.serviceChargePct))),
      vatPct: Math.max(0, Math.min(100, safeNumber(body.vatPct, current.vatPct))),
      currency: String(body.currency || current.currency).trim().slice(0, 10) || 'NPR',
      invoicePrefix: String(body.invoicePrefix || current.invoicePrefix).trim().slice(0, 12) || 'INV',
    };
    setSetting(db, 'service_charge_pct', next.serviceChargePct);
    setSetting(db, 'vat_pct', next.vatPct);
    setSetting(db, 'currency', next.currency);
    setSetting(db, 'invoice_prefix', next.invoicePrefix);
    audit(db, req, { action: 'settings.updated', entityType: 'settings', entityId: 'app', user: auth, details: next });
    broadcastStateEvent(db, 'Settings updated');
    return json(res, 200, { settings: next }, {}, req);
  }

  if (req.method === 'GET' && url.pathname === '/api/users') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const rows = db.prepare('SELECT id, username, role, name, active, created_at FROM users ORDER BY created_at DESC').all();
    return json(res, 200, { users: rows.map(safeUser) }, {}, req);
  }

  if (req.method === 'GET' && url.pathname === '/api/audit') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 100)));
    const rows = db.prepare('SELECT id, at, user_id as userId, username, role, action, entity_type as entityType, entity_id as entityId, details, ip FROM audit_logs ORDER BY at DESC LIMIT ?').all(limit)
      .map((r) => ({ ...r, details: safeJson(r.details, {}) }));
    return json(res, 200, { audit: rows }, {}, req);
  }

  if (req.method === 'POST' && url.pathname === '/api/users') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const body = await readBody(req);
    const username = String(body.username || '').trim().toLowerCase();
    const name = String(body.name || '').trim() || username;
    const role = String(body.role || '').trim();
    const password = String(body.password || '');
    const allowedRoles = ['Front Desk', 'Kitchen', 'Owner', 'Accountant'];
    if (!username || username.length < 3) return json(res, 400, { error: 'Username must be at least 3 characters' }, {}, req);
    if (!allowedRoles.includes(role)) return json(res, 400, { error: 'Invalid role' }, {}, req);
    if (password.length < 8) return json(res, 400, { error: 'Password must be at least 8 characters' }, {}, req);
    if (db.prepare('SELECT id FROM users WHERE lower(username)=?').get(username)) return json(res, 409, { error: 'Username already exists' }, {}, req);
    const user = { id: uid('u'), username, password_hash: hashPassword(password), role, name, active: 1, created_at: now() };
    db.prepare('INSERT INTO users (id, username, password_hash, role, name, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
      .run(user.id, user.username, user.password_hash, user.role, user.name, user.created_at);
    audit(db, req, { action: 'user.created', entityType: 'user', entityId: user.id, user: auth, details: { username, role } });
    broadcastStateEvent(db, `User ${username} created`);
    return json(res, 201, { user: safeUser(user) }, {}, req);
  }

  if (url.pathname.startsWith('/api/users/') && req.method === 'PATCH') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const id = url.pathname.split('/').pop();
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) return json(res, 404, { error: 'User not found' }, {}, req);
    const body = await readBody(req);
    const nextName = body.name === undefined ? target.name : String(body.name || '').trim() || target.name;
    const nextRole = body.role === undefined ? target.role : String(body.role || '').trim();
    const nextActive = body.active === undefined ? Boolean(target.active) : Boolean(body.active);
    const allowedRoles = ['Front Desk', 'Kitchen', 'Owner', 'Accountant'];
    if (!allowedRoles.includes(nextRole)) return json(res, 400, { error: 'Invalid role' }, {}, req);
    if (target.id === auth.id && !nextActive) return json(res, 400, { error: 'Cannot disable your own account' }, {}, req);
    db.prepare('UPDATE users SET name=?, role=?, active=? WHERE id=?').run(nextName, nextRole, nextActive ? 1 : 0, id);
    if (!nextActive) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    if (body.password) {
      const password = String(body.password);
      if (password.length < 8) return json(res, 400, { error: 'Password must be at least 8 characters' }, {}, req);
      db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(password), id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    }
    audit(db, req, { action: 'user.updated', entityType: 'user', entityId: id, user: auth, details: { role: nextRole, active: nextActive, passwordReset: Boolean(body.password) } });
    broadcastStateEvent(db, `User ${target.username} updated`);
    const updated = db.prepare('SELECT id, username, role, name, active, created_at FROM users WHERE id=?').get(id);
    return json(res, 200, { user: safeUser(updated) }, {}, req);
  }

  if (url.pathname === '/api/customers' && req.method === 'GET') {
    const rows = db.prepare('SELECT id, name, phone, address, created_at as createdAt FROM customers ORDER BY created_at DESC').all();
    return json(res, 200, { customers: rows }, {}, req);
  }

  if (url.pathname === '/api/customers' && req.method === 'POST') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const address = String(body.address || '').trim();
    if (!name || !phone) return json(res, 400, { error: 'Name and phone are required' }, {}, req);
    const existing = db.prepare('SELECT id, name, phone, address, created_at as createdAt FROM customers WHERE phone = ?').get(phone);
    if (existing) return json(res, 200, { customer: existing, existing: true }, {}, req);
    const customer = { id: uid('c'), name, phone, address, createdAt: now() };
    db.prepare('INSERT INTO customers (id, name, phone, address, created_at) VALUES (?, ?, ?, ?, ?)').run(customer.id, customer.name, customer.phone, customer.address, customer.createdAt);
    broadcastStateEvent(db, `Customer ${customer.name} created`);
    return json(res, 201, { customer }, {}, req);
  }

  if (url.pathname === '/api/orders' && req.method === 'POST') {
    const body = await readBody(req);
    try {
      const result = tx(db, () => {
        const id = createOrderRecord(db, body, auth);
        const order = db.prepare(`
          SELECT o.*, COALESCE(json_group_array(json_object('id', oi.item_id, 'name', oi.name, 'qty', oi.qty, 'price', oi.price, 'note', oi.note)), '[]') as items_json
          FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE o.id = ? GROUP BY o.id`).get(id);
        return mapOrder(order);
      });
      broadcastStateEvent(db, `Order ${result.id} created`);
      log('info', 'order.created', { id: result.id, user: auth.username, branch: result.branch, amount: result.amount });
      audit(db, req, { action: 'order.created', entityType: 'order', entityId: result.id, user: auth, details: { branch: result.branch, amount: result.amount, paid: result.paid } });
      return json(res, 201, { order: result }, {}, req);
    } catch (error) {
      return json(res, error.status || 400, { error: error.message || 'Invalid order' }, {}, req);
    }
  }

  if (url.pathname.startsWith('/api/orders/') && req.method === 'PATCH') {
    const id = url.pathname.split('/').pop();
    const body = await readBody(req);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) return json(res, 404, { error: 'Order not found' }, {}, req);

    const nextStatus = body.status ?? order.status;
    const nextPaid = body.paid === undefined ? Boolean(order.paid) : Boolean(body.paid);
    const nextPayment = body.payment ?? order.payment;
    const cancelReason = String(body.cancelReason || order.cancel_reason || '').trim().slice(0, 200);
    const allowed = ['New', 'Preparing', 'Ready', 'Completed', 'Cancelled'];
    if (!allowed.includes(nextStatus)) return json(res, 400, { error: 'Invalid status' }, {}, req);

    if (body.status !== undefined && !['Kitchen', 'Owner', 'Front Desk'].includes(auth.role)) {
      return json(res, 403, { error: 'Forbidden' }, {}, req);
    }
    if ((body.paid !== undefined || body.payment !== undefined) && !['Front Desk', 'Owner', 'Accountant'].includes(auth.role)) {
      return json(res, 403, { error: 'Forbidden' }, {}, req);
    }

    db.prepare('UPDATE orders SET status = ?, paid = ?, payment = ?, cancel_reason = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, nextPaid ? 1 : 0, nextPayment, cancelReason, now(), id);
    if (nextPaid && !order.paid) {
      const ref = String(body.paymentRef || order.payment_ref || '').trim().slice(0, 80);
      const received = body.paymentReceived === undefined ? order.payment_received : (body.paymentReceived === null || body.paymentReceived === '' ? null : Number(body.paymentReceived));
      const amount = Number(order.amount || 0);
      const changeAmount = received == null ? null : Number(received) - amount;
      db.prepare(`INSERT INTO payments (id, order_id, method, amount, received, change_amount, reference, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(uid('pay'), id, nextPayment || 'Cash', amount, received, changeAmount, ref, auth.id, now());
      db.prepare('UPDATE orders SET payment_received = COALESCE(?, payment_received), change_amount = COALESCE(?, change_amount), payment_ref = CASE WHEN ? != ? THEN ? ELSE payment_ref END WHERE id = ?')
        .run(received, changeAmount, ref, '', ref, id);
    }
    broadcastStateEvent(db, `Order ${id} updated`);
    const updated = db.prepare(`
      SELECT o.*, COALESCE(json_group_array(json_object('id', oi.item_id, 'name', oi.name, 'qty', oi.qty, 'price', oi.price, 'note', oi.note)), '[]') as items_json
      FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE o.id = ? GROUP BY o.id`).get(id);
    log('info', 'order.updated', { id, user: auth.username, status: nextStatus, paid: nextPaid });
    audit(db, req, { action: 'order.updated', entityType: 'order', entityId: id, user: auth, details: { fromStatus: order.status, toStatus: nextStatus, paid: nextPaid, payment: nextPayment } });
    return json(res, 200, { order: mapOrder(updated) }, {}, req);
  }

  if (url.pathname === '/api/branches' && req.method === 'GET') {
    const rows = db.prepare('SELECT id, name FROM branches ORDER BY name').all();
    return json(res, 200, { branches: rows }, {}, req);
  }

  if (url.pathname === '/api/branches' && req.method === 'POST') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    if (!name) return json(res, 400, { error: 'Branch name is required' }, {}, req);
    const branch = { id: String(body.id || uid('b')).trim(), name };
    db.prepare('INSERT INTO branches (id, name) VALUES (?, ?)').run(branch.id, branch.name);
    audit(db, req, { action: 'branch.created', entityType: 'branch', entityId: branch.id, user: auth, details: { name } });
    broadcastStateEvent(db, `Branch ${name} created`);
    return json(res, 201, { branch }, {}, req);
  }

  if (url.pathname.startsWith('/api/branches/') && req.method === 'PATCH') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const id = url.pathname.split('/').pop();
    const existing = db.prepare('SELECT id, name FROM branches WHERE id = ?').get(id);
    if (!existing) return json(res, 404, { error: 'Branch not found' }, {}, req);
    const body = await readBody(req);
    const name = String(body.name || existing.name).trim();
    db.prepare('UPDATE branches SET name=? WHERE id=?').run(name, id);
    audit(db, req, { action: 'branch.updated', entityType: 'branch', entityId: id, user: auth, details: { name } });
    broadcastStateEvent(db, `Branch ${name} updated`);
    return json(res, 200, { branch: { id, name } }, {}, req);
  }

  if (url.pathname === '/api/menu' && req.method === 'GET') {
    const rows = db.prepare('SELECT id, name, category, price, active, sku FROM menu ORDER BY category, name').all().map((m) => ({ ...m, active: Boolean(m.active) }));
    return json(res, 200, { menu: rows }, {}, req);
  }

  if (url.pathname === '/api/menu' && req.method === 'POST') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const category = String(body.category || 'General').trim() || 'General';
    const price = safeNumber(body.price, NaN);
    const sku = String(body.sku || '').trim().slice(0, 40);
    if (!name || !Number.isFinite(price) || price < 0) return json(res, 400, { error: 'Valid name and price required' }, {}, req);
    const item = { id: String(body.id || uid('m')).trim(), name, category, price, active: body.active === false ? 0 : 1, sku };
    db.prepare('INSERT INTO menu (id, name, category, price, active, sku) VALUES (?, ?, ?, ?, ?, ?)')
      .run(item.id, item.name, item.category, item.price, item.active, item.sku);
    audit(db, req, { action: 'menu.created', entityType: 'menu', entityId: item.id, user: auth, details: { name, price, category } });
    broadcastStateEvent(db, `Menu item ${name} created`);
    return json(res, 201, { item: { ...item, active: Boolean(item.active) } }, {}, req);
  }

  if (url.pathname.startsWith('/api/menu/') && req.method === 'PATCH') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const id = url.pathname.split('/').pop();
    const existing = db.prepare('SELECT * FROM menu WHERE id = ?').get(id);
    if (!existing) return json(res, 404, { error: 'Menu item not found' }, {}, req);
    const body = await readBody(req);
    const name = body.name === undefined ? existing.name : String(body.name || '').trim();
    const category = body.category === undefined ? existing.category : String(body.category || '').trim() || existing.category;
    const price = body.price === undefined ? existing.price : safeNumber(body.price, NaN);
    const active = body.active === undefined ? Boolean(existing.active) : Boolean(body.active);
    const sku = body.sku === undefined ? (existing.sku || '') : String(body.sku || '').trim().slice(0, 40);
    if (!name || !Number.isFinite(price) || price < 0) return json(res, 400, { error: 'Valid name and price required' }, {}, req);
    db.prepare('UPDATE menu SET name=?, category=?, price=?, active=?, sku=? WHERE id=?').run(name, category, price, active ? 1 : 0, sku, id);
    audit(db, req, { action: 'menu.updated', entityType: 'menu', entityId: id, user: auth, details: { name, price, active } });
    broadcastStateEvent(db, `Menu item ${name} updated`);
    return json(res, 200, { item: { id, name, category, price, active, sku } }, {}, req);
  }

  if (url.pathname === '/api/tables' && req.method === 'GET') {
    const rows = db.prepare('SELECT id, branch_id as branch, name, seats, active FROM restaurant_tables ORDER BY branch_id, name').all().map((t) => ({ ...t, active: Boolean(t.active) }));
    return json(res, 200, { tables: rows }, {}, req);
  }

  if (url.pathname === '/api/tables' && req.method === 'POST') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const body = await readBody(req);
    const branch = String(body.branch || '').trim();
    const name = String(body.name || '').trim();
    const seats = Math.max(1, Math.floor(safeNumber(body.seats, 4)));
    if (!branch || !name) return json(res, 400, { error: 'Branch and table name are required' }, {}, req);
    if (!db.prepare('SELECT id FROM branches WHERE id=?').get(branch)) return json(res, 400, { error: 'Invalid branch' }, {}, req);
    const table = { id: String(body.id || uid('t')).trim(), branch, name, seats, active: body.active === false ? 0 : 1 };
    db.prepare('INSERT INTO restaurant_tables (id, branch_id, name, seats, active) VALUES (?, ?, ?, ?, ?)').run(table.id, table.branch, table.name, table.seats, table.active);
    audit(db, req, { action: 'table.created', entityType: 'table', entityId: table.id, user: auth, details: { branch, name } });
    broadcastStateEvent(db, `Table ${name} created`);
    return json(res, 201, { table: { ...table, active: Boolean(table.active) } }, {}, req);
  }

  if (url.pathname.startsWith('/api/tables/') && req.method === 'PATCH') {
    if (!requireRole(auth, res, req, ['Owner'])) return;
    const id = url.pathname.split('/').pop();
    const existing = db.prepare('SELECT * FROM restaurant_tables WHERE id=?').get(id);
    if (!existing) return json(res, 404, { error: 'Table not found' }, {}, req);
    const body = await readBody(req);
    const name = body.name === undefined ? existing.name : String(body.name || '').trim() || existing.name;
    const seats = body.seats === undefined ? existing.seats : Math.max(1, Math.floor(safeNumber(body.seats, existing.seats)));
    const active = body.active === undefined ? Boolean(existing.active) : Boolean(body.active);
    db.prepare('UPDATE restaurant_tables SET name=?, seats=?, active=? WHERE id=?').run(name, seats, active ? 1 : 0, id);
    audit(db, req, { action: 'table.updated', entityType: 'table', entityId: id, user: auth, details: { name, seats, active } });
    broadcastStateEvent(db, `Table ${name} updated`);
    return json(res, 200, { table: { id, branch: existing.branch_id, name, seats, active } }, {}, req);
  }

  if (url.pathname === '/api/expenses' && req.method === 'GET') {
    const rows = db.prepare('SELECT id, title, amount, branch_id as branch, created_by as createdBy, created_at as createdAt FROM expenses ORDER BY created_at DESC').all();
    return json(res, 200, { expenses: rows }, {}, req);
  }

  if (url.pathname === '/api/expenses' && req.method === 'POST') {
    if (!['Owner', 'Accountant'].includes(auth.role)) return json(res, 403, { error: 'Forbidden' }, {}, req);
    const body = await readBody(req);
    const title = String(body.title || '').trim();
    const amount = safeNumber(body.amount, NaN);
    const branch = String(body.branch || '').trim();
    if (!title || !Number.isFinite(amount) || amount <= 0) return json(res, 400, { error: 'Valid title and amount required' }, {}, req);
    if (!db.prepare('SELECT id FROM branches WHERE id = ?').get(branch)) return json(res, 400, { error: 'Invalid branch' }, {}, req);
    const expense = { id: uid('e'), title, amount, branch, createdBy: auth.id, createdAt: now() };
    db.prepare('INSERT INTO expenses (id, title, amount, branch_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(expense.id, expense.title, expense.amount, expense.branch, expense.createdBy, expense.createdAt);
    broadcastStateEvent(db, `Expense ${expense.title} added`);
    log('info', 'expense.created', { id: expense.id, user: auth.username, amount: expense.amount });
    audit(db, req, { action: 'expense.created', entityType: 'expense', entityId: expense.id, user: auth, details: { amount, branch } });
    return json(res, 201, { expense }, {}, req);
  }

  if (url.pathname === '/api/reset-demo' && req.method === 'POST') {
    if (auth.role !== 'Owner') return json(res, 403, { error: 'Forbidden' }, {}, req);
    if (String(process.env.ALLOW_DEMO_RESET || 'true').toLowerCase() === 'false') {
      return json(res, 403, { error: 'Demo reset is disabled in production' }, {}, req);
    }
    if (!rateLimit(req, { key: 'reset-demo', limit: 3, windowMs: 10 * 60_000 })) {
      return json(res, 429, { error: 'Reset rate limit exceeded' }, {}, req);
    }
    tx(db, () => {
      db.prepare('DELETE FROM payments').run();
      db.prepare('DELETE FROM order_items').run();
      db.prepare('DELETE FROM orders').run();
      db.prepare('DELETE FROM expenses').run();
      db.prepare('DELETE FROM customers').run();
      db.prepare('DELETE FROM restaurant_tables').run();
      db.prepare('DELETE FROM audit_logs').run();
      db.prepare('DELETE FROM sessions').run();
      db.prepare('DELETE FROM users').run();
      db.prepare('DELETE FROM menu').run();
      db.prepare('DELETE FROM branches').run();
      db.prepare("UPDATE app_meta SET value = '0' WHERE key = 'revision'").run();
      seed(db);
    });
    broadcastStateEvent(db, 'Demo data reset');
    log('warn', 'demo.reset', { user: auth.username });
    audit(db, req, { action: 'system.demo_reset', entityType: 'system', entityId: 'demo', user: auth, details: {} });
    return json(res, 200, { ok: true, loggedOut: true }, { 'set-cookie': clearSessionCookie(req) }, req);
  }

  return json(res, 404, { error: 'Not found' }, {}, req);
}
