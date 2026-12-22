import { $, branchName, fmtDateTime } from '../utils.js';
import { toast } from '../ui.js';
import { runtime, branches } from './runtime.js';

export function exportCSV() {
  const rows = [['Order ID', 'Date', 'Customer', 'Phone', 'Branch', 'Items', 'Amount', 'Payment', 'Paid', 'Status']];
  for (const order of runtime.state.orders) {
    rows.push([order.id, fmtDateTime(order.createdAt), order.customer, order.phone, branchName(branches(), order.branch), order.items.map((i) => `${i.name} x${i.qty}`).join('; '), order.amount, order.payment, order.paid ? 'Yes' : 'No', order.status]);
  }
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `roms-orders-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  URL.revokeObjectURL(url);
  toast('CSV exported');
}

export function exportAccountingCSV(orders, expenses, scopeLabel = 'All branches') {
  const rows = [['Type', 'Date', 'ID/Title', 'Branch', 'Customer/Details', 'Method', 'Amount', 'Paid', 'Status']];
  for (const order of orders) {
    rows.push(['Order', fmtDateTime(order.createdAt), order.id, branchName(branches(), order.branch), `${order.customer}${order.phone ? ` (${order.phone})` : ''}`, order.payment, order.amount, order.paid ? 'Yes' : 'No', order.status]);
  }
  for (const expense of expenses) {
    rows.push(['Expense', fmtDateTime(expense.createdAt), expense.title, branchName(branches(), expense.branch), '', '', expense.amount, 'Yes', 'Recorded']);
  }
  rows.push([]);
  rows.push(['Summary', '', scopeLabel, '', `Orders: ${orders.length}`, `Expenses: ${expenses.length}`, '', '', '']);
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `roms-accounting-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  URL.revokeObjectURL(url);
  toast('Accounting CSV exported');
}
