const TOKEN_KEY = 'antiwidget_api_token';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token.trim());
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    const err = new Error('UNAUTHORIZED');
    err.status = 401;
    throw err;
  }

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore parse error
    }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export const api = {
  health: () => request('/api/health'),
  getCurrent: () => request('/api/usage/current'),
  getHistory: (range = '24h') => request(`/api/usage/history?range=${encodeURIComponent(range)}`),
  refresh: () => request('/api/usage/refresh', { method: 'POST' }),
  getModels: () => request('/api/models'),
  getSettings: () => request('/api/settings'),
  patchSettings: (body) =>
    request('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};
