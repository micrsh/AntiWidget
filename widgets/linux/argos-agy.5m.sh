#!/usr/bin/env bash
# AntiWidget — GNOME Argos / Executor top-bar script
# Install:
#   mkdir -p ~/.config/argos
#   cp argos-agy.5m.sh ~/.config/argos/agy.5m.sh && chmod +x ~/.config/argos/agy.5m.sh

set -euo pipefail

API_URL="${API_URL:-http://localhost:3456/api/usage/current}"
DASHBOARD_URL="${DASHBOARD_URL:-http://localhost:3456}"
REFRESH_URL="${REFRESH_URL:-http://localhost:3456/api/usage/refresh}"
API_TOKEN="${API_TOKEN:-}"
FIREBASE_AUTH="${FIREBASE_AUTH:-}"

if ! command -v curl >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  echo "AGY err | color=#ef4444"
  echo "---"
  echo "Install curl and jq to run AntiWidget Argos plugin."
  exit 0
fi

IS_FIREBASE="false"
if printf '%s' "$API_URL" | grep -Eiq 'firebasedatabase\.app|firebaseio\.com'; then
  IS_FIREBASE="true"
  url_no_q="${API_URL%%\?*}"
  url_q=""
  if [ "$url_no_q" != "$API_URL" ]; then
    url_q="${API_URL#*\?}"
  fi
  url_base="${url_no_q%/}"
  case "$url_base" in
    *.json) ;;
    https://*|http://*)
      proto="${url_base%%://*}://"
      rest="${url_base#*://}"
      if [ "${rest#*/}" = "$rest" ]; then
        url_base="${proto}${rest}/agy_usage/current.json"
      else
        url_base="${url_base}.json"
      fi
      ;;
  esac
  if [ -n "$FIREBASE_AUTH" ] && ! printf '%s' "$url_q" | grep -Eq '(^|&)auth='; then
    auth_enc="$(jq -rn --arg v "$FIREBASE_AUTH" '$v|@uri')"
    if [ -n "$url_q" ]; then
      url_q="${url_q}&auth=${auth_enc}"
    else
      url_q="auth=${auth_enc}"
    fi
  fi
  if [ -n "$url_q" ]; then
    API_URL="${url_base}?${url_q}"
  else
    API_URL="$url_base"
  fi
fi

CURL_ARGS=(-fsS --max-time 6)
if [ "$IS_FIREBASE" = "false" ] && [ -n "$API_TOKEN" ]; then
  CURL_ARGS+=(-H "Authorization: Bearer ${API_TOKEN}")
fi

JSON="$(curl "${CURL_ARGS[@]}" "$API_URL" 2>/dev/null || true)"
if [ -z "$JSON" ]; then
  echo "● AGY off | color=#64748b"
  echo "---"
  echo "Cannot reach $API_URL"
  echo "Open Dashboard | href=$DASHBOARD_URL"
  exit 0
fi

case "$JSON" in
  \<*)
    echo "● AGY err | color=#ef4444"
    echo "---"
    echo "URL returned HTML instead of JSON (check .json path)."
    exit 0
    ;;
esac

if ! echo "$JSON" | jq -e 'type == "object"' >/dev/null 2>&1; then
  echo "● AGY empty | color=#eab308"
  echo "---"
  if [ "$JSON" = "null" ]; then
    echo "Firebase has no data yet. Run ./start.sh on PC first."
  else
    echo "Invalid JSON response."
  fi
  exit 0
fi

API_ERR="$(echo "$JSON" | jq -r '.error // empty')"
if [ -n "$API_ERR" ]; then
  echo "● AGY err | color=#ef4444"
  echo "---"
  echo "API error: $API_ERR"
  exit 0
fi

status_hex() {
  case "${1:-ok}" in
    critical) echo "#ef4444" ;;
    warning)  echo "#eab308" ;;
    *)        echo "#22c55e" ;;
  esac
}

G5="$(echo "$JSON" | jq -r '.gemini_5h_pct // 0')"
GW="$(echo "$JSON" | jq -r '.gemini_weekly_pct // 0')"
OVERALL="$(echo "$JSON" | jq -r '.overall_status // "ok"')"
NEXT_RS="$(echo "$JSON" | jq -r '.next_reset_human // "idle"')"
SOURCE="$(echo "$JSON" | jq -r '.source // "cli"')"
UPDATED="$(echo "$JSON" | jq -r '.updated_at // "-"')"

G5_INT="$(printf '%.0f' "$G5")"
GW_INT="$(printf '%.0f' "$GW")"
COLOR="$(status_hex "$OVERALL")"

# Top bar line (compact Gemini 5h/Wk + worst status color)
echo "● AGY ${G5_INT}%/${GW_INT}% | color=${COLOR} size=12"
echo "---"
echo "Antigravity Quota (${SOURCE}) | color=#e2e8f0"
echo "Next reset: ${NEXT_RS} | color=#94a3b8"
echo "---"

# Detailed per-bucket rows
echo "$JSON" | jq -r '.buckets[] | "\(.short_label)\t\(.remaining_pct)\t\(.used_pct)\t\(.reset_human)\t\(.status)"' | \
while IFS=$'\t' read -r label rem used reset st; do
  row_color="$(status_hex "$st")"
  printf "%s: %.1f%% left (used %.1f%%) · reset %s | color=%s font=monospace\n" \
    "$label" "$rem" "$used" "$reset" "$row_color"
done

echo "---"
echo "Updated: ${UPDATED:0:19} | color=#64748b size=11"
if [ -n "$API_TOKEN" ]; then
  echo "Refresh Quota Now | bash='curl -fsS -X POST -H \"Authorization: Bearer ${API_TOKEN}\" \"${REFRESH_URL}\"' terminal=false refresh=true"
else
  echo "Refresh Quota Now | bash='curl -fsS -X POST \"${REFRESH_URL}\"' terminal=false refresh=true"
fi
echo "Open Dashboard | bash='xdg-open \"${DASHBOARD_URL}\"' terminal=false"
