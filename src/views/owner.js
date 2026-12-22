import { $, $$, branchName, escapeHtml, fmtDateTime, money } from '../utils.js';
import { ORDER_STATUS } from '../config.js';
import { getOrderMetrics } from '../services/orderService.js';
import { runtime, branches, orders } from '../app/runtime.js';
import { statusClass } from '../app/helpers.js';
import { exportAccountingCSV } from '../app/export.js';
import { openReceipt } from '../app/modals.js';
import { nav } from '../app/nav.js';

export function renderOwner() {
  runtime.filters.ownerBranch = runtime.filters.ownerBranch || 'all';
  const branchId = runtime.filters.ownerBranch === 'all' ? null : runtime.filters.ownerBranch;
  const m = getOrderMetrics(runtime.state, branchId);
  const all = getOrderMetrics(runtime.state, null);
  const scopedOrders = (branchId ? orders().filter((o) => o.branch === branchId) : orders())
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const paidOrders = scopedOrders.filter((o) => o.paid);
  const aov = paidOrders.length ? Math.round(m.revenue / paidOrders.length) : 0;
  const activeOrders = scopedOrders.filter((o) => ![ORDER_STATUS.COMPLETED, ORDER_STATUS.CANCELLED].includes(o.status)).length;
  const completedOrders = scopedOrders.filter((o) => o.status === ORDER_STATUS.COMPLETED).length;

  const branchStats = branches().map((branch) => {
    const metrics = getOrderMetrics(runtime.state, branch.id);
    const branchOrders = orders().filter((o) => o.branch === branch.id);
    const paid = branchOrders.filter((o) => o.paid && o.status !== ORDER_STATUS.CANCELLED);
    return {
      ...branch,
      ...metrics,
      aov: paid.length ? Math.round(metrics.revenue / paid.length) : 0,
      active: branchOrders.filter((o) => ![ORDER_STATUS.COMPLETED, ORDER_STATUS.CANCELLED].includes(o.status)).length,
    };
  });
  const maxRevenue = Math.max(...branchStats.map((b) => b.revenue), 1);

  const itemMap = new Map();
  for (const order of paidOrders) {
    for (const item of order.items || []) {
      const key = item.name;
      const prev = itemMap.get(key) || { name: key, qty: 0, revenue: 0 };
      prev.qty += Number(item.qty || 0);
      prev.revenue += Number(item.qty || 0) * Number(item.price || 0);
      itemMap.set(key, prev);
    }
  }
  const topItems = [...itemMap.values()].sort((a, b) => b.revenue - a.revenue || b.qty - a.qty).slice(0, 5);
  const recentOrders = scopedOrders.slice(0, 8);
  const scopeLabel = branchId ? escapeHtml(branchName(branches(), branchId)) : 'All branches';

  $('#page').innerHTML = `
    <div class="card owner-hero">
      <div class="section-title" style="margin:0">
        <div>
          <div class="eyebrow">Owner overview</div>
          <h3 style="margin:4px 0 2px">Business Performance</h3>
          <small style="color:var(--muted)">Live view from local operational data · ${scopeLabel}</small>
        </div>
        <div class="toolbar">
          <select id="ownerBranch" class="search" style="width:auto">
            <option value="all" ${runtime.filters.ownerBranch === 'all' ? 'selected' : ''}>All branches</option>
            ${branches().map((b) => `<option value="${b.id}" ${runtime.filters.ownerBranch === b.id ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}
          </select>
          <button class="btn" id="ownerExportBtn">Export CSV</button>
        </div>
      </div>
    </div>

    <div class="grid grid-4" style="margin-top:16px">
      <div class="card"><div class="metric-label">Revenue</div><div class="metric-value">${money(m.revenue)}</div><div class="metric-sub">Paid orders only</div></div>
      <div class="card"><div class="metric-label">Estimated profit</div><div class="metric-value">${money(m.profit)}</div><div class="metric-sub">Revenue minus expenses</div></div>
      <div class="card"><div class="metric-label">Orders</div><div class="metric-value">${m.orders}</div><div class="metric-sub">${activeOrders} active · ${completedOrders} completed</div></div>
      <div class="card"><div class="metric-label">Avg. order value</div><div class="metric-value">${money(aov)}</div><div class="metric-sub">${m.pending} unpaid order${m.pending === 1 ? '' : 's'}</div></div>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card">
        <div class="section-title"><h3>Branch Performance</h3><span class="pill">${branches().length} branches</span></div>
        ${branchStats.map((branch) => `
          <div class="owner-branch-row">
            <div class="owner-branch-head">
              <div>
                <strong>${escapeHtml(branch.name)}</strong>
                <div class="owner-branch-meta">${branch.orders} orders · ${branch.active} active · AOV ${money(branch.aov)}</div>
              </div>
              <div style="text-align:right">
                <strong>${money(branch.revenue)}</strong>
                <div class="owner-branch-meta">Profit ${money(branch.profit)}</div>
              </div>
            </div>
            <div class="bar"><span style="width:${Math.round((branch.revenue / maxRevenue) * 100)}%"></span></div>
          </div>`).join('')}
      </section>

      <section class="card">
        <div class="section-title"><h3>Financial Snapshot</h3><span class="pill">${scopeLabel}</span></div>
        <div class="branch-card"><span>Cash collected</span><strong>${money(m.cash)}</strong></div>
        <div class="branch-card"><span>Online collected</span><strong>${money(m.online)}</strong></div>
        <div class="branch-card"><span>Expenses</span><strong>${money(m.expenses)}</strong></div>
        <div class="branch-card"><span>Unpaid orders</span><strong>${m.pending}</strong></div>
        <div class="branch-card"><span>Collection rate</span><strong>${m.orders ? Math.round(((m.orders - m.pending) / m.orders) * 100) : 0}%</strong></div>
        <small style="color:var(--muted);display:block;margin-top:10px">Consolidated (all branches): ${money(all.revenue)} revenue · ${money(all.profit)} profit.</small>
      </section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card">
        <div class="section-title"><h3>Top Selling Items</h3><span class="pill">By revenue</span></div>
        ${topItems.length ? `
          <div class="table-wrap"><table>
            <thead><tr><th>Item</th><th>Qty</th><th>Revenue</th></tr></thead>
            <tbody>
              ${topItems.map((item) => `<tr><td><strong>${escapeHtml(item.name)}</strong></td><td>${item.qty}</td><td>${money(item.revenue)}</td></tr>`).join('')}
            </tbody>
          </table></div>` : '<div class="empty">No paid order data yet.</div>'}
      </section>

      <section class="card">
        <div class="section-title"><h3>Operational Status</h3><span class="pill">Current</span></div>
        <div class="status-grid">
          ${[
            ['New', scopedOrders.filter((o) => o.status === ORDER_STATUS.NEW).length, 'status-new'],
            ['Preparing', scopedOrders.filter((o) => o.status === ORDER_STATUS.PREPARING).length, 'status-preparing'],
            ['Ready', scopedOrders.filter((o) => o.status === ORDER_STATUS.READY).length, 'status-ready'],
            ['Completed', scopedOrders.filter((o) => o.status === ORDER_STATUS.COMPLETED).length, 'status-completed'],
            ['Cancelled', scopedOrders.filter((o) => o.status === ORDER_STATUS.CANCELLED).length, 'status-cancelled'],
          ].map(([label, count, cls]) => `
            <div class="status-tile"><span class="status ${cls}">${label}</span><strong>${count}</strong></div>`).join('')}
        </div>
        <div class="owner-actions">
          <button class="btn btn-soft" id="ownerGoOrders">Review orders</button>
          <button class="btn btn-soft" id="ownerGoAccounting">Accounting</button>
          <button class="btn btn-soft" id="ownerGoBranches">Branches</button>
        </div>
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="section-title"><h3>Recent Orders</h3><span class="pill">${recentOrders.length} shown</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Order</th><th>Customer</th><th>Branch</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${recentOrders.length ? recentOrders.map((order) => `
            <tr>
              <td><strong>${escapeHtml(order.id)}</strong><br><small>${escapeHtml(fmtDateTime(order.createdAt))}</small></td>
              <td>${escapeHtml(order.customer)}</td>
              <td>${escapeHtml(branchName(branches(), order.branch))}</td>
              <td>${money(order.amount)}</td>
              <td>${escapeHtml(order.payment)}${order.paid ? '' : ' · Unpaid'}</td>
              <td><span class="status ${statusClass(order.status)}">${escapeHtml(order.status)}</span></td>
              <td><button class="btn" data-receipt="${order.id}">Receipt</button></td>
            </tr>`).join('') : '<tr><td colspan="7"><div class="empty">No orders yet.</div></td></tr>'}
        </tbody>
      </table></div>
    </section>`;

  $('#ownerBranch').addEventListener('change', (event) => { runtime.filters.ownerBranch = event.target.value; renderOwner(); });
  $('#ownerExportBtn').onclick = () => {
    const scopeOrders = branchId ? orders().filter((o) => o.branch === branchId) : orders();
    const scopeExpenses = branchId ? (runtime.state.expenses || []).filter((e) => e.branch === branchId) : (runtime.state.expenses || []);
    exportAccountingCSV(scopeOrders, scopeExpenses, scopeLabel);
  };
  $('#ownerGoOrders').onclick = () => nav.navigate('orders');
  $('#ownerGoAccounting').onclick = () => nav.navigate('accounting');
  $('#ownerGoBranches').onclick = () => nav.navigate('branches');
  $$('[data-receipt]').forEach((button) => button.addEventListener('click', () => {
    const order = orders().find((o) => o.id === button.dataset.receipt);
    if (order) openReceipt(order);
  }));
}
