import { $, $$, escapeHtml, fmtTime, money, uid } from '../utils.js';
import { ORDER_STATUS } from '../config.js';
import { api } from '../api.js';
import { toast } from '../ui.js';
import { runtime, activeBranch, branches, orders, customers } from '../app/runtime.js';
import { cartLines, getFrontdeskDraft, statusClass } from '../app/helpers.js';
import { nav } from '../app/nav.js';
import { syncNow } from '../app/sync.js';
import { saveSession } from '../store.js';
import { openCustomerModal, openMarkPaidModal, openReceipt } from '../app/modals.js';

export function renderFrontDesk() {
  runtime.filters.menuQuery = runtime.filters.menuQuery || '';
  runtime.filters.menuCategory = runtime.filters.menuCategory || 'All';
  runtime.filters.orderType = runtime.filters.orderType || 'Dine-in';
  const draft = getFrontdeskDraft();
  const activeMenu = runtime.state.menu.filter((item) => item.active !== false);
  const categories = ['All', ...new Set(activeMenu.map((item) => item.category))];
  const branchId = activeBranch()?.id;
  const todays = orders().filter((o) => o.branch === branchId && new Date(o.createdAt).toDateString() === new Date().toDateString() && o.status !== 'Cancelled');
  const todayRevenue = todays.filter((o) => o.paid).reduce((s, o) => s + Number(o.amount || 0), 0);
  const pendingCount = todays.filter((o) => !o.paid).length;
  const activeCount = todays.filter((o) => !['Completed', 'Cancelled'].includes(o.status)).length;

  $('#page').innerHTML = `
  <div class="grid grid-4 frontdesk-metrics">
    <div class="card"><div class="metric-label">Today's orders</div><div class="metric-value">${todays.length}</div><div class="metric-sub">${escapeHtml(activeBranch()?.name || '')}</div></div>
    <div class="card"><div class="metric-label">Collected</div><div class="metric-value">${money(todayRevenue)}</div><div class="metric-sub">Paid today</div></div>
    <div class="card"><div class="metric-label">Unpaid / Active</div><div class="metric-value">${pendingCount} / ${activeCount}</div><div class="metric-sub">Needs settlement / in progress</div></div>
    <div class="card"><div class="metric-label">Active cart</div><div class="metric-value" id="cartMetricCount">0</div><div class="metric-sub">Items ready to send</div></div>
  </div>

  <div class="frontdesk-layout" style="margin-top:16px">
    <section class="card frontdesk-menu-card">
      <div class="section-title">
        <div><h3 style="margin:0">Menu</h3><small style="color:var(--muted)">Select items to build the order</small></div>
        <span class="pill">${activeMenu.length} items</span>
      </div>
      <div class="toolbar" style="margin-bottom:12px">
        <input class="search" id="menuSearch" placeholder="Search menu or category" value="${escapeHtml(runtime.filters.menuQuery)}" style="flex:1;min-width:180px">
      </div>
      <div class="category-tabs" id="categoryTabs">
        ${categories.map((category) => `<button class="tab ${runtime.filters.menuCategory === category ? 'active' : ''}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join('')}
      </div>
      <div class="menu-grid" id="menuGrid"></div>
    </section>

    <section class="card frontdesk-order-card">
      <div class="section-title"><div><h3 style="margin:0">Current Order</h3><small style="color:var(--muted)">Review before sending to kitchen</small></div><div class="toolbar"><button class="btn" id="holdDraftBtn">Hold</button><button class="btn" id="clearCart">Clear</button></div></div>

      <div class="field">
        <label for="customerSearch">Customer</label>
        <div class="input-row">
          <input class="search" id="customerSearch" placeholder="Search name or phone" value="${escapeHtml(runtime.filters.customerQuery)}">
          <button class="btn btn-soft" id="walkInBtn" type="button">Walk-in</button>
          <button class="btn btn-soft" id="newCustomerBtn" type="button">+ New</button>
        </div>
        <div id="customerResults" style="margin-top:8px"></div>
        <div id="selectedCustomer" style="margin-top:10px"></div>
      </div>

      <div class="grid grid-2 compact-grid">
        <div class="field"><label for="orderType">Order type</label>
          <select id="orderType">
            ${['Dine-in', 'Takeaway', 'Delivery'].map((type) => `<option value="${type}" ${runtime.filters.orderType === type ? 'selected' : ''}>${type}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label for="orderBranch">Branch</label>
          <select id="orderBranch">${branches().map((b) => `<option value="${b.id}" ${b.id === runtime.session?.branch ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}</select>
        </div>
      </div>

      <div class="grid grid-3 compact-grid">
        <div class="field"><label for="tableNo">Table / Ref</label><input id="tableNo" class="search" placeholder="T-4 / Pickup" value="${escapeHtml(draft.tableNo)}"></div>
        <div class="field"><label for="priority">Priority</label><select id="priority" class="search">${['Normal','Rush'].map((p) => `<option value="${p}" ${draft.priority===p?'selected':''}>${p}</option>`).join('')}</select></div>
        <div class="field"><label for="discount">Discount (NPR)</label><input id="discount" class="search" type="number" min="0" step="1" value="${escapeHtml(String(draft.discount ?? 0))}"></div>
      </div>

      <div class="field"><label for="orderNote">Kitchen note</label><textarea id="orderNote" rows="2" placeholder="Less spicy, no onion, allergy info...">${escapeHtml(draft.note || '')}</textarea></div>

      <div class="order-lines" id="cart"></div>

      <div class="order-summary">
        <div class="summary-row"><span>Items</span><strong id="summaryItems">0</strong></div>
        <div class="summary-row"><span>Subtotal</span><strong id="summarySubtotal">${money(0)}</strong></div>
        <div class="summary-row"><span>Discount</span><strong id="summaryDiscount">${money(0)}</strong></div>
        <div class="summary-row"><span>Service charge / VAT</span><strong id="summaryTax">Server calc</strong></div>
        <div class="summary-row total"><span>Total</span><strong id="summaryTotal">${money(0)}</strong></div>
      </div>

      <div class="grid grid-2 compact-grid" style="margin-top:12px">
        <div class="field"><label for="cashReceived">Cash received (optional)</label><input id="cashReceived" class="search" type="number" min="0" step="1" placeholder="Amount received" value="${escapeHtml(String(draft.cashReceived || ''))}"></div>
        <div class="field"><label>Change</label><div class="change-box" id="changeDue">${money(0)}</div></div>
      </div>

      <div class="field" style="margin-top:8px">
        <label>Payment & action</label>
        <div class="action-grid">
          <button class="btn btn-success" id="payCashBtn" disabled>Take Cash &amp; Send</button>
          <button class="btn btn-primary" id="payOnlineBtn" disabled>Take Online &amp; Send</button>
          <button class="btn btn-dark" id="sendUnpaidBtn" disabled>Send to Kitchen (Unpaid)</button>
        </div>
        <small style="color:var(--muted);display:block;margin-top:8px">Creates a live kitchen ticket and printable receipt. Connected to Kitchen, Owner, and Accounting.</small>
      </div>
    </section>
  </div>

  <div class="grid grid-2" style="margin-top:16px">
    <section class="card">
      <div class="section-title"><div><h3 style="margin:0">Live operations</h3><small style="color:var(--muted)">Connected to Kitchen, Owner, Accounting</small></div><span class="pill">Realtime</span></div>
      <div class="status-grid">
        ${[
          ['New', todays.filter((o)=>o.status===ORDER_STATUS.NEW).length, 'status-new'],
          ['Preparing', todays.filter((o)=>o.status===ORDER_STATUS.PREPARING).length, 'status-preparing'],
          ['Ready', todays.filter((o)=>o.status===ORDER_STATUS.READY).length, 'status-ready'],
          ['Completed', todays.filter((o)=>o.status===ORDER_STATUS.COMPLETED).length, 'status-completed'],
        ].map(([label,count,cls]) => `<div class="status-tile"><span class="status ${cls}">${label}</span><strong>${count}</strong></div>`).join('')}
      </div>
    </section>
    <section class="card">
      <div class="section-title"><div><h3 style="margin:0">Recent branch orders</h3><small style="color:var(--muted)">Live activity (includes self-orders)</small></div><div class="toolbar"><button class="btn btn-soft" id="openCustomerOrderBtn">Customer link</button><button class="btn" id="goOrdersBtn">View all</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr></thead><tbody id="recentOrdersBody"></tbody></table></div>
    </section>
  </div>`;

  bindFrontDeskEvents();
  showCustomers();
  renderSelectedCustomer();
  renderMenuGrid();
  renderCart();
  renderRecentOrders();
}

function bindFrontDeskEvents() {
  const draft = getFrontdeskDraft();
  $('#menuSearch').addEventListener('input', (event) => { runtime.filters.menuQuery = event.target.value; renderMenuGrid(); });
  $$('#categoryTabs [data-category]').forEach((button) => button.addEventListener('click', () => { runtime.filters.menuCategory = button.dataset.category; renderFrontDeskKeepInputs(); }));
  $('#customerSearch').addEventListener('input', (event) => { runtime.filters.customerQuery = event.target.value; showCustomers(); });
  $('#clearCart').onclick = clearFrontdeskDraft;
  $('#holdDraftBtn').onclick = holdFrontdeskDraft;
  $('#walkInBtn').onclick = () => { runtime.selectedCustomer = { id: 'walkin', name: 'Walk-in Customer', phone: '', address: '' }; renderSelectedCustomer(); showCustomers(); toast('Walk-in customer selected'); };
  $('#newCustomerBtn').onclick = openCustomerModal;
  $('#orderBranch').addEventListener('change', (event) => { runtime.session.branch = event.target.value; saveSession(runtime.session); renderFrontDesk(); });
  $('#orderType').addEventListener('change', (event) => { runtime.filters.orderType = event.target.value; });
  $('#tableNo').addEventListener('input', (event) => { draft.tableNo = event.target.value; });
  $('#priority').addEventListener('change', (event) => { draft.priority = event.target.value; });
  $('#discount').addEventListener('input', (event) => { draft.discount = Math.max(0, Number(event.target.value || 0)); renderCart(); });
  $('#orderNote').addEventListener('input', (event) => { draft.note = event.target.value; });
  $('#cashReceived').addEventListener('input', (event) => { draft.cashReceived = event.target.value; renderCart(); });
  $('#goOrdersBtn').onclick = () => nav.navigate('orders');
  $('#openCustomerOrderBtn').onclick = async () => {
    const url = `${location.origin}${location.pathname}#customer`;
    try { await navigator.clipboard.writeText(url); toast('Customer order link copied'); }
    catch { window.prompt('Copy customer self-order link:', url); }
    window.open(url, '_blank');
  };
  $('#payCashBtn').onclick = () => submitOrder('Cash', true);
  $('#payOnlineBtn').onclick = () => submitOrder('Online', true);
  $('#sendUnpaidBtn').onclick = () => submitOrder('Pending', false);
}

function renderFrontDeskKeepInputs() {
  const draft = getFrontdeskDraft();
  draft.note = $('#orderNote')?.value ?? draft.note;
  draft.tableNo = $('#tableNo')?.value ?? draft.tableNo;
  draft.cashReceived = $('#cashReceived')?.value ?? draft.cashReceived;
  renderFrontDesk();
}

function renderMenuGrid() {
  const grid = $('#menuGrid');
  if (!grid) return;
  const q = runtime.filters.menuQuery.trim().toLowerCase();
  const category = runtime.filters.menuCategory || 'All';
  const items = runtime.state.menu.filter((item) => item.active !== false).filter((item) => {
    const matchesCategory = category === 'All' || item.category === category;
    const matchesQuery = !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });
  if (!items.length) {
    grid.innerHTML = '<div class="empty" style="grid-column:1/-1">No menu items match this filter.</div>';
    return;
  }
  grid.innerHTML = items.map((item) => {
    const qty = runtime.cart[item.id] || 0;
    return `
      <button class="menu-tile ${qty ? 'selected' : ''}" data-add="${item.id}">
        <div class="menu-tile-top"><span class="menu-cat">${escapeHtml(item.category)}</span>${qty ? `<span class="menu-qty">${qty}</span>` : ''}</div>
        <strong class="menu-name">${escapeHtml(item.name)}</strong>
        <div class="menu-tile-bottom"><span>${money(item.price)}</span><span class="menu-add">${qty ? 'Add more' : 'Add'}</span></div>
      </button>`;
  }).join('');
  $$('[data-add]').forEach((button) => button.addEventListener('click', () => {
    runtime.cart[button.dataset.add] = (runtime.cart[button.dataset.add] || 0) + 1;
    renderCart();
    renderMenuGrid();
  }));
}

function showCustomers() {
  const q = runtime.filters.customerQuery.trim().toLowerCase();
  const list = customers()
    .filter((customer) => !q || customer.name.toLowerCase().includes(q) || customer.phone.includes(q))
    .slice(0, 5);
  if (!q && !list.length) {
    $('#customerResults').innerHTML = '<div class="empty">No customers yet. Create one to start.</div>';
    return;
  }
  $('#customerResults').innerHTML = list.length
    ? list.map((customer) => `<button class="customer-row ${runtime.selectedCustomer?.id === customer.id ? 'active' : ''}" data-customer="${customer.id}"><span><strong>${escapeHtml(customer.name)}</strong><small>${escapeHtml(customer.phone)}</small></span><span class="muted">${escapeHtml(customer.address || '—')}</span></button>`).join('')
    : '<div class="empty">No match. Create a new customer.</div>';
  $$('[data-customer]').forEach((button) => button.addEventListener('click', () => {
    runtime.selectedCustomer = customers().find((c) => c.id === button.dataset.customer) || null;
    renderSelectedCustomer();
    showCustomers();
  }));
}

function renderSelectedCustomer() {
  const el = $('#selectedCustomer');
  if (!el) return;
  el.innerHTML = runtime.selectedCustomer
    ? `<div class="selected-customer"><div><div class="eyebrow">Selected customer</div><strong>${escapeHtml(runtime.selectedCustomer.name)}</strong><div style="color:var(--muted);font-size:13px">${escapeHtml(runtime.selectedCustomer.phone)}${runtime.selectedCustomer.address ? ` · ${escapeHtml(runtime.selectedCustomer.address)}` : ''}</div></div><button class="btn" id="clearCustomerBtn" type="button">Change</button></div>`
    : '<div class="empty subtle">No customer selected. Walk-in orders should still have a name/phone for tracking.</div>';
  $('#clearCustomerBtn')?.addEventListener('click', () => { runtime.selectedCustomer = null; renderSelectedCustomer(); showCustomers(); });
}

function renderCart() {
  const el = $('#cart');
  if (!el) return;
  const draft = getFrontdeskDraft();
  const lines = cartLines();
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const discount = Math.min(subtotal, Math.max(0, Number(draft.discount || 0)));
  const total = Math.max(0, subtotal - discount);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const received = draft.cashReceived === '' || draft.cashReceived === null || draft.cashReceived === undefined ? null : Number(draft.cashReceived);
  const change = received !== null && !Number.isNaN(received) ? received - total : 0;

  $('#summaryItems').textContent = String(count);
  $('#summarySubtotal').textContent = money(subtotal);
  $('#summaryDiscount').textContent = `- ${money(discount)}`;
  $('#summaryTotal').textContent = money(total);
  const metric = $('#cartMetricCount');
  if (metric) metric.textContent = String(count);
  const changeEl = $('#changeDue');
  if (changeEl) changeEl.textContent = money(change > 0 ? change : 0);

  const hasLines = lines.length > 0;
  $('#payCashBtn').disabled = !hasLines;
  $('#payOnlineBtn').disabled = !hasLines;
  $('#sendUnpaidBtn').disabled = !hasLines;

  if (!hasLines) {
    el.innerHTML = '<div class="empty">No items added yet. Choose from the menu.</div>';
    return;
  }
  el.innerHTML = lines.map((line) => `
      <div class="cart-line">
        <div>
          <strong>${escapeHtml(line.name)}</strong>
          <small style="display:block;color:var(--muted)">${money(line.price)} each</small>
          <button class="link-btn" data-note-line="${line.id}" type="button">${line.note ? `Note: ${escapeHtml(line.note)}` : '+ item note'}</button>
        </div>
        <div class="qty"><button data-minus="${line.id}" aria-label="Decrease ${escapeHtml(line.name)}">−</button><strong>${line.qty}</strong><button data-plus="${line.id}" aria-label="Increase ${escapeHtml(line.name)}">+</button></div>
        <strong>${money(line.lineTotal)}</strong>
      </div>`).join('');

  $$('[data-minus]').forEach((button) => button.addEventListener('click', () => {
    runtime.cart[button.dataset.minus] = Math.max(0, (runtime.cart[button.dataset.minus] || 0) - 1);
    renderCart();
    renderMenuGrid();
  }));
  $$('[data-plus]').forEach((button) => button.addEventListener('click', () => {
    runtime.cart[button.dataset.plus] = (runtime.cart[button.dataset.plus] || 0) + 1;
    renderCart();
    renderMenuGrid();
  }));
  $$('[data-note-line]').forEach((button) => button.addEventListener('click', () => {
    const id = button.dataset.noteLine;
    const current = runtime.cartNotes?.[id] || '';
    const next = window.prompt('Item note (spice, add-on, etc.)', current);
    if (next === null) return;
    runtime.cartNotes = runtime.cartNotes || {};
    runtime.cartNotes[id] = next.trim();
    renderCart();
  }));
}

function clearFrontdeskDraft() {
  runtime.cart = {};
  runtime.cartNotes = {};
  const draft = getFrontdeskDraft();
  draft.tableNo = '';
  draft.discount = 0;
  draft.cashReceived = '';
  draft.priority = 'Normal';
  draft.note = '';
  renderCart();
  renderMenuGrid();
  const note = $('#orderNote'); if (note) note.value = '';
  const table = $('#tableNo'); if (table) table.value = '';
  const cash = $('#cashReceived'); if (cash) cash.value = '';
  const disc = $('#discount'); if (disc) disc.value = '0';
}

function holdFrontdeskDraft() {
  const lines = cartLines();
  if (!lines.length) return toast('Add items before holding');
  const draft = getFrontdeskDraft();
  runtime.heldOrders = runtime.heldOrders || [];
  runtime.heldOrders.unshift({
    id: uid('HOLD'),
    createdAt: new Date().toISOString(),
    customer: runtime.selectedCustomer,
    cart: { ...runtime.cart },
    cartNotes: { ...(runtime.cartNotes || {}) },
    filters: { ...runtime.filters },
    draft: { ...draft },
  });
  clearFrontdeskDraft();
  toast('Order held');
  renderRecentOrders();
}

function resumeHeldOrder(id) {
  const held = (runtime.heldOrders || []).find((h) => h.id === id);
  if (!held) return;
  runtime.cart = { ...held.cart };
  runtime.cartNotes = { ...(held.cartNotes || {}) };
  runtime.selectedCustomer = held.customer || null;
  runtime.filters = { ...runtime.filters, ...held.filters };
  runtime.frontdesk = { ...getFrontdeskDraft(), ...(held.draft || {}) };
  runtime.heldOrders = runtime.heldOrders.filter((h) => h.id !== id);
  toast('Held order restored');
  renderFrontDesk();
}

async function submitOrder(payment, paid) {
  const draft = getFrontdeskDraft();
  const noteEl = $('#orderNote');
  const type = $('#orderType')?.value || 'Dine-in';
  const tableNo = ($('#tableNo')?.value || '').trim();
  const baseNote = (noteEl?.value || '').trim();
  const tags = [`${type}`, tableNo ? `Table/Ref ${tableNo}` : '', draft.priority === 'Rush' ? 'RUSH' : ''].filter(Boolean);
  const note = `[${tags.join('] [')}]${baseNote ? ` ${baseNote}` : ''}`;
  const cashReceived = $('#cashReceived')?.value;
  const lines = cartLines();
  if (!runtime.selectedCustomer) return toast('Select a customer first');
  if (!lines.length) return toast('Add at least one menu item');

  try {
    const res = await api.createOrder({
      customerName: runtime.selectedCustomer.name,
      customerId: runtime.selectedCustomer.id || null,
      phone: runtime.selectedCustomer.phone || '',
      items: lines.map((line) => ({ id: line.id, name: line.name, qty: line.qty, price: line.price, note: runtime.cartNotes?.[line.id] || '' })),
      payment,
      paid,
      branch: $('#orderBranch').value,
      note,
      orderType: type,
      tableNo,
      discount: Math.min(lines.reduce((sum, line) => sum + line.lineTotal, 0), Math.max(0, Number(draft.discount || 0))),
      priority: draft.priority || 'Normal',
      paymentReceived: payment === 'Cash' ? (cashReceived === '' ? null : Number(cashReceived)) : null,
      source: 'Front Desk',
    });
    await syncNow(`Order ${res.order.id} sent to kitchen`, { toastOnChange: false });
    runtime.cart = {};
    runtime.cartNotes = {};
    draft.tableNo = '';
    draft.discount = 0;
    draft.cashReceived = '';
    draft.priority = 'Normal';
    draft.note = '';
    toast(`${res.order.id} sent to kitchen`);
    openReceipt(res.order);
    renderFrontDesk();
  } catch (error) {
    toast(error.message || 'Unable to create order');
  }
}

function renderRecentOrders() {
  const body = $('#recentOrdersBody');
  if (!body) return;
  const branchId = activeBranch()?.id;
  const rows = orders().filter((order) => order.branch === branchId).slice(0, 8);
  const held = (runtime.heldOrders || []).filter((h) => (h.filters?.branch || runtime.session?.branch) === branchId);

  body.innerHTML = rows.length ? rows.map((order) => `
    <tr>
      <td><strong>${escapeHtml(order.id)}</strong><br><small>${escapeHtml(fmtTime(order.createdAt))}${order.orderType ? ` · ${escapeHtml(order.orderType)}` : ''}</small></td>
      <td>${escapeHtml(order.customer)}${order.tableNo ? `<br><small style="color:var(--muted)">Ref: ${escapeHtml(order.tableNo)}</small>` : ''}</td>
      <td>${money(order.amount)}</td>
      <td>${escapeHtml(order.payment)}${order.paid ? '' : ' · Unpaid'}</td>
      <td><span class="status ${statusClass(order.status)}">${escapeHtml(order.status)}</span></td>
      <td class="toolbar">
        ${!order.paid && order.status !== 'Cancelled' ? `<button class="btn btn-soft" data-quick-paid="${order.id}">Mark paid</button>` : ''}
        <button class="btn" data-receipt="${order.id}">Receipt</button>
      </td>
    </tr>`).join('') : '<tr><td colspan="6"><div class="empty">No orders for this branch yet.</div></td></tr>';

  $$('[data-receipt]', body.closest('table')).forEach((button) => button.addEventListener('click', () => {
    const order = orders().find((o) => o.id === button.dataset.receipt);
    if (order) openReceipt(order);
  }));
  $$('[data-quick-paid]', body.closest('table')).forEach((button) => button.addEventListener('click', () => {
    openMarkPaidModal(button.dataset.quickPaid, () => { renderFrontDesk(); });
  }));

  const host = body.closest('.card');
  if (!host) return;
  let heldWrap = $('#heldOrdersWrap', host);
  if (!heldWrap) {
    heldWrap = document.createElement('div');
    heldWrap.id = 'heldOrdersWrap';
    host.appendChild(heldWrap);
  }
  heldWrap.innerHTML = held.length ? `
    <div class="held-bar">
      <div class="section-title" style="margin:0 0 10px"><h3 style="margin:0;font-size:15px">Held orders</h3><span class="pill">${held.length}</span></div>
      <div class="held-list">${held.map((h) => `<div class="held-item"><div><strong>${escapeHtml(h.customer?.name || 'Walk-in/Unnamed')}</strong><small>${Object.values(h.cart||{}).reduce((a,b)=>a+Number(b||0),0)} items · ${escapeHtml(fmtTime(h.createdAt))}</small></div><div class="toolbar"><button class="btn btn-soft" data-resume-held="${h.id}">Resume</button><button class="btn" data-delete-held="${h.id}">Discard</button></div></div>`).join('')}</div>
    </div>` : '';
  $$('[data-resume-held]', heldWrap).forEach((btn) => btn.addEventListener('click', () => resumeHeldOrder(btn.dataset.resumeHeld)));
  $$('[data-delete-held]', heldWrap).forEach((btn) => btn.addEventListener('click', () => {
    runtime.heldOrders = (runtime.heldOrders || []).filter((h) => h.id !== btn.dataset.deleteHeld);
    renderRecentOrders();
    toast('Held order discarded');
  }));
}
