const RESET_JUMP_THRESHOLD_PCT = 0.5;

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function computeBucketForecast(points, bucketInfo, nowMs = Date.now()) {
  const windowType = bucketInfo?.window || 'weekly';
  const currentRemainingPct = Number(bucketInfo?.remaining_pct ?? 100);
  const resetAt = bucketInfo?.reset_at || null;

  let hoursUntilReset = null;
  if (resetAt) {
    const resetMs = Date.parse(resetAt);
    if (!Number.isNaN(resetMs)) {
      hoursUntilReset = Math.max(0, (resetMs - nowMs) / 3600000);
    }
  }

  const nowUnix = Math.floor(nowMs / 1000);
  const lookbackSec = windowType === '5h' ? 6 * 3600 : 7 * 86400;
  const filtered = (points || [])
    .filter((p) => p.fetched_unix >= nowUnix - lookbackSec)
    .sort((a, b) => a.fetched_unix - b.fetched_unix);

  if (filtered.length < 2) {
    return {
      bucket_id: bucketInfo.id,
      group_id: bucketInfo.group_id,
      group_name: bucketInfo.group_name,
      short_label: bucketInfo.short_label,
      window: windowType,
      current_remaining_pct: currentRemainingPct,
      burn_rate_pct_per_hour: 0,
      sample_points: filtered.length,
      reset_jumps_detected: 0,
      hours_until_reset: hoursUntilReset !== null ? round2(hoursUntilReset) : null,
      eta_hours_to_zero: null,
      eta_at: null,
      will_exhaust_before_reset: false,
      safety_verdict: 'safe_idle',
    };
  }

  // Detect reset jumps across ordered points
  let lastResetIndex = 0;
  let resetJumps = 0;
  for (let i = 1; i < filtered.length; i++) {
    const diff = filtered[i].remaining_pct - filtered[i - 1].remaining_pct;
    if (diff > RESET_JUMP_THRESHOLD_PCT) {
      resetJumps++;
      lastResetIndex = i;
    }
  }

  // For 5h rolling windows, measure burn rate strictly within the current cycle after the last reset jump
  const startIndex = windowType === '5h' ? lastResetIndex : 0;
  let totalConsumed = 0;
  let totalHours = 0;

  for (let i = startIndex + 1; i < filtered.length; i++) {
    const prev = filtered[i - 1];
    const curr = filtered[i];
    const dtHours = (curr.fetched_unix - prev.fetched_unix) / 3600;
    if (dtHours <= 0) continue;

    const deltaRemaining = curr.remaining_pct - prev.remaining_pct;
    if (deltaRemaining > RESET_JUMP_THRESHOLD_PCT) {
      // Skip reset jump segment so consumption rate stays accurate & non-negative
      continue;
    }

    const consumed = Math.max(0, prev.remaining_pct - curr.remaining_pct);
    totalConsumed += consumed;
    totalHours += dtHours;
  }

  const burnRatePctPerHour = totalHours >= 1 / 60 ? round2(totalConsumed / totalHours) : 0;

  let etaHoursToZero = null;
  let etaAt = null;
  let willExhaustBeforeReset = false;
  let safetyVerdict = 'safe_idle';

  if (burnRatePctPerHour > 0.01) {
    etaHoursToZero = round2(currentRemainingPct / burnRatePctPerHour);
    etaAt = new Date(nowMs + etaHoursToZero * 3600000).toISOString();

    if (hoursUntilReset !== null) {
      willExhaustBeforeReset = etaHoursToZero < hoursUntilReset;
      safetyVerdict = willExhaustBeforeReset ? 'at_risk' : 'safe_resets_first';
    } else {
      willExhaustBeforeReset = true;
      safetyVerdict = 'at_risk';
    }
  } else if (currentRemainingPct <= 0) {
    etaHoursToZero = 0;
    etaAt = new Date(nowMs).toISOString();
    willExhaustBeforeReset = true;
    safetyVerdict = 'at_risk';
  }

  return {
    bucket_id: bucketInfo.id,
    group_id: bucketInfo.group_id,
    group_name: bucketInfo.group_name,
    short_label: bucketInfo.short_label,
    window: windowType,
    current_remaining_pct: currentRemainingPct,
    burn_rate_pct_per_hour: burnRatePctPerHour,
    sample_points: filtered.length,
    reset_jumps_detected: resetJumps,
    hours_until_reset: hoursUntilReset !== null ? round2(hoursUntilReset) : null,
    eta_hours_to_zero: etaHoursToZero,
    eta_at: etaAt,
    will_exhaust_before_reset: willExhaustBeforeReset,
    safety_verdict: safetyVerdict,
  };
}

export function buildAllForecasts(points, currentPayload, nowMs = Date.now()) {
  const byBucket = new Map();
  for (const p of points || []) {
    const key = `${p.group_id}_${p.window}`;
    if (!byBucket.has(key)) byBucket.set(key, []);
    byBucket.get(key).push(p);
  }

  return (currentPayload.buckets || []).map((bucket) => {
    const key = `${bucket.group_id}_${bucket.window}`;
    const bucketPoints = byBucket.get(key) || [];
    return computeBucketForecast(bucketPoints, bucket, nowMs);
  });
}

export function buildChartSeries(points) {
  // Group bucket_points by 1-minute bucketed timestamp so lines align cleanly
  const rowsByTs = new Map();
  const bucketsMetaMap = new Map();

  for (const p of points || []) {
    const key = `${p.group_id}_${p.window}`;
    const bucketTs = Math.floor(p.fetched_unix / 60) * 60;

    if (!bucketsMetaMap.has(key)) {
      bucketsMetaMap.set(key, {
        key,
        bucket_id: p.bucket_id,
        group_id: p.group_id,
        group_name: p.group_name,
        window: p.window,
        label: `${p.group_id === 'gemini' ? 'Gemini' : p.group_id === 'claude_gpt' ? 'Claude/GPT' : p.group_name} ${p.window === '5h' ? '5h' : 'Weekly'}`,
      });
    }

    if (!rowsByTs.has(bucketTs)) {
      rowsByTs.set(bucketTs, {
        unix: bucketTs,
        timestamp: new Date(bucketTs * 1000).toISOString(),
      });
    }

    const row = rowsByTs.get(bucketTs);
    row[key] = Math.round(p.remaining_pct * 10) / 10;
    row[`${key}_used`] = Math.round(p.used_pct * 10) / 10;
  }

  const series = Array.from(rowsByTs.values()).sort((a, b) => a.unix - b.unix);
  return {
    series,
    buckets_meta: Array.from(bucketsMetaMap.values()),
  };
}
