import { $, $$, escapeHtml } from '../utils.js';
import { APP_NAME, PAGE_LABELS, NAV_ICONS } from '../config.js';
import { api } from '../api.js';
import { toast, confirmModal } from '../ui.js';
import { runtime, activeBranch, branches } from './runtime.js';
import { allowedPages, ensureSessionBranch, syncLivePill, syncOnlinePill } from './helpers.js';
import { nav } from './nav.js';
import { startRealtime, stopRealtime } from './sync.js';
import { saveSession, clearSession } from '../store.js';
import { renderFrontDesk } from '../views/frontdesk.js';
import { renderKitchen } from '../views/kitchen.js';
import { renderOwner } from '../views/owner.js';
import { renderOrders } from '../views/orders.js';
import { renderAccounting } from '../views/accounting.js';
import { renderBranches } from '../views/branches.js';
import { renderAdmin } from '../views/admin.js';
import { openChangePasswordModal } from './modals.js';

const RENDERERS = {
  frontdesk: renderFrontDesk,
  kitchen: renderKitchen,
  owner: renderOwner,
  orders: renderOrders,
  accounting: renderAccounting,
  branches: renderBranches,
  admin: renderAdmin,
};

let escapeBound = false;

export function renderApp(page) {
  if (!runtime.session) return nav.renderLogin();
  if (!runtime.state) return;
  ensureSessionBranch();
  const pages = allowedPages(runtime.session.role);
  runtime.page = pages.includes(page) ? page : pages[0];
  const branch = activeBranch();

  $('#app').innerHTML = `
  <div class="app-shell">
    <aside class="sidebar" id="sidebar">
      <div class="brand" style="display:flex;align-items:center;gap:6px;padding:4px 4px;margin-bottom:2px">
        <div class="brand-mark">R</div>
        <div style="font-weight:800;font-size:13px;letter-spacing:-0.4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${APP_NAME}</div>
        <button class="btn btn-soft" id="toggleCompact" aria-label="Compact sidebar" style="margin-left:auto;padding:4px 6px;font-size:10px">↨</button>
      </div>
      <nav class="nav" id="nav">
        ${pages.map((p) => `<button class="nav-item ${runtime.page === p ? 'active' : ''}" data-page="${p}"><span class="nav-icon">${NAV_ICONS[p]}</span><span class="nav-label">${PAGE_LABELS[p]}</span><span class="nav-indicator"></span></button>`).join('')}
      </nav>
      <div class="sidebar-foot">
        <div class="sync-status">
          <div class="sync-pill" id="onlinePill"><span class="online-dot"></span><span class="label">Online</span></div>
          <div class="sync-pill" id="syncPill" title="Live sync status"><span class="sync-dot"></span><span class="label">Live</span></div>
        </div>
        <small>Signed in as <strong>${escapeHtml(runtime.session.name)}</strong></small><br>
        <small>${escapeHtml(runtime.session.role)}${branch ? ` · ${escapeHtml(branch.name)}` : ''}</small>
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-soft" id="installBtn" style="display:none">Install app</button>
          ${runtime.session.role === 'Owner' ? '<button class="btn" id="resetDemoBtn">Reset demo</button>' : ''}
          <button class="btn" id="changePasswordBtn">Password</button>
          <button class="btn" id="logoutBtn">Logout</button>
        </div>
      </div>
    </aside>
    <section class="content">
      <div class="mobile-bar">
        <button class="hamburger" id="hamburgerBtn" aria-label="Open menu"><span></span><span></span><span></span></button>
        <div class="mobile-brand"><div class="brand-mark">R</div><span>ROMS</span></div>
        <div class="sync-pill" id="syncPillMobile" title="Live sync status"><span class="sync-dot"></span><span class="label">Live</span></div>
      </div>
      <div class="topbar">
        <div style="display:flex;align-items:center;gap:10px">
          <button class="hamburger desktop-hamburger" id="hamburgerBtnDesktop" aria-label="Toggle menu"><span></span><span></span><span></span></button>
          <div>
            <h2 id="pageTitle">${PAGE_LABELS[runtime.page]}</h2>
            <p id="pageSub">${subtitle(runtime.page)}</p>
          </div>
        </div>
        <div class="toolbar">
          <div class="pill">Branch: ${escapeHtml(branch?.name || 'No branch')}</div>
          <div class="pill">${new Date().toLocaleDateString()}</div>
        </div>
      </div>
      <div id="page" class="page"></div>
    </section>
  </div>
  <div class="sidebar-backdrop" id="sidebarBackdrop"></div>`;

  bindShellEvents();
  syncOnlinePill();
  syncLivePill();
  setupInstallButton();
  renderPage(runtime.page);
}

function bindShellEvents() {
  $$('#nav [data-page]').forEach((button) => button.addEventListener('click', () => {
    nav.navigate(button.dataset.page);
    closeSidebar();
  }));
  const hamburger = $('#hamburgerBtn');
  const backdrop = $('#sidebarBackdrop');
  const toggleSidebar = () => {
    const sidebar = $('#sidebar');
    const open = sidebar.classList.toggle('open');
    backdrop.classList.toggle('open', open);
    document.body.style.overflow = open ? 'hidden' : '';
  };
  hamburger?.addEventListener('click', toggleSidebar);
  const hamburgerDesktop = $('#hamburgerBtnDesktop');
  hamburgerDesktop?.addEventListener('click', toggleSidebar);
  backdrop?.addEventListener('click', closeSidebar);
  const toggleCompact = $('#toggleCompact');
  if (toggleCompact) {
    toggleCompact.addEventListener('click', () => {
      $('#sidebar')?.classList.toggle('compact');
    });
  }
  if (!escapeBound) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSidebar();
    });
    escapeBound = true;
  }
  function closeSidebar() {
    $('#sidebar')?.classList.remove('open');
    backdrop?.classList.remove('open');
    document.body.style.overflow = '';
  }
  $('#logoutBtn').onclick = async () => {
    try { await api.logout(); } catch {}
    stopRealtime();
    clearSession();
    runtime.session = null;
    runtime.page = null;
    nav.renderLogin();
  };
  $('#changePasswordBtn').onclick = openChangePasswordModal;
  const resetBtn = $('#resetDemoBtn');
  if (resetBtn) resetBtn.onclick = async () => {
    const ok = await confirmModal({ title: 'Reset demo data', message: 'This clears orders, customers, and expenses on the server and restores default demo data. All users will be signed out.', confirmLabel: 'Reset', danger: true });
    if (!ok) return;
    try {
      await api.resetDemo();
      stopRealtime();
      clearSession();
      runtime.session = null;
      toast('Demo data reset. Please sign in again.');
      nav.renderLogin();
    } catch (error) {
      toast(error.message || 'Reset failed');
    }
  };
}

function renderPage(page) {
  const render = RENDERERS[page] || renderFrontDesk;
  render();
}

export function subtitle(page) {
  const map = {
    frontdesk: 'Take orders, collect payment, and send tickets to the kitchen.',
    kitchen: 'Track active tickets and move them from new to ready.',
    owner: 'Monitor revenue, profit, and branch performance.',
    orders: 'Review and update every order across the workflow.',
    accounting: 'Track payments, outstanding balances, and expenses.',
    branches: 'Compare branch activity and switch active branch.',
    admin: 'Manage users, settings, menu, and audit logs.',
  };
  return map[page] || 'ROMS operations.';
}

export function setupInstallButton() {
  const button = $('#installBtn');
  if (!button) return;
  button.style.display = runtime.installPrompt ? 'inline-flex' : 'none';
  button.onclick = async () => {
    if (!runtime.installPrompt) return;
    runtime.installPrompt.prompt();
    await runtime.installPrompt.userChoice;
    runtime.installPrompt = null;
    setupInstallButton();
  };
}
