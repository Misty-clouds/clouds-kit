#!/usr/bin/env bash
# Records proof: an auth-app project gets a per-user "tasks" resource through the normal CLI,
# verifies, and serves records.http/v1 for real over the file store.
#
#   scripts/pilot-records.sh <empty work dir>
#
# Needs: node >= 22, npm, curl, network access to the npm registry (or a warm cache), and a free
# port 4340. With RECORDS_TEST_DATABASE_URL set to a disposable Postgres database it also proves
# the Postgres store (schema generated from the fields, migrated on boot) in a second app.
set -euo pipefail

WORK="${1:?usage: scripts/pilot-records.sh <work dir>}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
PORT=4340
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
LOG="$WORK/pilot-records.log"
: >"$LOG"
API_PID=""

step() { printf '\n== %s\n' "$*" | tee -a "$LOG"; }
ok() { printf '   ✓ %s\n' "$*" | tee -a "$LOG"; }
fail() { echo "   ✗ $*" | tee -a "$LOG"; exit 1; }
run() { "$@" >>"$LOG" 2>&1; }
expect_fail() {
  local pattern="$1"; shift
  local out
  if out="$("$@" 2>&1 </dev/null)"; then fail "expected failure: $*"; fi
  echo "$out" >>"$LOG"
  grep -q -- "$pattern" <<<"$out" || fail "expected '$pattern' in: $out"
}
stop_api() { if [ -n "$API_PID" ]; then kill "$API_PID" 2>/dev/null || true; wait "$API_PID" 2>/dev/null || true; API_PID=""; fi; }
trap stop_api EXIT
start_api() { # <api dir> [env assignments…]
  local dir="$1"; shift
  # The built server, not the watch loop: a watch rebuild would restart it mid-proof.
  (cd "$dir" && npm run build >/dev/null && exec env PORT=$PORT "$@" node dist/main.js) >>"$LOG" 2>&1 &
  API_PID=$!
  for _ in $(seq 1 60); do curl -fsS "http://localhost:$PORT/health" >/dev/null 2>&1 && return 0; sleep 0.5; done
  fail "API did not start on port $PORT (see $LOG)"
}
# status <expected> <curl args…>: asserts the HTTP status and leaves the body in $BODY.
status() {
  local expected="$1"; shift
  local out code
  out="$(curl -s -w '\n%{http_code}' "$@")"
  code="${out##*$'\n'}"; BODY="${out%$'\n'*}"
  echo "$* → $code $BODY" >>"$LOG"
  [ "$code" = "$expected" ] || fail "expected $expected, got $code for $*: $BODY"
}
field() { node -e 'const v=JSON.parse(process.argv[1]); console.log(process.argv[2].split(".").reduce((o,k)=>o?.[k], v))' "$BODY" "$1"; }

# crud <resource> <create json> <patch json> <patched field> <patched value>
crud() {
  local r="$1" create="$2" patch="$3" key="$4" value="$5" api="http://localhost:$PORT" jar="$WORK/jar-$1"
  mkdir -p "$jar"
  status 401 "$api/$r"
  status 201 -c "$jar/ada" -H 'Content-Type: application/json' -d '{"email":"ada@example.com","password":"correct horse","name":"Ada"}' "$api/auth/register"
  status 201 -c "$jar/grace" -H 'Content-Type: application/json' -d '{"email":"grace@example.com","password":"correct horse","name":"Grace"}' "$api/auth/register"
  ok "401 without a session; two users signed up (cookie sessions)"
  status 201 -b "$jar/ada" -H 'Content-Type: application/json' -d "$create" "$api/$r"
  ID="$(field id)"
  status 200 -b "$jar/ada" "$api/$r"; [ "$(field items.0.id)" = "$ID" ] || fail "ada's list does not hold $ID"
  status 200 -b "$jar/ada" "$api/$r/$ID"
  ok "ada created $r/$ID and sees it in her list"
  status 200 -b "$jar/grace" "$api/$r"; [ "$BODY" = '{"items":[]}' ] || fail "grace sees ada's records: $BODY"
  status 404 -b "$jar/grace" "$api/$r/$ID"
  status 404 -b "$jar/grace" -X PATCH -H 'Content-Type: application/json' -d "$patch" "$api/$r/$ID"
  status 404 -b "$jar/grace" -X DELETE "$api/$r/$ID"
  ok "grace gets an empty list and 404 for ada's record (read, update, delete)"
  status 400 -b "$jar/ada" -H 'Content-Type: application/json' -d '{"bogus":1}' "$api/$r"
  [ "$(field fieldErrors.bogus.0)" = "Unknown field" ] || fail "no fieldErrors for an unknown field: $BODY"
  ok "400 with fieldErrors for invalid input"
  status 200 -b "$jar/ada" -X PATCH -H 'Content-Type: application/json' -d "$patch" "$api/$r/$ID"
  [ "$(field "$key")" = "$value" ] || fail "PATCH did not set $key=$value: $BODY"
  ok "ada patched $key to $value"
}

cd "$WORK"

step "R1. create an auth-app project and add records to the API and the web app"
run $KIT create auth-app taskflow --backend nestjs --web nextjs --mobile none --set api:server.port=$PORT
expect_fail "option name is required" bash -c "cd taskflow && $KIT kit add records --target api --set fields=title:string --dry-run"
expect_fail "does not match" bash -c "cd taskflow && $KIT kit add records --target api --set name=tasks --set fields=id:string --dry-run"
ok "refused: no name; a reserved field name"
(cd taskflow && run $KIT kit add records --target api --set name=tasks --set "fields=title:string,done:boolean,due:date?")
(cd taskflow && run $KIT kit add records --target web --set name=tasks --set "fields=title:string,done:boolean,due:date?" --set page=example)
[ -f taskflow/apps/api/src/tasks/records.controller.ts ] && [ -f taskflow/apps/web/app/tasks/page.tsx ] || fail "records files missing"
grep -q "RecordsModule" taskflow/apps/api/src/app.module.ts || fail "RecordsModule not registered"
ok "records-nestjs in api (src/tasks/, registered in app.module.ts); records-next in web (lib/tasks/, app/tasks/page.tsx)"

step "R2. doctor --verify: typecheck, tests (records e2e + client contract tests) and build in both apps"
out="$(cd taskflow && $KIT doctor --verify 2>&1)" || { echo "$out" >>"$LOG"; fail "doctor --verify failed"; }
echo "$out" >>"$LOG"
grep -q "\[api\] verification passed" <<<"$out" && grep -q "\[web\] verification passed" <<<"$out" || fail "an app did not verify"
grep -q "contract-compatibility: contract records.http/v1: api provides; web consumes" <<<"$out" || fail "no records.http/v1 compatibility result"
ok "api and web verified; records.http/v1 compatible"

step "R3. the API serves tasks per user over real HTTP (file store)"
start_api taskflow/apps/api
crud tasks '{"title":"Write the demo script","done":false,"due":"2026-12-04"}' '{"done":true,"due":null}' done true
stop_api
start_api taskflow/apps/api
status 200 -b "$WORK/jar-tasks/ada" "http://localhost:$PORT/tasks/$ID"
[ "$(field done)" = "true" ] || fail "the record did not survive a restart: $BODY"
ok "after a restart the record is still there (.data/tasks.json, git-ignored)"
status 204 -b "$WORK/jar-tasks/ada" -X DELETE "http://localhost:$PORT/tasks/$ID"
status 404 -b "$WORK/jar-tasks/ada" "http://localhost:$PORT/tasks/$ID"
ok "ada deleted it; it is gone"
stop_api

if [ -n "${RECORDS_TEST_DATABASE_URL:-}" ]; then
  step "R4. Postgres store: a Spendly API with expenses, schema generated from the fields"
  run $KIT create auth-app spendly --backend nestjs --web nextjs --mobile none --set api:server.port=$PORT
  (cd spendly && run $KIT kit add records --target api --set name=expenses --set "fields=title:string,amount:number,category:string,spentOn:date" --set store=postgres)
  grep -q '"pg"' spendly/apps/api/package.json || fail "pg was not added"
  (cd spendly/apps/api && RECORDS_TEST_DATABASE_URL="$RECORDS_TEST_DATABASE_URL" run npm test) || fail "api tests failed against Postgres"
  ok "api tests pass, including the Postgres store against RECORDS_TEST_DATABASE_URL"
  start_api spendly/apps/api DATABASE_URL="$RECORDS_TEST_DATABASE_URL"
  crud expenses '{"title":"Team lunch","amount":42.5,"category":"food","spentOn":"2026-12-03"}' '{"amount":38.25}' amount 38.25
  stop_api
  (cd spendly/apps/api && node dist/expenses/records.postgres.js --print) | tee -a "$LOG" | grep -q '"spent_on" date NOT NULL' || fail "schema print"
  ok "the expenses table was migrated on boot; --print shows the generated schema"
else
  step "R4. Postgres store: skipped (set RECORDS_TEST_DATABASE_URL to a disposable database)"
fi

printf '\nAll records stages passed. Log: %s\n' "$LOG"
