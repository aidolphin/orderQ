import { $, $$, escapeHtml, fmtDateTime } from '../utils.js';
import { api } from '../api.js';
import { toast } from '../ui.js';
import { runtime, branches } from '../app/runtime.js';
import { syncNow } from '../app/sync.js';

export async function renderAdmin() {
  $('#page').innerHTML = `
    <div class="grid grid-2" style="align-items:start">
      <section class="card">
        <div class="section-title"><div><h3 style="margin:0">Users & Roles</h3><small style="color:var(--muted)">Owner-managed access</small></div><button class="btn btn-soft" id="refreshUsersBtn">Refresh</button></div>
        <form id="newUserForm" class="grid grid-2 compact-grid">
          <div class="field"><label>Name</label><input id="nuName" class="search" required></div>
          <div class="field"><label>Username</label><input id="nuUsername" class="search" required></div>
          <div class="field"><label>Role</label><select id="nuRole" class="search"><option>Front Desk</option><option>Kitchen</option><option>Accountant</option><option>Owner</option></select></div>
          <div class="field"><label>Temp password</label><input id="nuPassword" class="search" type="password" minlength="8" required></div>
          <div style="grid-column:1/-1"><button class="btn btn-primary" type="submit">Create user</button></div>
        </form>
        <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>User</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody id="usersBody"><tr><td colspan="4"><div class="empty">Loading…</div></td></tr></tbody></table></div>
      </section>

      <section class="card">
        <div class="section-title"><div><h3 style="margin:0">Operational Settings</h3><small style="color:var(--muted)">Taxes and invoice defaults</small></div></div>
        <form id="settingsForm" class="grid grid-2 compact-grid">
          <div class="field"><label>Service charge %</label><input id="setService" class="search" type="number" min="0" max="100" step="0.01"></div>
          <div class="field"><label>VAT %</label><input id="setVat" class="search" type="number" min="0" max="100" step="0.01"></div>
          <div class="field"><label>Currency</label><input id="setCurrency" class="search" maxlength="10"></div>
          <div class="field"><label>Invoice prefix</label><input id="setInvoicePrefix" class="search" maxlength="12"></div>
          <div style="grid-column:1/-1"><button class="btn btn-primary" type="submit">Save settings</button></div>
        </form>
        <div class="notice" style="margin-top:12px"><strong>Production notes</strong><br>Set <code>ALLOW_DEMO_RESET=false</code>, run behind HTTPS, configure backups of <code>DB_PATH</code>, and change default passwords.</div>
      </section>
    </div>

    <div class="grid grid-2" style="margin-top:16px;align-items:start">
      <section class="card">
        <div class="section-title"><div><h3 style="margin:0">Menu & Pricing</h3><small style="color:var(--muted)">Quick add/update</small></div></div>
        <form id="menuForm" class="grid grid-2 compact-grid">
          <input type="hidden" id="menuId">
          <div class="field"><label>Name</label><input id="menuName" class="search" required></div>
          <div class="field"><label>Category</label><input id="menuCategory" class="search" required></div>
          <div class="field"><label>Price</label><input id="menuPrice" class="search" type="number" min="0" step="0.01" required></div>
          <div class="field"><label>SKU (optional)</label><input id="menuSku" class="search"></div>
          <div style="grid-column:1/-1" class="toolbar"><button class="btn btn-primary" type="submit">Save item</button><button class="btn" type="button" id="menuClear">Clear</button></div>
        </form>
        <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Item</th><th>Price</th><th></th></tr></thead><tbody id="menuBody"></tbody></table></div>
      </section>

      <section class="card">
        <div class="section-title"><div><h3 style="margin:0">Tables & Branches</h3><small style="color:var(--muted)">Basic floor setup</small></div></div>
        <form id="branchForm" class="toolbar" style="margin-bottom:10px"><input id="branchName" class="search" placeholder="New branch name" style="flex:1"><button class="btn btn-soft" type="submit">Add branch</button></form>
        <form id="tableForm" class="grid grid-3 compact-grid">
          <div class="field"><label>Branch</label><select id="tableBranch" class="search">${branches().map((b)=>`<option value="${b.id}">${escapeHtml(b.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Table name</label><input id="tableName" class="search" placeholder="T-1" required></div>
          <div class="field"><label>Seats</label><input id="tableSeats" class="search" type="number" min="1" value="4"></div>
          <div style="grid-column:1/-1"><button class="btn btn-soft" type="submit">Add table</button></div>
        </form>
        <div id="tablesWrap" style="margin-top:12px"></div>
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="section-title"><div><h3 style="margin:0">Audit Log</h3><small style="color:var(--muted)">Recent sensitive actions</small></div><button class="btn" id="refreshAuditBtn">Refresh</button></div>
      <div class="table-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th></tr></thead><tbody id="auditBody"><tr><td colspan="4"><div class="empty">Loading…</div></td></tr></tbody></table></div>
    </section>`;

  bindAdmin();
  await Promise.all([loadUsers(), loadSettings(), loadAudit()]);
  renderMenuAdmin();
  renderTablesAdmin();
}

function bindAdmin() {
  $('#newUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.createUser({ name: $('#nuName').value.trim(), username: $('#nuUsername').value.trim(), role: $('#nuRole').value, password: $('#nuPassword').value });
      toast('User created');
      e.target.reset();
      await loadUsers();
    } catch (err) { toast(err.message || 'Could not create user'); }
  });
  $('#refreshUsersBtn').onclick = loadUsers;
  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.updateSettings({ serviceChargePct: Number($('#setService').value), vatPct: Number($('#setVat').value), currency: $('#setCurrency').value.trim(), invoicePrefix: $('#setInvoicePrefix').value.trim() });
      toast('Settings saved');
      await syncNow('Settings updated', { toastOnChange: false });
    } catch (err) { toast(err.message || 'Could not save settings'); }
  });
  $('#menuForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = { name: $('#menuName').value.trim(), category: $('#menuCategory').value.trim(), price: Number($('#menuPrice').value), sku: $('#menuSku').value.trim() };
    const id = $('#menuId').value.trim();
    try {
      if (id) await api.updateMenuItem(id, payload);
      else await api.createMenuItem(payload);
      toast(id ? 'Menu item updated' : 'Menu item created');
      $('#menuForm').reset(); $('#menuId').value = '';
      await syncNow('Menu updated', { toastOnChange: false });
      renderMenuAdmin();
    } catch (err) { toast(err.message || 'Could not save menu item'); }
  });
  $('#menuClear').onclick = () => { $('#menuForm').reset(); $('#menuId').value = ''; };
  $('#branchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#branchName').value.trim();
    if (!name) return;
    try { await api.createBranch({ name }); $('#branchName').value = ''; toast('Branch created'); await syncNow('Branch created', { toastOnChange: false }); renderAdmin(); } catch (err) { toast(err.message || 'Could not create branch'); }
  });
  $('#tableForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.createTable({ branch: $('#tableBranch').value, name: $('#tableName').value.trim(), seats: Number($('#tableSeats').value || 4) });
      toast('Table created'); $('#tableName').value = ''; await syncNow('Table created', { toastOnChange: false }); renderTablesAdmin();
    } catch (err) { toast(err.message || 'Could not create table'); }
  });
  $('#refreshAuditBtn').onclick = loadAudit;
}

async function loadUsers() {
  const body = $('#usersBody');
  try {
    const { users } = await api.users();
    body.innerHTML = users.map((u) => `
      <tr>
        <td><strong>${escapeHtml(u.name)}</strong><br><small style="color:var(--muted)">${escapeHtml(u.username)}</small></td>
        <td>${escapeHtml(u.role)}</td>
        <td>${u.active ? '<span class="pill">Active</span>' : '<span class="pill" style="background:#fee2e2">Disabled</span>'}</td>
        <td class="toolbar">
          <button class="btn" data-toggle-user="${u.id}" data-active="${u.active ? '1' : '0'}">${u.active ? 'Disable' : 'Enable'}</button>
          <button class="btn" data-reset-user="${u.id}">Reset PW</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="4"><div class="empty">No users.</div></td></tr>';
    $$('[data-toggle-user]').forEach((btn) => btn.addEventListener('click', async () => {
      try { await api.updateUser(btn.dataset.toggleUser, { active: btn.dataset.active !== '1' }); toast('User updated'); await loadUsers(); } catch (err) { toast(err.message || 'Update failed'); }
    }));
    $$('[data-reset-user]').forEach((btn) => btn.addEventListener('click', async () => {
      const pw = window.prompt('New password (min 8 chars)');
      if (!pw) return;
      try { await api.updateUser(btn.dataset.resetUser, { password: pw }); toast('Password reset'); } catch (err) { toast(err.message || 'Reset failed'); }
    }));
  } catch (err) {
    body.innerHTML = `<tr><td colspan="4"><div class="empty">${escapeHtml(err.message || 'Unable to load users')}</div></td></tr>`;
  }
}

async function loadSettings() {
  try {
    const { settings } = await api.settings();
    $('#setService').value = settings.serviceChargePct ?? 10;
    $('#setVat').value = settings.vatPct ?? 13;
    $('#setCurrency').value = settings.currency || 'NPR';
    $('#setInvoicePrefix').value = settings.invoicePrefix || 'INV';
  } catch {}
}

function renderMenuAdmin() {
  const body = $('#menuBody');
  const items = runtime.state?.menu || [];
  body.innerHTML = items.map((m) => `
    <tr>
      <td><strong>${escapeHtml(m.name)}</strong><br><small style="color:var(--muted)">${escapeHtml(m.category)}${m.active ? '' : ' · inactive'}</small></td>
      <td>${Number(m.price).toLocaleString('en-IN')}</td>
      <td class="toolbar"><button class="btn" data-edit-menu="${m.id}">Edit</button><button class="btn" data-toggle-menu="${m.id}" data-active="${m.active ? '1':'0'}">${m.active ? 'Hide' : 'Show'}</button></td>
    </tr>`).join('') || '<tr><td colspan="3"><div class="empty">No menu items.</div></td></tr>';
  $$('[data-edit-menu]').forEach((btn) => btn.addEventListener('click', () => {
    const m = items.find((x) => x.id === btn.dataset.editMenu);
    if (!m) return;
    $('#menuId').value = m.id; $('#menuName').value = m.name; $('#menuCategory').value = m.category; $('#menuPrice').value = m.price; $('#menuSku').value = m.sku || '';
  }));
  $$('[data-toggle-menu]').forEach((btn) => btn.addEventListener('click', async () => {
    try { await api.updateMenuItem(btn.dataset.toggleMenu, { active: btn.dataset.active !== '1' }); await syncNow('Menu updated', { toastOnChange: false }); renderMenuAdmin(); } catch (err) { toast(err.message || 'Update failed'); }
  }));
}

function renderTablesAdmin() {
  const wrap = $('#tablesWrap');
  const tables = runtime.state?.tables || [];
  if (!tables.length) { wrap.innerHTML = '<div class="empty">No tables configured yet.</div>'; return; }
  wrap.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Table</th><th>Branch</th><th>Seats</th><th></th></tr></thead><tbody>
    ${tables.map((t) => `<tr><td>${escapeHtml(t.name)}${t.active ? '' : ' <small style="color:var(--muted)">(inactive)</small>'}</td><td>${escapeHtml((branches().find((b)=>b.id===t.branch)||{}).name || t.branch)}</td><td>${t.seats}</td><td><button class="btn" data-toggle-table="${t.id}" data-active="${t.active ? '1':'0'}">${t.active ? 'Disable' : 'Enable'}</button></td></tr>`).join('')}
  </tbody></table></div>`;
  $$('[data-toggle-table]').forEach((btn) => btn.addEventListener('click', async () => {
    try { await api.updateTable(btn.dataset.toggleTable, { active: btn.dataset.active !== '1' }); await syncNow('Table updated', { toastOnChange: false }); renderTablesAdmin(); } catch (err) { toast(err.message || 'Update failed'); }
  }));
}

async function loadAudit() {
  const body = $('#auditBody');
  try {
    const { audit } = await api.audit(80);
    body.innerHTML = (audit || []).map((a) => `<tr><td>${escapeHtml(fmtDateTime(a.at))}</td><td>${escapeHtml(a.username || 'system')}<br><small style="color:var(--muted)">${escapeHtml(a.role || '')}</small></td><td>${escapeHtml(a.action)}</td><td>${escapeHtml(a.entityType || '')} ${escapeHtml(a.entityId || '')}</td></tr>`).join('') || '<tr><td colspan="4"><div class="empty">No audit entries.</div></td></tr>';
  } catch (err) {
    body.innerHTML = `<tr><td colspan="4"><div class="empty">${escapeHtml(err.message || 'Unable to load audit log')}</div></td></tr>`;
  }
}
