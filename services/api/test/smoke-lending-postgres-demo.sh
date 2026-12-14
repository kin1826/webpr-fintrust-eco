#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/../../.." && pwd)"
bin="${PG_BIN:?Set PG_BIN to the bin directory of a local PostgreSQL installation}"
psql="${PSQL_BIN:-$bin/psql}"
for executable in "$bin/postgres" "$bin/initdb" "$bin/pg_ctl" "$psql"; do
  [[ -x "$executable" ]] || { echo "Missing executable $executable" >&2; exit 1; }
done

cluster="$(mktemp -d /private/tmp/fintrust-lending-smoke.XXXXXXXX 2>/dev/null ||
  mktemp -d /tmp/fintrust-lending-smoke.XXXXXXXX)"
port=55445
admin=fintrust_lending_smoke_admin
trap '"$bin/pg_ctl" -D "$cluster/data" -m fast -w stop >/dev/null 2>&1 || true' EXIT
echo "Local PostgreSQL workspace $cluster"
"$bin/initdb" -D "$cluster/data" -U "$admin" -A trust --no-locale -E UTF8 \
  --set shared_memory_type=mmap --set dynamic_shared_memory_type=mmap >"$cluster/init.log"
"$bin/pg_ctl" -D "$cluster/data" -l "$cluster/server.log" -o "-h '' -k $cluster -p $port" -w start >/dev/null

sql() {
  local db="$1"
  shift
  env -u PGOPTIONS -u PGSERVICE -u PGSERVICEFILE "$psql" -X -v ON_ERROR_STOP=1 \
    -h "$cluster" -p "$port" -U "$admin" -d "$db" "$@"
}
sql postgres -Atc 'SELECT version()'
sql postgres -qc 'CREATE DATABASE fintrust_lending_smoke_clean'
sql postgres -qc 'CREATE DATABASE fintrust_lending_smoke_upgrade'

apply_baseline() {
  local db="$1" migration
  sql "$db" -qf "$root/supabase/bootstrap_demo_roles.sql"
  for migration in "$root"/supabase/migrations/2026120*.sql; do
    sql "$db" -qf "$migration"
  done
}

apply_lending() {
  local db="$1" migration
  for migration in "$root"/supabase/migrations/2026121000*.sql "$root"/supabase/migrations/20261211000[1234]_lending_*.sql; do
    sql "$db" -qf "$migration"
    echo "$db applied ${migration##*/}"
  done
  for migration in "$root"/supabase/migrations/202612120001_*.sql "$root"/supabase/migrations/20261213000[12345]_*.sql "$root"/supabase/migrations/20261214000[12345]_*.sql; do
    sql "$db" -qf "$migration"
  done
}

seed() {
  sql "$1" -qf "$root/supabase/seed.sql"
  sql "$1" -qf "$root/supabase/seed_v04_financial_scenarios.sql"
}

clean=fintrust_lending_smoke_clean
upgrade=fintrust_lending_smoke_upgrade
apply_baseline "$clean"
apply_lending "$clean"
seed "$clean"

apply_baseline "$upgrade"
seed "$upgrade"
sql "$upgrade" -qf "$root/services/api/test/lending-upgrade-v04.fixture.sql"
apply_lending "$upgrade"
readback="$(sql "$upgrade" -Atc \
  "SELECT score || ':' || cash_flow_score || ':' || repayment_capacity_score FROM fintrust.fts_assessments
    WHERE id='b0000000-0000-4000-8000-0000000000a4'")"
[[ "$readback" = "84:88:73" ]]
legacy="$(sql "$upgrade" -Atc \
  "SELECT fts_floor_outcome || ':' || fts_score_at_submission FROM fintrust.applications
    WHERE id='fc37641b-9712-50e2-8f4c-e688e95a227a'")"
[[ "$legacy" = "NO_FLOOR:82" ]]
echo 'Upgrade preserved the legacy application and backfilled both components for the pre-existing v0.4 assessment.'

sql postgres -qc 'ALTER ROLE fintrust_runtime LOGIN'
if [[ "${FINTRUST_TESTNET_LENDING_SMOKE:-0}" = '1' ]]; then
  FINTRUST_LENDING_SMOKE_RUNTIME_URL="postgresql://fintrust_runtime@localhost/$clean?host=$cluster&port=$port" \
    node "$root/services/api/test/smoke-lending-testnet.mjs"
fi
for db in "$clean" "$upgrade"; do
  FINTRUST_LENDING_SMOKE_ADMIN_URL="postgresql://$admin@localhost/$db?host=$cluster&port=$port" \
  FINTRUST_LENDING_SMOKE_RUNTIME_URL="postgresql://fintrust_runtime@localhost/$db?host=$cluster&port=$port" \
    node "$root/services/api/test/smoke-lending-intake-demo.mjs"
done

if [[ "${FINTRUST_FTS_LOOKUP_SMOKE:-0}" = '1' ]]; then
  lookup_db=fintrust_lending_smoke_lookup
  sql postgres -qc "CREATE DATABASE $lookup_db"
  apply_baseline "$lookup_db"
  apply_lending "$lookup_db"
  seed "$lookup_db"
  FINTRUST_LENDING_SMOKE_ADMIN_URL="postgresql://$admin@localhost/$lookup_db?host=$cluster&port=$port" \
  FINTRUST_LENDING_SMOKE_RUNTIME_URL="postgresql://fintrust_runtime@localhost/$lookup_db?host=$cluster&port=$port" \
    node "$root/services/api/test/smoke-fts-lookup.mjs"
fi
