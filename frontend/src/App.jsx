import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { api, getStoredToken, setStoredToken } from './api.js';
import { translations } from './i18n.js';
import Header from './components/Header.jsx';
import OverviewCards from './components/OverviewCards.jsx';
import UsageTrends from './components/UsageTrends.jsx';
import ModelsTable from './components/ModelsTable.jsx';
import ContextAnalyzer from './components/ContextAnalyzer.jsx';
import SettingsModal from './components/SettingsModal.jsx';

const LANG_KEY = 'antiwidget_lang';
const BROWSER_NOTIFY_KEY = 'antiwidget_browser_notify';

export default function App() {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'vi';
    } catch {
      return 'vi';
    }
  });
  const t = translations[lang];

  const [current, setCurrent] = useState(null);
  const [history, setHistory] = useState(null);
  const [settings, setSettings] = useState(null);
  const [range, setRange] = useState('24h');
  const [refreshing, setRefreshing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [authNeeded, setAuthNeeded] = useState(false);
  const [tokenInput, setTokenInput] = useState(() => getStoredToken());
  const [authError, setAuthError] = useState('');
  const [browserNotifyEnabled, setBrowserNotifyEnabled] = useState(() => {
    try {
      return localStorage.getItem(BROWSER_NOTIFY_KEY) === '1';
    } catch {
      return false;
    }
  });

  const lastAlertedRef = useRef(new Map());

  const checkBrowserAlerts = useCallback(
    (payload) => {
      if (!browserNotifyEnabled || !payload || payload.is_mock) return;
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

      const now = Date.now();
      for (const b of payload.buckets || []) {
        if (b.status !== 'critical') continue;
        const lastAt = lastAlertedRef.current.get(b.id) || 0;
        if (now - lastAt < 30 * 60 * 1000) continue;
        lastAlertedRef.current.set(b.id, now);
        new Notification('AntiWidget Quota Alert', {
          body: `${b.short_label}: ${b.remaining_pct.toFixed(1)}% remaining (reset: ${b.reset_human})`,
        });
      }
    },
    [browserNotifyEnabled]
  );

  const loadAll = useCallback(
    async (selectedRange = range) => {
      try {
        const [cur, hist, set] = await Promise.all([
          api.getCurrent(),
          api.getHistory(selectedRange),
          api.getSettings(),
        ]);
        setCurrent(cur);
        setHistory(hist);
        setSettings(set);
        setAuthNeeded(false);
        setAuthError('');
        checkBrowserAlerts(cur);
      } catch (err) {
        if (err.status === 401) {
          setAuthNeeded(true);
        }
      }
    },
    [range, checkBrowserAlerts]
  );

  useEffect(() => {
    loadAll(range);
  }, [loadAll, range]);

  // 30s background UI refresh
  useEffect(() => {
    const id = setInterval(() => {
      loadAll(range);
    }, 30000);
    return () => clearInterval(id);
  }, [loadAll, range]);

  // 1s live countdown clock
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const handleToggleLang = () => {
    const next = lang === 'vi' ? 'en' : 'vi';
    setLang(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleToggleBrowserNotify = (val) => {
    setBrowserNotifyEnabled(val);
    try {
      localStorage.setItem(BROWSER_NOTIFY_KEY, val ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await api.refresh();
      await loadAll(range);
    } catch (err) {
      if (err.status === 401) setAuthNeeded(true);
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleDemo = async () => {
    const nextVal = !settings?.demo_mock_mode;
    const updated = await api.patchSettings({ demo_mock_mode: nextVal });
    setSettings(updated);
    await loadAll(range);
  };

  const handleSaveSettings = async (patch) => {
    const updated = await api.patchSettings(patch);
    setSettings(updated);
    await loadAll(range);
  };

  const handleUnlock = async (e) => {
    e.preventDefault();
    setStoredToken(tokenInput);
    try {
      const cur = await api.getCurrent();
      setCurrent(cur);
      setAuthNeeded(false);
      setAuthError('');
      await loadAll(range);
    } catch {
      setAuthError(t.authInvalid);
    }
  };

  if (authNeeded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl"
        >
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-sky-400" />
            <h1 className="text-base font-semibold text-slate-100">{t.authTitle}</h1>
          </div>
          <p className="text-xs text-slate-400">{t.authDesc}</p>
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder={t.authPlaceholder}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
          />
          {authError && <p className="text-xs text-rose-400">{authError}</p>}
          <button
            type="submit"
            className="w-full rounded-lg bg-sky-600 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            {t.authSubmit}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Header
        t={t}
        lang={lang}
        onToggleLang={handleToggleLang}
        current={current}
        demoMockMode={Boolean(settings?.demo_mock_mode)}
        onToggleDemo={handleToggleDemo}
        onRefresh={handleRefresh}
        refreshing={refreshing}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <OverviewCards t={t} current={current} nowMs={nowMs} />

        <UsageTrends
          t={t}
          lang={lang}
          history={history}
          range={range}
          onChangeRange={setRange}
        />

        <ModelsTable
          t={t}
          current={current}
          settings={settings}
          nowMs={nowMs}
          onSaveQuickSettings={handleSaveSettings}
          onRefresh={handleRefresh}
          refreshing={refreshing}
        />

        <ContextAnalyzer t={t} />
      </main>

      <footer className="border-t border-slate-900 py-5 text-center text-xs text-slate-500">
        {t.autoRefreshHint} · {t.widgetsTip}{' '}
        <a
          href="/api/usage/current"
          target="_blank"
          rel="noreferrer"
          className="font-mono text-sky-400 hover:underline"
        >
          /api/usage/current
        </a>
      </footer>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        t={t}
        settings={settings}
        groups={current?.groups || []}
        browserNotifyEnabled={browserNotifyEnabled}
        onToggleBrowserNotify={handleToggleBrowserNotify}
        onSaveSettings={handleSaveSettings}
      />
    </div>
  );
}
