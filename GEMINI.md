# GEMINI.md — AntiWidget Architecture & Conventions

## Project Overview
**AntiWidget** is a local web dashboard and multi-platform widget suite (iOS Scriptable, Android Termux/KWGT, Linux GNOME Argos/Waybar) for monitoring Google Antigravity CLI (`agy`) quota usage, model groups, trend forecasts, and pasted `/context` token breakdowns.

## Mandatory Docs-First Workflow
- Every change to application logic, API contracts, data flow, environment variables, UI/UX, or file layout **must update `README.md`, `GEMINI.md`, and `.env.example` (if env vars changed) before editing source code**.
- Reconcile docs against the actual code after implementation completes.

## Security Boundaries (Strictly Enforced)
- **NEVER** intercept network traffic or run a proxy against Antigravity.
- **NEVER** read, copy, or store `~/.gemini/antigravity-cli` auth tokens, session cookies, or credentials.
- **ONLY** execute the official local CLI commands via `child_process.execFile`:
  1. Primary: `agy usage --json`
  2. Fallback: `agy -p "/usage" --output-format json`
- Never expose `FIREBASE_DB_SECRET` or `API_TOKEN` values in any HTTP response or log output.

## Directory Layout
```text
/home/micrsh/AntiWidget/
├── README.md                 # Vietnamese user guide (run, Tailscale, Firebase, widgets)
├── GEMINI.md                 # This architecture & convention reference
├── .env.example              # Environment variable template
├── .gitignore
├── package.json              # Root convenience scripts
├── start.sh                  # Single-command launcher (prod & --dev modes)
├── data/
│   └── usage.db              # SQLite database (auto-created at runtime)
├── backend/
│   ├── package.json          # ESM, Express, CORS, dotenv, Node 24 built-in node:sqlite
│   ├── src/
│   │   ├── index.js          # Express server, optional API_TOKEN guard, API routes, static SPA
│   │   ├── config.js         # Env parsing & defaults
│   │   ├── db.js             # DatabaseSync schema, snapshots, bucket_points, settings, pruning
│   │   ├── agyCli.js         # CLI runner + multi-format parser (agy 1.6.4 + legacy + TSV)
│   │   ├── payload.js        # Unified flat+structured JSON builder (shared by API & Firebase)
│   │   ├── burnRate.js       # Reset-jump-aware burn-rate (%/hr) & depletion ETA vs reset_time
│   │   ├── mockData.js       # Realistic current & 24h/7d historical mock data generator
│   │   ├── firebaseSync.js   # Optional PUT sync to Firebase Realtime Database
│   │   ├── notifier.js       # Optional Linux notify-send alerts on critical crossing
│   │   └── poller.js         # Dynamic interval scheduler + refresh coordination
│   └── test/
│       └── backend.test.js   # node --test unit & API integration tests
├── frontend/
│   ├── package.json          # React 18, Vite 6, Tailwind CSS v4, Lucide Icons, Recharts
│   ├── vite.config.js        # @tailwindcss/vite + /api proxy to backend
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── index.css
│       ├── App.jsx
│       ├── i18n.js           # Bilingual dictionary (vi default, en toggle)
│       ├── api.js            # Fetch wrapper with optional Bearer token support
│       ├── utils/
│       │   ├── contextParser.js
│       │   └── formatters.js
│       └── components/
│           ├── Header.jsx
│           ├── OverviewCards.jsx
│           ├── UsageTrends.jsx
│           ├── ModelsTable.jsx
│           ├── ContextAnalyzer.jsx
│           └── SettingsModal.jsx
└── widgets/
    ├── ios/antigravity-widget.js
    ├── android/termux-widget.sh
    ├── android/kwgt-formulas.txt
    └── linux/
        ├── argos-agy.5m.sh
        ├── waybar-agy.sh
        └── waybar-config.jsonc
```

## Runtime Stack & Node SQLite
- Requires **Node.js >= 22.5** (verified on v24.13.0) using built-in `node:sqlite` (`DatabaseSync`), invoked with `--no-warnings=ExperimentalWarning`.
- Zero native C++ addons required for SQLite.

## SQLite Schema (`data/usage.db`, WAL mode)
1. `snapshots`: `(id PK, fetched_at TEXT, fetched_unix INTEGER, payload_json TEXT)` + index on `fetched_unix`.
2. `bucket_points`: `(id PK, snapshot_id INTEGER, fetched_unix INTEGER, bucket_id TEXT, group_id TEXT, group_name TEXT, window TEXT, remaining_pct REAL, used_pct REAL, reset_at TEXT)` + index on `(fetched_unix, bucket_id)`.
3. `settings`: `(key PK TEXT, value_json TEXT, updated_at TEXT)`.
   - Seeded from `.env` defaults only for keys not already persisted.
   - Keys: `poll_interval_minutes`, `warning_threshold_pct`, `critical_threshold_pct`, `group_thresholds`, `retention_days`, `demo_mock_mode`, `linux_notify_enabled`.
- Auto-pruning deletes snapshots and bucket points older than `retention_days` (default 30 days) on insert and settings update.

## CLI Parser Formats (`backend/src/agyCli.js`)
Strips any leading non-JSON log lines before the first `{`. Supports:
1. **Primary (`agy 1.6.4`)**: `command.data.groups[]` with `name`, `description` (`Models within this group: ...`), and `buckets[]` (`id`, `name`, `window`, `remaining_fraction`, `reset_time`).
2. **Legacy flat array**: `buckets[]` (`model_group`, `limit_name`, `remaining_fraction`, `reset_at`).
3. **TSV fallback**: `response` lines formatted as `Group\tLimit Name\t86%\t2026-...`.

Group ID normalization:
- `/gemini/i` → `gemini`
- `/claude|gpt|3p|third/i` → `claude_gpt`
- Otherwise slugified lowercase underscore.

## Unified JSON Contract (`GET /api/usage/current` & Firebase RTDB `PUT`)
Flat root keys for easy widget parsing plus structured arrays for the dashboard:
- Metadata: `updated_at`, `updated_unix`, `source` (`cli | fallback_mock | mock`), `is_mock`, `cli_error`, `overall_status`, `lowest_pct`, `lowest_label`, `next_reset_at`, `next_reset_in_sec`, `next_reset_human`, `thresholds` (`{ warning_pct, critical_pct }`).
- Flat per-bucket keys:
  - `gemini_5h_pct`, `gemini_5h_used_pct`, `gemini_5h_status`, `gemini_5h_reset_at`, `gemini_5h_reset_human`
  - `gemini_weekly_pct`, `gemini_weekly_used_pct`, `gemini_weekly_status`, `gemini_weekly_reset_at`, `gemini_weekly_reset_human`
  - `claude_gpt_5h_pct`, `claude_gpt_5h_used_pct`, `claude_gpt_5h_status`, `claude_gpt_5h_reset_at`, `claude_gpt_5h_reset_human`
  - `claude_gpt_weekly_pct`, `claude_gpt_weekly_used_pct`, `claude_gpt_weekly_status`, `claude_gpt_weekly_reset_at`, `claude_gpt_weekly_reset_human`
- Structured arrays: `groups[]` (with `id`, `name`, `description`, `member_models[]`, `thresholds`, `buckets[]`) and flat `buckets[]`.

## Smart Mock Fallback Policy
- Real CLI runs first in normal mode.
- If CLI fails, returns `source: "fallback_mock"`, `is_mock: true`, `cli_error: "<reason>"` **without** writing fake records to real SQLite history.
- When `demo_mock_mode` is enabled or `?mock=1` is passed, returns deterministic/realistic mock snapshots and 24h/7d history curves (with reset jumps) for testing charts and alerts.

## Burn-Rate & Depletion Forecast (`backend/src/burnRate.js`)
- Iterates ordered `bucket_points` within the lookback window (`6h` for `5h` buckets, `7d` for `weekly` buckets).
- Detects **quota reset jumps** when `remaining_pct` increases by `> 0.5`. Excludes reset jumps from consumption math; for `5h` buckets measures segments after the most recent reset jump.
- Computes `burn_rate_pct_per_hour`, `eta_hours_to_zero`, `hours_until_reset`, `will_exhaust_before_reset`, and `safety_verdict` (`safe_idle | safe_resets_first | at_risk`).

## REST API Endpoints
- `GET /api/health` — Public health status, auth requirement flag (`auth_required`), CLI/mock status, Firebase sync status (never leaks secret).
- `GET /api/usage/current` — Unified flat + structured quota payload (`?mock=1` optional).
- `GET /api/usage/history?range=24h|7d` — Time-series points (`series[]`), `buckets_meta[]`, and `forecasts[]` (`?mock=1` optional).
- `POST /api/usage/refresh` — Forces immediate CLI poll (or refreshes demo snapshot when in demo mock mode).
- `GET /api/models` — Model groups, member models, bucket statuses, and effective thresholds.
- `GET /api/settings` — Current persisted settings + non-secret env integration metadata.
- `PATCH /api/settings` — Validates and persists polling interval (`1..120`), thresholds (`0 < critical < warning < 100`), `group_thresholds`, `retention_days` (`1..365`), `demo_mock_mode`, `linux_notify_enabled`; reschedules poller and prunes DB as needed.

Optional `API_TOKEN` protects `/api/*` (except `/api/health`) via `Authorization: Bearer <token>` or `?token=<token>`.

## Environment Variables (`.env.example`)
`HOST`, `PORT`, `AGY_BIN`, `AGY_TIMEOUT_MS`, `POLL_INTERVAL_MINUTES`, `WARNING_THRESHOLD_PCT`, `CRITICAL_THRESHOLD_PCT`, `RETENTION_DAYS`, `DEMO_MOCK_MODE`, `LINUX_NOTIFY_ENABLED`, `API_TOKEN`, `FIREBASE_DB_URL`, `FIREBASE_DB_SECRET`, `FIREBASE_NODE_PATH`.

## `/context` Analyzer Rules (`frontend/src/utils/contextParser.js`)
- Accepts pasted TUI `/context` text, ASCII/markdown tables, bullet lists, or JSON.
- Extracts the 6 customization categories: `Rules`, `Skills`, `Subagents`, `Workflows`, `Plugins`, `MCP Tools`, plus optional context window categories (`Conversation`, `Overhead`, `Customizations`, `Free Space`).
- Displays Recharts donut chart, Antigravity's 20,000-token **Rules Budget** and 20,000-token **Customizations Pool** progress bars, and persists pasted input in `localStorage`.

## Widget Contracts (`widgets/`)
- All widgets read from configurable `API_URL` at the top of the file (default `http://localhost:3456/api/usage/current`) and use concise English labels to avoid bar font/encoding glitches.
- Firebase RTDB URLs (`firebasedatabase.app` / `firebaseio.com`) must target the `.json` node path (default `/agy_usage/current.json`). All widgets automatically append `/agy_usage/current.json` if given a bare Firebase root URL.
- `API_TOKEN` is sent as `Authorization: Bearer <token>` **only** for direct local/LAN/Tailscale Express API endpoints—never to Firebase RTDB (which rejects non-OAuth `Bearer` tokens). For locked Firebase RTDB rules, configure `FIREBASE_AUTH` (appended as `?auth=<secret>`) or include `?auth=...` in `API_URL`.
- Widgets validate responses before rendering/caching: HTML bodies, JSON `null` (before initial PC sync), and `{"error": ...}` payloads surface clear error messages instead of raw JSON parse failures. On iOS Scriptable, optional `DASHBOARD_URL` controls tap target so Firebase `?auth=...` URLs are not exposed as `widget.url`.
- Compact modes prioritize Gemini `5h/Weekly` with the overall lowest status color; expanded modes show all model groups, reset timers, and last update time.
