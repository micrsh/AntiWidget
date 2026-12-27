import React from 'react';
import { Clock, Cpu, Sparkles, ShieldAlert } from 'lucide-react';
import { formatCountdown, getStatusClasses } from '../utils/formatters.js';

function statusLabel(status, t) {
  if (status === 'critical') return t.statusCritical;
  if (status === 'warning') return t.statusWarning;
  return t.statusOk;
}

export default function OverviewCards({ t, current, nowMs }) {
  const groups = current?.groups || [];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          {t.overviewTitle}
        </h2>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            {t.nextReset}:{' '}
            <strong className="font-mono text-slate-200">
              {current?.next_reset_at
                ? formatCountdown(current.next_reset_at, nowMs, t.idleNotStarted)
                : t.idleNotStarted}
            </strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {groups.map((group) => {
          const groupStyle = getStatusClasses(group.status);
          const isGemini = group.id === 'gemini';
          const Icon = isGemini ? Sparkles : Cpu;

          return (
            <article
              key={group.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 shadow-sm transition hover:border-slate-700/80"
            >
              {/* Card Header */}
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border ${groupStyle.border} ${groupStyle.bg}`}
                  >
                    <Icon className={`h-5 w-5 ${groupStyle.text}`} />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-slate-100">{group.name}</h3>
                    <p className="text-[11px] text-slate-500">
                      {t.warningThreshold.replace(' (%)', '')}: {group.thresholds?.warning_pct}% ·{' '}
                      {t.criticalThreshold.replace(' (%)', '')}: {group.thresholds?.critical_pct}%
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${groupStyle.border} ${groupStyle.bg} ${groupStyle.text}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${groupStyle.dot}`} />
                  {statusLabel(group.status, t)}
                </span>
              </div>

              {/* 5h & Weekly Bars */}
              <div className="space-y-4">
                {(group.buckets || []).map((bucket) => {
                  const style = getStatusClasses(bucket.status);
                  const is5h = bucket.window === '5h';
                  const title = is5h ? t.window5h : t.windowWeekly;

                  return (
                    <div
                      key={bucket.id}
                      className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5"
                    >
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-slate-300">{title}</span>
                          {bucket.status === 'critical' && (
                            <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                          )}
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className={`font-mono text-xl font-bold ${style.text}`}>
                            {bucket.remaining_pct.toFixed(1)}%
                          </span>
                          <span className="text-[11px] text-slate-500">{t.remaining}</span>
                        </div>
                      </div>

                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
                          style={{ width: `${Math.min(100, Math.max(0, bucket.remaining_pct))}%` }}
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500">
                          {t.used}: <span className="font-mono text-slate-300">{bucket.used_pct.toFixed(1)}%</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-slate-400">
                          <Clock className="h-3 w-3 text-slate-500" />
                          {bucket.reset_at ? (
                            <span className="font-mono text-slate-200">
                              {formatCountdown(bucket.reset_at, nowMs, t.idleNotStarted)}
                            </span>
                          ) : (
                            <span className="text-slate-400" title={t.idleHint}>
                              {t.idleNotStarted}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Member model tags */}
              {group.member_models?.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-800/70 pt-3">
                  <span className="mr-1 text-[11px] text-slate-500">{t.memberModels}:</span>
                  {group.member_models.map((model) => (
                    <span
                      key={model}
                      className="rounded-md border border-slate-700/80 bg-slate-800/60 px-2 py-0.5 text-[11px] text-slate-300"
                    >
                      {model}
                    </span>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
