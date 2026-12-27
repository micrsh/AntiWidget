// Variables used by Scriptable.
// icon-color: cyan; icon-glyph: tachometer-alt;
//
// AntiWidget — iOS Scriptable Home Screen Widget (Small & Medium)
// Setup:
//   1. Replace API_URL with your LAN IP, Tailscale IP, or Firebase RTDB URL.
//   2. Set API_TOKEN if your dashboard server enables API_TOKEN protection.
//   3. Add a Scriptable widget (Small or Medium) to your iPhone Home Screen.

const API_URL = "https://antiwidget-6cad9-default-rtdb.asia-southeast1.firebasedatabase.app/agy_usage/current.json";
const API_TOKEN = "5a1adf0a799a20616afeae86e57a7e4de76e6b86487a86c4"; // Optional Bearer token (leave empty if disabled)
const FIREBASE_AUTH = "cDBoJk2BTcug9fhukRdCT8lZ4MNn1w2pHhlP9y4o"; // Optional: paste FIREBASE_DB_SECRET if Firebase Rules require auth
const DASHBOARD_URL = ""; // Optional: web dashboard URL to open when tapping widget
const CACHE_FILE = "antiwidget_cache.json";

const COLORS = {
  bg: new Color("#020617"),
  card: new Color("#0f172a"),
  border: new Color("#1e293b"),
  text: new Color("#f1f5f9"),
  muted: new Color("#94a3b8"),
  dim: new Color("#64748b"),
  ok: new Color("#22c55e"),
  warning: new Color("#eab308"),
  critical: new Color("#ef4444"),
  track: new Color("#1e293b"),
};

function statusColor(pct, thresholds) {
  const warn = thresholds?.warning_pct ?? 50;
  const crit = thresholds?.critical_pct ?? 20;
  if (pct < crit) return COLORS.critical;
  if (pct <= warn) return COLORS.warning;
  return COLORS.ok;
}

function getCachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
}

function saveCache(data) {
  try {
    const fm = FileManager.local();
    fm.writeString(getCachePath(), JSON.stringify(data));
  } catch (_) {}
}

function loadCache() {
  try {
    const fm = FileManager.local();
    const p = getCachePath();
    if (!fm.fileExists(p)) return null;
    return JSON.parse(fm.readString(p));
  } catch (_) {
    return null;
  }
}

function isFirebaseUrl(rawUrl) {
  return /firebasedatabase\.app|firebaseio\.com/i.test(String(rawUrl || ""));
}

function buildRequestUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!isFirebaseUrl(trimmed)) return trimmed;

  const hashIdx = trimmed.indexOf("#");
  const withoutHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const queryIdx = withoutHash.indexOf("?");
  let base = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  let query = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : "";

  const schemeMatch = base.match(/^(https?:\/\/[^/]+)(\/.*)?$/i);
  if (schemeMatch) {
    const origin = schemeMatch[1];
    const pathname = (schemeMatch[2] || "").replace(/\/+$/, "");
    if (!pathname) {
      base = `${origin}/agy_usage/current.json`;
    } else if (!/\.json$/i.test(pathname)) {
      base = `${origin}${pathname}.json`;
    } else {
      base = `${origin}${pathname}`;
    }
  } else if (!/\.json$/i.test(base.replace(/\/+$/, ""))) {
    base = `${base.replace(/\/+$/, "")}/agy_usage/current.json`;
  }

  if (FIREBASE_AUTH && !/(^|&)auth=/.test(query)) {
    const authParam = `auth=${encodeURIComponent(FIREBASE_AUTH)}`;
    query = query ? `${query}&${authParam}` : authParam;
  }

  return query ? `${base}?${query}` : base;
}

async function fetchData() {
  const requestUrl = buildRequestUrl(API_URL);
  const usingFirebase = isFirebaseUrl(requestUrl);
  const req = new Request(requestUrl);
  req.timeoutInterval = 10;
  // Never send local API_TOKEN as Bearer header to Firebase RTDB
  if (!usingFirebase && API_TOKEN) {
    req.headers = { Authorization: `Bearer ${API_TOKEN}` };
  }
  try {
    const rawBody = await req.loadString();
    const trimmed = String(rawBody || "").trim();
    if (!trimmed) {
      throw new Error("Empty response from server");
    }
    if (trimmed.startsWith("<")) {
      throw new Error("URL returned HTML instead of JSON (check API_URL ends with .json)");
    }

    let data;
    try {
      data = JSON.parse(trimmed);
    } catch (_) {
      throw new Error("Invalid JSON response (check API_URL)");
    }

    if (data === null) {
      throw new Error("Firebase has no data yet. Run ./start.sh on PC first.");
    }
    if (data && typeof data === "object" && data.error) {
      throw new Error(`API: ${String(data.error)}`);
    }
    if (typeof data !== "object" || (!("gemini_5h_pct" in data) && !Array.isArray(data.buckets))) {
      throw new Error("Unexpected JSON schema (check /agy_usage/current.json)");
    }

    saveCache(data);
    return { data, cached: false };
  } catch (err) {
    const cached = loadCache();
    if (cached) return { data: cached, cached: true };
    throw err;
  }
}

function drawProgressBar(pct, color, width, height) {
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const trackPath = new Path();
  trackPath.addRoundedRect(new Rect(0, 0, width, height), height / 2, height / 2);
  ctx.setFillColor(COLORS.track);
  ctx.addPath(trackPath);
  ctx.fillPath();

  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const fillW = Math.max(clamped > 0 ? height : 0, (width * clamped) / 100);
  if (fillW > 0) {
    const fillPath = new Path();
    fillPath.addRoundedRect(new Rect(0, 0, fillW, height), height / 2, height / 2);
    ctx.setFillColor(color);
    ctx.addPath(fillPath);
    ctx.fillPath();
  }
  return ctx.getImage();
}

function formatUpdated(iso) {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function addBarRow(parent, label, pct, resetText, thresholds, barWidth, compact = false) {
  const value = pct === null || pct === undefined ? 0 : Number(pct);
  const color = statusColor(value, thresholds);

  const row = parent.addStack();
  row.layoutVertically();
  row.spacing = 2;

  const top = row.addStack();
  top.centerAlignContent();
  const nameTxt = top.addText(label);
  nameTxt.font = Font.mediumSystemFont(compact ? 11 : 12);
  nameTxt.textColor = COLORS.muted;
  top.addSpacer();
  const pctTxt = top.addText(pct === null || pct === undefined ? "N/A" : `${value.toFixed(0)}%`);
  pctTxt.font = Font.boldMonospacedSystemFont(compact ? 12 : 13);
  pctTxt.textColor = color;

  const barImg = row.addImage(drawProgressBar(value, color, barWidth, compact ? 6 : 7));
  barImg.imageSize = new Size(barWidth, compact ? 6 : 7);

  if (!compact) {
    const sub = row.addText(`Reset: ${resetText || "idle"}`);
    sub.font = Font.regularSystemFont(10);
    sub.textColor = COLORS.dim;
  }
}

async function createWidget() {
  const widget = new ListWidget();
  widget.backgroundColor = COLORS.bg;
  widget.setPadding(12, 14, 12, 14);
  if (DASHBOARD_URL) {
    widget.url = DASHBOARD_URL;
  } else if (!isFirebaseUrl(API_URL)) {
    widget.url = API_URL.replace(/\/api\/usage\/current.*$/, "");
  }

  const isSmall = config.widgetFamily === "small";

  let result;
  try {
    result = await fetchData();
  } catch (err) {
    const t = widget.addText("AntiWidget");
    t.font = Font.boldSystemFont(13);
    t.textColor = COLORS.text;
    widget.addSpacer(4);
    const e = widget.addText(`Offline: ${String(err.message || err).slice(0, 120)}`);
    e.font = Font.regularSystemFont(11);
    e.textColor = COLORS.critical;
    return widget;
  }

  const d = result.data;
  const thresholds = d.thresholds || { warning_pct: 50, critical_pct: 20 };
  const overallColor = statusColor(d.lowest_pct ?? 100, thresholds);

  // Header
  const header = widget.addStack();
  header.centerAlignContent();
  const dot = header.addText("● ");
  dot.font = Font.systemFont(10);
  dot.textColor = overallColor;

  const title = header.addText(isSmall ? "AGY" : "Antigravity Quota");
  title.font = Font.boldSystemFont(isSmall ? 12 : 13);
  title.textColor = COLORS.text;
  header.addSpacer();

  const tagText = result.cached ? "CACHE" : d.is_mock ? "MOCK" : formatUpdated(d.updated_at);
  const tag = header.addText(tagText);
  tag.font = Font.mediumMonospacedSystemFont(10);
  tag.textColor = result.cached || d.is_mock ? COLORS.warning : COLORS.dim;

  widget.addSpacer(isSmall ? 8 : 10);

  if (isSmall) {
    // Compact view prioritizes Gemini 5h & Weekly
    addBarRow(widget, "Gemini 5h", d.gemini_5h_pct, d.gemini_5h_reset_human, thresholds, 128, true);
    widget.addSpacer(6);
    addBarRow(widget, "Gemini Wk", d.gemini_weekly_pct, d.gemini_weekly_reset_human, thresholds, 128, true);
    widget.addSpacer(8);
    const foot = widget.addText(`Reset: ${d.next_reset_human || "idle"}`);
    foot.font = Font.mediumSystemFont(10);
    foot.textColor = COLORS.dim;
  } else {
    // Medium view displays both Gemini and Claude/GPT columns
    const cols = widget.addStack();
    cols.spacing = 14;

    const left = cols.addStack();
    left.layoutVertically();
    left.spacing = 6;
    const lHead = left.addText("Gemini");
    lHead.font = Font.boldSystemFont(11);
    lHead.textColor = COLORS.text;
    addBarRow(left, "5h", d.gemini_5h_pct, d.gemini_5h_reset_human, thresholds, 140, false);
    addBarRow(left, "Weekly", d.gemini_weekly_pct, d.gemini_weekly_reset_human, thresholds, 140, false);

    const right = cols.addStack();
    right.layoutVertically();
    right.spacing = 6;
    const rHead = right.addText("Claude / GPT");
    rHead.font = Font.boldSystemFont(11);
    rHead.textColor = COLORS.text;
    addBarRow(right, "5h", d.claude_gpt_5h_pct, d.claude_gpt_5h_reset_human, thresholds, 140, false);
    addBarRow(right, "Weekly", d.claude_gpt_weekly_pct, d.claude_gpt_weekly_reset_human, thresholds, 140, false);

    widget.addSpacer(6);
    const foot = widget.addStack();
    const lowestTxt = foot.addText(`Lowest: ${d.lowest_label || "-"} ${d.lowest_pct ?? 100}%`);
    lowestTxt.font = Font.mediumSystemFont(10);
    lowestTxt.textColor = overallColor;
    foot.addSpacer();
    const updTxt = foot.addText(`Upd ${formatUpdated(d.updated_at)}`);
    updTxt.font = Font.regularMonospacedSystemFont(10);
    updTxt.textColor = COLORS.dim;
  }

  return widget;
}

const widget = await createWidget();
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();
