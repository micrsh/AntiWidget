import React, { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Legend,
} from 'recharts';
import { TrendingDown, ShieldCheck, AlertTriangle, PauseCircle } from 'lucide-react';
import { formatAxisTick, formatHoursCompact } from '../utils/formatters.js';

const LINE_COLORS = {
  gemini_5h: '#38bdf8',
  gemini_weekly: '#34d399',
  claude_gpt_5h: '#f472b6',
  claude_gpt_weekly: '#a78bfa',
};

const FALLBACK_COLORS = ['#fbbf24', '#22d3ee', '#fb923c', '#818cf8'];

function getLineColor(key, idx) {
  return LINE_COLORS[key] || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
}

export default function UsageTrends({ t, lang, history, range, onChangeRange }) {
  const [mode, setMode] = useState('remaining'); // 'remaining' | 'used'

  const series = history?.series || [];
  const bucketsMeta = history?.buckets_meta || [];
  const forecasts = history?.forecasts || [];
  const warnThreshold = history?.thresholds?.warning_pct ?? 50;
  const critThreshold = history?.thresholds?.critical_pct ?? 20;

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            {t.trendsTitle}
          </h2>
          {history?.is_mock && (
            <p className="mt-1 text-xs text-violet-300/90">{t.mockChartNotice}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('remaining')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                mode === 'remaining'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.viewRemaining}
            </button>
            <button
              type="button"
              onClick={() => setMode('used')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                mode === 'used'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.viewUsed}
            </button>
          </div>

          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeRange('24h')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                range === '24h'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.range24h}
            </button>
            <button
              type="button"
              onClick={() => onChangeRange('7d')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                range === '7d'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.range7d}
            </button>
          </div>
        </div>
      </div>

      {/* Area Chart */}
      <div className="h-72 w-full">
        {series.length < 2 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 text-center text-sm text-slate-400">
            {t.noHistoryYet}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <defs>
                {bucketsMeta.map((b, idx) => {
                  const color = getLineColor(b.key, idx);
                  return (
                    <linearGradient key={b.key} id={`grad-${b.key}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={color} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={color} stopOpacity={0} />
                    </linearGradient>
                  );
                })}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="unix"
                tickFormatter={(unix) => formatAxisTick(unix, range, lang)}
                stroke="#64748b"
                fontSize={11}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
                stroke="#64748b"
                fontSize={11}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                  color: '#f1f5f9',
                }}
                labelFormatter={(unix) =>
                  new Date(unix * 1000).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')
                }
                formatter={(value, name) => [`${Number(value).toFixed(1)}%`, name]}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />

              {mode === 'remaining' && (
                <>
                  <ReferenceLine
                    y={warnThreshold}
                    stroke="#fbbf24"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                  />
                  <ReferenceLine
                    y={critThreshold}
                    stroke="#f43f5e"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                </>
              )}

              {bucketsMeta.map((b, idx) => {
                const color = getLineColor(b.key, idx);
                const dataKey = mode === 'remaining' ? b.key : `${b.key}_used`;
                return (
                  <Area
                    key={b.key}
                    type="monotone"
                    dataKey={dataKey}
                    name={b.label}
                    stroke={color}
                    strokeWidth={2}
                    fill={`url(#grad-${b.key})`}
                    dot={false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={false}
                  />
                );
              })}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Burn-Rate & Depletion Forecasts */}
      {forecasts.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {forecasts.map((fc) => {
            const isAtRisk = fc.safety_verdict === 'at_risk';
            const isSafeReset = fc.safety_verdict === 'safe_resets_first';
            const badgeClasses = isAtRisk
              ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
              : isSafeReset
              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700 bg-slate-800/70 text-slate-300';
            const VerdictIcon = isAtRisk
              ? AlertTriangle
              : isSafeReset
              ? ShieldCheck
              : PauseCircle;
            const verdictText = isAtRisk
              ? t.verdictAtRisk
              : isSafeReset
              ? t.verdictSafeReset
              : t.verdictSafeIdle;

            return (
              <div
                key={fc.bucket_id}
                className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">{fc.short_label}</span>
                  <TrendingDown className="h-3.5 w-3.5 text-slate-500" />
                </div>

                <div className="flex items-baseline gap-1">
                  <span className="font-mono text-lg font-bold text-slate-100">
                    {fc.burn_rate_pct_per_hour.toFixed(2)}
                  </span>
                  <span className="text-[11px] text-slate-400">{t.perHour}</span>
                </div>

                <div className="mt-2 space-y-1 text-[11px] text-slate-400">
                  <div className="flex justify-between">
                    <span>{t.etaDepletion}:</span>
                    <span className="font-mono text-slate-200">
                      {fc.eta_hours_to_zero !== null
                        ? formatHoursCompact(fc.eta_hours_to_zero, lang)
                        : t.never}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t.resetIn}:</span>
                    <span className="font-mono text-slate-200">
                      {fc.hours_until_reset !== null
                        ? formatHoursCompact(fc.hours_until_reset, lang)
                        : t.idleNotStarted}
                    </span>
                  </div>
                  {fc.reset_jumps_detected > 0 && (
                    <div className="flex justify-between">
                      <span>{t.resetJumps}:</span>
                      <span className="font-mono text-sky-300">{fc.reset_jumps_detected}</span>
                    </div>
                  )}
                </div>

                <div
                  className={`mt-2.5 inline-flex w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium ${badgeClasses}`}
                >
                  <VerdictIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{verdictText}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
