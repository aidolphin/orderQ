import { $, escapeHtml } from '../utils.js';
import { APP_NAME } from '../config.js';
import { api } from '../api.js';
import { toast } from '../ui.js';
import { runtime, branches } from '../app/runtime.js';
import { saveSession } from '../store.js';
import { nav } from '../app/nav.js';
import { refreshState, startRealtime } from '../app/sync.js';
import { allowedPages, ensureSessionBranch } from '../app/helpers.js';

export function renderLogin(message = '') {
  $('#app').innerHTML = `
  <main class="login-shell">
    <section class="login-card">
      <div class="brand"><div class="brand-mark">R</div><div><h1>${APP_NAME}</h1><p>Restaurant Order Management System</p></div></div>
      ${message ? `<div class="notice warning" style="margin-bottom:12px">${escapeHtml(message)}</div>` : ''}
      <form id="loginForm">
        <div class="field"><label for="username">Username</label><input id="username" autocomplete="username" placeholder="frontdesk" required></div>
        <div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" placeholder="1234" required></div>
        <button class="btn btn-primary" id="loginBtn" style="width:100%" type="submit">Staff sign in</button>
      </form>
      <button class="btn btn-soft" id="customerModeBtn" style="width:100%;margin-top:10px">Order as Customer (self-order)</button>
      <div class="demo-note"><strong>Default accounts</strong><br>frontdesk / 1234 · kitchen / 1234 · owner / 1234 · accountant / 1234</div>
      <p class="demo-note" style="margin-top:10px">Production mode: data is stored on the server database. Use HTTPS and change default passwords before real use.</p>
    </section>
  </main>`;
  $('#loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const btn = $('#loginBtn');
    btn.disabled = true;
    try {
      const username = $('#username').value.trim();
      const password = $('#password').value;
      const result = await api.login(username, password);
      runtime.session = { ...result.user, branch: runtime.session?.branch || null };
      saveSession(runtime.session);
      await refreshState();
      if (!runtime.session?.branch) runtime.session.branch = branches()[0]?.id || null;
      ensureSessionBranch();
      saveSession(runtime.session);
      startRealtime();
      location.hash = '';
      nav.navigate(allowedPages(runtime.session.role)[0]);
    } catch (error) {
      toast(error.message || 'Login failed');
    } finally {
      btn.disabled = false;
    }
  });
  $('#customerModeBtn').onclick = () => { location.hash = 'customer'; void nav.renderCustomerOrder(); };
}
