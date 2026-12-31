const TOKEN_KEY = 'tem_auth_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    if (!res.ok) throw new Error('Export failed');
    return res.text();
  }
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  login: (email, password) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (payload) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/api/auth/me'),

  getDashboard: () => request('/api/analytics/dashboard'),
  getTransactions: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all')
    ).toString();
    return request(`/api/transactions${qs ? `?${qs}` : ''}`);
  },
  extractOcr: (formData) =>
    request('/api/ocr/extract', { method: 'POST', body: formData }),
  extractOcrText: (rawText) =>
    request('/api/ocr/extract', { method: 'POST', body: JSON.stringify({ rawText }) }),
  createTransaction: (formDataOrJson) =>
    request('/api/transactions', {
      method: 'POST',
      body: formDataOrJson instanceof FormData ? formDataOrJson : JSON.stringify(formDataOrJson)
    }),
  updateStatus: (id, status) =>
    request(`/api/transactions/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteTransaction: (id) =>
    request(`/api/transactions/${id}`, { method: 'DELETE' }),
  exportCsv: () => request('/api/transactions/export/csv'),
  exportGstTally: () => request('/api/transactions/export/gst-tally'),

  getPlans: (operator = 'all') => request(`/api/plans?operator=${encodeURIComponent(operator)}`),
  scrapePlans: (operator = 'all') =>
    request('/api/plans/scrape', { method: 'POST', body: JSON.stringify({ operator }) }),

  getUsers: () => request('/api/users'),
  updateUserBudget: (id, monthlyBudget) =>
    request(`/api/users/${id}/budget`, { method: 'PATCH', body: JSON.stringify({ monthlyBudget }) }),

  phoneLookup: (phone) =>
    request('/api/intel/phone-lookup', { method: 'POST', body: JSON.stringify({ phone }) }),
  verifyGstin: (gstin) =>
    request('/api/intel/gstin-verify', { method: 'POST', body: JSON.stringify({ gstin }) }),
  utrCrosscheck: (csvText) =>
    request('/api/intel/utr-crosscheck', { method: 'POST', body: JSON.stringify({ csvText }) }),
  importEmailBill: (rawEmailText) =>
    request('/api/intel/email-bill-import', { method: 'POST', body: JSON.stringify({ rawEmailText }) })
};
