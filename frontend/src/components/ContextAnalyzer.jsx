import React, { useMemo, useState, useEffect } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { Layers, Sparkles, Trash2 } from 'lucide-react';
import { parseContextOutput, SAMPLE_CONTEXT_OUTPUT } from '../utils/contextParser.js';
import { formatNumber } from '../utils/formatters.js';

const STORAGE_KEY = 'antiwidget_context_paste';

export default function ContextAnalyzer({ t }) {
  const [rawInput, setRawInput] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      if (rawInput) localStorage.setItem(STORAGE_KEY, rawInput);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, [rawInput]);

  const parsed = useMemo(() => parseContextOutput(rawInput), [rawInput]);
  const donutData = parsed.customizationItems.filter((item) => item.tokens > 0);
  const rulesPct = Math.min(100, (parsed.rulesTokens / parsed.rulesBudget) * 100);
  const sharedPct = Math.min(100, (parsed.sharedPoolTokens / parsed.sharedPoolBudget) * 100);
  const windowUsedPct =
    parsed.totalCapacity > 0
      ? Math.min(100, (parsed.usedWindowTokens / parsed.totalCapacity) * 100)
      : 0;

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              {t.contextTitle}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">{t.contextSubtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRawInput(SAMPLE_CONTEXT_OUTPUT)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.loadSample}
          </button>
          <button
            type="button"
            onClick={() => setRawInput('')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-slate-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t.clearText}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Paste textarea */}
        <div className="lg:col-span-5">
          <textarea
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={t.contextPlaceholder}
            rows={11}
            className="h-full min-h-[240px] w-full resize-y rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/60 focus:outline-none"
          />
        </div>

        {/* Parsed visualization */}
        <div className="space-y-4 lg:col-span-7">
          {!parsed.hasData ? (
            <div className="flex h-full min-h-[240px] items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 text-center text-sm text-slate-400">
              {t.noContextParsed}
            </div>
          ) : (
            <>
              {/* Donut + breakdown table */}
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800/80 bg-slate-950/50 p-4 sm:grid-cols-2">
                <div className="h-52">
                  {donutData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={donutData}
                          dataKey="tokens"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={80}
                          paddingAngle={2}
                        >
                          {donutData.map((entry) => (
                            <Cell key={entry.key} fill={entry.color} stroke="none" />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            borderColor: '#334155',
                            borderRadius: '0.75rem',
                            fontSize: '12px',
                            color: '#f1f5f9',
                          }}
                          formatter={(val) => [`${formatNumber(val)} tok`, '']}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-slate-500">
                      {t.noContextParsed}
                    </div>
                  )}
                </div>

                <div className="flex flex-col justify-center">
                  <div className="mb-2 flex items-baseline justify-between border-b border-slate-800 pb-2">
                    <span className="text-xs font-medium text-slate-400">
                      {t.totalCustomizations}
                    </span>
                    <span className="font-mono text-base font-bold text-slate-100">
                      {formatNumber(parsed.customizationTotal)} tok
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {parsed.customizationItems.map((item) => {
                      const share =
                        parsed.customizationTotal > 0
                          ? (item.tokens / parsed.customizationTotal) * 100
                          : 0;
                      return (
                        <div key={item.key} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-slate-300">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            {item.label}
                          </span>
                          <span className="font-mono text-slate-300">
                            {formatNumber(item.tokens)}{' '}
                            <span className="text-slate-500">({share.toFixed(1)}%)</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 20k Budget Bars */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-400">{t.rulesBudget}</span>
                    <span className="font-mono text-slate-200">{rulesPct.toFixed(1)}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        rulesPct > 90 ? 'bg-rose-500' : rulesPct > 70 ? 'bg-amber-400' : 'bg-sky-400'
                      }`}
                      style={{ width: `${rulesPct}%` }}
                    />
                  </div>
                  <div className="mt-1 text-right font-mono text-[11px] text-slate-500">
                    {formatNumber(parsed.rulesTokens)} / 20,000
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="truncate text-slate-400">{t.customizationsBudget}</span>
                    <span className="ml-2 font-mono text-slate-200">{sharedPct.toFixed(1)}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        sharedPct > 90 ? 'bg-rose-500' : sharedPct > 70 ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${sharedPct}%` }}
                    />
                  </div>
                  <div className="mt-1 text-right font-mono text-[11px] text-slate-500">
                    {formatNumber(parsed.sharedPoolTokens)} / 20,000
                  </div>
                </div>
              </div>

              {/* Overall Context Window stacked bar */}
              {parsed.totalCapacity > 0 && (
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">{t.contextWindowOverview}</span>
                    <span className="font-mono text-slate-200">
                      {formatNumber(parsed.usedWindowTokens)} / {formatNumber(parsed.totalCapacity)} (
                      {windowUsedPct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
                    {parsed.windowItems
                      .filter((w) => w.tokens > 0 && w.key !== 'free_space')
                      .map((w) => (
                        <div
                          key={w.key}
                          style={{
                            width: `${(w.tokens / parsed.totalCapacity) * 100}%`,
                            backgroundColor: w.color,
                          }}
                          title={`${w.label}: ${formatNumber(w.tokens)} tokens`}
                        />
                      ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
                    {parsed.windowItems
                      .filter((w) => w.tokens > 0)
                      .map((w) => (
                        <span key={w.key} className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: w.color }}
                          />
                          {w.label}: {formatNumber(w.tokens)}
                        </span>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
