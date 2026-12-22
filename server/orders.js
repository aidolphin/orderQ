import { safeNumber, now } from './lib/util.js';

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw Object.assign(new Error('Order items required'), { status: 400 });
  return items.map((item) => {
    const qty = Math.max(1, Math.floor(safeNumber(item.qty, 0)));
    const price = Math.max(0, safeNumber(item.price, 0));
    const name = String(item.name || '').trim();
    const id = String(item.id || name || 'item').trim();
    if (!name) throw Object.assign(new Error('Invalid order item'), { status: 400 });
    return { id, name, qty, price, note: String(item.note || '').trim().slice(0, 120) };
  });
}

export function createOrderRecord(db, body, authUser = null) {
  const customerName = String(body.customerName || body.customer?.name || '').trim();
  const phone = String(body.phone || body.customer?.phone || '').trim();
  const branch = String(body.branch || '').trim();
  const items = normalizeItems(body.items);
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const discount = Math.min(subtotal, Math.max(0, safeNumber(body.discount, 0)));
  const amount = subtotal - discount;
  const paid = Boolean(body.paid);
  const payment = String(body.payment || (paid ? 'Cash' : 'Pending')).trim() || 'Pending';
  const status = ['New', 'Preparing', 'Ready', 'Completed', 'Cancelled'].includes(body.status) ? body.status : 'New';
  const orderType = String(body.orderType || 'Dine-in').trim() || 'Dine-in';
  const tableNo = String(body.tableNo || '').trim().slice(0, 40);
  const priority = String(body.priority || 'Normal').trim() || 'Normal';
  const source = String(body.source || (authUser ? 'Front Desk' : 'Self-order')).trim() || 'Front Desk';
  const note = String(body.note || '').trim().slice(0, 500);
  const paymentReceived = body.paymentReceived === null || body.paymentReceived === undefined || body.paymentReceived === '' ? null : safeNumber(body.paymentReceived, null);
  const changeAmount = paymentReceived === null ? null : (paymentReceived - amount);

  if (!customerName) throw Object.assign(new Error('Customer name is required'), { status: 400 });
  if (!phone) throw Object.assign(new Error('Phone is required'), { status: 400 });
  if (!branch) throw Object.assign(new Error('Branch is required'), { status: 400 });
  if (paymentReceived !== null && paymentReceived < amount) throw Object.assign(new Error('Cash received is less than total'), { status: 400 });

  const branchExists = db.prepare('SELECT id FROM branches WHERE id = ?').get(branch);
  if (!branchExists) throw Object.assign(new Error('Invalid branch'), { status: 400 });

  const createdAt = now();
  const id = String(body.id || `${Date.now().toString().slice(-6)}`).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 20) || Date.now().toString().slice(-6);

  const existingCustomer = db.prepare('SELECT id FROM customers WHERE phone = ?').get(phone);
  let customerId = body.customerId || existingCustomer?.id || null;
  if (!customerId) {
    customerId = `c${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    db.prepare('INSERT INTO customers (id, name, phone, address, created_at) VALUES (?, ?, ?, ?, ?)').run(customerId, customerName, phone, '', createdAt);
  } else {
    db.prepare('UPDATE customers SET name = COALESCE(NULLIF(?, \'\'), name) WHERE id = ?').run(customerName, customerId);
  }

  db.prepare(`INSERT INTO orders (id, customer_id, customer_name, phone, branch_id, status, payment, paid, subtotal, discount, amount, payment_received, change_amount, order_type, table_no, priority, source, note, cancel_reason, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`)
    .run(id, customerId, customerName, phone, branch, status, payment, paid ? 1 : 0, subtotal, discount, amount, paymentReceived, changeAmount, orderType, tableNo, priority, source, note, authUser?.id || null, createdAt, createdAt);

  const insertItem = db.prepare('INSERT INTO order_items (order_id, item_id, name, qty, price, note) VALUES (?, ?, ?, ?, ?, ?)');
  for (const item of items) insertItem.run(id, item.id, item.name, item.qty, item.price, item.note);

  return id;
}
