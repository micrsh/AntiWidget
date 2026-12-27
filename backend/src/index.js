import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import cors from 'cors';

import { loadConfig } from './config.js';
import { createDatabase } from './db.js';
import { createFirebaseSync } from './firebaseSync.js';
import { createNotifier } from './notifier.js';
import { createPoller } from './poller.js';
import { buildMockHistoryPoints } from './mockData.js';
import { buildAllForecasts, buildChartSeries } from './burnRate.js';

function validateSettingsPatch(body, current) {
  const patch = {};
  const errors = [];

  if ('poll_interval_minutes' in body) {
    const v = Number(body.poll_interval_minutes);
    if (!Number.isInteger(v) || v < 1 || v > 120) {
      errors.push('poll_interval_minutes must be an integer between 1 and 120');
    } else {
      patch.poll_interval_minutes = v;
    }
  }

  let nextWarn = current.warning_threshold_pct;
  let nextCrit = current.critical_threshold_pct;

  if ('warning_threshold_pct' in body) {
    const v = Number(body.warning_threshold_pct);
    if (!Number.isFinite(v) || v < 2 || v > 99) {
      errors.push('warning_threshold_pct must be between 2 and 99');
    } else {
      nextWarn = Math.round(v * 10) / 10;
      patch.warning_threshold_pct = nextWarn;
    }
  }

  if ('critical_threshold_pct' in body) {
    const v = Number(body.critical_threshold_pct);
    if (!Number.isFinite(v) || v < 1 || v > 98) {
      errors.push('critical_threshold_pct must be between 1 and 98');
    } else {
      nextCrit = Math.round(v * 10) / 10;
      patch.critical_threshold_pct = nextCrit;
    }
  }

  if (nextCrit >= nextWarn) {
    errors.push('critical_threshold_pct must be strictly less than warning_threshold_pct');
  }

  if ('group_thresholds' in body) {
    if (body.group_thresholds === null || typeof body.group_thresholds !== 'object' || Array.isArray(body.group_thresholds)) {
      errors.push('group_thresholds must be an object');
    } else {
      const cleaned = {};
      for (const [groupId, val] of Object.entries(body.group_thresholds)) {
        if (val === null) continue;
        const w = Number(val?.warning_pct);
        const c = Number(val?.critical_pct);
        if (!Number.isFinite(w) || !Number.isFinite(c) || c < 1 || w > 99 || c >= w) {
          errors.push(`Invalid thresholds for group "${groupId}" (require 1 <= critical < warning <= 99)`);
        } else {
          cleaned[groupId] = {
            warning_pct: Math.round(w * 10) / 10,
            critical_pct: Math.round(c * 10) / 10,
          };
        }
      }
      patch.group_thresholds = cleaned;
    }
  }

  if ('retention_days' in body) {
    const v = Number(body.retention_days);
    if (!Number.isInteger(v) || v < 1 || v > 365) {
      errors.push('retention_days must be an integer between 1 and 365');
    } else {
      patch.retention_days = v;
    }
  }

  if ('demo_mock_mode' in body) {
    patch.demo_mock_mode = Boolean(body.demo_mock_mode);
  }

  if ('linux_notify_enabled' in body) {
    patch.linux_notify_enabled = Boolean(body.linux_notify_enabled);
  }

  return { patch, errors };
}

export function createApp({ configOverrides = {}, usageFetcher } = {}) {
  const config = loadConfig(configOverrides);
  const db = createDatabase(config.dbPath, config.defaults);
  const firebaseSync = createFirebaseSync(config.firebase);
  const notifier = createNotifier();
  const poller = createPoller({ config, db, firebaseSync, notifier, usageFetcher });

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Public health endpoint (never leaks secrets)
  app.get('/api/health', (_req, res) => {
    const meta = poller.getMeta();
    const settings = db.getSettings();
    res.json({
      status: 'ok',
      auth_required: Boolean(config.apiToken),
      source: settings.demo_mock_mode ? 'mock' : meta.source,
      demo_mock_mode: Boolean(settings.demo_mock_mode),
      cli_error: settings.demo_mock_mode ? null : meta.cliError,
      snapshot_count: db.getSnapshotCount(),
      last_updated_at: meta.updatedAt,
      firebase: firebaseSync.getStatus(),
    });
  });

  // Optional API_TOKEN protection for all other /api routes
  app.use('/api', (req, res, next) => {
    if (!config.apiToken) return next();
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (bearer === config.apiToken || queryToken === config.apiToken) {
      return next();
    }
    return res.status(401).json({ error: 'Unauthorized: valid API token required' });
  });

  app.get('/api/usage/current', (req, res) => {
    const forceMock = req.query.mock === '1' || req.query.mock === 'true';
    const payload = poller.getCurrentPayload({ forceMock });
    res.json(payload);
  });

  app.get('/api/usage/history', (req, res) => {
    const range = req.query.range === '7d' ? '7d' : '24h';
    const settings = db.getSettings();
    const forceMock = req.query.mock === '1' || req.query.mock === 'true';
    const useMock = forceMock || Boolean(settings.demo_mock_mode);
    const nowMs = Date.now();
    const nowUnix = Math.floor(nowMs / 1000);
    const sinceUnix = nowUnix - (range === '7d' ? 7 * 86400 : 24 * 3600);

    const currentPayload = poller.getCurrentPayload({ forceMock });
    let points;
    let historySource = 'sqlite';

    if (useMock) {
      points = buildMockHistoryPoints(range, nowMs);
      historySource = 'mock';
    } else {
      points = db.getBucketPointsSince(sinceUnix);
      if (points.length === 0 && currentPayload.is_mock) {
        points = buildMockHistoryPoints(range, nowMs);
        historySource = 'fallback_mock';
      }
    }

    const { series, buckets_meta } = buildChartSeries(points);
    const forecasts = buildAllForecasts(points, currentPayload, nowMs);

    res.json({
      range,
      source: historySource,
      is_mock: historySource !== 'sqlite',
      point_count: series.length,
      series,
      buckets_meta,
      forecasts,
      thresholds: currentPayload.thresholds,
    });
  });

  app.post('/api/usage/refresh', async (_req, res) => {
    const payload = await poller.refreshOnce({ reason: 'manual' });
    res.json(payload);
  });

  app.get('/api/models', (req, res) => {
    const forceMock = req.query.mock === '1' || req.query.mock === 'true';
    const payload = poller.getCurrentPayload({ forceMock });
    const settings = db.getSettings();
    res.json({
      updated_at: payload.updated_at,
      source: payload.source,
      is_mock: payload.is_mock,
      thresholds: payload.thresholds,
      group_thresholds: settings.group_thresholds || {},
      groups: payload.groups,
    });
  });

  app.get('/api/settings', (_req, res) => {
    const settings = db.getSettings();
    res.json({
      ...settings,
      meta: {
        auth_enabled: Boolean(config.apiToken),
        agy_bin: config.agyBin,
        firebase: firebaseSync.getStatus(),
        snapshot_count: db.getSnapshotCount(),
      },
    });
  });

  app.patch('/api/settings', async (req, res) => {
    const current = db.getSettings();
    const { patch, errors } = validateSettingsPatch(req.body || {}, current);

    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join('; '), errors });
    }

    const updated = db.updateSettings(patch);
    if ('retention_days' in patch) {
      db.pruneOldSnapshots(updated.retention_days);
    }
    if ('poll_interval_minutes' in patch) {
      poller.schedule();
    }
    if ('demo_mock_mode' in patch) {
      await poller.refreshOnce({ reason: 'mode_toggle' });
    }

    res.json({
      ...updated,
      meta: {
        auth_enabled: Boolean(config.apiToken),
        agy_bin: config.agyBin,
        firebase: firebaseSync.getStatus(),
        snapshot_count: db.getSnapshotCount(),
      },
    });
  });

  // Serve built React frontend if available
  const indexHtmlPath = path.join(config.frontendDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(config.frontendDistDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
  } else {
    app.get('/', (_req, res) => {
      res
        .status(200)
        .type('html')
        .send(
          `<h1>AntiWidget API Running</h1><p>Frontend build not found at <code>${config.frontendDistDir}</code>. Run <code>npm run build</code> or <code>./start.sh</code>.</p><p><a href="/api/usage/current">/api/usage/current</a></p>`
        );
    });
  }

  return { app, config, db, poller, firebaseSync };
}

// Start HTTP server when executed directly
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { app, config, poller, db } = createApp();
  poller.start();

  const server = app.listen(config.port, config.host, () => {
    console.log(`[antiwidget] Listening on http://${config.host}:${config.port}`);
    console.log(`[antiwidget] Polling "${config.agyBin} usage --json" (fallback: -p "/usage" --output-format json)`);
    if (config.apiToken) {
      console.log('[antiwidget] API_TOKEN auth protection: ENABLED');
    }
    if (config.firebase.enabled) {
      console.log(`[antiwidget] Firebase RTDB sync: ENABLED (${config.firebase.nodePath})`);
    }
  });

  const shutdown = () => {
    poller.stop();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
