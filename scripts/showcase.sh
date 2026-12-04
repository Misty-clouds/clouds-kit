#!/usr/bin/env bash
# Showcase generator: TaskFlow and Spendly, two products from the same foundation.
#
#   scripts/showcase.sh <dir>
#
# Creates <dir>/taskflow and <dir>/spendly from the `fullstack` blueprint and adds the `records`
# capability to each plus `documents` (task attachments, expense receipts), through the CLI only (every command is printed as it runs), then runs
# `clouds-kit doctor --verify` in both. The committed copies in examples/ are this output plus the
# hand-written, app-owned files listed in examples/README.md.
#
# Like scripts/pilot*.sh this is a proof harness (AGENTS T5), not product code. It uses the CLI built
# from this checkout, which reads this checkout's catalog.
#
# Needs: node >= 22, pnpm, npm and network access to the npm registry (or a warm cache).
set -euo pipefail

DIR="${1:?usage: scripts/showcase.sh <dir>}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLI="$KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$DIR"
DIR="$(cd "$DIR" && pwd)"

TASK_FIELDS="title:string,done:boolean,due:date?"
EXPENSE_FIELDS="title:string,amount:number,category:string,spentOn:date"

step() { printf '\n== %s\n' "$*"; }
# kit <args…>: prints the command as a user would type it, then runs it with the built CLI.
kit() {
  printf '$ clouds-kit'; printf ' %q' "$@"
  if [ "$PWD" = "$DIR" ]; then printf '\n'; else printf '   (in %s)\n' "${PWD#"$DIR"/}"; fi
  node "$CLI" "$@"
}
fail() { echo "✗ $*" >&2; exit 1; }

for app in taskflow spendly; do
  [ ! -e "$DIR/$app" ] || fail "$DIR/$app already exists; remove it or pick another directory"
done

step "Build the CLI from this checkout"
(cd "$KIT_ROOT" && pnpm build >/dev/null)
node "$CLI" kit info records >/dev/null || fail "the records capability is not in the catalog"
HAS_RECORDS_FLUTTER=no
if node "$CLI" kit info records-flutter >/dev/null 2>&1; then HAS_RECORDS_FLUTTER=yes; fi

# make_app <name> <resource> <fields> [create flags…]
make_app() {
  local name="$1" resource="$2" fields="$3"; shift 3
  step "$name: create from the fullstack blueprint, then add $resource"
  cd "$DIR"
  kit create fullstack "$name" --yes "$@"
  cd "$DIR/$name"
  kit kit add records --target api --set "name=$resource" --set "fields=$fields" --set store=postgres
  kit kit add records --target web --set "name=$resource" --set "fields=$fields" --set page=example
  if [ "$HAS_RECORDS_FLUTTER" != yes ]; then
    echo "   - SKIPPED mobile records: records-flutter is not released in this catalog, so any mobile app stays auth-only"
  elif [ ! -d apps/mobile ]; then
    echo "   - SKIPPED mobile records: $name has no mobile app (the fullstack default is --mobile none)"
  else
    kit kit add records --target mobile --set "name=$resource" --set "fields=$fields" --set screen=example
  fi
}

make_app taskflow tasks "$TASK_FIELDS"
step "taskflow: add documents (task attachments)"
cd "$DIR/taskflow"
kit kit add documents --target api
kit kit add documents --target web

make_app spendly expenses "$EXPENSE_FIELDS" --set api:server.port=4000 --set web:server.port=4001
step "spendly: add documents (receipts)"
cd "$DIR/spendly"
kit kit add documents --target api
kit kit add documents --target web
# Compose publishes host ports from .env (copied from .env.example, a scaffold file the project owns),
# so Spendly's defaults move off TaskFlow's 3000/3001/5432.
echo "$ (spendly) .env.example: API_PORT=4000 WEB_PORT=4001 POSTGRES_PORT=5433"
sed -i.bak -e 's/^API_PORT=3000$/API_PORT=4000/' -e 's/^WEB_PORT=3001$/WEB_PORT=4001/' -e 's/^POSTGRES_PORT=5432$/POSTGRES_PORT=5433/' "$DIR/spendly/.env.example"
rm "$DIR/spendly/.env.example.bak"
grep -q '^API_PORT=4000$' "$DIR/spendly/.env.example" && grep -q '^WEB_PORT=4001$' "$DIR/spendly/.env.example" \
  && grep -q '^POSTGRES_PORT=5433$' "$DIR/spendly/.env.example" || fail "could not set Spendly's ports in .env.example"

for app in taskflow spendly; do
  step "$app: doctor --verify"
  cd "$DIR/$app"
  kit doctor --verify
done

step "Done: $DIR/taskflow (dev 3000/3001, compose 3000/3001/5432) and $DIR/spendly (dev 4000/4001, compose 4000/4001/5433)"
