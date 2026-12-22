import { json, readBody, rateLimit, log, clientIp } from './lib/http.js';
import { clearSessionCookie, getAuth, makeSession, requireAuth, setSessionCookie } from './lib/auth.js';
import { hashPassword, hashToken, now, parseCookies, safeNumber, uid, verifyPassword } from './lib/util.js';
import { bumpRevision, getPublicMenu, getState, mapOrder } from './state.js';
import { createOrderRecord } from './orders.js';
import { seed, tx } from './db.js';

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
      return json(res, 429, { error: 'Too many login attempts. Please try again later.' }, {}, req);
    }
    const body = await readBody(req);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = db.prepare('SELECT * FROM users WHERE lower(username) = ? AND active = 1').get(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
      log('warn', 'auth.login.failed', { username, ip: clientIp(req) });
      return json(res, 401, { error: 'Invalid username or password' }, {}, req);
    }
    const { token } = makeSession(db, user.id);
    log('info', 'auth.login.success', { username: user.username, role: user.role, ip: clientIp(req) });
    return json(res, 200, { user: { id: user.id, username: user.username, role: user.role, name: user.name } }, { 'set-cookie': setSessionCookie(req, token) }, req);
  }

  if (req.method === 'POST' && url.pathname === '/api/logout') {
    const token = parseCookies(req).roms_session;
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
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
      return json(res, 400, { error: 'Current password is incorrect' }, {}, req);
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), auth.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(auth.id, auth.sessionId);
    log('info', 'auth.password.changed', { userId: auth.id, username: auth.username });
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

async function handleAuthedApi(db, req, res, url, auth) {
  if (req.method === 'GET' && url.pathname === '/api/state') {
    return json(res, 200, getStatePayload(db), {}, req);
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
    broadcastStateEvent(db, `Order ${id} updated`);
    const updated = db.prepare(`
      SELECT o.*, COALESCE(json_group_array(json_object('id', oi.item_id, 'name', oi.name, 'qty', oi.qty, 'price', oi.price, 'note', oi.note)), '[]') as items_json
      FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE o.id = ? GROUP BY o.id`).get(id);
    log('info', 'order.updated', { id, user: auth.username, status: nextStatus, paid: nextPaid });
    return json(res, 200, { order: mapOrder(updated) }, {}, req);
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
    return json(res, 201, { expense }, {}, req);
  }

  if (url.pathname === '/api/reset-demo' && req.method === 'POST') {
    if (auth.role !== 'Owner') return json(res, 403, { error: 'Forbidden' }, {}, req);
    tx(db, () => {
      db.prepare('DELETE FROM order_items').run();
      db.prepare('DELETE FROM orders').run();
      db.prepare('DELETE FROM expenses').run();
      db.prepare('DELETE FROM customers').run();
      db.prepare('DELETE FROM sessions').run();
      db.prepare('DELETE FROM users').run();
      db.prepare('DELETE FROM menu').run();
      db.prepare('DELETE FROM branches').run();
      db.prepare("UPDATE app_meta SET value = '0' WHERE key = 'revision'").run();
      seed(db);
    });
    broadcastStateEvent(db, 'Demo data reset');
    log('warn', 'demo.reset', { user: auth.username });
    return json(res, 200, { ok: true, loggedOut: true }, { 'set-cookie': clearSessionCookie(req) }, req);
  }

  return json(res, 404, { error: 'Not found' }, {}, req);
}
