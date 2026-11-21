#!/usr/bin/env bash
# M3 proof (docs/ROADMAP.md): the blueprint engine, proven with the documents-app blueprint,
# through the normal CLI entry points.
#
#   scripts/pilot-blueprint.sh <empty work dir>
#
# Needs: node >= 22, npm, git, curl, rsync, flutter, and network access to the npm and pub
# registries (or warm caches). Ports 4310 and 4311 must be free for stage B6.
set -euo pipefail

WORK="${1:?usage: scripts/pilot-blueprint.sh <work dir>}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
LOG="$WORK/pilot-blueprint.log"
: >"$LOG"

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
absent() { [ ! -e "$1" ] || fail "$1 exists"; }
verified() { # <project dir> <apps…>
  local out
  out="$(cd "$1" && $KIT doctor --verify 2>&1)" || { echo "$out" >>"$LOG"; fail "doctor --verify failed in $1"; }
  echo "$out" >>"$LOG"
  shift
  for app in "$@"; do grep -q "\[$app\] verification passed" <<<"$out" || fail "$app did not verify"; done
  grep -q "contract-compatibility: contract documents.http/v1: api provides" <<<"$out" || fail "no contract-compatibility result"
  ! grep -q "✗" <<<"$out" || fail "doctor reported an error"
}
strict_flutter() { (cd "$1" && flutter analyze --fatal-infos >>"$LOG" 2>&1) || fail "flutter analyze --fatal-infos reported issues in $1"; }

cd "$WORK"

step "B1. every flag combination creates a project that verifies (app profiles + contract compatibility)"
run $KIT create documents-app full --yes --set api:server.port=4310 --set web:server.port=4311
verified full api web mobile; strict_flutter full/apps/mobile
grep -q '"devPort": 4310' full/.cloudstech/project.json || fail "--set api:server.port did not reach project.json"
ok "--yes (api + web + mobile): every app verified; contract documents.http/v1 compatible; strict analyzer clean"
run $KIT create documents-app webonly --backend nestjs --web nextjs --mobile none
absent webonly/apps/mobile; verified webonly api web
ok "--web nextjs --mobile none: no mobile app; verified"
run $KIT create documents-app mobileonly --backend nestjs --web none --mobile flutter
absent mobileonly/apps/web; verified mobileonly api mobile; strict_flutter mobileonly/apps/mobile
ok "--web none --mobile flutter: no web app; verified"

step "B2. without a terminal a missing choice fails and lists the flags; --yes succeeds"
expect_fail "choose every app with a flag" $KIT create documents-app nochoice
expect_fail "--web nextjs|none" $KIT create documents-app nochoice
absent nochoice
ok "non-TTY create without choices lists --backend/--web/--mobile and --yes; nothing written"
out="$($KIT create documents-app yesplan --yes --dry-run </dev/null)"; echo "$out" >>"$LOG"
grep -q "Dry run: nothing was written" <<<"$out" && absent yesplan
ok "--yes resolves (B1 created 'full' with it); --dry-run writes nothing"

step "B3. a failure injected into the last app's files rolls the whole project back; a crash + kit recover leaves nothing"
plan="$($KIT create documents-app failing --yes --dry-run --json --no-install)"
last="$(node -e 'const r=JSON.parse(process.argv[1]); console.log(r.plan.apps.reduce((n,a)=>n+a.files.length,0))' "$plan")"
lastapp="$(node -e 'const r=JSON.parse(process.argv[1]); const a=r.plan.apps.at(-1); console.log(a.name+" "+a.files.at(-1).path)' "$plan")"
expect_fail "rolled back" env CLOUDS_KIT_TEST_FAIL_AT="$last" $KIT create documents-app failing --yes --no-install
absent failing
mkdir emptydir; expect_fail "rolled back" env CLOUDS_KIT_TEST_FAIL_AT="$last" $KIT create documents-app emptydir --yes --no-install
[ -z "$(ls -A emptydir)" ] || fail "emptydir is not empty after rollback"
ok "write $last ($lastapp) failed → no project directory; a pre-existing empty directory is still empty"
set +e; CLOUDS_KIT_TEST_CRASH_AT="$last" $KIT create documents-app crashing --yes --no-install >>"$LOG" 2>&1; code=$?; set -e
[ "$code" = 137 ] || fail "expected crash exit 137, got $code"
[ -f crashing/.cloudstech/journal.json ] || fail "no journal after the crash"
expect_fail "did not finish" bash -c "cd crashing && $KIT doctor"
(cd crashing && run $KIT kit recover)
absent crashing
ok "killed at write $last → journal at the root; doctor refuses; kit recover removes every file and directory"

step "B4. blocked combinations fail before any write"
expect_fail "Select at least one client" $KIT create documents-app b1 --backend nestjs --web none --mobile none
expect_fail "react is not a supported web" $KIT create documents-app b2 --yes --web react
expect_fail "express is not a supported backend" $KIT create documents-app b3 --yes --backend express
expect_fail "documents is required" $KIT create documents-app b4 --yes --without documents
expect_fail "exists and is not empty" $KIT create documents-app full --yes
for d in b1 b2 b3 b4; do absent "$d"; done
ok "no client, unsupported frameworks, a required capability turned off, a non-empty target: refused, nothing written"

step "B5. release refuses a blueprint that pins an unreleased or planned asset"
copy="$WORK/toolkit-copy"
rsync -a --exclude node_modules --exclude .git --exclude dist "$KIT_ROOT/" "$copy/"
bp="$copy/blueprints/documents-app/blueprint.json"
node -e 'const f=process.argv[1]; const b=JSON.parse(require("fs").readFileSync(f,"utf8")); b.version="0.1.1"; b.apps.web.choices[0].modules.documents="documents-next@0.9.0"; require("fs").writeFileSync(f, JSON.stringify(b,null,2))' "$bp"
expect_fail "documents-next@0.9.0, which is not released" $KIT release --cwd "$copy"
node -e 'const f=process.argv[1]; const b=JSON.parse(require("fs").readFileSync(f,"utf8")); b.apps.web.choices[0].modules.documents="documents-next@0.1.0"; b.apps.mobile.choices[0].status="planned"; require("fs").writeFileSync(f, JSON.stringify(b,null,2))' "$bp"
expect_fail "apps.mobile flutter is planned" $KIT release --cwd "$copy"
[ ! -e "$copy/releases/blueprints/documents-app/0.1.1.json" ] || fail "a refused blueprint was released"
ok "unreleased pin and planned choice refused; no artifact written"

step "B6. clouds-kit dev starts each app's own dev command with the connections wired"
out="$(cd full && $KIT dev --print)"; echo "$out" >>"$LOG"
grep -q "api: .*PORT=4310 CORS_ORIGINS=http://localhost:4311 npm run dev" <<<"$out" || fail "api wiring: $out"
grep -q "web: .*PORT=4311 NEXT_PUBLIC_API_URL=http://localhost:4310 npm run dev" <<<"$out" || fail "web wiring: $out"
grep -q "flutter run --dart-define=API_BASE_URL=http://localhost:4310" <<<"$out" || fail "mobile wiring: $out"
(cd full && exec $KIT dev >"$WORK/dev.log" 2>&1) & devpid=$!
up=""; for _ in $(seq 1 90); do
  if curl -sf http://localhost:4310/health >/dev/null && curl -sf -o /dev/null http://localhost:4311/documents; then up=1; break; fi
  sleep 1
done
cors="$(curl -s -D - -o /dev/null -H 'Origin: http://localhost:4311' http://localhost:4310/health | tr -d '\r' | grep -i '^access-control-allow-origin:' || true)"
docs="$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: http://localhost:4311' http://localhost:4310/documents || true)"
kill -TERM "$devpid" 2>/dev/null || true; wait "$devpid" 2>/dev/null || true
cat "$WORK/dev.log" >>"$LOG"
[ -n "$up" ] || fail "dev servers did not answer (see $WORK/dev.log)"
grep -qi "http://localhost:4311" <<<"$cors" || fail "API did not allow the web origin: '$cors'"
[ "$docs" = 401 ] || fail "GET /documents without identity should be 401, got $docs"
sleep 2; ! curl -sf http://localhost:4310/health >/dev/null 2>&1 || fail "API still running after dev stopped"
ok "API on 4310 and web on 4311 served; CORS allows the web origin; /documents answers 401 until auth is wired; both stopped"

step "B7. installs after commit: pending is recorded, reported, and cleared by project install"
run $KIT create documents-app later --backend nestjs --web nextjs --mobile none --no-install
out="$(cd later && $KIT doctor 2>&1)"; echo "$out" >>"$LOG"
grep -q "pending in api: npm install" <<<"$out" || fail "pending install not reported"
(cd later && run $KIT project install)
out="$(cd later && $KIT doctor 2>&1)"; echo "$out" >>"$LOG"; ! grep -q "pending" <<<"$out" || fail "pending not cleared"
verified later api web
ok "--no-install → pending in project.lock.json → doctor reports → project install clears → verified"

step "B8. after creation: examples are app-owned, kit add is a no-op, the project is clean"
(cd full && git init -q && git add -A && git -c user.email=pilot@local -c user.name=pilot commit -qm created)
printf '\n// edited by the team\n' >>full/apps/web/app/documents/page.tsx
out="$(cd full && $KIT doctor 2>&1)"; echo "$out" >>"$LOG"
! grep -q "documents/page.tsx" <<<"$out" || fail "an edited example was reported"
(cd full && git checkout -q -- apps/web/app/documents/page.tsx)
out="$(cd full && $KIT kit add documents --target web)"; echo "$out" >>"$LOG"; grep -q "Nothing to change" <<<"$out" || fail "kit add was not a no-op"
[ -z "$(git -C full status --porcelain)" ] || { git -C full status --short | tee -a "$LOG"; fail "tree changed"; }
ok "an edited example is not drift; kit add documents --target web changes nothing"

step "Blueprint pilot passed — log: $LOG"
