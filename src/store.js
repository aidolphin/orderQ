import { api } from './api.js';

const SESSION_KEY = 'roms_session_cache';
const listeners = new Set();
let state = null;

export const SYNC_CHANNEL = 'roms-sync';

function normalizeState(raw) {
  return {
    schemaVersion: 2,
    branches: Array.isArray(raw?.branches) ? raw.branches : [],
    menu: Array.isArray(raw?.menu) ? raw.menu : [],
    customers: Array.isArray(raw?.customers) ? raw.customers : [],
    orders: Array.isArray(raw?.orders) ? raw.orders : [],
    expenses: Array.isArray(raw?.expenses) ? raw.expenses : [],
    tables: Array.isArray(raw?.tables) ? raw.tables : [],
    payments: Array.isArray(raw?.payments) ? raw.payments : [],
    settings: raw?.settings && typeof raw.settings === 'object' ? raw.settings : { serviceChargePct: 10, vatPct: 13, currency: 'NPR', invoicePrefix: 'INV' },
    meta: raw?.meta || { revision: 0, updatedAt: new Date().toISOString(), lastEvent: 'Synced' },
  };
}

export function getState() {
  return state;
}

export function setState(next) {
  state = normalizeState(next);
  for (const listener of listeners) listener(state);
  return state;
}

export async function loadState() {
  const next = await api.state();
  return setState(next);
}

export function saveState() {
  // server-authoritative; no-op
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}
export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}
export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export function touchState(nextState, event = 'Updated') {
  return {
    ...nextState,
    meta: {
      revision: Number(nextState?.meta?.revision || 0),
      updatedAt: new Date().toISOString(),
      lastEvent: event,
    },
  };
}

export function getStateSignature(s) {
  return `${s?.meta?.revision || 0}:${s?.meta?.updatedAt || ''}`;
}

export async function resetDemoData() {
  await api.resetDemo();
  return loadState();
}
