import { $, $$, branchName, escapeHtml, fmtDateTime, money } from '../utils.js';
import { getOrderMetrics } from '../services/orderService.js';
import { runtime, branches, orders, expenses } from '../app/runtime.js';
import { statusClass } from '../app/helpers.js';
import { exportAccountingCSV } from '../app/export.js';
import { openExpenseModal, openMarkPaidModal, openReceipt } from '../app/modals.js';

export function renderAccounting() {
  runtime.filters.accountingBranch = runtime.filters.accountingBranch || 'all';
  runtime.filters.accountingPayment = runtime.filters.accountingPayment || 'All';
  runtime.filters.accountingPaid = runtime.filters.accountingPaid || 'All';
  runtime.filters.accountingQuery = runtime.filters.accountingQuery || '';

  const branchId = runtime.filters.accountingBranch === 'all' ? null : runtime.filters.accountingBranch;
  const metrics = getOrderMetrics(runtime.state, branchId);
  const scopedOrders = (branchId ? orders().filter((o) => o.branch === branchId) : orders())
    .slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const query = runtime.filters.accountingQuery.trim().toLowerCase();
  const filteredOrders = scopedOrders.filter((order) => {
    const matchesPayment = runtime.filters.accountingPayment === 'All' || order.payment === runtime.filters.accountingPayment;
    const matchesPaid = runtime.filters.accountingPaid === 'All' || (runtime.filters.accountingPaid === 'Paid' ? order.paid : !order.paid);
    const hay = [order.id, order.customer, order.phone, order.payment, order.status].join(' ').toLowerCase();
    const matchesQuery = !query || hay.includes(query);
    return matchesPayment && matchesPaid && matchesQuery;
  });
  const unpaidOrders = scopedOrders.filter((o) => !o.paid);
  const outstanding = unpaidOrders.reduce((sum, o) => sum + o.amount, 0);
  const paidCount = scopedOrders.filter((o) => o.paid).length;
  const collectionRate = scopedOrders.length ? Math.round((paidCount / scopedOrders.length) * 100) : 0;
  const visibleRevenue = filteredOrders.filter((o) => o.paid).reduce((sum, o) => sum + o.amount, 0);
  const scopedExpenses = (branchId ? expenses().filter((e) => e.branch === branchId) : expenses())
    .slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const scopeLabel = branchId ? escapeHtml(branchName(branches(), branchId)) : 'All branches';

  $('#page').innerHTML = `
    <div class="card owner-hero">
      <div class="section-title" style="margin:0">
        <div>
          <div class="eyebrow">Accounting workspace</div>
          <h3 style="margin:4px 0 2px">Cash Control & Reconciliation</h3>
          <small style="color:var(--muted)">Track collections, outstanding balances, and expenses · ${scopeLabel}</small>
        </div>
        <div class="toolbar">
          <select id="accountingBranch" class="search" style="width:auto">
            <option value="all" ${runtime.filters.accountingBranch === 'all' ? 'selected' : ''}>All branches</option>
            ${branches().map((b) => `<option value="${b.id}" ${runtime.filters.accountingBranch === b.id ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}
          </select>
          <button class="btn" id="exportBtn">Export CSV</button>
        </div>
      </div>
    </div>

    <div class="grid grid-4" style="margin-top:16px">
      <div class="card"><div class="metric-label">Collected revenue</div><div class="metric-value">${money(metrics.revenue)}</div><div class="metric-sub">Paid orders</div></div>
      <div class="card"><div class="metric-label">Outstanding</div><div class="metric-value">${money(outstanding)}</div><div class="metric-sub">${unpaidOrders.length} unpaid order${unpaidOrders.length === 1 ? '' : 's'}</div></div>
      <div class="card"><div class="metric-label">Expenses</div><div class="metric-value">${money(metrics.expenses)}</div><div class="metric-sub">Recorded costs</div></div>
      <div class="card"><div class="metric-label">Net position</div><div class="metric-value">${money(metrics.profit)}</div><div class="metric-sub">Collection rate ${collectionRate}%</div></div>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card">
        <div class="section-title"><h3>Payment Breakdown</h3><span class="pill">${scopeLabel}</span></div>
        <div class="branch-card"><span>Cash collected</span><strong>${money(metrics.cash)}</strong></div>
        <div class="branch-card"><span>Online collected</span><strong>${money(metrics.online)}</strong></div>
        <div class="branch-card"><span>Unpaid balance</span><strong>${money(outstanding)}</strong></div>
        <div class="branch-card"><span>Visible rows (paid)</span><strong>${money(visibleRevenue)}</strong></div>
      </section>

      <section class="card">
        <div class="section-title"><h3>Unpaid Follow-up</h3><span class="pill">${unpaidOrders.length} pending</span></div>
        ${unpaidOrders.length ? unpaidOrders.slice(0, 5).map((order) => `
          <div class="branch-card">
            <div>
              <strong>${escapeHtml(order.id)} · ${escapeHtml(order.customer)}</strong>
              <small style="display:block;color:var(--muted)">${escapeHtml(branchName(branches(), order.branch))} · ${escapeHtml(fmtDateTime(order.createdAt))}</small>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <strong>${money(order.amount)}</strong>
              <button class="btn btn-soft" data-mark-paid="${order.id}">Mark paid</button>
            </div>
          </div>`).join('') : '<div class="empty">No unpaid orders. Collections are up to date.</div>'}
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="section-title">
        <h3>Transactions</h3>
        <div class="toolbar">
          <input id="accountingSearch" class="search" style="width:200px" placeholder="Search order/customer" value="${escapeHtml(runtime.filters.accountingQuery)}">
          <select id="accountingPayment" class="search" style="width:auto">
            ${['All', 'Cash', 'Online', 'Pending'].map((value) => `<option value="${value}" ${runtime.filters.accountingPayment === value ? 'selected' : ''}>${value === 'All' ? 'All methods' : value}</option>`).join('')}
          </select>
          <select id="accountingPaid" class="search" style="width:auto">
            ${['All', 'Paid', 'Unpaid'].map((value) => `<option value="${value}" ${runtime.filters.accountingPaid === value ? 'selected' : ''}>${value === 'All' ? 'All statuses' : value}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Order</th><th>Date</th><th>Branch</th><th>Method</th><th>Amount</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${filteredOrders.length ? filteredOrders.map((order) => `
              <tr>
                <td><strong>${escapeHtml(order.id)}</strong><br><small>${escapeHtml(order.customer)}</small></td>
                <td>${escapeHtml(fmtDateTime(order.createdAt))}</td>
                <td>${escapeHtml(branchName(branches(), order.branch))}</td>
                <td>${escapeHtml(order.payment)}</td>
                <td>${money(order.amount)}</td>
                <td><span class="status ${order.paid ? 'status-ready' : 'status-preparing'}">${order.paid ? 'Paid' : 'Unpaid'}</span></td>
                <td class="toolbar">
                  ${!order.paid ? `<button class="btn btn-soft" data-mark-paid="${order.id}">Mark paid</button>` : ''}
                  <button class="btn" data-receipt="${order.id}">Receipt</button>
                </td>
              </tr>`).join('') : '<tr><td colspan="7"><div class="empty">No transactions match the current filters.</div></td></tr>'}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card" style="margin-top:16px">
      <div class="section-title"><h3>Expenses</h3><button class="btn btn-primary" id="addExpense">+ Add Expense</button></div>
      ${scopedExpenses.length ? `
        <div class="table-wrap"><table>
          <thead><tr><th>Date</th><th>Expense</th><th>Branch</th><th>Amount</th></tr></thead>
          <tbody>
            ${scopedExpenses.map((expense) => `
              <tr>
                <td>${escapeHtml(fmtDateTime(expense.createdAt))}</td>
                <td><strong>${escapeHtml(expense.title)}</strong></td>
                <td>${escapeHtml(branchName(branches(), expense.branch))}</td>
                <td>${money(expense.amount)}</td>
              </tr>`).join('')}
          </tbody>
        </table></div>` : '<div class="empty">No expenses recorded for this scope.</div>'}
    </section>`;

  $('#accountingBranch').addEventListener('change', (event) => { runtime.filters.accountingBranch = event.target.value; renderAccounting(); });
  $('#accountingPayment').addEventListener('change', (event) => { runtime.filters.accountingPayment = event.target.value; renderAccounting(); });
  $('#accountingPaid').addEventListener('change', (event) => { runtime.filters.accountingPaid = event.target.value; renderAccounting(); });
  $('#accountingSearch').addEventListener('input', (event) => {
    runtime.filters.accountingQuery = event.target.value;
    renderAccounting();
    const input = $('#accountingSearch');
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  });
  $('#exportBtn').onclick = () => exportAccountingCSV(filteredOrders, scopedExpenses, scopeLabel);
  $('#addExpense').onclick = openExpenseModal;
  $$('[data-mark-paid]').forEach((button) => button.addEventListener('click', () => openMarkPaidModal(button.dataset.markPaid, renderAccounting)));
  $$('[data-receipt]').forEach((button) => button.addEventListener('click', () => {
    const order = orders().find((o) => o.id === button.dataset.receipt);
    if (order) openReceipt(order);
  }));
}
