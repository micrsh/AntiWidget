#!/usr/bin/env bash
# AntiWidget — Waybar custom JSON module script
# Outputs a single-line JSON object: {"text","tooltip","class","percentage"}

set -euo pipefail

API_URL="${API_URL:-http://localhost:3456/api/usage/current}"
API_TOKEN="${API_TOKEN:-}"
FIREBASE_AUTH="${FIREBASE_AUTH:-}"

if ! command -v curl >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  echo '{"text":"AGY err","tooltip":"curl and jq are required","class":"critical","percentage":0}'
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
  echo '{"text":"AGY off","tooltip":"Dashboard unreachable","class":"offline","percentage":0}'
  exit 0
fi

case "$JSON" in
  \<*)
    echo '{"text":"AGY err","tooltip":"URL returned HTML instead of JSON (check .json path)","class":"critical","percentage":0}'
    exit 0
    ;;
esac

if ! echo "$JSON" | jq -e 'type == "object"' >/dev/null 2>&1; then
  if [ "$JSON" = "null" ]; then
    echo '{"text":"AGY empty","tooltip":"Firebase has no data yet. Run ./start.sh on PC first.","class":"warning","percentage":0}'
  else
    echo '{"text":"AGY err","tooltip":"Invalid JSON response","class":"critical","percentage":0}'
  fi
  exit 0
fi

API_ERR="$(echo "$JSON" | jq -r '.error // empty')"
if [ -n "$API_ERR" ]; then
  jq -cn --arg e "$API_ERR" '{"text":"AGY err","tooltip":("API error: " + $e),"class":"critical","percentage":0}'
  exit 0
fi

echo "$JSON" | jq -cn --argjson d "$JSON" '
  def rint: (if . == null then 0 else floor end);
  ($d.gemini_5h_pct | rint) as $g5 |
  ($d.gemini_weekly_pct | rint) as $gw |
  ($d.lowest_pct | rint) as $low |
  ($d.overall_status // "ok") as $cls |
  (
    "Antigravity Quota (\($d.source // "cli"))\n" +
    "Next reset: \($d.next_reset_human // "idle")\n" +
    "────────────────────────\n" +
    (
      ($d.buckets // [])
      | map("\(.short_label): \(.remaining_pct)% left (reset \(.reset_human))")
      | join("\n")
    ) +
    "\n────────────────────────\n" +
    "Updated: \(($d.updated_at // "-")[:19])"
  ) as $tip |
  {
    text: "AGY \($g5)%/\($gw)%",
    tooltip: $tip,
    class: $cls,
    percentage: $low
  }
'
