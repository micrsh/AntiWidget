import React, { useEffect, useState } from 'react';
import { X, Bell, Cloud, Save, Check } from 'lucide-react';

export default function SettingsModal({
  open,
  onClose,
  t,
  settings,
  groups,
  browserNotifyEnabled,
  onToggleBrowserNotify,
  onSaveSettings,
}) {
  const [pollMin, setPollMin] = useState(5);
  const [warnPct, setWarnPct] = useState(50);
  const [critPct, setCritPct] = useState(20);
  const [retentionDays, setRetentionDays] = useState(30);
  const [linuxNotify, setLinuxNotify] = useState(false);
  const [overrides, setOverrides] = useState({});
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [permState, setPermState] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    if (!open || !settings) return;
    setPollMin(settings.poll_interval_minutes ?? 5);
    setWarnPct(settings.warning_threshold_pct ?? 50);
    setCritPct(settings.critical_threshold_pct ?? 20);
    setRetentionDays(settings.retention_days ?? 30);
    setLinuxNotify(Boolean(settings.linux_notify_enabled));
    setOverrides(JSON.parse(JSON.stringify(settings.group_thresholds || {})));
    setErrorMsg('');
    setSavedOk(false);
  }, [open, settings]);

  if (!open) return null;

  const firebase = settings?.meta?.firebase || {};

  const handleRequestBrowserPerm = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setPermState(result);
    if (result === 'granted') {
      onToggleBrowserNotify(true);
    }
  };

  const toggleGroupOverride = (groupId) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (next[groupId]) {
        delete next[groupId];
      } else {
        next[groupId] = {
          warning_pct: Number(warnPct),
          critical_pct: Number(critPct),
        };
      }
      return next;
    });
  };

  const updateGroupOverride = (groupId, field, value) => {
    setOverrides((prev) => ({
      ...prev,
      [groupId]: {
        ...prev[groupId],
        [field]: value,
      },
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedOk(false);

    const cleanedOverrides = {};
    for (const [gid, val] of Object.entries(overrides)) {
      if (!val) continue;
      cleanedOverrides[gid] = {
        warning_pct: Number(val.warning_pct),
        critical_pct: Number(val.critical_pct),
      };
    }

    setSaving(true);
    try {
      await onSaveSettings({
        poll_interval_minutes: Number(pollMin),
        warning_threshold_pct: Number(warnPct),
        critical_threshold_pct: Number(critPct),
        retention_days: Number(retentionDays),
        linux_notify_enabled: linuxNotify,
        group_thresholds: cleanedOverrides,
      });
      setSavedOk(true);
      setTimeout(() => {
        setSavedOk(false);
        onClose();
      }, 600);
    } catch (err) {
      setErrorMsg(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-800 bg-slate-900/95 px-6 py-4 backdrop-blur">
          <h3 className="text-base font-semibold text-slate-100">{t.settingsTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-6 p-6">
          {/* Core numbers */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="text-slate-300">{t.pollInterval}</span>
              <input
                type="number"
                min="1"
                max="120"
                value={pollMin}
                onChange={(e) => setPollMin(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-slate-300">{t.retentionDays}</span>
              <input
                type="number"
                min="1"
                max="365"
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-amber-400">{t.warningThreshold}</span>
              <input
                type="number"
                min="2"
                max="99"
                value={warnPct}
                onChange={(e) => setWarnPct(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-rose-400">{t.criticalThreshold}</span>
              <input
                type="number"
                min="1"
                max="98"
                value={critPct}
                onChange={(e) => setCritPct(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-rose-500 focus:outline-none"
              />
            </label>
          </div>

          {/* Per-group threshold overrides */}
          <div className="space-y-3 border-t border-slate-800 pt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t.groupOverrides}
            </h4>
            <div className="space-y-2">
              {(groups || []).map((g) => {
                const active = Boolean(overrides[g.id]);
                return (
                  <div
                    key={g.id}
                    className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleGroupOverride(g.id)}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-500"
                      />
                      <div>
                        <div className="text-sm font-medium text-slate-200">{g.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {active ? t.enableOverride : t.useGlobal}
                        </div>
                      </div>
                    </div>

                    {active && (
                      <div className="flex items-center gap-2 text-xs">
                        <label className="flex items-center gap-1 text-amber-400">
                          Y:
                          <input
                            type="number"
                            min="2"
                            max="99"
                            value={overrides[g.id].warning_pct}
                            onChange={(e) => updateGroupOverride(g.id, 'warning_pct', e.target.value)}
                            className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-rose-400">
                          R:
                          <input
                            type="number"
                            min="1"
                            max="98"
                            value={overrides[g.id].critical_pct}
                            onChange={(e) => updateGroupOverride(g.id, 'critical_pct', e.target.value)}
                            className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Notifications */}
          <div className="space-y-3 border-t border-slate-800 pt-5">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Bell className="h-3.5 w-3.5" />
              {t.notifications}
            </h4>

            <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div>
                <div className="text-sm font-medium text-slate-200">{t.browserNotify}</div>
                <p className="text-xs text-slate-500">{t.browserNotifyDesc}</p>
              </div>
              {permState === 'granted' ? (
                <label className="flex shrink-0 items-center gap-2 text-xs text-emerald-400">
                  <input
                    type="checkbox"
                    checked={browserNotifyEnabled}
                    onChange={(e) => onToggleBrowserNotify(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  {t.notifyGranted}
                </label>
              ) : permState === 'denied' ? (
                <span className="shrink-0 text-xs text-rose-400">{t.notifyDenied}</span>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestBrowserPerm}
                  className="shrink-0 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/25"
                >
                  {t.enableNotifyBtn}
                </button>
              )}
            </div>

            <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div>
                <div className="text-sm font-medium text-slate-200">{t.linuxNotify}</div>
                <p className="text-xs text-slate-500">{t.linuxNotifyDesc}</p>
              </div>
              <input
                type="checkbox"
                checked={linuxNotify}
                onChange={(e) => setLinuxNotify(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-sky-500"
              />
            </div>
          </div>

          {/* Firebase RTDB read-only status */}
          <div className="space-y-2 border-t border-slate-800 pt-5">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Cloud className="h-3.5 w-3.5" />
              {t.firebaseStatus}
            </h4>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs text-slate-300">
              <div className="flex items-center justify-between">
                <span>{firebase.enabled ? t.firebaseEnabled : t.firebaseDisabled}</span>
                {firebase.enabled && (
                  <span className="font-mono text-slate-400">
                    {firebase.host}
                    {firebase.node_path}
                  </span>
                )}
              </div>
              {firebase.last_sync_at && (
                <div className="mt-1 text-slate-500">
                  {t.firebaseLastSync}: {new Date(firebase.last_sync_at).toLocaleString()}
                </div>
              )}
              {firebase.last_error && (
                <div className="mt-1 font-mono text-rose-400">{firebase.last_error}</div>
              )}
            </div>
          </div>

          {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

          <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {t.close}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60"
            >
              {savedOk ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              {savedOk ? t.saved : t.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
