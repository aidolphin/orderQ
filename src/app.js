import { $, $$ } from './utils.js';
import { api } from './api.js';
import { clearSession, loadSession, saveSession } from './store.js';
import { toast } from './ui.js';
import { runtime, branches } from './app/runtime.js';
import { nav } from './app/nav.js';
import { allowedPages, ensureSessionBranch, syncLivePill, syncOnlinePill } from './app/helpers.js';
import { refreshState, startRealtime, stopRealtime, syncNow, rerender } from './app/sync.js';
import { renderLogin } from './views/login.js';
import { renderApp, setupInstallButton } from './app/shell.js';
import { renderCustomerOrder } from './views/customer.js';

nav.renderLogin = renderLogin;
nav.renderApp = (page) => renderApp(page || runtime.page || allowedPages(runtime.session?.role)[0]);
nav.renderCustomerOrder = renderCustomerOrder;
nav.refreshState = refreshState;
nav.syncNow = syncNow;
nav.startRealtime = startRealtime;
nav.stopRealtime = stopRealtime;
nav.navigate = navigate;
nav.rerender = rerender;

function ensureSession() {
  if (!runtime.session) return false;
  if (!runtime.state) return true;
  ensureSessionBranch();
  saveSession(runtime.session);
  return true;
}

let navigating = false;
function navigate(page) {
  if (navigating) return;
  if (page === 'customer' || location.hash === '#customer') return void renderCustomerOrder();
  if (!ensureSession()) return renderLogin();
  const pages = allowedPages(runtime.session.role);
  runtime.page = pages.includes(page) ? page : pages[0];
  const pageEl = $('#page');
  if (pageEl && pageEl.parentElement) {
    navigating = true;
    pageEl.classList.remove('page');
    pageEl.classList.add('exit');
    setTimeout(() => {
      pageEl.classList.remove('exit');
      renderApp(runtime.page);
      navigating = false;
    }, 180);
  } else {
    renderApp(runtime.page);
  }
}

function bindGlobalSync() {
  if (bindGlobalSync.done) return;
  bindGlobalSync.done = true;
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#customer' && runtime.customer?.trackingTimer) {
      clearInterval(runtime.customer.trackingTimer);
      runtime.customer.trackingTimer = null;
    }
    if (location.hash === '#customer') void renderCustomerOrder();
    else if (runtime.session) navigate(runtime.page || allowedPages(runtime.session.role)[0]);
    else renderLogin();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && runtime.session) void syncNow('Refreshed', { toastOnChange: false });
  });
  window.addEventListener('online', () => { syncOnlinePill(); if (runtime.session) void syncNow('Back online', { toastOnChange: true }); });
  window.addEventListener('offline', () => { syncOnlinePill(); toast('Offline: changes will fail until reconnected'); });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    runtime.installPrompt = event;
    setupInstallButton();
  });
}

async function bootstrap() {
  bindGlobalSync();
  if (location.hash === '#customer') {
    await renderCustomerOrder();
    return;
  }
  try {
    const me = await api.me();
    if (me?.user) {
      const cached = loadSession() || {};
      runtime.session = { ...cached, ...me.user, branch: cached.branch || null };
      saveSession(runtime.session);
    } else {
      runtime.session = null;
      clearSession();
    }
  } catch {
    // offline/server unavailable - fall back to cached session for shell render
  }

  if (runtime.session) {
    try {
      await refreshState();
      if (!runtime.session.branch) runtime.session.branch = branches()[0]?.id || null;
      ensureSessionBranch();
      saveSession(runtime.session);
      startRealtime();
      navigate(allowedPages(runtime.session.role)[0]);
    } catch (error) {
      console.error(error);
      renderLogin('Unable to connect to server. Check connection and try again.');
    }
  } else {
    renderLogin();
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => console.error('SW registration failed', error));
  });
}

bootstrap();
