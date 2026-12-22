import { loadSession } from '../store.js';

export const runtime = {
  state: null,
  session: loadSession(),
  page: null,
  cart: {},
  cartNotes: {},
  selectedCustomer: null,
  installPrompt: null,
  filters: { orderStatus: 'All', orderQuery: '', customerQuery: '' },
  sync: { lastSignature: '', es: null, flash: false, polling: null },
  heldOrders: [],
  frontdesk: { tableNo: '', discount: 0, cashReceived: '', priority: 'Normal', note: '' },
  customer: { cart: {}, branch: '', type: 'Dine-in', menuQuery: '', menuCategory: 'All', name: '', phone: '', note: '', placedOrderId: null, payment: 'Pay at counter' },
  publicMenu: null,
};

export function branches() { return runtime.state?.branches || []; }
export function menuItems() { return runtime.state?.menu || []; }
export function orders() { return runtime.state?.orders || []; }
export function customers() { return runtime.state?.customers || []; }
export function expenses() { return runtime.state?.expenses || []; }
export function activeBranch() {
  return branches().find((b) => b.id === runtime.session?.branch) || branches()[0] || null;
}
