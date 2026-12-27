const WINDOW_LABELS = {
  '5h': '5h',
  weekly: 'Wk',
};

const GROUP_SHORT_LABELS = {
  gemini: 'Gemini',
  claude_gpt: 'Claude/GPT',
};

export function formatDurationCompact(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return 'idle';
  }
  const s = Math.max(0, Math.floor(seconds));
  if (s === 0) return 'now';
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${s}s`;
}

export function getEffectiveThresholds(groupId, settings = {}) {
  const globalWarn = Number(settings.warning_threshold_pct ?? 50);
  const globalCrit = Number(settings.critical_threshold_pct ?? 20);
  const override = settings.group_thresholds?.[groupId];

  const warningPct = Number.isFinite(Number(override?.warning_pct))
    ? Number(override.warning_pct)
    : globalWarn;
  const criticalPct = Number.isFinite(Number(override?.critical_pct))
    ? Number(override.critical_pct)
    : globalCrit;

  if (criticalPct >= warningPct) {
    return { warning_pct: globalWarn, critical_pct: globalCrit };
  }
  return { warning_pct: warningPct, critical_pct: criticalPct };
}

export function computeStatus(remainingPct, thresholds) {
  if (remainingPct < thresholds.critical_pct) return 'critical';
  if (remainingPct <= thresholds.warning_pct) return 'warning';
  return 'ok';
}

function worstStatus(a, b) {
  const rank = { ok: 0, warning: 1, critical: 2 };
  return (rank[b] ?? 0) > (rank[a] ?? 0) ? b : a;
}

export function buildCurrentPayload(normalized, settings = {}, meta = {}) {
  const nowMs = meta.nowMs ?? Date.now();
  const updatedAt = meta.updatedAt ?? new Date(nowMs).toISOString();
  const updatedUnix = Math.floor(nowMs / 1000);
  const source = meta.source ?? 'cli';
  const isMock = Boolean(meta.isMock ?? source !== 'cli');
  const cliError = meta.cliError ?? null;

  const globalThresholds = {
    warning_pct: Number(settings.warning_threshold_pct ?? 50),
    critical_pct: Number(settings.critical_threshold_pct ?? 20),
  };

  let overallStatus = 'ok';
  let lowestPct = 100;
  let lowestLabel = '';
  let nextResetAt = null;
  let nextResetInSec = null;

  const groupsOut = [];
  const flatBuckets = [];

  for (const group of normalized.groups || []) {
    const groupThresholds = getEffectiveThresholds(group.id, settings);
    const shortGroup = GROUP_SHORT_LABELS[group.id] || group.name;
    let groupWorst = 'ok';

    const bucketsOut = (group.buckets || []).map((b) => {
      const remainingPct = Math.round(Math.min(100, Math.max(0, Number(b.remaining_pct ?? 0))) * 10) / 10;
      const usedPct = Math.round((100 - remainingPct) * 10) / 10;
      const status = computeStatus(remainingPct, groupThresholds);
      groupWorst = worstStatus(groupWorst, status);
      overallStatus = worstStatus(overallStatus, status);

      let resetInSec = null;
      if (b.reset_at) {
        const resetMs = Date.parse(b.reset_at);
        if (!Number.isNaN(resetMs)) {
          resetInSec = Math.max(0, Math.floor((resetMs - nowMs) / 1000));
          if (nextResetInSec === null || resetInSec < nextResetInSec) {
            nextResetInSec = resetInSec;
            nextResetAt = b.reset_at;
          }
        }
      }

      const resetHuman = b.reset_at ? formatDurationCompact(resetInSec) : 'idle';
      const winLabel = WINDOW_LABELS[b.window] || b.window;
      const bucketLabel = `${shortGroup} ${winLabel}`;

      if (remainingPct < lowestPct || lowestLabel === '') {
        lowestPct = remainingPct;
        lowestLabel = bucketLabel;
      }

      const bucketObj = {
        id: b.id,
        group_id: group.id,
        group_name: group.name,
        short_label: bucketLabel,
        name: b.name,
        description: b.description || '',
        window: b.window,
        remaining_pct: remainingPct,
        used_pct: usedPct,
        status,
        reset_at: b.reset_at || null,
        reset_in_sec: resetInSec,
        reset_human: resetHuman,
        active: Boolean(b.reset_at),
      };

      flatBuckets.push(bucketObj);
      return bucketObj;
    });

    groupsOut.push({
      id: group.id,
      name: group.name,
      short_name: shortGroup,
      description: group.description || '',
      member_models: group.member_models || [],
      status: groupWorst,
      thresholds: groupThresholds,
      buckets: bucketsOut,
    });
  }

  const findBucket = (groupId, windowKey) =>
    flatBuckets.find((b) => b.group_id === groupId && b.window === windowKey) || null;

  const g5 = findBucket('gemini', '5h');
  const gw = findBucket('gemini', 'weekly');
  const c5 = findBucket('claude_gpt', '5h');
  const cw = findBucket('claude_gpt', 'weekly');

  return {
    updated_at: updatedAt,
    updated_unix: updatedUnix,
    source,
    is_mock: isMock,
    cli_error: cliError,
    description: normalized.description || '',
    overall_status: overallStatus,
    lowest_pct: lowestPct,
    lowest_label: lowestLabel,
    next_reset_at: nextResetAt,
    next_reset_in_sec: nextResetInSec,
    next_reset_human: nextResetAt ? formatDurationCompact(nextResetInSec) : 'idle',

    // Flat widget-friendly keys
    gemini_5h_pct: g5?.remaining_pct ?? null,
    gemini_5h_used_pct: g5?.used_pct ?? null,
    gemini_5h_status: g5?.status ?? 'ok',
    gemini_5h_reset_at: g5?.reset_at ?? null,
    gemini_5h_reset_human: g5?.reset_human ?? 'idle',

    gemini_weekly_pct: gw?.remaining_pct ?? null,
    gemini_weekly_used_pct: gw?.used_pct ?? null,
    gemini_weekly_status: gw?.status ?? 'ok',
    gemini_weekly_reset_at: gw?.reset_at ?? null,
    gemini_weekly_reset_human: gw?.reset_human ?? 'idle',

    claude_gpt_5h_pct: c5?.remaining_pct ?? null,
    claude_gpt_5h_used_pct: c5?.used_pct ?? null,
    claude_gpt_5h_status: c5?.status ?? 'ok',
    claude_gpt_5h_reset_at: c5?.reset_at ?? null,
    claude_gpt_5h_reset_human: c5?.reset_human ?? 'idle',

    claude_gpt_weekly_pct: cw?.remaining_pct ?? null,
    claude_gpt_weekly_used_pct: cw?.used_pct ?? null,
    claude_gpt_weekly_status: cw?.status ?? 'ok',
    claude_gpt_weekly_reset_at: cw?.reset_at ?? null,
    claude_gpt_weekly_reset_human: cw?.reset_human ?? 'idle',

    thresholds: globalThresholds,
    groups: groupsOut,
    buckets: flatBuckets,
  };
}
