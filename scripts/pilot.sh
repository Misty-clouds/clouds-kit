#!/usr/bin/env bash
# Documents pilot proof: fresh starter, repeat install, incompatibility, upgrade
# (clean and edited), failure rollback, crash recovery, git-backed catalog and
# skills — every step through the normal CLI entry points.
#
#   scripts/pilot.sh <empty work dir>
#
# Needs: node >= 22, npm, git, network access to the npm registry (or a warm cache).
set -euo pipefail

WORK="${1:?usage: scripts/pilot.sh <work dir>}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
LOG="$WORK/pilot.log"
: >"$LOG"

step() { printf '\n== %s\n' "$*" | tee -a "$LOG"; }
ok() { printf '   ✓ %s\n' "$*" | tee -a "$LOG"; }
run() { "$@" >>"$LOG" 2>&1; }
expect_fail() {
  local pattern="$1"; shift
  local out
  if out="$("$@" 2>&1)"; then echo "expected failure: $*" | tee -a "$LOG"; exit 1; fi
  echo "$out" >>"$LOG"
  grep -q -- "$pattern" <<<"$out" || { echo "expected '$pattern' in: $out" | tee -a "$LOG"; exit 1; }
}
clean_tree() { [ -z "$(git -C "$1" status --porcelain)" ] || { git -C "$1" status --short | tee -a "$LOG"; exit 1; }; }

step "A. fresh starter → documents-nestjs 0.1.0 → verify"
run $KIT create nestjs-api "$WORK/fresh-api" --pm npm
run $KIT doctor --verify --cwd "$WORK/fresh-api"; ok "starter verifies (typecheck, test, build)"
git -C "$WORK/fresh-api" init -q && git -C "$WORK/fresh-api" add -A && git -C "$WORK/fresh-api" -c user.email=pilot@local -c user.name=pilot commit -qm starter
run $KIT kit add documents-nestjs@0.1.0 --dry-run --cwd "$WORK/fresh-api"
clean_tree "$WORK/fresh-api"; ok "--dry-run writes nothing"
run $KIT kit add documents-nestjs@0.1.0 --cwd "$WORK/fresh-api"
run $KIT doctor --verify --cwd "$WORK/fresh-api"; ok "documents 0.1.0 installed and verified"
git -C "$WORK/fresh-api" add -A && git -C "$WORK/fresh-api" -c user.email=pilot@local -c user.name=pilot commit -qm "documents 0.1.0"

step "B. repeat installation is a no-op"
out="$($KIT kit add documents-nestjs@0.1.0 --cwd "$WORK/fresh-api")"; echo "$out" >>"$LOG"; grep -q "Nothing to change" <<<"$out"
clean_tree "$WORK/fresh-api"; ok "no files changed"

step "C. incompatible module and dependency are refused"
expect_fail "requires nextjs" $KIT kit add documents-next --cwd "$WORK/fresh-api"; ok "Next.js module refused in a NestJS app"
cp "$WORK/fresh-api/package.json" "$WORK/package.json.bak"
node -e 'const f=process.argv[1],p=require(f);p.dependencies["@aws-sdk/client-s3"]="^2.0.0";require("fs").writeFileSync(f,JSON.stringify(p,null,2)+"\n")' "$WORK/fresh-api/package.json"
expect_fail "dependency @aws-sdk/client-s3" $KIT kit upgrade documents-nestjs --cwd "$WORK/fresh-api"; ok "conflicting dependency range refused"
cp "$WORK/package.json.bak" "$WORK/fresh-api/package.json"

step "D. failure during install rolls back; a crash is recoverable"
git -C "$WORK/fresh-api" stash -q -u 2>/dev/null || true
expect_fail "rolled back" env CLOUDS_KIT_TEST_FAIL_AT=3 $KIT kit upgrade documents-nestjs --no-install --cwd "$WORK/fresh-api"
clean_tree "$WORK/fresh-api"; ok "injected failure → project unchanged"
set +e; CLOUDS_KIT_TEST_CRASH_AT=3 $KIT kit upgrade documents-nestjs --no-install --cwd "$WORK/fresh-api" >>"$LOG" 2>&1; code=$?; set -e
[ "$code" = 137 ] || { echo "expected crash exit 137, got $code" | tee -a "$LOG"; exit 1; }
expect_fail "did not finish" $KIT doctor --cwd "$WORK/fresh-api"; ok "doctor reports the interrupted operation"
expect_fail "kit recover" $KIT kit upgrade documents-nestjs --cwd "$WORK/fresh-api"; ok "further changes refused until recovered"
run $KIT kit recover --cwd "$WORK/fresh-api"
clean_tree "$WORK/fresh-api"; ok "kit recover restored every touched file"

step "E. upgrade 0.1.0 → 0.2.0 (unedited) → verify"
run $KIT kit upgrade documents-nestjs --dry-run --cwd "$WORK/fresh-api"
run $KIT kit upgrade documents-nestjs --cwd "$WORK/fresh-api"
run $KIT doctor --verify --cwd "$WORK/fresh-api"; ok "upgraded to 0.2.0 and verified (GET /documents/:id tested)"

step "F. upgrade over an edited generated file"
run $KIT create nestjs-api "$WORK/edited-api" --pm npm
run $KIT kit add documents-nestjs@0.1.0 --cwd "$WORK/edited-api"
CTRL="$WORK/edited-api/src/documents/documents.controller.ts"
printf '%s\n' "// local customization: request id logging" | cat - "$CTRL" >"$CTRL.tmp" && mv "$CTRL.tmp" "$CTRL"
out="$($KIT doctor --cwd "$WORK/edited-api")"; echo "$out" >>"$LOG"; grep -q "documents.controller.ts edited" <<<"$out"; ok "doctor detects the edit"
out="$($KIT kit upgrade documents-nestjs --cwd "$WORK/edited-api")"; echo "$out" >>"$LOG"; grep -q "conflict .*documents.controller.ts" <<<"$out"
grep -q "local customization" "$CTRL" && [ -f "$CTRL.kit-new" ]; ok "edit preserved; new version written to .kit-new"
out="$($KIT doctor --cwd "$WORK/edited-api")"; echo "$out" >>"$LOG"; grep -q "unresolved upgrade conflict" <<<"$out"; ok "doctor reports the unresolved conflict"
{ echo "// local customization: request id logging"; cat "$CTRL.kit-new"; } >"$CTRL" && rm "$CTRL.kit-new"
run $KIT doctor --verify --cwd "$WORK/edited-api"; ok "merged by hand → verified on 0.2.0"

step "F2. organization-scoped application"
run $KIT create nestjs-api "$WORK/org-api" --pm npm --set tenancy.mode=organization
run $KIT kit add documents-nestjs --cwd "$WORK/org-api"
grep -q "ownerKey: user.organizationId" "$WORK/org-api/src/documents/documents.scope.ts"
if grep -q 'ownerKey: "owner"' "$WORK/org-api/src/documents/documents.scope.ts"; then echo "constant owner in org app" | tee -a "$LOG"; exit 1; fi
run $KIT doctor --verify --cwd "$WORK/org-api"; ok "organization tenancy: scope keyed by the user's organization, verified"

step "G. git-backed catalog pinned by tag"
CAT="$WORK/catalog-repo"
mkdir -p "$CAT" && cp -R "$KIT_ROOT/catalog" "$KIT_ROOT/releases" "$CAT/"
git -C "$CAT" init -q -b main && git -C "$CAT" add -A && git -C "$CAT" -c user.email=pilot@local -c user.name=pilot commit -qm catalog && git -C "$CAT" tag v0.2.0
out="$(CLOUDS_KIT_CACHE="$WORK/.cache" $KIT kit list --catalog "git+file://$CAT#v0.2.0")"; echo "$out" >>"$LOG"; grep -q "documents-nestjs .*0.2.0, 0.1.0" <<<"$out"
ok "catalog cloned from git+file://…#v0.2.0 and artifacts checksum-verified"

step "H. agent skills"
run $KIT skills install --cwd "$WORK/fresh-api"
for skill in cloudstech-kit documents-integration nestjs-capability; do
  [ -f "$WORK/fresh-api/.agents/skills/$skill/SKILL.md" ] && [ -f "$WORK/fresh-api/.agents/skills/$skill/agents/openai.yaml" ]
done
out="$($KIT skills install --cwd "$WORK/fresh-api")"; echo "$out" >>"$LOG"; grep -q "up to date" <<<"$out"; ok "framework-matched skills installed (with agents/ metadata); repeat is a no-op"

step "Pilot passed — full log: $LOG"
