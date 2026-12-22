import { $, $$, escapeHtml, fmtTime, money } from '../utils.js';
import { ORDER_STATUS } from '../config.js';
import { api } from '../api.js';
import { toast } from '../ui.js';
import { runtime } from '../app/runtime.js';
import { customerCartLines } from '../app/helpers.js';

export async function renderCustomerOrder() {
  const root = $('#app');
  const phone = (runtime.customer.phone || '').trim();
  if (!runtime.publicMenu) {
    root.innerHTML = '<main class="login-shell"><section class="login-card"><div class="brand"><div class="brand-mark">R</div><div><h1>ROMS</h1><p>Loading menu…</p></div></div></section></main>';
    try {
      runtime.publicMenu = await api.publicMenu();
    } catch (error) {
      root.innerHTML = `<main class="login-shell"><section class="login-card"><div class="brand"><div class="brand-mark">R</div><div><h1>ROMS</h1><p>Customer self-order</p></div></div><div class="notice danger">${escapeHtml(error.message || 'Unable to load menu')}</div><button class="btn" id="retryPublicMenu" style="margin-top:12px">Retry</button></section></main>`;
      $('#retryPublicMenu').onclick = () => { runtime.publicMenu = null; void renderCustomerOrder(); };
      return;
    }
  }

  const branches = Array.isArray(runtime.publicMenu?.branches) ? runtime.publicMenu.branches : [];
  const menu = Array.isArray(runtime.publicMenu?.menu) ? runtime.publicMenu.menu : [];
  runtime.customer.branch = branches.some((b) => b.id === runtime.customer.branch) ? runtime.customer.branch : (branches[0]?.id || '');
  const activeMenu = menu.filter((item) => item.active !== false);
  const categories = ['All', ...new Set(activeMenu.map((item) => item.category))];
  runtime.customer.menuCategory = categories.includes(runtime.customer.menuCategory) ? runtime.customer.menuCategory : 'All';

  let trackedOrder = runtime.customer.placedOrder || null;
  if (runtime.customer.placedOrderId && phone) {
    try {
      const result = await api.publicOrder(runtime.customer.placedOrderId, phone);
      trackedOrder = result.order;
      runtime.customer.placedOrder = trackedOrder;
    } catch {
      // keep last known order view
    }
  }

  const lines = customerCartLines();
  const total = lines.reduce((sum, line) => sum + line.lineTotal, 0);

  root.innerHTML = `
  <main class="login-shell" style="max-width:980px;grid-template-columns:1fr;">
    <section class="login-card" style="max-width:980px;">
      <div class="section-title" style="margin-bottom:8px">
        <div class="brand" style="margin:0"><div class="brand-mark">R</div><div><h1>ROMS</h1><p>Customer self-order</p></div></div>
        <div class="toolbar"><a class="btn" href="#">Staff login</a></div>
      </div>

      <div class="grid grid-2" style="align-items:start">
        <section>
          <div class="grid grid-2 compact-grid">
            <div class="field"><label for="custBranch">Branch</label>
              <select id="custBranch" class="search" style="width:auto">${branches.map((b) => `<option value="${b.id}" ${b.id === runtime.customer.branch ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}</select>
            </div>
            <div class="field"><label for="custType">Order type</label>
              <select id="custType" class="search">${['Dine-in','Takeaway','Delivery'].map((t) => `<option value="${t}" ${runtime.customer.type===t?'selected':''}>${t}</option>`).join('')}</select>
            </div>
          </div>
          <div class="toolbar" style="margin-bottom:10px"><input id="custMenuSearch" class="search" placeholder="Search menu" value="${escapeHtml(runtime.customer.menuQuery || '')}" style="flex:1;min-width:180px"></div>
          <div class="category-tabs">${categories.map((category) => `<button class="tab ${runtime.customer.menuCategory === category ? 'active' : ''}" data-cust-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join('')}</div>
          <div class="menu-grid" id="custMenuGrid"></div>
        </section>

        <section>
          <div class="card" style="box-shadow:none;border:1px solid var(--line)">
            <div class="section-title"><h3 style="margin:0">Your details</h3><span class="pill">Live</span></div>
            <div class="grid grid-2 compact-grid">
              <div class="field"><label for="custName">Name</label><input id="custName" class="search" value="${escapeHtml(runtime.customer.name)}" placeholder="Your name"></div>
              <div class="field"><label for="custPhone">Phone</label><input id="custPhone" class="search" value="${escapeHtml(runtime.customer.phone)}" placeholder="98XXXXXXXX"></div>
            </div>
            <div class="field"><label for="custNote">Note</label><textarea id="custNote" rows="2" placeholder="Allergy, less spicy, table no...">${escapeHtml(runtime.customer.note || '')}</textarea></div>
            <div class="field"><label>Payment</label><div class="toolbar"><label class="pill"><input type="radio" name="custPay" value="Pay at counter" ${runtime.customer.payment==='Pay at counter'?'checked':''}> Pay at counter</label><label class="pill"><input type="radio" name="custPay" value="Online" ${runtime.customer.payment==='Online'?'checked':''}> Online</label></div></div>
            <div class="order-lines" id="custCart"></div>
            <div class="order-summary">
              <div class="summary-row"><span>Items</span><strong id="custItems">0</strong></div>
              <div class="summary-row total"><span>Total</span><strong id="custTotal">${money(0)}</strong></div>
            </div>
            <button class="btn btn-primary" id="placeCustOrder" style="width:100%;margin-top:14px">Place Order</button>
            <small style="color:var(--muted);display:block;margin-top:8px">Order is sent to the selected branch kitchen in real time.</small>
          </div>
          <div id="custPlaced" style="margin-top:14px"></div>
        </section>
      </div>
    </section>
  </main>`;

  $('#custBranch').addEventListener('change', (e) => { runtime.customer.branch = e.target.value; void renderCustomerOrder(); });
  $('#custType').addEventListener('change', (e) => { runtime.customer.type = e.target.value; });
  $('#custName').addEventListener('input', (e) => { runtime.customer.name = e.target.value; });
  $('#custPhone').addEventListener('input', (e) => { runtime.customer.phone = e.target.value; });
  $('#custNote').addEventListener('input', (e) => { runtime.customer.note = e.target.value; });
  $('#custMenuSearch').addEventListener('input', (e) => { runtime.customer.menuQuery = e.target.value; renderCustomerMenuGrid(); });
  $$('[data-cust-category]').forEach((btn) => btn.addEventListener('click', () => { runtime.customer.menuCategory = btn.dataset.custCategory; void renderCustomerOrder(); }));
  $$('input[name="custPay"]').forEach((input) => input.addEventListener('change', (e) => { runtime.customer.payment = e.target.value; }));
  $('#placeCustOrder').onclick = submitCustomerOrder;

  renderCustomerMenuGrid();
  renderCustomerCart();
  renderCustomerPlaced(trackedOrder);
  startCustomerOrderTracking(runtime.customer.placedOrderId, phone);
}

function renderCustomerMenuGrid() {
  const grid = $('#custMenuGrid');
  if (!grid) return;
  const q = (runtime.customer.menuQuery || '').trim().toLowerCase();
  const category = runtime.customer.menuCategory || 'All';
  const items = (runtime.publicMenu?.menu || []).filter((i) => i.active !== false && (i.branch === runtime.customer.branch || !i.branch)).filter((item) => {
    const matchesCategory = category === 'All' || item.category === category;
    const matchesQuery = !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });
  if (!items.length) { grid.innerHTML = '<div class="empty" style="grid-column:1/-1">No menu items match this filter.</div>'; return; }
  grid.innerHTML = items.map((item) => {
    const qty = runtime.customer.cart[item.id] || 0;
    return `
      <button class="menu-tile ${qty ? 'selected' : ''}" data-cust-add="${item.id}">
        <div class="menu-tile-top"><span class="menu-cat">${escapeHtml(item.category)}</span>${qty ? `<span class="menu-qty">${qty}</span>` : ''}</div>
        <strong class="menu-name">${escapeHtml(item.name)}</strong>
        <div class="menu-tile-bottom"><span>${money(item.price)}</span><span class="menu-add">${qty ? 'Add more' : 'Add'}</span></div>
      </button>`;
  }).join('');
  $$('[data-cust-add]').forEach((btn) => btn.addEventListener('click', () => {
    runtime.customer.cart[btn.dataset.custAdd] = (runtime.customer.cart[btn.dataset.custAdd] || 0) + 1;
    renderCustomerCart();
    renderCustomerMenuGrid();
  }));
}

function renderCustomerCart() {
  const lines = customerCartLines();
  const total = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  $('#custItems').textContent = String(count);
  $('#custTotal').textContent = money(total);
  const el = $('#custCart');
  if (!el) return;
  el.innerHTML = lines.length ? lines.map((line) => `
    <div class="cart-line">
      <div><strong>${escapeHtml(line.name)}</strong><small style="display:block;color:var(--muted)">${money(line.price)} each</small></div>
      <div class="qty"><button data-cust-minus="${line.id}" type="button">−</button><strong>${line.qty}</strong><button data-cust-plus="${line.id}" type="button">+</button></div>
      <strong>${money(line.lineTotal)}</strong>
    </div>`).join('') : '<div class="empty">No items selected yet.</div>';
  $$('[data-cust-minus]').forEach((btn) => btn.addEventListener('click', () => { runtime.customer.cart[btn.dataset.custMinus] = Math.max(0, (runtime.customer.cart[btn.dataset.custMinus] || 0) - 1); renderCustomerCart(); renderCustomerMenuGrid(); }));
  $$('[data-cust-plus]').forEach((btn) => btn.addEventListener('click', () => { runtime.customer.cart[btn.dataset.custPlus] = (runtime.customer.cart[btn.dataset.custPlus] || 0) + 1; renderCustomerCart(); renderCustomerMenuGrid(); }));
}

function renderCustomerPlaced(order) {
  const el = $('#custPlaced');
  if (!el) return;
  if (!order) { el.innerHTML = ''; return; }
  const statusClass = order.status === ORDER_STATUS.READY ? 'status-ready' : order.status === ORDER_STATUS.PREPARING ? 'status-preparing' : order.status === ORDER_STATUS.COMPLETED ? 'status-completed' : 'status-new';
  el.innerHTML = `
    <div class="card" style="box-shadow:none;border:1px solid #bfdbfe;background:#eff6ff">
      <div class="section-title"><h3 style="margin:0">Order placed</h3><span class="status ${statusClass}">${escapeHtml(order.status)}</span></div>
      <p style="margin:0 0 8px"><strong>${escapeHtml(order.id)}</strong> · ${money(order.amount)}</p>
      <p style="margin:0;color:var(--muted);font-size:13px">Branch: ${escapeHtml((runtime.publicMenu?.branches || []).find((b) => b.id === order.branch)?.name || order.branch)} · ${escapeHtml(fmtTime(order.createdAt))}</p>
      <p style="margin:8px 0 0;color:var(--muted);font-size:13px">Save your order ID and phone number to track status.</p>
    </div>`;
}

async function submitCustomerOrder() {
  const name = (runtime.customer.name || '').trim();
  const phone = (runtime.customer.phone || '').trim();
  const lines = customerCartLines();
  if (!name || !phone) return toast('Name and phone are required');
  if (!lines.length) return toast('Select at least one item');
  try {
    const res = await api.createPublicOrder({
      customerName: name,
      phone,
      branch: runtime.customer.branch,
      orderType: runtime.customer.type,
      source: 'Self-order',
      note: (runtime.customer.note || '').trim(),
      payment: runtime.customer.payment,
      paid: false,
      items: lines.map((line) => ({ id: line.id, name: line.name, qty: line.qty, price: line.price })),
    });
    runtime.customer.placedOrderId = res.order.id;
    runtime.customer.placedOrder = res.order;
    runtime.customer.cart = {};
    toast(`Order placed: ${res.order.id}`);
    await renderCustomerOrder();
  } catch (error) {
    toast(error.message || 'Could not place order');
  }
}

function startCustomerOrderTracking(orderId, phone) {
  if (runtime.customer.trackingTimer) { clearInterval(runtime.customer.trackingTimer); runtime.customer.trackingTimer = null; }
  if (!orderId || !phone) return;
  runtime.customer.trackingTimer = setInterval(async () => {
    if (location.hash !== '#customer') return;
    try {
      const result = await api.publicOrder(orderId, phone);
      const prev = runtime.customer.placedOrder?.status;
      runtime.customer.placedOrder = result.order;
      if (prev !== result.order.status) renderCustomerPlaced(result.order);
    } catch {}
  }, 5000);
}
