export function createFirebaseSync(firebaseConfig) {
  const state = {
    enabled: Boolean(firebaseConfig?.enabled && firebaseConfig?.dbUrl),
    node_path: firebaseConfig?.nodePath || '/agy_usage/current.json',
    db_url_host: null,
    last_sync_at: null,
    last_status: null,
    last_error: null,
  };

  if (state.enabled) {
    try {
      state.db_url_host = new URL(firebaseConfig.dbUrl).host;
    } catch {
      state.db_url_host = 'invalid-url';
      state.last_error = 'Invalid FIREBASE_DB_URL';
    }
  }

  function buildTargetUrl() {
    const base = `${firebaseConfig.dbUrl}${state.node_path}`;
    if (firebaseConfig.dbSecret) {
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}auth=${encodeURIComponent(firebaseConfig.dbSecret)}`;
    }
    return base;
  }

  async function push(payload) {
    if (!state.enabled) return { skipped: true };
    if (state.db_url_host === 'invalid-url') {
      return { skipped: true, error: state.last_error };
    }

    try {
      const res = await fetch(buildTargetUrl(), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      state.last_status = res.status;
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        state.last_error = `HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ''}`;
        return { ok: false, error: state.last_error };
      }

      state.last_sync_at = new Date().toISOString();
      state.last_error = null;
      return { ok: true, status: res.status };
    } catch (err) {
      state.last_status = null;
      state.last_error = String(err?.message || err).slice(0, 160);
      return { ok: false, error: state.last_error };
    }
  }

  function getStatus() {
    return {
      enabled: state.enabled,
      host: state.db_url_host,
      node_path: state.node_path,
      auth_configured: Boolean(firebaseConfig?.dbSecret),
      last_sync_at: state.last_sync_at,
      last_status: state.last_status,
      last_error: state.last_error,
    };
  }

  return { push, getStatus };
}
