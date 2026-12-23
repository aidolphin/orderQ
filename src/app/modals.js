import { $, $$, branchName, escapeHtml, fmtDateTime, money, uid } from '../utils.js';
import { ORDER_STATUS } from '../config.js';
import { api } from '../api.js';
import { closeModal, confirmModal, openModal, toast } from '../ui.js';
import { runtime, branches } from './runtime.js';
import { nav } from './nav.js';
import { syncNow } from './sync.js';
import { statusClass } from './helpers.js';
import { saveSession } from '../store.js';

export function openCustomerModal() {
  openModal(`
    <h3>New Customer</h3>
    <form id="newCustomerForm">
      <div class="field"><label for="ncName">Name</label><input id="ncName" required></div>
      <div class="field"><label for="ncPhone">Phone</label><input id="ncPhone" required></div>
      <div class="field"><label for="ncAddress">Address</label><input id="ncAddress"></div>
      <div class="toolbar"><button class="btn btn-primary" type="submit">Save Customer</button><button type="button" class="btn" data-close>Cancel</button></div>
    </form>`);
  $('#newCustomerForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('#ncName').value.trim();
    const phone = $('#ncPhone').value.trim();
    const address = $('#ncAddress').value.trim();
    if (!name || !phone) return toast('Name and phone are required');
    try {
      const res = await api.createCustomer({ name, phone, address });
      await syncNow(`Customer ${name} saved`, { toastOnChange: false });
      runtime.selectedCustomer = runtime.state.customers.find((c) => c.phone === phone) || res.customer;
      closeModal();
      nav.navigate('frontdesk');
      toast(res.existing ? 'Existing customer selected' : 'Customer saved');
    } catch (error) { toast(error.message || 'Could not save customer'); }
  });
}

export function openMarkPaidModal(orderId, onDone) {
  const order = runtime.state.orders.find((o) => o.id === orderId);
  if (!order) return;
  openModal(`
    <h3>Mark Order Paid</h3>
    <p style="color:var(--muted)">${escapeHtml(order.id)} · ${money(order.amount)}</p>
    <div class="field"><label for="payMethod">Payment method</label>
      <select id="payMethod"><option value="Cash">Cash</option><option value="Online">Online</option></select>
    </div>
    <div class="toolbar"><button class="btn btn-primary" id="confirmPaid">Confirm</button><button class="btn" data-close>Cancel</button></div>`);
  $('#confirmPaid').onclick = async () => {
    const method = $('#payMethod').value;
    try {
      await api.updateOrder(order.id, { paid: true, payment: method });
      closeModal();
      toast(`${order.id} marked paid`);
      await syncNow(`${order.id} marked paid (${method})`, { toastOnChange: false });
      if (typeof onDone === 'function') onDone();
    } catch (error) { toast(error.message || 'Update failed'); }
  };
}

export function openCancelOrderModal(orderId) {
  const order = runtime.state.orders.find((o) => o.id === orderId);
  if (!order) return;
  openModal(`
    <h3>Cancel Order</h3>
    <p style="color:var(--muted)">${escapeHtml(order.id)} · ${escapeHtml(order.customer)} · ${money(order.amount)}</p>
    <div class="field"><label for="cancelReason">Reason (optional)</label><input id="cancelReason" class="search" placeholder="Customer changed mind, duplicate, etc."></div>
    <div class="toolbar"><button class="btn btn-danger" id="confirmCancelOrder">Cancel order</button><button class="btn" data-close>Keep order</button></div>`);
  $('#confirmCancelOrder').onclick = async () => {
    const reason = $('#cancelReason').value.trim();
    try {
      await api.updateOrder(order.id, { status: 'Cancelled', cancelReason: reason });
      closeModal();
      toast(`${order.id} cancelled`);
      await syncNow(`${order.id} cancelled`, { toastOnChange: false });
    } catch (error) { toast(error.message || 'Cancel failed'); }
  };
}

export function openExpenseModal() {
  openModal(`
    <h3>Add Expense</h3>
    <form id="expenseForm">
      <div class="field"><label for="exTitle">Expense title</label><input id="exTitle" required></div>
      <div class="field"><label for="exAmount">Amount (NPR)</label><input id="exAmount" type="number" min="1" required></div>
      <div class="field"><label for="exBranch">Branch</label><select id="exBranch">${branches().map((branch) => `<option value="${branch.id}" ${branch.id === runtime.session?.branch ? 'selected' : ''}>${escapeHtml(branch.name)}</option>`).join('')}</select></div>
      <div class="toolbar"><button class="btn btn-primary" type="submit">Save Expense</button><button type="button" class="btn" data-close>Cancel</button></div>
    </form>`);
  $('#expenseForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api.createExpense({ title: $('#exTitle').value.trim(), amount: Number($('#exAmount').value), branch: $('#exBranch').value });
      closeModal();
      toast('Expense added');
      await syncNow('Expense added', { toastOnChange: false });
    } catch (error) { toast(error.message || 'Could not save expense'); }
  });
}

export function openChangePasswordModal() {
  openModal(`
    <h3>Change Password</h3>
    <form id="changePwForm">
      <div class="field"><label for="currentPw">Current password</label><input id="currentPw" type="password" autocomplete="current-password" required></div>
      <div class="field"><label for="newPw">New password</label><input id="newPw" type="password" autocomplete="new-password" minlength="8" required></div>
      <div class="field"><label for="newPw2">Confirm new password</label><input id="newPw2" type="password" autocomplete="new-password" minlength="8" required></div>
      <div class="toolbar"><button class="btn btn-primary" type="submit">Update Password</button><button type="button" class="btn" data-close>Cancel</button></div>
    </form>`);
  $('#changePwForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const currentPassword = $('#currentPw').value;
    const newPassword = $('#newPw').value;
    const confirm = $('#newPw2').value;
    if (newPassword !== confirm) return toast('New passwords do not match');
    if (newPassword.length < 8) return toast('Use at least 8 characters');
    try {
      await api.changePassword(currentPassword, newPassword);
      closeModal();
      toast('Password updated');
    } catch (error) {
      toast(error.message || 'Could not change password');
    }
  });
}

export function openReceipt(order) {
  const service = Number(order.serviceCharge || 0);
  const tax = Number(order.tax || 0);
  openModal(`
    <div style="text-align:center">
      <div style="font-size:28px;font-weight:800;color:var(--primary)">ROMS</div>
      <div style="color:var(--muted);margin-bottom:8px">Receipt / Kitchen Ticket</div>
      <h3 style="margin:0">${escapeHtml(order.id)}</h3>
      ${order.invoiceNo ? `<div style="color:var(--muted);font-size:12px;margin-top:4px">Invoice: ${escapeHtml(order.invoiceNo)}</div>` : ''}
    </div>
    <div style="text-align:center;font-size:12px">${escapeHtml(branchName(branches(), order.branch))}<br>${escapeHtml(fmtDateTime(order.createdAt))}</div>
    <div style="margin-top:14px;border-top:1px dashed #cbd5e1;border-bottom:1px dashed #cbd5e1;padding:10px 0">
      <div><strong>Customer:</strong> ${escapeHtml(order.customer)}</div>
      <div><strong>Phone:</strong> ${escapeHtml(order.phone || '—')}</div>
      <div><strong>Type:</strong> ${escapeHtml(order.orderType || '—')}${order.tableNo ? ` · Ref ${escapeHtml(order.tableNo)}` : ''}</div>
      <div><strong>Status:</strong> ${escapeHtml(order.status)}</div>
      ${order.source ? `<div><strong>Source:</strong> ${escapeHtml(order.source)}</div>` : ''}
    </div>
    <div style="margin-top:10px">${(order.items || []).map((item) => `<div style="display:flex;justify-content:space-between;gap:12px;margin:6px 0"><span>${escapeHtml(item.name)} × ${item.qty}${item.note ? `<small style="display:block;color:var(--muted)">${escapeHtml(item.note)}</small>` : ''}</span><strong>${money(item.qty * item.price)}</strong></div>`).join('')}</div>
    <div style="display:flex;justify-content:space-between;margin-top:12px"><span>Subtotal</span><strong>${money(order.subtotal ?? order.amount ?? 0)}</strong></div>
    ${Number(order.discount || 0) > 0 ? `<div style="display:flex;justify-content:space-between;margin-top:4px"><span>Discount</span><strong>- ${money(order.discount)}</strong></div>` : ''}
    ${service > 0 ? `<div style="display:flex;justify-content:space-between;margin-top:4px"><span>Service charge</span><strong>${money(service)}</strong></div>` : ''}
    ${tax > 0 ? `<div style="display:flex;justify-content:space-between;margin-top:4px"><span>VAT/Tax</span><strong>${money(tax)}</strong></div>` : ''}
    <div style="display:flex;justify-content:space-between;margin-top:12px;font-size:18px;font-weight:800"><span>Total</span><span>${money(order.grandTotal ?? order.amount)}</span></div>
    <div style="margin-top:8px;color:var(--muted)"><strong>Payment:</strong> ${escapeHtml(order.payment)} ${order.paid ? '(Paid)' : '(Unpaid)'}${order.paymentReceived != null ? ` · Received ${money(order.paymentReceived)}` : ''}${order.change != null ? ` · Change ${money(order.change)}` : ''}${order.paymentRef ? ` · Ref ${escapeHtml(order.paymentRef)}` : ''}</div>
    ${Number(order.refundAmount || 0) > 0 ? `<div style="margin-top:8px;color:#b91c1c"><strong>Refund:</strong> ${money(order.refundAmount)}${order.refundReason ? ` · ${escapeHtml(order.refundReason)}` : ''}</div>` : ''}
    ${order.note ? `<div style="margin-top:10px"><strong>Note:</strong> ${escapeHtml(order.note)}</div>` : ''}
    <div class="toolbar" style="margin-top:16px"><button class="btn btn-primary" id="printReceiptBtn">Print</button><button class="btn" data-close>Close</button></div>`);
  $('#printReceiptBtn').onclick = () => window.print();
}
