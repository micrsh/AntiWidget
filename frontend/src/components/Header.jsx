import React from 'react';
import {
  Activity,
  RefreshCw,
  Settings,
  FlaskConical,
  Globe,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { formatTimeShort } from '../utils/formatters.js';

export default function Header({
  t,
  lang,
  onToggleLang,
  current,
  demoMockMode,
  onToggleDemo,
  onRefresh,
  refreshing,
  onOpenSettings,
}) {
  const source = current?.source || 'cli';
  const isDemo = Boolean(demoMockMode || source === 'mock');
  const isFallback = !isDemo && source === 'fallback_mock';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Brand & source badge */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-emerald-500 shadow-lg shadow-sky-500/20">
              <Activity className="h-5 w-5 text-slate-950" strokeWidth={2.5} />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-100 sm:text-lg">
                {t.appTitle}
              </h1>
              <p className="text-xs text-slate-400">{t.appSubtitle}</p>
            </div>
          </div>

          {isDemo ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/35 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-300">
              <FlaskConical className="h-3.5 w-3.5" />
              {t.sourceDemo}
            </span>
          ) : isFallback ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300"
              title={current?.cli_error || ''}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {t.sourceFallback}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t.sourceCli}
            </span>
          )}

          {current?.updated_at && (
            <span className="hidden text-xs text-slate-500 sm:inline">
              {t.lastUpdated}: {formatTimeShort(current.updated_at, lang)}
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleDemo}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              demoMockMode
                ? 'border-violet-500/50 bg-violet-500/20 text-violet-200 hover:bg-violet-500/30'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:text-slate-100'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            {t.demoMode}
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-slate-100"
            title="Switch language"
          >
            <Globe className="h-3.5 w-3.5" />
            {lang === 'vi' ? 'VI' : 'EN'}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? t.refreshing : t.refreshNow}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.settings}</span>
          </button>
        </div>
      </div>

      {isFallback && current?.cli_error && (
        <div className="border-t border-amber-500/20 bg-amber-950/30 px-4 py-1.5 text-xs text-amber-200/90 sm:px-6">
          <div className="mx-auto flex max-w-7xl items-center gap-2 truncate">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="font-medium">{t.cliErrorLabel}:</span>
            <span className="truncate font-mono text-[11px]">{current.cli_error}</span>
          </div>
        </div>
      )}
    </header>
  );
}
