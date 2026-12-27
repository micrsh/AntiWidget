import { execFile } from 'node:child_process';

const COOLDOWN_MS = 30 * 60 * 1000;

export function createNotifier() {
  const lastAlertByBucket = new Map();

  function notifyIfCritical(payload, settings) {
    if (!settings?.linux_notify_enabled) return;
    if (payload?.is_mock) return;

    const now = Date.now();
    for (const bucket of payload?.buckets || []) {
      if (bucket.status !== 'critical') continue;

      const lastAt = lastAlertByBucket.get(bucket.id) || 0;
      if (now - lastAt < COOLDOWN_MS) continue;

      lastAlertByBucket.set(bucket.id, now);
      const title = 'Antigravity Quota Alert';
      const body = `${bucket.short_label} is at ${bucket.remaining_pct}% remaining (reset: ${bucket.reset_human})`;

      execFile(
        'notify-send',
        ['-u', 'critical', '-a', 'AntiWidget', title, body],
        { timeout: 4000 },
        () => {
          // Ignore errors gracefully on headless/WSL environments without libnotify daemon
        }
      );
    }
  }

  return { notifyIfCritical };
}
