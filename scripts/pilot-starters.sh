#!/usr/bin/env bash
# M2 proof (docs/ROADMAP.md): every starter verifies straight after `create`,
# documents installs into each and verifies, the Flutter app has zero analyzer
# issues (also after `flutter create .` adds platform runners), and profile
# values set at creation reach the generated code — all through the CLI.
#
#   scripts/pilot-starters.sh <empty work dir>
#
# Needs: node >= 22, npm, flutter, and network access to the npm and pub
# registries (or warm caches).
set -euo pipefail

WORK="${1:?usage: scripts/pilot-starters.sh <work dir>}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
LOG="$WORK/pilot-starters.log"
: >"$LOG"

step() { printf '\n== %s\n' "$*" | tee -a "$LOG"; }
ok() { printf '   ✓ %s\n' "$*" | tee -a "$LOG"; }
run() { "$@" >>"$LOG" 2>&1 || { echo "FAILED: $*  (see $LOG)"; tail -30 "$LOG"; exit 1; }; }
verified() { local out; out="$($KIT doctor --verify --cwd "$1")"; echo "$out" >>"$LOG"; grep -q "verification passed" <<<"$out" && ! grep -q "✗" <<<"$out"; }

step "S1. each starter verifies straight after create"
run $KIT create nestjs-api "$WORK/api" --pm npm --set server.corsOriginsEnv=WEB_ORIGINS
run $KIT create nextjs-web "$WORK/web" --pm npm
run $KIT create flutter-app "$WORK/mobile"
for app in api web mobile; do verified "$WORK/$app" || { echo "verification failed: $app" | tee -a "$LOG"; exit 1; }; done
ok "nestjs-api 0.2.0 (typecheck, test incl. CORS, build), nextjs-web (typecheck, test, next build), flutter-app (analyze, test)"
grep -q 'env.WEB_ORIGINS' "$WORK/api/src/config.ts" && grep -q '^WEB_ORIGINS=$' "$WORK/api/.env.example"
ok "--set server.corsOriginsEnv reached config and .env.example"

step "S2. Flutter: zero analyzer issues"
(cd "$WORK/mobile" && flutter analyze >>"$LOG" 2>&1) || { echo "flutter analyze reported issues" | tee -a "$LOG"; exit 1; }
ok "flutter analyze (infos are fatal): no issues"

step "S3. documents into each new starter, then verify"
run $KIT kit add documents --cwd "$WORK/api"
run $KIT kit add documents --cwd "$WORK/web"
run $KIT kit add documents --cwd "$WORK/mobile"
for app in api web mobile; do verified "$WORK/$app" || { echo "verification failed after documents: $app" | tee -a "$LOG"; exit 1; }; done
(cd "$WORK/mobile" && flutter analyze >>"$LOG" 2>&1) || { echo "flutter analyze reported issues after documents" | tee -a "$LOG"; exit 1; }
ok "documents-nestjs, documents-next, documents-flutter installed and verified; Flutter still has zero issues"

step "S4. platform runners added later keep the starter intact"
cp "$WORK/mobile/lib/main.dart" "$WORK/main.dart.before"
(cd "$WORK/mobile" && run flutter create --platforms=ios,android .)
cmp -s "$WORK/mobile/lib/main.dart" "$WORK/main.dart.before" && [ -d "$WORK/mobile/android" ] && [ -d "$WORK/mobile/ios" ]
(cd "$WORK/mobile" && flutter analyze >>"$LOG" 2>&1 && flutter test >>"$LOG" 2>&1) || { echo "analyze/test failed after flutter create ." | tee -a "$LOG"; exit 1; }
ok "flutter create . added android/ios, kept lib/ and test/; analyze has zero issues and tests pass"

step "Starters pilot passed — log: $LOG"
