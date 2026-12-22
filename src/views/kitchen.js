import { $, $$, escapeHtml, fmtTime, money } from '../utils.js';
import { ORDER_STATUS } from '../config.js';
import { api } from '../api.js';
import { toast } from '../ui.js';
import { runtime, activeBranch, branches, orders } from '../app/runtime.js';
import { ageBadge, orderAgeMinutes } from '../app/helpers.js';
import { saveSession } from '../store.js';
import { syncNow } from '../app/sync.js';
import { openReceipt } from '../app/modals.js';

export function renderKitchen() {
  runtime.filters.kitchenQuery = runtime.filters.kitchenQuery || '';
  const branch = activeBranch()?.id;
  const query = runtime.filters.kitchenQuery.trim().toLowerCase();
  const active = orders()
    .filter((order) => order.branch === branch && ![ORDER_STATUS.COMPLETED, ORDER_STATUS.CANCELLED].includes(order.status))
    .filter((order) => {
      if (!query) return true;
      const hay = [order.id, order.customer, order.phone, order.note, ...(order.items || []).map((i) => i.name)].join(' ').toLowerCase();
      return hay.includes(query);
    })
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const columns = [ORDER_STATUS.NEW, ORDER_STATUS.PREPARING, ORDER_STATUS.READY];
  const total = active.length;
  const overdue = active.filter((o) => orderAgeMinutes(o) >= 15).length;

  $('#page').innerHTML = `
    <div class="kitchen-header card">
      <div class="section-title" style="margin:0">
        <div>
          <div class="eyebrow">Kitchen operations</div>
          <h3 style="margin:4px 0 2px">Order Board</h3>
          <small style="color:var(--muted)">Prioritize oldest tickets first · ${escapeHtml(activeBranch()?.name || '')}</small>
        </div>
        <div class="toolbar">
          <input id="kitchenSearch" class="search" style="width:220px" placeholder="Search ticket/customer/item" value="${escapeHtml(runtime.filters.kitchenQuery)}">
          <select id="kitchenBranch" class="search" style="width:auto">${branches().map((b) => `<option value="${b.id}" ${b.id === branch ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}</select>
          <button class="btn" id="refreshKitchen">↻ Refresh</button>
        </div>
      </div>
      <div class="kitchen-stats">
        <div class="kitchen-stat"><span class="label">Active tickets</span><strong>${total}</strong></div>
        <div class="kitchen-stat"><span class="label">New</span><strong>${active.filter((o) => o.status === ORDER_STATUS.NEW).length}</strong></div>
        <div class="kitchen-stat"><span class="label">Preparing</span><strong>${active.filter((o) => o.status === ORDER_STATUS.PREPARING).length}</strong></div>
        <div class="kitchen-stat"><span class="label">Ready</span><strong>${active.filter((o) => o.status === ORDER_STATUS.READY).length}</strong></div>
        <div class="kitchen-stat ${overdue ? 'attention' : ''}"><span class="label">15+ min</span><strong>${overdue}</strong></div>
        <div class="kitchen-stat muted"><span class="label">Updated</span><strong>${escapeHtml(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</strong></div>
      </div>
    </div>

    <div class="orders-board kitchen-board">
      ${columns.map((status) => {
        const list = active.filter((order) => order.status === status);
        return `
          <section class="order-column">
            <div class="column-head">
              <h4>${status}</h4>
              <span class="pill">${list.length}</span>
            </div>
            <div class="column-body">
              ${list.length ? list.map(kitchenCard).join('') : `<div class="empty">${status === ORDER_STATUS.NEW ? 'No new tickets.' : status === ORDER_STATUS.PREPARING ? 'Nothing in preparation.' : 'No orders waiting for pickup.'}</div>`}
            </div>
          </section>`;
      }).join('')}
    </div>`;

  $('#kitchenBranch').addEventListener('change', (event) => {
    runtime.session.branch = event.target.value;
    saveSession(runtime.session);
    renderKitchen();
  });
  $('#kitchenSearch').addEventListener('input', (event) => {
    runtime.filters.kitchenQuery = event.target.value;
    renderKitchen();
    const input = $('#kitchenSearch');
    input?.focus();
    if (input) input.setSelectionRange(input.value.length, input.value.length);
  });
  $('#refreshKitchen').onclick = () => { renderKitchen(); toast('Board refreshed'); };
  $$('[data-next]').forEach((button) => button.addEventListener('click', async () => {
    const order = orders().find((o) => o.id === button.dataset.next);
    if (!order) return;
    const next = order.status === 'New' ? 'Preparing' : order.status === 'Preparing' ? 'Ready' : order.status === 'Ready' ? 'Completed' : null;
    if (!next) return;
    try {
      await api.updateOrder(order.id, { status: next });
      await syncNow(`${order.id} moved to ${next}`, { toastOnChange: false });
      toast(`${order.id} → ${next}`);
    } catch (error) { toast(error.message || 'Update failed'); }
  }));
  $$('[data-print-ticket]').forEach((button) => button.addEventListener('click', () => {
    const order = orders().find((o) => o.id === button.dataset.printTicket);
    if (order) openReceipt(order);
  }));
}

function kitchenCard(order) {
  const nextLabel = order.status === ORDER_STATUS.NEW
    ? 'Start Preparing'
    : order.status === ORDER_STATUS.PREPARING
      ? 'Mark Ready'
      : 'Complete Order';
  const mins = orderAgeMinutes(order);
  const urgent = mins >= 15;
  const itemCount = (order.items || []).reduce((sum, item) => sum + (item.qty || 0), 0);
  return `
    <article class="order-card kitchen-ticket ${urgent ? 'urgent' : ''}">
      <div class="ticket-top">
        <div>
          <div class="order-id">${escapeHtml(order.id)}</div>
          <div class="ticket-meta">${escapeHtml(fmtTime(order.createdAt))} · ${itemCount} item${itemCount === 1 ? '' : 's'}</div>
        </div>
        ${ageBadge(order)}
      </div>
      <p class="ticket-customer"><strong>${escapeHtml(order.customer)}</strong>${order.phone ? `<span>${escapeHtml(order.phone)}</span>` : ''}</p>
      <div class="ticket-tags">${order.orderType ? `<span class="pill subtle-pill">${escapeHtml(order.orderType)}</span>` : ''}${order.tableNo ? `<span class="pill subtle-pill">Ref ${escapeHtml(order.tableNo)}</span>` : ''}${order.priority === 'Rush' ? `<span class="pill status-preparing">RUSH</span>` : ''}</div>
      <div class="ticket-items">
        ${(order.items || []).map((item) => `<div class="ticket-item"><span>${escapeHtml(item.name)}</span><strong>×${item.qty}</strong></div>`).join('')}
      </div>
      ${order.note ? `<div class="ticket-note"><strong>Note</strong><span>${escapeHtml(order.note)}</span></div>` : ''}
      <div class="ticket-footer">
        <span class="pill subtle-pill">${escapeHtml(order.payment)}${order.paid ? ' · Paid' : ' · Unpaid'}</span>
        <span class="ticket-total">${money(order.amount)}</span>
      </div>
      <div class="order-actions">
        <button class="btn btn-success" style="flex:1" data-next="${order.id}">${nextLabel}</button>
        <button class="btn" data-print-ticket="${order.id}" aria-label="Print ticket">Print</button>
      </div>
    </article>`;
}
