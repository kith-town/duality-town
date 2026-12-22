#!/usr/bin/env bash
# smoke-production: does the live site actually answer?
#
#   bash tools/smoke-production.sh
#
# Run on a schedule by .github/workflows/smoke.yml, as salvageunion.io's nightly
# smoke: a DNS record, a Redirect Rule, a secret or the database can break between
# deploys with nothing in the repo changing. It only reads, needs no credentials,
# only curl and open egress. Exits 1 if any check fails, after running all of them.
# SITE and BOT point it elsewhere, for a try against `bun run preview`.
set -euo pipefail

SITE="${SITE:-https://duality.town}"
BOT="${BOT:-https://duality-discord-bot.alxjrvs.workers.dev}"
fail=0

# check <url> <status> <label> [text]: a GET's status, following no redirect, and,
# with a fourth argument, a fixed string its body must hold.
check() {
  local url="$1" want="$2" label="$3" text="${4:-}"
  local body got
  body=$(mktemp)
  # On a transport failure curl still writes `000` through -w, so it is taken as it is.
  got=$(curl -sS -o "$body" -w '%{http_code}' --max-time 20 "$url") || true
  got=${got:-000}
  if [ "$got" != "$want" ]; then
    echo "  FAIL $label: wanted $want, got $got" >&2
    fail=1
  elif [ -n "$text" ] && ! grep -qF -- "$text" "$body"; then
    echo "  FAIL $label: the answer does not say '$text'" >&2
    fail=1
  else
    echo "  ok   $label ($got)"
  fi
  rm -f "$body"
}

# check_redirect <url> <status> <location prefix> <label>
check_redirect() {
  local url="$1" want="$2" to="$3" label="$4"
  local out got location
  out=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 20 "$url") || true
  got=${out%% *}
  location=${out#* }
  if [ "$got" = "$want" ] && [[ "$location" == "$to"* ]]; then
    echo "  ok   $label ($got to $to)"
  else
    echo "  FAIL $label: wanted $want to $to, got ${got:-000} to ${location}" >&2
    fail=1
  fi
}

# A page from each top section, as built.
check "$SITE/" 200 "home" "<h1"
check "$SITE/classes/bard/" 200 "a reference page" "Bard"
check "$SITE/build/" 200 "Builder" "<astro-island"
check "$SITE/campaigns/" 200 "Campaigns" "<astro-island"
check "$SITE/search.json" 200 "search index"
check "$SITE/api/v1/index.json" 200 "dataset API"
check "$SITE/nope-does-not-exist/" 404 "a missing page" "Page not found"

# The Worker and its database: a sheet nobody has is looked up in D1 and refused in the
# Worker's own words. With the database down or a table missing, this is a 500.
check "$SITE/api/sheets/smoke-no-such-sheet/" 404 "the database answers" "not saved to an account"
# Signed out is an answer (401), not an error.
check "$SITE/auth/session/" 401 "who is signed in"

# The other hostnames lead here (Redirect Rules, docs/ARCHITECTURE.md): only in the dashboard.
if [ "$SITE" = "https://duality.town" ]; then
  check_redirect https://www.duality.town/ 301 https://duality.town/ "www redirect"
  check_redirect https://daggerheart.town/ 301 https://duality.town/ "daggerheart.town redirect"
  check_redirect https://www.daggerheart.town/ 301 https://duality.town/ "www.daggerheart.town redirect"
fi

# The bot has its Discord application and its way to the site.
check "$BOT/health" 200 "Discord bot" '"site":true'

exit "$fail"
