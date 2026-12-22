import { ORDER_STATUS } from '../config.js';
import { uid, nowISO } from '../utils.js';

const NEXT_STATUS = {
  [ORDER_STATUS.NEW]: ORDER_STATUS.PREPARING,
  [ORDER_STATUS.PREPARING]: ORDER_STATUS.READY,
  [ORDER_STATUS.READY]: ORDER_STATUS.COMPLETED,
};

function roundMoney(value) {
  const n = Number(value || 0);
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function createOrder(state, {
  customer,
  lines,
  payment,
  paid,
  branch,
  note,
  orderType = 'Dine-in',
  tableNo = '',
  discount = 0,
  priority = 'Normal',
  paymentReceived = null,
  source = 'Front Desk',
  createdBy = '',
}) {
  if (!customer) throw new Error('Select a customer first');
  if (!lines.length) throw new Error('Add at least one menu item');

  const subtotal = roundMoney(lines.reduce((sum, line) => sum + Number(line.price || 0) * Number(line.qty || 0), 0));
  const safeDiscount = Math.min(subtotal, Math.max(0, roundMoney(discount)));
  const total = roundMoney(subtotal - safeDiscount);
  const received = paymentReceived === null || paymentReceived === '' ? null : roundMoney(paymentReceived);
  if (payment === 'Cash' && received !== null && received < total) {
    throw new Error('Cash received is less than total');
  }
  const change = received !== null ? roundMoney(received - total) : null;

  const order = {
    id: uid('ORD'),
    customer: customer.name,
    customerId: customer.id || null,
    phone: customer.phone || '',
    items: lines.map((line) => ({
      name: line.name,
      qty: Number(line.qty || 0),
      price: roundMoney(line.price),
      note: (line.note || '').trim(),
    })),
    subtotal,
    discount: safeDiscount,
    amount: total,
    status: ORDER_STATUS.NEW,
    payment,
    paid: Boolean(paid),
    paymentReceived: received,
    change,
    branch,
    note: (note || '').trim(),
    orderType,
    tableNo: (tableNo || '').trim(),
    priority,
    source,
    createdBy,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
  return { nextState: { ...state, orders: [order, ...state.orders] }, order };
}

export function advanceOrder(state, orderId) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return { nextState: state, order: null };
  const next = NEXT_STATUS[order.status];
  if (!next) return { nextState: state, order };
  const updated = { ...order, status: next, updatedAt: nowISO() };
  return {
    nextState: { ...state, orders: state.orders.map((o) => (o.id === orderId ? updated : o)) },
    order: updated,
  };
}

export function setOrderStatus(state, orderId, status) {
  return {
    ...state,
    orders: state.orders.map((o) => (o.id === orderId ? { ...o, status, updatedAt: nowISO() } : o)),
  };
}

export function markOrderPaid(state, orderId, method, received = null) {
  return {
    ...state,
    orders: state.orders.map((o) => {
      if (o.id !== orderId) return o;
      const amount = Number(o.amount || 0);
      const paymentReceived = received === null || received === '' ? (o.paymentReceived ?? amount) : roundMoney(received);
      return {
        ...o,
        paid: true,
        payment: method,
        paymentReceived,
        change: paymentReceived !== null ? roundMoney(paymentReceived - amount) : o.change ?? null,
        updatedAt: nowISO(),
      };
    }),
  };
}

export function cancelOrder(state, orderId, reason = '') {
  return {
    ...state,
    orders: state.orders.map((o) => (o.id === orderId ? { ...o, status: 'Cancelled', cancelReason: reason, updatedAt: nowISO() } : o)),
  };
}

export function getOrderMetrics(state, branchId = null) {
  const orders = (branchId ? state.orders.filter((o) => o.branch === branchId) : state.orders).filter((o) => o.status !== 'Cancelled');
  const expenses = branchId ? state.expenses.filter((e) => e.branch === branchId) : state.expenses;
  const paid = orders.filter((o) => o.paid);
  const revenue = roundMoney(paid.reduce((sum, o) => sum + Number(o.amount || 0), 0));
  const cash = roundMoney(paid.filter((o) => o.payment === 'Cash').reduce((sum, o) => sum + Number(o.amount || 0), 0));
  const online = roundMoney(paid.filter((o) => o.payment === 'Online').reduce((sum, o) => sum + Number(o.amount || 0), 0));
  const expenseTotal = roundMoney(expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0));
  return {
    orders: orders.length,
    revenue,
    cash,
    online,
    expenses: expenseTotal,
    profit: roundMoney(revenue - expenseTotal),
    pending: orders.filter((o) => !o.paid).length,
  };
}
