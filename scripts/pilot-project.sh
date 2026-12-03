#!/usr/bin/env bash
# M1 proof (docs/ROADMAP.md): project records and app targeting in a real
# three-app repository — NestJS (from the starter), Next.js and Flutter — all
# through the normal CLI entry points.
#
#   scripts/pilot-project.sh <empty work dir>
#
# Needs: node >= 20.19, npm, git, flutter, and network access to the npm and pub
# registries (or warm caches). Existing pilot stages A–H are scripts/pilot.sh.
set -euo pipefail

WORK="${1:?usage: scripts/pilot-project.sh <work dir>}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
LOG="$WORK/pilot-project.log"
P="$WORK/bookly"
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
commit() { git -C "$P" add -A && git -C "$P" -c user.email=pilot@local -c user.name=pilot commit -qm "$1"; }

step "P1. a three-app repository: apps/api (NestJS starter), apps/web (Next.js), apps/mobile (Flutter)"
mkdir -p "$P/apps"
printf 'node_modules/\n.next/\n.dart_tool/\nbuild/\n*.tsbuildinfo\n' >"$P/.gitignore"
run $KIT create nestjs-api "$P/apps/api" --pm npm

W="$P/apps/web"
mkdir -p "$W/app"
cat >"$W/package.json" <<'EOF'
{
  "name": "bookly-web",
  "private": true,
  "scripts": { "typecheck": "tsc --noEmit", "build": "next build" },
  "dependencies": { "@tanstack/react-query": "^5.62.0", "next": "^15.1.0", "react": "^19.0.0", "react-dom": "^19.0.0" },
  "devDependencies": { "@types/node": "^22.10.7", "@types/react": "^19.0.0", "@types/react-dom": "^19.0.0", "typescript": "^5.7.3" }
}
EOF
cat >"$W/tsconfig.json" <<'EOF'
{
  "compilerOptions": {
    "target": "ES2022", "lib": ["dom", "dom.iterable", "esnext"], "allowJs": false, "skipLibCheck": true,
    "strict": true, "noEmit": true, "esModuleInterop": true, "module": "esnext", "moduleResolution": "bundler",
    "resolveJsonModule": true, "isolatedModules": true, "jsx": "preserve", "incremental": true,
    "plugins": [{ "name": "next" }], "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
EOF
printf '/// <reference types="next" />\n/// <reference types="next/image-types/global" />\n' >"$W/next-env.d.ts"
printf 'export default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}\n' >"$W/app/layout.tsx"
printf 'export default function Home() {\n  return <main>Bookly</main>;\n}\n' >"$W/app/page.tsx"
(cd "$W" && run npm install --no-audit --no-fund)
(cd "$P/apps" && run flutter create --project-name bookly_mobile --platforms android,ios mobile)
ok "apps created"

step "P2. profiles per app (tenancy explicit), then project init at the root"
run $KIT profile init --cwd "$W" --set tenancy.mode=single --set tenancy.ownerKey=bookly
run $KIT profile init --cwd "$P/apps/mobile" --set tenancy.mode=single --set tenancy.ownerKey=bookly
git -C "$P" init -q -b main && commit "three apps"
out="$(cd "$P" && $KIT project init)"; echo "$out" >>"$LOG"
for line in "api .*apps/api .*nestjs → role backend" "web .*apps/web .*nextjs → role web" "mobile .*apps/mobile .*flutter → role mobile"; do
  grep -Eq "$line" <<<"$out" || { echo "project init did not report: $line" | tee -a "$LOG"; exit 1; }
done
node -e 'const p=require(process.argv[1]); if (Object.keys(p.apps).sort().join()!=="api,mobile,web") process.exit(1)' "$P/.cloudskit/project.json"
expect_fail "choose an app with --target" bash -c "cd '$P' && $KIT kit add documents --dry-run"
commit "project init"; ok "apps discovered with roles; root commands require --target"

step "P3. kit add documents --target <each app> picks the framework's module"
out="$(cd "$P" && $KIT kit add documents@0.1.0 --target api)"; echo "$out" >>"$LOG"; grep -q "documents → documents-nestjs (nestjs, api)" <<<"$out"
out="$(cd "$P" && $KIT kit add documents --target web)"; echo "$out" >>"$LOG"; grep -q "documents → documents-next (nextjs, web)" <<<"$out"
out="$(cd "$P" && $KIT kit add documents --target apps/mobile)"; echo "$out" >>"$LOG"; grep -q "documents → documents-flutter (flutter, mobile)" <<<"$out"
[ ! -f "$P/.cloudskit/journal.json" ]
node -e '
const l=require(process.argv[1]); const c=Object.values(l.contracts)[0];
if (!c || c.provider!=="api" || c.consumers.sort().join()!=="mobile,web") { console.error(JSON.stringify(l.contracts)); process.exit(1) }' "$P/.cloudskit/project.lock.json"
ok "NestJS, Next.js and Flutter modules installed; contract map: api provides, web and mobile consume"
out="$(cd "$P" && $KIT doctor --verify)"; echo "$out" >>"$LOG"
grep -q "\[api\] verification passed" <<<"$out" && grep -q "\[web\] verification passed" <<<"$out" && grep -q "\[mobile\] verification passed" <<<"$out"
grep -q "project.lock.json matches" <<<"$out"
commit "documents in every app"; ok "doctor --verify at the root: every app verified, project records consistent"

step "P4. repeat is a no-op"
out="$(cd "$P" && $KIT kit add documents@0.1.0 --target apps/api)"; echo "$out" >>"$LOG"; grep -q "Nothing to change" <<<"$out"
clean_tree "$P"; ok "no files changed"

step "P5. injected failure and crash at the project root (stage D, project level)"
expect_fail "rolled back" env CLOUDS_KIT_TEST_FAIL_AT=3 bash -c "cd '$P' && $KIT kit upgrade documents --target api --no-install"
clean_tree "$P"; ok "injected failure → whole project unchanged"
set +e; (cd "$P" && CLOUDS_KIT_TEST_CRASH_AT=3 $KIT kit upgrade documents --target api --no-install >>"$LOG" 2>&1); code=$?; set -e
[ "$code" = 137 ] || { echo "expected crash exit 137, got $code" | tee -a "$LOG"; exit 1; }
[ -f "$P/.cloudskit/journal.json" ] && [ ! -f "$P/apps/api/.cloudskit/journal.json" ]
expect_fail "did not finish" bash -c "cd '$P' && $KIT doctor"; ok "doctor at the root reports the interrupted operation"
expect_fail "did not finish" $KIT kit add documents-next --cwd "$W"; ok "an app-level command in another app is refused too"
(cd "$P" && run $KIT kit recover)
clean_tree "$P"; ok "kit recover at the root restored every touched file"

step "P6. upgrade by capability, then verify the whole project"
out="$(cd "$P" && $KIT kit upgrade documents --target api)"; echo "$out" >>"$LOG"; grep -q "documents → documents-nestjs (installed in api)" <<<"$out"
out="$(cd "$P" && $KIT doctor --verify)"; echo "$out" >>"$LOG"
! grep -q "✗" <<<"$out"
grep -q "\[api\] documents-nestjs@0.2.0" <<<"$out"
ok "documents-nestjs 0.2.0 in api; every app verified; project lock refreshed in the same transaction"

step "Project pilot passed — log: $LOG"
