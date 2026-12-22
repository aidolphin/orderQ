import { $, $$, escapeHtml, money } from '../utils.js';
import { getOrderMetrics } from '../services/orderService.js';
import { runtime, branches } from '../app/runtime.js';
import { toast } from '../ui.js';
import { saveSession } from '../store.js';

export function renderBranches() {
  const totals = getOrderMetrics(runtime.state);
  $('#page').innerHTML = `
    <div class="grid grid-3">
      ${branches().map((branch) => {
        const metrics = getOrderMetrics(runtime.state, branch.id);
        return `
          <section class="card">
            <div class="section-title"><h3>${escapeHtml(branch.name)}</h3><span class="status ${runtime.session?.branch === branch.id ? 'status-ready' : 'status-completed'}">${runtime.session?.branch === branch.id ? 'Active' : 'Available'}</span></div>
            <div class="metric-label">Revenue</div><div class="metric-value">${money(metrics.revenue)}</div>
            <div class="branch-card"><span>Orders</span><strong>${metrics.orders}</strong></div>
            <div class="branch-card"><span>Profit</span><strong>${money(metrics.profit)}</strong></div>
            <button class="btn btn-soft switch-branch" data-branch="${branch.id}" style="width:100%">Use this branch</button>
          </section>`;
      }).join('')}
    </div>
    <section class="card" style="margin-top:16px">
      <h3>Consolidated Summary</h3>
      <div class="grid grid-3">
        <div><div class="metric-label">Branches</div><div class="metric-value">${branches().length}</div></div>
        <div><div class="metric-label">Orders</div><div class="metric-value">${totals.orders}</div></div>
        <div><div class="metric-label">Revenue</div><div class="metric-value">${money(totals.revenue)}</div></div>
      </div>
    </section>`;

  $$('.switch-branch').forEach((button) => button.addEventListener('click', () => {
    runtime.session.branch = button.dataset.branch;
    saveSession(runtime.session);
    toast('Active branch changed');
    renderBranches();
  }));
}
