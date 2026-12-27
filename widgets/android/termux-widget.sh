#!/usr/bin/env bash
# AntiWidget — Android Termux:Widget summary script
# Requirements: curl, jq
# Install:
#   pkg install -y curl jq
#   mkdir -p ~/.shortcuts
#   cp termux-widget.sh ~/.shortcuts/agy-quota && chmod +x ~/.shortcuts/agy-quota

set -euo pipefail

API_URL="${API_URL:-http://localhost:3456/api/usage/current}"
API_TOKEN="${API_TOKEN:-}"
FIREBASE_AUTH="${FIREBASE_AUTH:-}"
NO_PAUSE="false"

for arg in "$@"; do
  if [ "$arg" = "--no-pause" ]; then
    NO_PAUSE="true"
  fi
done

if ! command -v curl >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  echo "Error: curl and jq are required (pkg install curl jq)." >&2
  exit 1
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

CURL_ARGS=(-fsS --max-time 10)
if [ "$IS_FIREBASE" = "false" ] && [ -n "$API_TOKEN" ]; then
  CURL_ARGS+=(-H "Authorization: Bearer ${API_TOKEN}")
fi

JSON="$(curl "${CURL_ARGS[@]}" "$API_URL" 2>/dev/null || true)"
if [ -z "$JSON" ]; then
  echo "[AntiWidget] Failed to fetch: $API_URL" >&2
  exit 1
fi

case "$JSON" in
  \<*)
    echo "[AntiWidget] URL returned HTML instead of JSON (check API_URL ends with .json)." >&2
    exit 1
    ;;
esac

if ! echo "$JSON" | jq -e 'type == "object"' >/dev/null 2>&1; then
  if [ "$JSON" = "null" ]; then
    echo "[AntiWidget] Firebase has no data yet. Run ./start.sh on PC first." >&2
  else
    echo "[AntiWidget] Invalid JSON response from $API_URL" >&2
  fi
  exit 1
fi

API_ERR="$(echo "$JSON" | jq -r '.error // empty')"
if [ -n "$API_ERR" ]; then
  echo "[AntiWidget] API error: $API_ERR" >&2
  exit 1
fi

make_bar() {
  local pct="${1:-0}"
  local width=12
  local int_pct
  int_pct="$(printf '%.0f' "$pct")"
  local filled=$(( int_pct * width / 100 ))
  if [ "$filled" -gt "$width" ]; then filled="$width"; fi
  if [ "$filled" -lt 0 ]; then filled=0; fi
  local empty=$(( width - filled ))
  local bar=""
  for ((i=0; i<filled; i++)); do bar+="█"; done
  for ((i=0; i<empty; i++)); do bar+="░"; done
  printf '%s' "$bar"
}

status_tag() {
  case "${1:-ok}" in
    critical) printf '[LOW ]' ;;
    warning)  printf '[WARN]' ;;
    *)        printf '[ OK ]' ;;
  esac
}

G5_PCT="$(echo "$JSON" | jq -r '.gemini_5h_pct // 0')"
G5_ST="$(echo "$JSON" | jq -r '.gemini_5h_status // "ok"')"
G5_RS="$(echo "$JSON" | jq -r '.gemini_5h_reset_human // "idle"')"

GW_PCT="$(echo "$JSON" | jq -r '.gemini_weekly_pct // 0')"
GW_ST="$(echo "$JSON" | jq -r '.gemini_weekly_status // "ok"')"
GW_RS="$(echo "$JSON" | jq -r '.gemini_weekly_reset_human // "idle"')"

C5_PCT="$(echo "$JSON" | jq -r '.claude_gpt_5h_pct // 0')"
C5_ST="$(echo "$JSON" | jq -r '.claude_gpt_5h_status // "ok"')"
C5_RS="$(echo "$JSON" | jq -r '.claude_gpt_5h_reset_human // "idle"')"

CW_PCT="$(echo "$JSON" | jq -r '.claude_gpt_weekly_pct // 0')"
CW_ST="$(echo "$JSON" | jq -r '.claude_gpt_weekly_status // "ok"')"
CW_RS="$(echo "$JSON" | jq -r '.claude_gpt_weekly_reset_human // "idle"')"

SOURCE="$(echo "$JSON" | jq -r '.source // "cli"')"
OVERALL="$(echo "$JSON" | jq -r '.overall_status // "ok"')"
NEXT_RS="$(echo "$JSON" | jq -r '.next_reset_human // "idle"')"
UPDATED="$(echo "$JSON" | jq -r '.updated_at // "-"')"

echo "╔══════════════════════════════════════╗"
printf "║  ANTIGRAVITY QUOTA  %s %-6s  ║\n" "$(status_tag "$OVERALL")" "$SOURCE"
echo "╠══════════════════════════════════════╣"
printf "║ Gemini 5h     %s %5.1f%%   ║\n" "$(make_bar "$G5_PCT")" "$G5_PCT"
printf "║   reset: %-27s ║\n" "$G5_RS $(status_tag "$G5_ST")"
printf "║ Gemini Wk     %s %5.1f%%   ║\n" "$(make_bar "$GW_PCT")" "$GW_PCT"
printf "║   reset: %-27s ║\n" "$GW_RS $(status_tag "$GW_ST")"
echo "╟──────────────────────────────────────╢"
printf "║ Claude/GPT 5h %s %5.1f%%   ║\n" "$(make_bar "$C5_PCT")" "$C5_PCT"
printf "║   reset: %-27s ║\n" "$C5_RS $(status_tag "$C5_ST")"
printf "║ Claude/GPT Wk %s %5.1f%%   ║\n" "$(make_bar "$CW_PCT")" "$CW_PCT"
printf "║   reset: %-27s ║\n" "$CW_RS $(status_tag "$CW_ST")"
echo "╠══════════════════════════════════════╣"
printf "║ Next reset: %-24s ║\n" "$NEXT_RS"
printf "║ Updated:    %-24s ║\n" "${UPDATED:0:19}"
echo "╚══════════════════════════════════════╝"

if [ "$NO_PAUSE" = "false" ] && [ -t 0 ]; then
  echo ""
  read -r -p "Press Enter to close..." _
fi
