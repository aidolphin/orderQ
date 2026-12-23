import { now } from './lib/util.js';
import { getSettings } from './settings.js';

export function mapOrder(row) {
  return {
    id: row.id,
    invoiceNo: row.invoice_no || '',
    customerId: row.customer_id,
    customer: row.customer_name,
    phone: row.phone,
    branch: row.branch_id,
    items: JSON.parse(row.items_json || '[]'),
    status: row.status,
    payment: row.payment,
    paid: Boolean(row.paid),
    subtotal: row.subtotal,
    discount: row.discount,
    serviceCharge: row.service_charge ?? 0,
    tax: row.tax ?? 0,
    grandTotal: row.grand_total ?? row.amount,
    amount: row.amount,
    paymentReceived: row.payment_received,
    change: row.change_amount,
    paymentRef: row.payment_ref || '',
    refundAmount: row.refund_amount ?? 0,
    refundReason: row.refund_reason || '',
    voidedAt: row.voided_at || null,
    closedAt: row.closed_at || null,
    orderType: row.order_type,
    tableNo: row.table_no,
    priority: row.priority,
    source: row.source,
    note: row.note,
    cancelReason: row.cancel_reason,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getState(db) {
  const branches = db.prepare('SELECT id, name FROM branches ORDER BY name').all();
  const menu = db.prepare('SELECT id, name, category, price, active, sku FROM menu ORDER BY category, name').all().map((m) => ({ ...m, active: Boolean(m.active) }));
  const customers = db.prepare('SELECT id, name, phone, address, created_at as createdAt FROM customers ORDER BY created_at DESC').all();
  const orders = db.prepare(`
    SELECT o.*, COALESCE(json_group_array(json_object('id', oi.item_id, 'name', oi.name, 'qty', oi.qty, 'price', oi.price, 'note', oi.note)), '[]') as items_json
    FROM orders o
    LEFT JOIN order_items oi ON oi.order_id = o.id
    GROUP BY o.id
    ORDER BY o.created_at DESC`).all().map(mapOrder);
  const expenses = db.prepare('SELECT id, title, amount, branch_id as branch, created_by as createdBy, created_at as createdAt FROM expenses ORDER BY created_at DESC').all();
  const tables = db.prepare('SELECT id, branch_id as branch, name, seats, active FROM restaurant_tables ORDER BY branch_id, name').all().map((t) => ({ ...t, active: Boolean(t.active) }));
  const payments = db.prepare('SELECT id, order_id as orderId, method, amount, received, change_amount as change, reference, created_by as createdBy, created_at as createdAt FROM payments ORDER BY created_at DESC LIMIT 500').all();
  const metaRows = db.prepare('SELECT key, value FROM app_meta').all();
  const meta = Object.fromEntries(metaRows.map((r) => [r.key, r.value]));
  const settings = getSettings(db);
  return { branches, menu, customers, orders, expenses, tables, payments, settings, meta: { revision: Number(meta.revision || 0), updatedAt: meta.updated_at || now(), lastEvent: meta.last_event || 'Synced' } };
}

export function bumpRevision(db, event) {
  const current = Number(db.prepare('SELECT value FROM app_meta WHERE key = ?').get('revision')?.value || 0);
  const next = current + 1;
  const ts = now();
  db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(String(next), 'revision');
  db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(ts, 'updated_at');
  db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(event, 'last_event');
  return { revision: next, updatedAt: ts, lastEvent: event };
}

export function getPublicMenu(db) {
  const branches = db.prepare('SELECT id, name FROM branches ORDER BY name').all();
  const menu = db.prepare('SELECT id, name, category, price, active FROM menu WHERE active = 1 ORDER BY category, name').all().map((m) => ({ ...m, active: Boolean(m.active) }));
  return { branches, menu };
}
