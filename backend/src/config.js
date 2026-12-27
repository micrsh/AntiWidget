import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

function toInt(val, fallback, min, max) {
  const n = Number.parseInt(val, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toFloat(val, fallback, min, max) {
  const n = Number.parseFloat(val);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toBool(val, fallback = false) {
  if (typeof val === 'boolean') return val;
  if (val === undefined || val === null || val === '') return fallback;
  const s = String(val).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  return fallback;
}

export function loadConfig(overrides = {}) {
  const firebaseUrl = String(overrides.firebaseDbUrl ?? process.env.FIREBASE_DB_URL ?? '').trim().replace(/\/+$/, '');
  const firebaseNodeRaw = String(overrides.firebaseNodePath ?? process.env.FIREBASE_NODE_PATH ?? '/agy_usage/current.json').trim();
  const firebaseNodePath = firebaseNodeRaw.startsWith('/') ? firebaseNodeRaw : `/${firebaseNodeRaw}`;

  return {
    host: overrides.host ?? process.env.HOST ?? '0.0.0.0',
    port: toInt(overrides.port ?? process.env.PORT, 3456, 1, 65535),
    agyBin: overrides.agyBin ?? process.env.AGY_BIN ?? 'agy',
    agyTimeoutMs: toInt(overrides.agyTimeoutMs ?? process.env.AGY_TIMEOUT_MS, 15000, 1000, 60000),
    dbPath: overrides.dbPath ?? path.join(ROOT_DIR, 'data', 'usage.db'),
    frontendDistDir: overrides.frontendDistDir ?? path.join(ROOT_DIR, 'frontend', 'dist'),
    apiToken: String(overrides.apiToken ?? process.env.API_TOKEN ?? '').trim(),
    firebase: {
      dbUrl: firebaseUrl,
      dbSecret: String(overrides.firebaseDbSecret ?? process.env.FIREBASE_DB_SECRET ?? '').trim(),
      nodePath: firebaseNodePath.endsWith('.json') ? firebaseNodePath : `${firebaseNodePath}.json`,
      enabled: Boolean(firebaseUrl),
    },
    defaults: {
      poll_interval_minutes: toInt(overrides.pollIntervalMinutes ?? process.env.POLL_INTERVAL_MINUTES, 5, 1, 120),
      warning_threshold_pct: toFloat(overrides.warningThresholdPct ?? process.env.WARNING_THRESHOLD_PCT, 50, 2, 99),
      critical_threshold_pct: toFloat(overrides.criticalThresholdPct ?? process.env.CRITICAL_THRESHOLD_PCT, 20, 1, 98),
      group_thresholds: {},
      retention_days: toInt(overrides.retentionDays ?? process.env.RETENTION_DAYS, 30, 1, 365),
      demo_mock_mode: toBool(overrides.demoMockMode ?? process.env.DEMO_MOCK_MODE, false),
      linux_notify_enabled: toBool(overrides.linuxNotifyEnabled ?? process.env.LINUX_NOTIFY_ENABLED, false),
    },
  };
}
