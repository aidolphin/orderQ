const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function request(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { ...(options.body ? JSON_HEADERS : {}), ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const error = new Error(data?.error || `Request failed (${res.status})`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const api = {
  me: () => request('/api/me'),
  login: (username, password) => request('/api/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  logout: () => request('/api/logout', { method: 'POST' }),
  state: () => request('/api/state'),
  createCustomer: (payload) => request('/api/customers', { method: 'POST', body: JSON.stringify(payload) }),
  createOrder: (payload) => request('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
  updateOrder: (id, payload) => request(`/api/orders/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  createExpense: (payload) => request('/api/expenses', { method: 'POST', body: JSON.stringify(payload) }),
  resetDemo: () => request('/api/reset-demo', { method: 'POST' }),
  changePassword: (payload) => request('/api/change-password', { method: 'POST', body: JSON.stringify(payload) }),
  getPublicMenu: () => request('/api/public/menu'),
  createPublicOrder: (payload) => request('/api/public/orders', { method: 'POST', body: JSON.stringify(payload) }),
  getPublicOrder: (id) => request(`/api/public/orders/${encodeURIComponent(id)}`),
  eventsUrl: () => '/api/events',
};
