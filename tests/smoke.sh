#!/bin/sh
# Starts the real server on a free port with a throw-away data folder and
# checks the most important routes over HTTP. Usage: sh tests/smoke.sh ./aero
set -eu

BIN=${1:-./aero}
PORT=${PORT:-18080}
DATA=$(mktemp -d)
LOG="$DATA/server.log"

PORT=$PORT AERO_DATA_DIR="$DATA" AERO_PUBLIC_DIR=public "$BIN" > "$LOG" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true; rm -rf "$DATA"' EXIT

# wait for the server (up to 5 seconds)
i=0
until curl -fs "http://127.0.0.1:$PORT/api/health" > /dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -gt 50 ]; then echo "server did not start"; cat "$LOG"; exit 1; fi
  sleep 0.1
done

fail=0
expect() {   # expect <description> <expected text> <curl args...>
  desc=$1; want=$2; shift 2
  got=$(curl -s "$@" || true)
  case "$got" in
    *"$want"*) echo "  ok    $desc" ;;
    *) echo "  FAIL  $desc"; echo "        expected to contain: $want"; fail=1 ;;
  esac
}

B="http://127.0.0.1:$PORT"
expect "health"                '"ok":true'            "$B/api/health"
expect "meta lists 20 cars"    '"cars":20'            "$B/api/meta"
expect "search by city"        '"count":8'            "$B/api/cars?city=Lahore"
expect "car detail"            'M4 Competition'       "$B/api/cars/17"
expect "login"                 '"token"'              -X POST -d 'login=renter@aero.pk&password=aero1234' "$B/api/login"
expect "wrong password"        'incorrect'            -X POST -d 'login=renter@aero.pk&password=nope1234' "$B/api/login"
expect "home page"             '<title>Aero'          "$B/"
expect "single page routing"   '<title>Aero'          "$B/cars"
expect "static file"           'AERO'                 "$B/css/styles.css" -o /dev/null -w 'AERO'
expect "path traversal blocked" 'Forbidden'           --path-as-is "$B/../Makefile"
expect "missing file is 404"   '404'                  -o /dev/null -w '%{http_code}' "$B/nope.js"

if [ "$fail" -ne 0 ]; then echo "smoke test failed"; cat "$LOG"; exit 1; fi
echo "smoke test passed"
