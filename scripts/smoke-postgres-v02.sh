#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
bin="${PG_BIN:?Set PG_BIN to a PostgreSQL installation containing postgres, initdb and pg_ctl}"
for command in postgres initdb pg_ctl; do
  [[ -x "$bin/$command" ]] || { echo "Missing $bin/$command" >&2; exit 1; }
done
psql="${PSQL_BIN:-$bin/psql}"
[[ -x "$psql" ]] || { echo 'Set PSQL_BIN to a compatible psql executable' >&2; exit 1; }
cluster="$(mktemp -d /tmp/fintrust-pg.XXXXXXXX)"
cleanup() {
  "$bin/pg_ctl" -D "$cluster/data" -m fast -w stop >/dev/null 2>&1 || true
  rm -rf -- "$cluster"
}
trap cleanup EXIT
"$bin/initdb" -D "$cluster/data" -U fintrust_test_admin -A trust --no-locale -E UTF8 >"$cluster/init.log"
start() {
  "$bin/pg_ctl" -D "$cluster/data" -l "$cluster/server.log" -o "-h '' -k $cluster" -w start >/dev/null
}
start
sql() {
  env -u PGOPTIONS -u PGSERVICE -u PGSERVICEFILE "$psql" -X -h "$cluster" -p 5432 -U fintrust_test_admin -d postgres -v ON_ERROR_STOP=1 "$@"
}
sql <<'SQL'
CREATE ROLE fintrust_migrator LOGIN;
CREATE ROLE fintrust_runtime NOLOGIN;
CREATE ROLE fintrust_provisioner NOLOGIN;
GRANT CREATE ON DATABASE postgres TO fintrust_migrator;
SQL
sql -Atc 'SELECT version()'
migrator() {
  env -u PGOPTIONS -u PGSERVICE -u PGSERVICEFILE "$psql" -X -h "$cluster" -p 5432 -U fintrust_migrator -d postgres -v ON_ERROR_STOP=1 "$@"
}
seed() { migrator -q -f "$root/supabase/seed.sql"; }
seeded_before_upgrade=false
for migration in "$root"/supabase/migrations/*_v02_*.sql; do
  if [[ "${SEED_BEFORE_MIGRATION_007:-}" == 1 && "$(basename "$migration")" == 202612040007_* ]] ||
     [[ "${SEED_BEFORE_MIGRATION_008:-}" == 1 && "$(basename "$migration")" == 202612040008_* ]]; then
    seed
    seeded_before_upgrade=true
  fi
  migrator -q -f "$migration"
  echo "Applied $(basename "$migration")"
done
if "$seeded_before_upgrade"; then
  [[ "$(sql -Atc "SELECT count(*) || ':' || count(bank_account_id) || ':' || count(bank_read_consent_id) FROM fintrust.financial_snapshots")" = '3:0:0' ]]
  [[ "$(sql -Atc "SELECT count(*) FROM fintrust.fhs_assessments WHERE is_fixture")" = '3' ]]
  echo 'Upgrade on seeded database preserved historical snapshots and fixture assessments'
else
  seed
fi
sql -q -f "$root/supabase/tests/v02_constraints.sql"
before="$(sql -Atc "SELECT count(*) || ':' || count(auth_subject) FROM fintrust.users")"
# Mutate a fixture as runtime to prove a repeated seed does not overwrite it.
sql -q -c "SET ROLE fintrust_runtime; UPDATE fintrust.members SET status='REVOKED' WHERE role='LENDER_STAFF'"
seed
after="$(sql -Atc "SELECT count(*) || ':' || count(auth_subject) FROM fintrust.users")"
[[ "$before" = '10:0' && "$after" = "$before" ]]
fingerprint() {
  sql -Atc "SELECT (SELECT count(*) FROM fintrust.seed_history) || ':' ||
    (SELECT count(*) FROM fintrust.members WHERE status='REVOKED') || ':' ||
    (SELECT count(*) FROM fintrust.assessment_reports) || ':' ||
    (SELECT count(*) FROM fintrust.applications) || ':' ||
    (SELECT count(*) FROM fintrust.users) || ':' ||
    (SELECT coalesce(sum(total_disbursed_vnd),0) FROM fintrust.successful_payout_totals)"
}
state="$(fingerprint)"
[[ "$state" = '1:1:1:2:10:30000000' ]]
echo "Seed twice: $after users:auth bindings; revoked membership and payout preserved"
"$bin/pg_ctl" -D "$cluster/data" -m fast -w stop >/dev/null
start
[[ "$(fingerprint)" = "$state" ]]
echo "Restart preserved seed:revoked members:reports:applications:users:credited VND = $state"
