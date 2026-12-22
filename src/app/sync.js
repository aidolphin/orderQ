import { api } from '../api.js';
import { getStateSignature, loadState } from '../store.js';
import { toast } from '../ui.js';
import { runtime } from './runtime.js';
import { nav } from './nav.js';
import { syncLivePill } from './helpers.js';

export async function refreshState() {
  const next = await loadState();
  const signature = getStateSignature(next);
  const changed = signature !== runtime.sync.lastSignature;
  runtime.state = next;
  runtime.sync.lastSignature = signature;
  if (changed) runtime.sync.flash = true;
  return { changed, state: next };
}

export function rerender(sourceEvent = '') {
  if (location.hash === '#customer') { void nav.renderCustomerOrder(); return; }
  if (runtime.session) return nav.renderApp(runtime.page);
  return nav.renderLogin();
}

export async function syncNow(sourceEvent = 'Updated', { toastOnChange = false } = {}) {
  try {
    const { changed } = await refreshState();
    if (!changed) return;
    rerender(sourceEvent);
    if (toastOnChange && sourceEvent) toast(`Live update: ${sourceEvent}`);
  } catch (error) {
    if (!toastOnChange) console.warn('Sync failed', error);
  }
}

export function stopRealtime() {
  if (runtime.sync.es) { runtime.sync.es.close(); runtime.sync.es = null; }
  if (runtime.sync.polling) { clearInterval(runtime.sync.polling); runtime.sync.polling = null; }
  if (runtime.customer?.trackingTimer) { clearInterval(runtime.customer.trackingTimer); runtime.customer.trackingTimer = null; }
}

export function startRealtime() {
  stopRealtime();
  if (!runtime.session) return;
  try {
    const es = new EventSource(api.eventsUrl());
    runtime.sync.es = es;
    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data || '{}');
        if (payload.type === 'sync') syncNow(payload.event || 'Updated', { toastOnChange: true });
      } catch {}
    };
    es.onerror = () => {
      // browser auto-reconnects; polling fallback below covers gaps
    };
  } catch (error) {
    console.warn('SSE unavailable', error);
  }
  runtime.sync.polling = setInterval(() => {
    if (document.visibilityState === 'visible') syncNow('Updated', { toastOnChange: false });
  }, 5000);
}

export function updateLivePill() { syncLivePill(); }
