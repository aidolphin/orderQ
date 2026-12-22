import { $, $$, branchName, escapeHtml, fmtTime, money } from '../utils.js';
import { ORDER_STATUS, ROLE_PAGES } from '../config.js';
import { runtime, branches } from './runtime.js';

export function allowedPages(role) { return ROLE_PAGES[role] || []; }

export function statusClass(status) {
  return `status-${String(status).toLowerCase().replaceAll(' ', '-')}`;
}

export function orderAgeMinutes(order) {
  const created = new Date(order.createdAt).getTime();
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.floor((Date.now() - created) / 60000));
}

export function ageBadge(order) {
  const mins = orderAgeMinutes(order);
  const tone = mins >= 20 ? 'danger' : mins >= 10 ? 'warn' : 'ok';
  const label = mins < 1 ? 'Just now' : `${mins} min`;
  return `<span class="age-badge ${tone}">${label}</span>`;
}

export function cartLines() {
  return Object.entries(runtime.cart)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => {
      const item = runtime.state?.menu?.find((menuItem) => menuItem.id === id);
      if (!item) return null;
      const note = runtime.cartNotes?.[id] || '';
      return { ...item, qty, note, lineTotal: item.price * qty };
    })
    .filter(Boolean);
}

export function customerCartLines() {
  return Object.entries(runtime.customer.cart)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => {
      const item = (runtime.publicMenu?.menu || []).find((menuItem) => menuItem.id === id);
      if (!item) return null;
      return { ...item, qty, lineTotal: item.price * qty };
    })
    .filter(Boolean);
}

export function getFrontdeskDraft() {
  runtime.frontdesk = runtime.frontdesk || { tableNo: '', discount: 0, cashReceived: '', priority: 'Normal', note: '' };
  return runtime.frontdesk;
}

export function ensureSessionBranch() {
  if (!runtime.session) return;
  const list = branches();
  if (!list.some((b) => b.id === runtime.session.branch)) {
    runtime.session.branch = list[0]?.id || null;
  }
}

export function syncOnlinePill() {
  const el = $('#onlinePill');
  if (!el) return;
  el.textContent = navigator.onLine ? 'Online' : 'Offline';
  el.style.borderColor = navigator.onLine ? '' : '#f59e0b';
}

export function syncLivePill() {
  const el = $('#livePill');
  if (!el) return;
  const t = runtime.state?.meta?.updatedAt ? fmtTime(runtime.state.meta.updatedAt) : '—';
  const label = runtime.state?.meta?.lastEvent || 'Live';
  const flash = runtime.sync.flash ? ' flash' : '';
  el.className = `live-pill${flash}`;
  el.innerHTML = `<span class="dot" aria-hidden="true"></span><span>${escapeHtml(label)} · ${escapeHtml(t)}</span>`;
  if (runtime.sync.flash) {
    runtime.sync.flash = false;
    setTimeout(() => { el.classList.remove('flash'); }, 700);
  }
}

export function branchLabel(id) { return branchName(branches(), id); }

export function activeOrderCountForBranch(branchId) {
  return (runtime.state?.orders || []).filter((o) => o.branch === branchId && ![ORDER_STATUS.COMPLETED, ORDER_STATUS.CANCELLED].includes(o.status)).length;
}

export function moneyOrZero(v) { return money(v || 0); }
