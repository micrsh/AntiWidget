import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SETTING_KEYS = [
  'poll_interval_minutes',
  'warning_threshold_pct',
  'critical_threshold_pct',
  'group_thresholds',
  'retention_days',
  'demo_mock_mode',
  'linux_notify_enabled',
];

export function createDatabase(dbPath, defaultSettings) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fetched_at TEXT NOT NULL,
      fetched_unix INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_snapshots_fetched_unix ON snapshots(fetched_unix);

    CREATE TABLE IF NOT EXISTS bucket_points (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      snapshot_id INTEGER NOT NULL,
      fetched_unix INTEGER NOT NULL,
      bucket_id TEXT NOT NULL,
      group_id TEXT NOT NULL,
      group_name TEXT NOT NULL,
      window TEXT NOT NULL,
      remaining_pct REAL NOT NULL,
      used_pct REAL NOT NULL,
      reset_at TEXT,
      FOREIGN KEY (snapshot_id) REFERENCES snapshots(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_bucket_points_unix_bucket ON bucket_points(fetched_unix, bucket_id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const insertSettingStmt = db.prepare(`
    INSERT OR IGNORE INTO settings (key, value_json, updated_at)
    VALUES (?, ?, ?)
  `);
  const upsertSettingStmt = db.prepare(`
    INSERT INTO settings (key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
  `);
  const getAllSettingsStmt = db.prepare(`SELECT key, value_json FROM settings`);

  const nowIso = new Date().toISOString();
  for (const key of SETTING_KEYS) {
    if (key in defaultSettings) {
      insertSettingStmt.run(key, JSON.stringify(defaultSettings[key]), nowIso);
    }
  }

  function getSettings() {
    const rows = getAllSettingsStmt.all();
    const result = { ...defaultSettings };
    for (const row of rows) {
      try {
        result[row.key] = JSON.parse(row.value_json);
      } catch {
        // Keep default if stored JSON is corrupted
      }
    }
    return result;
  }

  function updateSettings(patch) {
    const updatedAt = new Date().toISOString();
    for (const key of SETTING_KEYS) {
      if (key in patch) {
        upsertSettingStmt.run(key, JSON.stringify(patch[key]), updatedAt);
      }
    }
    return getSettings();
  }

  const insertSnapshotStmt = db.prepare(`
    INSERT INTO snapshots (fetched_at, fetched_unix, payload_json)
    VALUES (?, ?, ?)
  `);
  const insertPointStmt = db.prepare(`
    INSERT INTO bucket_points (
      snapshot_id, fetched_unix, bucket_id, group_id, group_name, window,
      remaining_pct, used_pct, reset_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const deleteOldSnapshotsStmt = db.prepare(`DELETE FROM snapshots WHERE fetched_unix < ?`);
  const deleteOldPointsStmt = db.prepare(`DELETE FROM bucket_points WHERE fetched_unix < ?`);
  const latestSnapshotStmt = db.prepare(`
    SELECT id, fetched_at, fetched_unix, payload_json
    FROM snapshots
    ORDER BY fetched_unix DESC, id DESC
    LIMIT 1
  `);
  const pointsSinceStmt = db.prepare(`
    SELECT fetched_unix, bucket_id, group_id, group_name, window, remaining_pct, used_pct, reset_at
    FROM bucket_points
    WHERE fetched_unix >= ?
    ORDER BY fetched_unix ASC, id ASC
  `);
  const countSnapshotsStmt = db.prepare(`SELECT COUNT(*) AS count FROM snapshots`);

  function pruneOldSnapshots(retentionDays) {
    const days = Math.max(1, Number(retentionDays) || 30);
    const cutoffUnix = Math.floor(Date.now() / 1000) - days * 86400;
    deleteOldPointsStmt.run(cutoffUnix);
    deleteOldSnapshotsStmt.run(cutoffUnix);
  }

  function saveSnapshot(payload) {
    const fetchedAt = payload.updated_at || new Date().toISOString();
    const fetchedUnix = Number.isFinite(payload.updated_unix)
      ? payload.updated_unix
      : Math.floor(Date.now() / 1000);

    const res = insertSnapshotStmt.run(fetchedAt, fetchedUnix, JSON.stringify(payload));
    const snapshotId = Number(res.lastInsertRowid);

    for (const bucket of payload.buckets || []) {
      insertPointStmt.run(
        snapshotId,
        fetchedUnix,
        bucket.id,
        bucket.group_id,
        bucket.group_name,
        bucket.window,
        bucket.remaining_pct,
        bucket.used_pct,
        bucket.reset_at ?? null
      );
    }

    const currentSettings = getSettings();
    pruneOldSnapshots(currentSettings.retention_days);
    return snapshotId;
  }

  function getLatestSnapshot() {
    const row = latestSnapshotStmt.get();
    if (!row) return null;
    try {
      return {
        id: row.id,
        fetched_at: row.fetched_at,
        fetched_unix: row.fetched_unix,
        payload: JSON.parse(row.payload_json),
      };
    } catch {
      return null;
    }
  }

  function getBucketPointsSince(sinceUnix) {
    return pointsSinceStmt.all(sinceUnix);
  }

  function getSnapshotCount() {
    const row = countSnapshotsStmt.get();
    return Number(row?.count || 0);
  }

  function close() {
    db.close();
  }

  return {
    db,
    getSettings,
    updateSettings,
    saveSnapshot,
    getLatestSnapshot,
    getBucketPointsSince,
    getSnapshotCount,
    pruneOldSnapshots,
    close,
  };
}
