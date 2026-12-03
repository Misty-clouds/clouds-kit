#!/usr/bin/env bash
# Proof for the fullstack blueprint: create → doctor --verify → `clouds-kit dev` (sign-up and
# sign-in through the API, web root served) → `docker compose up --build` (when Docker is running).
#
#   scripts/pilot-fullstack.sh <empty work dir>
#
# Needs: node >= 22, npm, curl, openssl, network access to the npm registry (or a warm cache), and
# free ports 4320–4321 (dev) and 4330–4331 + 55491 (compose). Docker is optional: without a running
# daemon, stage F4 is reported as skipped, never as passed.
set -euo pipefail

WORK="${1:?usage: scripts/pilot-fullstack.sh <work dir>}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
LOG="$WORK/pilot-fullstack.log"
: >"$LOG"

step() { printf '\n== %s\n' "$*" | tee -a "$LOG"; }
ok() { printf '   ✓ %s\n' "$*" | tee -a "$LOG"; }
skip() { printf '   - %s\n' "$*" | tee -a "$LOG"; }
fail() { echo "   ✗ $*" | tee -a "$LOG"; exit 1; }
run() { "$@" >>"$LOG" 2>&1; }
wait_for() { # <seconds> <command…>
  local seconds="$1"; shift
  for _ in $(seq 1 "$seconds"); do "$@" >/dev/null 2>&1 && return 0; sleep 1; done
  return 1
}
# auth_flow <api url> <web origin> <cookie jar> → checks register, me, logout, login, me
auth_flow() {
  local api="$1" origin="$2" jar="$3" email="pilot-$RANDOM@example.com" headers code
  headers="$(curl -s -D - -o "$WORK/register.json" -c "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
    -d "{\"name\":\"Pilot\",\"email\":\"$email\",\"password\":\"correct horse battery\"}" "$api/auth/register" | tr -d '\r')"
  echo "$headers" >>"$LOG"; cat "$WORK/register.json" >>"$LOG"; echo >>"$LOG"
  grep -q '^HTTP/[0-9.]* 201' <<<"$headers" || fail "register: $(head -1 <<<"$headers") $(cat "$WORK/register.json")"
  grep -qi "^access-control-allow-origin: $origin" <<<"$headers" || fail "register: API did not allow origin $origin"
  grep -qi '^access-control-allow-credentials: true' <<<"$headers" || fail "register: credentials not allowed"
  grep -qi '^set-cookie: session=.*HttpOnly' <<<"$headers" || fail "register: no httpOnly session cookie"
  SET_COOKIE="$(grep -i '^set-cookie:' <<<"$headers")"
  code="$(curl -s -o /dev/null -w '%{http_code}' -b "$jar" -H "Origin: $origin" "$api/auth/me")"
  [ "$code" = 200 ] || fail "me with the session cookie: $code"
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "Origin: $origin" "$api/auth/me")"
  [ "$code" = 401 ] || fail "me without a cookie should be 401, got $code"
  code="$(curl -s -o /dev/null -w '%{http_code}' -c "$jar.2" -H "Origin: $origin" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"correct horse battery\"}" "$api/auth/login")"
  [ "$code" = 200 ] || fail "login: $code"
  code="$(curl -s -o /dev/null -w '%{http_code}' -b "$jar.2" "$api/auth/me")"
  [ "$code" = 200 ] || fail "me after login: $code"
  code="$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"wrong password\"}" "$api/auth/login")"
  [ "$code" = 401 ] || fail "login with a wrong password should be 401, got $code"
}

cd "$WORK"

step "F1. create fullstack (api + web) and verify every app and the auth contract"
run $KIT create fullstack taskflow --yes --set api:server.port=4320 --set web:server.port=4321
out="$(cd taskflow && $KIT doctor --verify 2>&1)" || { echo "$out" >>"$LOG"; fail "doctor --verify failed"; }
echo "$out" >>"$LOG"
for app in api web; do grep -q "\[$app\] verification passed" <<<"$out" || fail "$app did not verify"; done
grep -q "contract auth.http/v1: api provides; web consumes" <<<"$out" || fail "no contract-compatibility result"
! grep -q "✗" <<<"$out" || fail "doctor reported an error"
[ ! -e taskflow/apps/mobile ] || fail "--yes created the optional mobile app"
ok "api and web verified; auth.http/v1 compatible; no mobile app by default"

step "F2. root files: compose, Dockerfiles, Kiro steering and hooks; secrets without values"
for f in docker-compose.yml .env.example README.md apps/api/Dockerfile apps/api/.dockerignore apps/web/Dockerfile apps/web/.dockerignore \
  .kiro/steering/product.md .kiro/steering/tech.md .kiro/steering/structure.md \
  .kiro/hooks/api-tests.json .kiro/hooks/web-typecheck.json .kiro/hooks/contracts-verify.json; do
  [ -f "taskflow/$f" ] || fail "missing $f"
done
for hook in taskflow/.kiro/hooks/*.json; do node -e 'const h=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(h.version!=="v1"||!h.hooks.length) process.exit(1)' "$hook" || fail "$hook is not a v1 hook file"; done
grep -q '^AUTH_SECRET=$' taskflow/.env.example && grep -q '^POSTGRES_PASSWORD=$' taskflow/.env.example || fail "a secret has a value in .env.example"
grep -q '^DATABASE_URL=$' taskflow/apps/api/.env.example || fail "DATABASE_URL missing or valued in apps/api/.env.example"
! grep -rq '{{' taskflow/docker-compose.yml taskflow/.kiro taskflow/apps/*/Dockerfile || fail "an unrendered template tag"
ok "13 root and per-app files present; hooks are v1 JSON; AUTH_SECRET, POSTGRES_PASSWORD and DATABASE_URL have no values"

step "F3. clouds-kit dev: sign up and sign in through the API, web app served"
out="$(cd taskflow && $KIT dev --print)"; echo "$out" >>"$LOG"
grep -q "api: .*PORT=4320 CORS_ORIGINS=http://localhost:4321 npm run dev" <<<"$out" || fail "api wiring: $out"
grep -q "web: .*PORT=4321 NEXT_PUBLIC_API_URL=http://localhost:4320 npm run dev" <<<"$out" || fail "web wiring: $out"
(cd taskflow && exec $KIT dev >"$WORK/dev.log" 2>&1) & devpid=$!
stop_dev() { kill -TERM "$devpid" 2>/dev/null || true; wait "$devpid" 2>/dev/null || true; cat "$WORK/dev.log" >>"$LOG"; }
if ! wait_for 120 curl -sf http://localhost:4320/health || ! wait_for 120 curl -sf -o /dev/null http://localhost:4321/; then
  stop_dev; fail "dev servers did not answer (see $WORK/dev.log)"
fi
(auth_flow http://localhost:4320 http://localhost:4321 "$WORK/dev.cookies") || { stop_dev; fail "auth flow failed under clouds-kit dev"; }
web="$(curl -s -o /dev/null -w '%{http_code}' http://localhost:4321/)"; signin="$(curl -s -o /dev/null -w '%{http_code}' http://localhost:4321/sign-in)"
stop_dev
[ "$web" = 200 ] && [ "$signin" = 200 ] || fail "web root $web, /sign-in $signin"
sleep 2; ! curl -sf http://localhost:4320/health >/dev/null 2>&1 || fail "API still running after dev stopped"
ok "register 201 with an httpOnly cookie and CORS for the web origin; me 200 with it, 401 without; login 200; wrong password 401; web / and /sign-in 200"

step "F4. docker compose up --build: postgres healthy, sign-up through the published ports"
if ! docker info >/dev/null 2>&1; then
  skip "SKIPPED: Docker is not running, so the compose setup was NOT proven"
else
  project="pilot-fullstack-$$"
  cat >taskflow/.env <<EOF
AUTH_SECRET=$(openssl rand -base64 32)
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_USER=app
POSTGRES_DB=taskflow
API_PORT=4330
WEB_PORT=4331
POSTGRES_PORT=55491
EOF
  compose() { (cd taskflow && docker compose -p "$project" "$@"); }
  down() { compose down -v --remove-orphans >>"$LOG" 2>&1 || true; }
  # Compose refuses to start without the secrets (T9: no value lives in a committed file).
  out="$(cd taskflow && env -u AUTH_SECRET docker compose -p "$project" --env-file .env.example config 2>&1 || true)"; echo "$out" >>"$LOG"
  grep -q "AUTH_SECRET in .env\|POSTGRES_PASSWORD in .env" <<<"$out" || fail "compose accepted an empty secret: $out"
  compose up --build -d >>"$LOG" 2>&1 || { compose logs >>"$LOG" 2>&1; down; fail "docker compose up --build failed (see $LOG)"; }
  if ! wait_for 180 curl -sf http://localhost:4330/health || ! wait_for 120 curl -sf -o /dev/null http://localhost:4331/; then
    compose ps >>"$LOG" 2>&1; compose logs >>"$LOG" 2>&1; down; fail "compose services did not answer (see $LOG)"
  fi
  health="$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q postgres)")"
  [ "$health" = healthy ] || { down; fail "postgres is $health"; }
  db="$(compose exec -T postgres psql -U app -d taskflow -tAc 'select 1' 2>>"$LOG" | tr -d '[:space:]')"
  [ "$db" = 1 ] || { down; fail "psql in the postgres container: '$db'"; }
  url="$(compose exec -T api node -e 'const u=new URL(process.env.DATABASE_URL); console.log(u.host+u.pathname)' 2>>"$LOG" | tr -d '\r')"
  [ "$url" = "postgres:5432/taskflow" ] || { down; fail "api DATABASE_URL points at '$url'"; }
  (auth_flow http://localhost:4330 http://localhost:4331 "$WORK/compose.cookies") || { compose logs >>"$LOG" 2>&1; down; fail "auth flow failed under compose"; }
  grep -qi 'set-cookie: session=.*Secure' <<<"$(curl -s -D - -o /dev/null -H 'Content-Type: application/json' -d "{\"name\":\"Pilot\",\"email\":\"secure-$RANDOM@example.com\",\"password\":\"correct horse battery\"}" http://localhost:4330/auth/register)" \
    || { down; fail "production cookie is not Secure"; }
  chunk="$(compose exec -T web sh -c 'grep -rl "http://localhost:4330" .next/static | head -1' 2>>"$LOG" || true)"
  [ -n "$chunk" ] || { down; fail "the web bundle does not call the API at http://localhost:4330"; }
  web="$(curl -s -o /dev/null -w '%{http_code}' http://localhost:4331/sign-in)"
  [ "$web" = 200 ] || { down; fail "web /sign-in through compose: $web"; }
  compose ps >>"$LOG" 2>&1
  down
  [ -z "$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ] || fail "volumes left after down -v"
  ok "postgres healthy and answering; api DATABASE_URL → postgres:5432/taskflow; register/me/login through :4330 with CORS for :4331 and a Secure httpOnly cookie; web bundle calls :4330; /sign-in 200; down -v removed the volumes"
fi

step "Fullstack pilot passed — log: $LOG"
