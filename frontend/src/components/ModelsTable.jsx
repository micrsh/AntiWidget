import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw, Save, Check } from 'lucide-react';
import { formatCountdown, getStatusClasses } from '../utils/formatters.js';

function statusText(status, t) {
  if (status === 'critical') return t.statusCritical;
  if (status === 'warning') return t.statusWarning;
  return t.statusOk;
}

export default function ModelsTable({
  t,
  current,
  settings,
  nowMs,
  onSaveQuickSettings,
  onRefresh,
  refreshing,
}) {
  const [expanded, setExpanded] = useState({});
  const [pollMin, setPollMin] = useState(settings?.poll_interval_minutes ?? 5);
  const [warnPct, setWarnPct] = useState(settings?.warning_threshold_pct ?? 50);
  const [critPct, setCritPct] = useState(settings?.critical_threshold_pct ?? 20);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!settings) return;
    setPollMin(settings.poll_interval_minutes ?? 5);
    setWarnPct(settings.warning_threshold_pct ?? 50);
    setCritPct(settings.critical_threshold_pct ?? 20);
  }, [settings]);

  const groups = current?.groups || [];

  const toggleExpand = (id) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedOk(false);

    const w = Number(warnPct);
    const c = Number(critPct);
    const p = Number(pollMin);
    if (!Number.isFinite(w) || !Number.isFinite(c) || c >= w || c < 1 || w > 99) {
      setErrorMsg('Require 1 <= critical < warning <= 99');
      return;
    }
    if (!Number.isInteger(p) || p < 1 || p > 120) {
      setErrorMsg('Poll interval must be 1..120 minutes');
      return;
    }

    setSaving(true);
    try {
      await onSaveQuickSettings({
        poll_interval_minutes: p,
        warning_threshold_pct: w,
        critical_threshold_pct: c,
      });
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2000);
    } catch (err) {
      setErrorMsg(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const renderBucketCell = (bucket) => {
    if (!bucket) return <span className="text-slate-600">--</span>;
    const style = getStatusClasses(bucket.status);
    return (
      <div className="space-y-0.5">
        <div className="flex items-center gap-2 text-xs">
          <span className={`font-mono font-semibold ${style.text}`}>
            {bucket.remaining_pct.toFixed(1)}%
          </span>
          <span className="text-slate-500">
            ({t.used}: {bucket.used_pct.toFixed(1)}%)
          </span>
        </div>
        <div className="font-mono text-[11px] text-slate-400">
          {bucket.reset_at
            ? formatCountdown(bucket.reset_at, nowMs, t.idleNotStarted)
            : t.idleNotStarted}
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          {t.modelsTitle}
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/25 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? t.refreshing : t.refreshNow}
        </button>
      </div>

      {/* Expandable Group -> Model Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800/80">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-slate-950/90 text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">{t.colModel}</th>
              <th className="px-4 py-3 font-medium">{t.col5h}</th>
              <th className="px-4 py-3 font-medium">{t.colWeekly}</th>
              <th className="px-4 py-3 font-medium">{t.colStatus}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 bg-slate-900/40">
            {groups.map((group) => {
              const isOpen = Boolean(expanded[group.id]);
              const b5 = group.buckets?.find((b) => b.window === '5h');
              const bw = group.buckets?.find((b) => b.window === 'weekly');
              const style = getStatusClasses(group.status);

              return (
                <React.Fragment key={group.id}>
                  <tr
                    className="cursor-pointer transition hover:bg-slate-800/40"
                    onClick={() => toggleExpand(group.id)}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        )}
                        <div>
                          <div className="font-medium text-slate-100">{group.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {group.member_models?.length || 0} models ·{' '}
                            {isOpen ? t.collapse : t.expand}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{renderBucketCell(b5)}</td>
                    <td className="px-4 py-3">{renderBucketCell(bw)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.border} ${style.bg} ${style.text}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                        {statusText(group.status, t)}
                      </span>
                    </td>
                  </tr>

                  {isOpen &&
                    (group.member_models || []).map((modelName) => (
                      <tr key={`${group.id}-${modelName}`} className="bg-slate-950/50 text-xs">
                        <td className="py-2.5 pl-11 pr-4 text-slate-300">{modelName}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-400">
                          {b5 ? `${b5.remaining_pct.toFixed(1)}% (shared)` : '--'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-400">
                          {bw ? `${bw.remaining_pct.toFixed(1)}% (shared)` : '--'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">{statusText(group.status, t)}</td>
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Inline quick settings */}
      <form
        onSubmit={handleSubmit}
        className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-800/80 bg-slate-950/50 p-4 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="text-slate-400">{t.pollInterval}</span>
            <input
              type="number"
              min="1"
              max="120"
              value={pollMin}
              onChange={(e) => setPollMin(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-amber-400">{t.warningThreshold}</span>
            <input
              type="number"
              min="2"
              max="99"
              step="1"
              value={warnPct}
              onChange={(e) => setWarnPct(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-rose-400">{t.criticalThreshold}</span>
            <input
              type="number"
              min="1"
              max="98"
              step="1"
              value={critPct}
              onChange={(e) => setCritPct(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm text-slate-100 focus:border-rose-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex items-center gap-3">
          {errorMsg && <span className="text-xs text-rose-400">{errorMsg}</span>}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
          >
            {savedOk ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {savedOk ? t.saved : t.save}
          </button>
        </div>
      </form>
    </section>
  );
}
