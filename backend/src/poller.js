import { fetchAgyUsage } from './agyCli.js';
import { buildCurrentPayload } from './payload.js';
import { buildMockNormalized } from './mockData.js';

export function createPoller({ config, db, firebaseSync, notifier, usageFetcher = fetchAgyUsage }) {
  let timer = null;
  let inFlight = null;
  let lastRawNormalized = null;
  let lastMeta = {
    source: 'cli',
    isMock: false,
    cliError: null,
    updatedAt: null,
    commandUsed: null,
  };
  let lastSnapshot = null;

  // Hydrate from latest real snapshot in DB if present
  const existing = db.getLatestSnapshot();
  if (existing?.payload) {
    lastSnapshot = existing.payload;
    lastMeta = {
      source: existing.payload.source || 'cli',
      isMock: Boolean(existing.payload.is_mock),
      cliError: existing.payload.cli_error || null,
      updatedAt: existing.payload.updated_at || existing.fetched_at,
      commandUsed: 'cache',
    };
  }

  async function refreshOnce({ reason = 'schedule' } = {}) {
    if (inFlight) return inFlight;

    inFlight = (async () => {
      const settings = db.getSettings();
      const nowMs = Date.now();

      if (settings.demo_mock_mode) {
        const mockRaw = buildMockNormalized(nowMs);
        const payload = buildCurrentPayload(mockRaw, settings, {
          nowMs,
          source: 'mock',
          isMock: true,
          cliError: null,
        });
        lastRawNormalized = mockRaw;
        lastMeta = {
          source: 'mock',
          isMock: true,
          cliError: null,
          updatedAt: payload.updated_at,
          commandUsed: 'demo_mock',
          reason,
        };
        lastSnapshot = payload;
        return payload;
      }

      try {
        const fetched = await usageFetcher({
          agyBin: config.agyBin,
          timeoutMs: config.agyTimeoutMs,
        });
        const payload = buildCurrentPayload(fetched, settings, {
          nowMs,
          source: 'cli',
          isMock: false,
          cliError: null,
        });
        lastRawNormalized = fetched;
        lastMeta = {
          source: 'cli',
          isMock: false,
          cliError: null,
          updatedAt: payload.updated_at,
          commandUsed: fetched.command_used || `${config.agyBin} usage --json`,
          reason,
        };
        lastSnapshot = payload;
        db.saveSnapshot(payload);
        notifier.notifyIfCritical(payload, settings);

        // Push asynchronously without failing local refresh if remote Firebase is down
        firebaseSync.push(payload).catch(() => {});
        return payload;
      } catch (err) {
        const errMsg = String(err?.message || err || 'agy CLI unavailable');
        const fallbackRaw = buildMockNormalized(nowMs);
        const payload = buildCurrentPayload(fallbackRaw, settings, {
          nowMs,
          source: 'fallback_mock',
          isMock: true,
          cliError: errMsg,
        });
        lastRawNormalized = fallbackRaw;
        lastMeta = {
          source: 'fallback_mock',
          isMock: true,
          cliError: errMsg,
          updatedAt: payload.updated_at,
          commandUsed: 'fallback_mock',
          reason,
        };
        lastSnapshot = payload;
        // Important: Do NOT write fallback mock data into real SQLite history
        return payload;
      }
    })().finally(() => {
      inFlight = null;
    });

    return inFlight;
  }

  function getCurrentPayload({ forceMock = false } = {}) {
    const settings = db.getSettings();
    const nowMs = Date.now();

    if (forceMock || settings.demo_mock_mode) {
      return buildCurrentPayload(buildMockNormalized(nowMs), settings, {
        nowMs,
        source: 'mock',
        isMock: true,
        cliError: null,
      });
    }

    if (lastRawNormalized) {
      return buildCurrentPayload(lastRawNormalized, settings, {
        nowMs,
        updatedAt: lastMeta.updatedAt || new Date(nowMs).toISOString(),
        source: lastMeta.source,
        isMock: lastMeta.isMock,
        cliError: lastMeta.cliError,
      });
    }

    if (lastSnapshot) {
      return buildCurrentPayload(
        {
          description: lastSnapshot.description || '',
          groups: (lastSnapshot.groups || []).map((g) => ({
            id: g.id,
            name: g.name,
            description: g.description,
            member_models: g.member_models,
            buckets: g.buckets,
          })),
        },
        settings,
        {
          nowMs,
          updatedAt: lastSnapshot.updated_at,
          source: lastSnapshot.source || 'cli',
          isMock: Boolean(lastSnapshot.is_mock),
          cliError: lastSnapshot.cli_error || null,
        }
      );
    }

    return buildCurrentPayload(buildMockNormalized(nowMs), settings, {
      nowMs,
      source: 'fallback_mock',
      isMock: true,
      cliError: 'Waiting for initial agy poll...',
    });
  }

  function schedule() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    const settings = db.getSettings();
    const intervalMs = Math.max(1, Number(settings.poll_interval_minutes || 5)) * 60 * 1000;
    timer = setInterval(() => {
      refreshOnce({ reason: 'interval' }).catch(() => {});
    }, intervalMs);
    if (typeof timer.unref === 'function') timer.unref();
  }

  function start() {
    schedule();
    refreshOnce({ reason: 'startup' }).catch(() => {});
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function getMeta() {
    return { ...lastMeta, polling: Boolean(inFlight) };
  }

  return {
    start,
    stop,
    schedule,
    refreshOnce,
    getCurrentPayload,
    getMeta,
  };
}
