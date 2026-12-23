import { safeNumber, now } from './lib/util.js';
import { getSettings } from './settings.js';

function roundMoney(v) { return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100; }

function normalizeItems(db, items) {
  if (!Array.isArray(items) || items.length === 0) throw Object.assign(new Error('Order items required'), { status: 400 });
  const menuById = new Map(db.prepare('SELECT id, name, price, active FROM menu').all().map((m) => [m.id, m]));
  const menuByName = new Map(db.prepare('SELECT id, name, price, active FROM menu').all().map((m) => [m.name.toLowerCase(), m]));
  return items.map((item) => {
    const qty = Math.max(1, Math.floor(safeNumber(item.qty, 0)));
    const id = String(item.id || '').trim();
    // Re-price from the live menu so a client can never inject a price.
    const known = (id && menuById.get(id)) || menuByName.get(String(item.name || '').trim().toLowerCase());
    const price = known ? Number(known.price) : Math.max(0, safeNumber(item.price, 0));
    const name = known ? known.name : String(item.name || '').trim();
    if (!name) throw Object.assign(new Error('Invalid order item'), { status: 400 });
    if (known && known.active === 0) throw Object.assign(new Error(`Menu item "${name}" is not available`), { status: 400 });
    return { id: known ? known.id : id || name, name, qty, price, note: String(item.note || '').trim().slice(0, 120) };
  });
}

export function createOrderRecord(db, body, authUser = null) {
  const settings = getSettings(db);
  const customerName = String(body.customerName || body.customer?.name || '').trim();
  const phone = String(body.phone || body.customer?.phone || '').trim();
  const branch = String(body.branch || '').trim();
  const items = normalizeItems(db, body.items);
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.qty * item.price, 0));
  const discount = roundMoney(Math.min(subtotal, Math.max(0, safeNumber(body.discount, 0))));
  const taxableBase = Math.max(0, subtotal - discount);
  const serviceCharge = roundMoney(taxableBase * (Number(settings.serviceChargePct || 0) / 100));
  const tax = roundMoney((taxableBase + serviceCharge) * (Number(settings.vatPct || 0) / 100));
  const grandTotal = roundMoney(taxableBase + serviceCharge + tax);
  const amount = grandTotal; // backward-compatible field
  const paid = Boolean(body.paid);
  const payment = String(body.payment || (paid ? 'Cash' : 'Pending')).trim() || 'Pending';
  const status = ['New', 'Preparing', 'Ready', 'Completed', 'Cancelled'].includes(body.status) ? body.status : 'New';
  const orderType = String(body.orderType || 'Dine-in').trim() || 'Dine-in';
  const tableNo = String(body.tableNo || '').trim().slice(0, 40);
  const priority = String(body.priority || 'Normal').trim() || 'Normal';
  const source = String(body.source || (authUser ? 'Front Desk' : 'Self-order')).trim() || 'Front Desk';
  const note = String(body.note || '').trim().slice(0, 500);
  const paymentRef = String(body.paymentRef || '').trim().slice(0, 80);
  const paymentReceived = body.paymentReceived === null || body.paymentReceived === undefined || body.paymentReceived === '' ? null : roundMoney(safeNumber(body.paymentReceived, null));
  const changeAmount = paymentReceived === null ? null : roundMoney(paymentReceived - amount);

  if (!customerName) throw Object.assign(new Error('Customer name is required'), { status: 400 });
  if (!phone) throw Object.assign(new Error('Phone is required'), { status: 400 });
  if (!branch) throw Object.assign(new Error('Branch is required'), { status: 400 });
  if (paymentReceived !== null && paymentReceived < amount) throw Object.assign(new Error('Cash received is less than total'), { status: 400 });

  const branchExists = db.prepare('SELECT id FROM branches WHERE id = ?').get(branch);
  if (!branchExists) throw Object.assign(new Error('Invalid branch'), { status: 400 });

  const createdAt = now();
  const id = String(body.id || `${Date.now().toString().slice(-6)}${Math.floor(Math.random()*90+10)}`).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 20) || Date.now().toString().slice(-6);
  const invoiceNo = `${settings.invoicePrefix || 'INV'}-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${id}`;

  const existingCustomer = db.prepare('SELECT id FROM customers WHERE phone = ?').get(phone);
  let customerId = body.customerId || existingCustomer?.id || null;
  if (!customerId) {
    customerId = `c${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    db.prepare('INSERT INTO customers (id, name, phone, address, created_at) VALUES (?, ?, ?, ?, ?)').run(customerId, customerName, phone, String(body.address || ''), createdAt);
  } else {
    db.prepare('UPDATE customers SET name = COALESCE(NULLIF(?, \'\'), name), address = CASE WHEN ? != \'\' THEN ? ELSE address END WHERE id = ?')
      .run(customerName, String(body.address || ''), String(body.address || ''), customerId);
  }

  db.prepare(`INSERT INTO orders (
    id, customer_id, customer_name, phone, branch_id, status, payment, paid, subtotal, discount, amount, payment_received, change_amount,
    order_type, table_no, priority, source, note, cancel_reason, created_by, created_at, updated_at,
    service_charge, tax, grand_total, invoice_no, payment_ref, refund_amount, refund_reason, voided_at, closed_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, 0, '', NULL, NULL)`)
    .run(id, customerId, customerName, phone, branch, status, payment, paid ? 1 : 0, subtotal, discount, amount, paymentReceived, changeAmount,
      orderType, tableNo, priority, source, note, authUser?.id || null, createdAt, createdAt,
      serviceCharge, tax, grandTotal, invoiceNo, paymentRef);

  const insertItem = db.prepare('INSERT INTO order_items (order_id, item_id, name, qty, price, note) VALUES (?, ?, ?, ?, ?, ?)');
  for (const item of items) insertItem.run(id, item.id, item.name, item.qty, item.price, item.note);

  if (paid) {
    db.prepare(`INSERT INTO payments (id, order_id, method, amount, received, change_amount, reference, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(`pay_${id}_1`, id, payment === 'Pending' ? 'Cash' : payment, amount, paymentReceived, changeAmount, paymentRef, authUser?.id || null, createdAt);
  }

  return id;
}
