import { $, $$, escapeHtml, fmtDateTime, money } from '../utils.js';
import { ORDER_STATUS } from '../config.js';
import { runtime, orders, branches } from '../app/runtime.js';
import { statusClass } from '../app/helpers.js';
import { openCancelOrderModal, openMarkPaidModal, openReceipt } from '../app/modals.js';
import { branchName } from '../utils.js';

export function renderOrders() {
  $('#page').innerHTML = `
    <section class="card">
      <div class="section-title">
        <h3>All Orders</h3>
        <div class="toolbar">
          <select id="statusFilter" class="search" style="width:auto">
            ${['All', ORDER_STATUS.NEW, ORDER_STATUS.PREPARING, ORDER_STATUS.READY, ORDER_STATUS.COMPLETED, ORDER_STATUS.CANCELLED].map((status) => `<option value="${status}" ${runtime.filters.orderStatus === status ? 'selected' : ''}>${status}</option>`).join('')}
          </select>
          <input id="orderSearch" class="search" style="width:220px" placeholder="Search order/customer/phone" value="${escapeHtml(runtime.filters.orderQuery)}">
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Branch</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr></thead>
          <tbody id="orderRows"></tbody>
        </table>
      </div>
    </section>`;

  const draw = () => {
    const query = runtime.filters.orderQuery.trim().toLowerCase();
    const status = runtime.filters.orderStatus;
    const rows = orders().filter((order) => {
      const matchesStatus = status === 'All' || order.status === status;
      const hay = [order.id, order.customer, order.phone, order.orderType, order.tableNo, order.source, order.note].join(' ').toLowerCase();
      const matchesQuery = !query || hay.includes(query);
      return matchesStatus && matchesQuery;
    });
    $('#orderRows').innerHTML = rows.length ? rows.map((order) => `
      <tr>
        <td><strong>${escapeHtml(order.id)}</strong><br><small>${escapeHtml(fmtDateTime(order.createdAt))}</small>${order.source ? `<br><small style="color:var(--muted)">${escapeHtml(order.source)}</small>` : ''}</td>
        <td>${escapeHtml(order.customer)}<br><small style="color:var(--muted)">${escapeHtml(order.phone || '')}${order.orderType ? ` · ${escapeHtml(order.orderType)}` : ''}${order.tableNo ? ` · ${escapeHtml(order.tableNo)}` : ''}</small></td>
        <td>${(order.items || []).map((item) => `${escapeHtml(item.name)} ×${item.qty}${item.note ? ` <span style="color:var(--muted)">(${escapeHtml(item.note)})</span>` : ''}`).join(', ')}</td>
        <td>${escapeHtml(branchName(branches(), order.branch))}</td>
        <td><strong>${money(order.amount)}</strong>${Number(order.discount||0) > 0 ? `<br><small style="color:var(--muted)">Disc. ${money(order.discount)}</small>` : ''}</td>
        <td>${escapeHtml(order.payment)}${order.paid ? '' : ' · Unpaid'}</td>
        <td><span class="status ${statusClass(order.status)}">${escapeHtml(order.status)}</span></td>
        <td class="toolbar">
          ${!order.paid && order.status !== 'Cancelled' ? `<button class="btn btn-soft" data-mark-paid="${order.id}">Mark Paid</button>` : ''}
          ${order.status !== 'Cancelled' && order.status !== 'Completed' ? `<button class="btn" data-cancel-order="${order.id}">Cancel</button>` : ''}
          <button class="btn" data-receipt="${order.id}">Receipt</button>
        </td>
      </tr>`).join('') : '<tr><td colspan="8"><div class="empty">No orders found.</div></td></tr>';

    $$('[data-receipt]').forEach((button) => button.addEventListener('click', () => {
      const order = orders().find((o) => o.id === button.dataset.receipt);
      if (order) openReceipt(order);
    }));
    $$('[data-mark-paid]').forEach((button) => button.addEventListener('click', () => openMarkPaidModal(button.dataset.markPaid)));
    $$('[data-cancel-order]').forEach((button) => button.addEventListener('click', () => openCancelOrderModal(button.dataset.cancelOrder)));
  };

  $('#statusFilter').addEventListener('change', (event) => { runtime.filters.orderStatus = event.target.value; draw(); });
  $('#orderSearch').addEventListener('input', (event) => { runtime.filters.orderQuery = event.target.value; draw(); });
  draw();
}
