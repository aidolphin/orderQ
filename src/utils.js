export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const money = (amount) => `NPR ${Number(amount || 0).toLocaleString('en-IN')}`;
export const nowISO = () => new Date().toISOString();
export const uid = (prefix) => `${prefix}${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
export const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

export const fmtDateTime = (value) => new Date(value).toLocaleString();
export const fmtTime = (value) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const branchName = (branches, id) => branches.find((b) => b.id === id)?.name || id;
