#!/usr/bin/env bash
# Run the AppEndO CI checks locally. Do not run them on GitHub Actions.
#
# Two tiers (docs/developer/testing.md):
#   PR tier (default, npm run ci:local): Typecheck and Unit tests for the diff vs CI_LOCAL_BASE_REF
#     (origin/main), in parallel. No SQL Server, no lock, so several worktrees can run it at once.
#   Batch tier (npm run ci:local:batch, on a clean checkout of origin/main): every check the commits
#     since the last green batch need (all six when there is no green batch yet). On success the
#     commit is recorded (scripts/ci/ci-batch-state.mjs); on failure the merged commits are listed.
# Pass --full or set CI_LOCAL_FULL=1 to run all six. Preview: npm run ci:local:plan [-- --batch]
set -euo pipefail

for arg in "$@"; do
  if [ "$arg" = "--full" ]; then
    export CI_LOCAL_FULL=1
  fi
  if [ "$arg" = "--batch" ]; then
    export CI_LOCAL_TIER=batch
  fi
done

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

batch_head=""
batch_last_green=""
if [ "${CI_LOCAL_TIER:-pr}" = "batch" ]; then
  echo "==> Batch run: checking that this checkout is origin/main"
  git fetch --quiet origin main
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "FAIL: the batch run needs a clean checkout (uncommitted changes found)."
    exit 1
  fi
  batch_head="$(git rev-parse HEAD)"
  origin_main="$(git rev-parse origin/main)"
  if [ "${batch_head}" != "${origin_main}" ]; then
    echo "FAIL: HEAD ${batch_head} is not origin/main ${origin_main}."
    echo "Run the batch from a checkout of main:  git switch --detach origin/main  (then npm ci if package-lock.json changed)"
    exit 1
  fi
  batch_last_green="$(node scripts/ci/ci-batch-state.mjs get)"
  if [ "${batch_last_green}" = "${batch_head}" ] && [ "${CI_LOCAL_FULL:-}" != "1" ]; then
    echo "origin/main ${batch_head} already passed a batch run — nothing to do."
    exit 0
  fi
  if [ -n "${batch_last_green}" ] && git merge-base --is-ancestor "${batch_last_green}" "${batch_head}" 2>/dev/null; then
    export CI_LOCAL_BASE_REF="${batch_last_green}"
    echo "Last green batch: ${batch_last_green}. Commits to verify:"
    git log --oneline "${batch_last_green}..${batch_head}" | head -n 60
  else
    echo "No usable green batch recorded on this machine — running all six checks."
    batch_last_green=""
    export CI_LOCAL_FULL=1
  fi
fi

# Isolate from deploy settings and the legacy / private-vertical servers.
unset APPENDO_DEPLOY_COPY_ONLY APPENDO_SETTINGS_PATH || true
unset LEGACY_SQL_SA_PASSWORD LEGACY_SQL_HOST LEGACY_SQL_SERVER LEGACY_SQL_USER || true
unset APPEND_SQL_PASSWORD || true

export MSSQL_HOST="${MSSQL_HOST:-127.0.0.1}"
# Always use a unique throwaway name. Do not inherit MSSQL_DATABASE from the
# caller — that can point at a leftover or shared database.
stamp="$(date +%Y%m%d%H%M%S)"
base_db="AppEndOCiLocal${stamp}"
e2e_port="${CI_LOCAL_E2E_PORT:-3017}"
ready_port="${CI_LOCAL_READY_PORT:-3018}"

plan_file="$(mktemp "${TMPDIR:-/tmp}/appendo-ci-plan.XXXXXX")"
npx tsx scripts/ci/ciLocalPlan.ts --shell > "${plan_file}"
# shellcheck disable=SC1090
source "${plan_file}"
rm -f "${plan_file}"
echo "==> Local CI plan (${CI_LOCAL_PLAN_TIER} tier, ${CI_LOCAL_PLAN_MODE})"
echo "${CI_LOCAL_PLAN_SUMMARY}"

record_green_batch() {
  if [ -n "${batch_head}" ]; then
    node scripts/ci/ci-batch-state.mjs record --sha "${batch_head}"
  fi
}

if [ "${CI_LOCAL_RUN_TYPECHECK:-0}" != "1" ] \
  && [ "${CI_LOCAL_RUN_UNIT:-0}" != "1" ] \
  && [ "${CI_LOCAL_RUN_BUILD:-0}" != "1" ] \
  && [ "${CI_LOCAL_RUN_MODELCOLUMNSDB:-0}" != "1" ] \
  && [ "${CI_LOCAL_RUN_MSSQLE2E:-0}" != "1" ] \
  && [ "${CI_LOCAL_RUN_PRODREADY:-0}" != "1" ]; then
  echo "Nothing required for this diff — done."
  record_green_batch
  exit 0
fi

if [ "${CI_LOCAL_NEEDS_SQL:-0}" = "1" ] && [ -z "${MSSQL_SA_PASSWORD:-}" ]; then
  echo "MSSQL_SA_PASSWORD is required for the database checks (local SQL Server at MSSQL_HOST=${MSSQL_HOST})."
  echo "MSSQL_HOST is a host (port MSSQL_PORT, default 1433) or a named instance such as 'localhost\\SQL2025' (no port)."
  echo "Use a throwaway local instance only — never the legacy or private-vertical servers."
  exit 1
fi

# Checks 5 and 6 write settings.json in this folder. Keep the developer's copy
# and put it back when the script ends, whether it passes or fails.
settings_backup=""
if [ -f settings.json ]; then
  settings_backup="$(mktemp "${TMPDIR:-/tmp}/appendo-settings.XXXXXX")"
  cp settings.json "${settings_backup}"
fi
restore_settings() {
  if [ -n "${settings_backup}" ]; then
    cp "${settings_backup}" settings.json && rm -f "${settings_backup}"
  else
    rm -f settings.json
  fi
}
# Check 5 enables private-vertical at the fake version "ci" in packages-storage/installed. Left in place,
# that breaks the developer's local packages (package UI modules return 404, issue #479). Keep the
# developer's install states and put them back exactly (files the run added are removed).
install_states_dir="packages-storage/installed"
install_states_backup="$(mktemp -d "${TMPDIR:-/tmp}/appendo-install-states.XXXXXX")"
install_states_existed=0
if [ -d "${install_states_dir}" ]; then
  install_states_existed=1
  cp -R "${install_states_dir}/." "${install_states_backup}/"
fi
restore_install_states() {
  [ -n "${install_states_backup}" ] || return 0
  rm -rf "${install_states_dir}"
  if [ "${install_states_existed}" = "1" ]; then
    mkdir -p "${install_states_dir}"
    cp -R "${install_states_backup}/." "${install_states_dir}/"
  fi
  rm -rf "${install_states_backup}"
  install_states_backup=""
}
# Each run makes throwaway databases (${base_db}Cols, …E2e, …Rel, …Etl*, …Ready). Drop them when the run
# ends unless CI_LOCAL_KEEP_DATABASES=1 (to inspect one after a failure). A failed drop is shown loudly.
drop_ci_databases() {
  if [ "${CI_LOCAL_KEEP_DATABASES:-}" = "1" ]; then
    echo "Keeping databases ${base_db}* (CI_LOCAL_KEEP_DATABASES=1)."
    return
  fi
  if ! node scripts/ci/drop-ci-databases.mjs "${base_db}"; then
    {
      echo "=================================================================="
      echo "WARNING: ci:local could not drop all of its databases ${base_db}*."
      echo "They stay on ${MSSQL_HOST} until the next ci:local sweep (older than 3 hours, no sessions) or:"
      echo "  node scripts/ci/drop-ci-databases.mjs ${base_db}"
      echo "=================================================================="
    } >&2
  fi
}

# Only one ci:local at a time on this machine (shared ports 3017/3018, shared SQL Server).
# The lock is a PID + stamp file next to the worktrees (scripts/ci/ci-local-lock.mjs). A dead PID is stale.
# CI_LOCAL_SKIP_LOCK=1 runs without it. A run that started before this lock existed does not hold it and
# is never stopped by it.
owner_pid="$$"
if [ -r "/proc/$$/winpid" ]; then owner_pid="$(cat "/proc/$$/winpid")"; fi # Git Bash: the Windows PID
lock_held=0
run_started=0 # set once the lock is held (or skipped): only then are there databases of this run to drop
release_lock() {
  if [ "${lock_held}" = "1" ]; then
    node scripts/ci/ci-local-lock.mjs release --stamp "${stamp}" --pid "${owner_pid}" || true
    lock_held=0
  fi
}
on_exit() {
  local exit_code=$?
  if [ "${exit_code}" != "0" ] && [ -n "${batch_head}" ]; then
    {
      echo "=================================================================="
      echo "Batch run FAILED on origin/main ${batch_head}."
      if [ -n "${batch_last_green}" ]; then
        echo "The culprit is one of the commits merged since the last green batch ${batch_last_green}:"
        git log --oneline "${batch_last_green}..${batch_head}" | head -n 60
      else
        echo "There was no green batch to compare with; check the failing step above."
      fi
      echo "Open an issue (or a fix PR) for the failing commit; the next batch re-checks the same range."
      echo "=================================================================="
    } >&2
  fi
  rm -f "${tsc_log:-}" "${unit_log:-}"
  if [ "${run_started}" = "1" ] && [ "${CI_LOCAL_NEEDS_SQL:-0}" = "1" ]; then drop_ci_databases; fi
  restore_settings
  restore_install_states
  # E2e uses fake version "ci"; if install-state restore failed or the backup was already broken (#479),
  # point activeVersion back at a real artifact when UI runtimes exist there.
  npx tsx scripts/dev/repair-package-versions-after-ci.ts || true
  release_lock
}
trap on_exit EXIT

if [ "${CI_LOCAL_NEEDS_SQL:-0}" != "1" ]; then
  # Typecheck, unit tests and build use only this worktree: no shared ports, settings.json or databases.
  echo "No SQL Server checks in this plan — running without the ci:local lock."
  run_started=1
elif [ "${CI_LOCAL_SKIP_LOCK:-}" = "1" ]; then
  echo "Running without the ci:local lock (CI_LOCAL_SKIP_LOCK=1)."
  run_started=1
else
  echo "==> Waiting for the ci:local lock (stamp ${stamp})"
  if ! node scripts/ci/ci-local-lock.mjs acquire --stamp "${stamp}" --pid "${owner_pid}"; then
    fail_msg="FAIL: could not get the ci:local lock"
    echo "${fail_msg}"
    exit 1
  fi
  lock_held=1
  run_started=1
fi

# Leftovers from runs that were killed: drop the AppEndOCiLocal* databases that have no session and are older
# than 3 hours (CI_LOCAL_SWEEP_MIN_AGE_MINUTES). Never this run's databases, never a live lock holder's, never
# a database in use. CI_LOCAL_SWEEP=0 turns it off. Databases kept with CI_LOCAL_KEEP_DATABASES=1 are swept too
# once they are older than that.
if [ "${CI_LOCAL_NEEDS_SQL:-0}" = "1" ] && [ "${CI_LOCAL_SWEEP:-1}" != "0" ]; then
  node scripts/ci/drop-ci-databases.mjs --sweep --keep-stamp "${stamp}" \
    || echo "WARNING: the sweep of old ci:local databases failed (see above)." >&2
fi

tsc_log="$(mktemp "${TMPDIR:-/tmp}/appendo-ci-local-tsc.XXXXXX")"
unit_log="$(mktemp "${TMPDIR:-/tmp}/appendo-ci-local-unit.XXXXXX")"
pass() { echo "PASS: $1"; }
fail() { echo "FAIL: $1"; exit 1; }

# Incremental tsc: the per-worktree cache .cache/tsc-ci.tsbuildinfo (gitignored) is seeded from a cache shared
# by every worktree (<parent of the repo>/.appendo-tsc-cache/ci.tsbuildinfo, APPENDO_TSC_CACHE overrides) and
# written back after each run. tsc re-checks every file whose content hash changed, so the result is the same as a
# full run (same "error TS" lines); a warm run takes ~30 s instead of ~100 s. CI_LOCAL_TSC_INCREMENTAL=0 turns it off.
tsc_local_cache="${root}/.cache/tsc-ci.tsbuildinfo"
tsc_shared_cache="${APPENDO_TSC_CACHE:-$(dirname "${root}")/.appendo-tsc-cache/ci.tsbuildinfo}"

# Runs tsc into ${tsc_log}; judges it later (judge_typecheck) so it can run beside the unit tests.
run_typecheck() {
  if [ "${CI_LOCAL_TSC_INCREMENTAL:-1}" = "0" ]; then
    NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=6144}" npm run lint > "${tsc_log}" 2>&1
    return
  fi
  mkdir -p "$(dirname "${tsc_local_cache}")"
  if [ ! -f "${tsc_local_cache}" ] && [ -f "${tsc_shared_cache}" ]; then
    cp "${tsc_shared_cache}" "${tsc_local_cache}" 2>/dev/null || true
  fi
  local code=0
  NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=6144}" npx tsc --noEmit --incremental \
    --tsBuildInfoFile "${tsc_local_cache}" > "${tsc_log}" 2>&1 || code=$?
  # Share the cache only when tsc really ran (exit 0-2); copy then rename so a reader never sees half a file.
  if [ "${code}" -le 2 ] && [ -f "${tsc_local_cache}" ]; then
    mkdir -p "$(dirname "${tsc_shared_cache}")" \
      && cp "${tsc_local_cache}" "${tsc_shared_cache}.$$.tmp" \
      && mv -f "${tsc_shared_cache}.$$.tmp" "${tsc_shared_cache}" \
      || rm -f "${tsc_shared_cache}.$$.tmp"
  fi
  return "${code}"
}

judge_typecheck() {
  local code="$1"
  if grep -q 'FATAL ERROR' "${tsc_log}"; then
    tail -n 40 "${tsc_log}"
    fail "Typecheck (fatal)"
  fi
  node scripts/ci/check-tsc-ran.mjs "${code}" "${tsc_log}" || fail "Typecheck (tsc did not run)"
  local count baseline
  count="$(grep -c 'error TS' "${tsc_log}" || true)"
  baseline="$(tr -d '[:space:]' < scripts/ci/tsc-error-baseline.txt)"
  echo "tsc exit ${code}, errors ${count}, baseline ${baseline}"
  if [ "${count}" -gt "${baseline}" ]; then
    echo "Typecheck added errors above the baseline."
    grep 'error TS' "${tsc_log}" | head -n 40
    fail "Typecheck"
  fi
  node scripts/ci/check-undefined-names.mjs "${tsc_log}" || fail "Typecheck (undefined names)"
  pass "Typecheck (${count} <= ${baseline})"
}

# Chained with && because errexit is off inside `... || fail` and background jobs.
# test:ci:release holds a few slow tests (release tooling, package export, boot idempotency, two AI e2e smokes).
# They run only with every check (ci:local:full, which `appendo check` runs before a release) and in the batch tier.
release_tests_on=0
if [ "${CI_LOCAL_PLAN_TIER:-pr}" = "batch" ]; then release_tests_on=1; fi

# Workers for test:ci / test:ci:release: 75% of the logical cores, leaving room for the parallel tsc
# (vitest.config.ts keeps 50% for everyday runs).
# CI_LOCAL_VITEST_WORKERS overrides it: a count (12) or a share of the logical cores (60%).
vitest_workers="${CI_LOCAL_VITEST_WORKERS:-75%}"

run_unit() {
  if [ "${release_tests_on}" != "1" ]; then
    echo "test:ci:release skipped (runs at release: ci:local:full / appendo check)"
  fi
  npm run test:ci:guards \
    && npm run test:ci -- --maxWorkers="${vitest_workers}" \
    && npm run test:ci:security -- --maxWorkers="${vitest_workers}" \
    && { [ "${release_tests_on}" != "1" ] || npm run test:ci:release -- --maxWorkers="${vitest_workers}"; } \
    && env -u MSSQL_SA_PASSWORD npx tsx scripts/ci/control-plane-model-columns.ts \
    && node scripts/ci/check-operator-scripts.mjs
  # control-plane-model-columns: the unit-tests job has no SQL password, so it compares the snapshot.
  # If MSSQL_SA_PASSWORD were set, the script would compare with a database instead.
}

run_typecheck_on="${CI_LOCAL_RUN_TYPECHECK:-0}"
run_unit_on="${CI_LOCAL_RUN_UNIT:-0}"
if [ "${run_typecheck_on}" = "1" ] && [ "${run_unit_on}" = "1" ] && [ "${CI_LOCAL_SERIAL:-}" != "1" ]; then
  # Both light checks at once (CI_LOCAL_SERIAL=1 runs them one after the other).
  echo "==> 1/6 Typecheck and 2/6 Unit tests and guards (in parallel)"
  set +e
  run_typecheck &
  tsc_pid=$!
  ( run_unit ) > "${unit_log}" 2>&1 &
  unit_pid=$!
  wait "${tsc_pid}"; tsc_code=$?
  wait "${unit_pid}"; unit_code=$?
  set -e
  echo "---- Unit tests and guards output ----"
  cat "${unit_log}"
  echo "---- end ----"
  judge_typecheck "${tsc_code}"
  if [ "${unit_code}" != "0" ]; then fail "Unit tests and guards"; fi
  pass "Unit tests and guards"
else
  if [ "${run_typecheck_on}" = "1" ]; then
    echo "==> 1/6 Typecheck"
    set +e
    run_typecheck
    tsc_code=$?
    set -e
    judge_typecheck "${tsc_code}"
  else
    echo "==> 1/6 Typecheck — SKIP"
  fi
  if [ "${run_unit_on}" = "1" ]; then
    echo "==> 2/6 Unit tests and guards"
    ( run_unit ) || fail "Unit tests and guards"
    pass "Unit tests and guards"
  else
    echo "==> 2/6 Unit tests and guards — SKIP"
  fi
fi

if [ "${CI_LOCAL_RUN_BUILD:-0}" = "1" ]; then
echo "==> 3/6 Build (alone)"
NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=6144}" APPENDO_PRECOMPRESS_FAST=1 npm run build:app
pass "Build"
else
  echo "==> 3/6 Build — SKIP"
fi

if [ "${CI_LOCAL_RUN_MODELCOLUMNSDB:-0}" = "1" ]; then
echo "==> 4/6 Model columns vs database"
MSSQL_DATABASE="${base_db}Cols" npx tsx scripts/ci/model-columns-on-db.ts
pass "Model columns vs database"
else
  echo "==> 4/6 Model columns vs database — SKIP"
fi

if [ "${CI_LOCAL_RUN_MSSQLE2E:-0}" = "1" ]; then
echo "==> 5/6 SQL Server e2e"
MSSQL_DATABASE="${base_db}E2e" E2E_PORT="${e2e_port}" npx tsx scripts/ci/mssql-product-e2e.ts
# The e2e built the full control-plane schema the way install + boot + requests do; it must
# match the committed baseline (changes/baseline/README.md).
MSSQL_DATABASE="${base_db}E2e" npx tsx scripts/schema/sqlserver-baseline.ts check
# appendo release end to end against a local target: bare Built repo, local "server" (same
# appendo-server.sh), throwaway database ${base_db}Rel (issue #200). Never a real server.
MSSQL_DATABASE="${base_db}Rel" APPENDO_RELEASE_E2E=1 npx vitest run tools/appendo-cli/__tests__/release.e2e.test.ts
pass "SQL Server e2e"
else
  echo "==> 5/6 SQL Server e2e — SKIP"
fi

if [ "${CI_LOCAL_RUN_PRODREADY:-0}" = "1" ]; then
echo "==> 6/6 Prod startup to ready"
MSSQL_DATABASE="${base_db}Ready" E2E_PORT="${ready_port}" npx tsx scripts/ci/measure-prod-ready.ts
pass "Prod startup to ready"
else
  echo "==> 6/6 Prod startup to ready — SKIP"
fi

record_green_batch
echo "Local CI finished: ${CI_LOCAL_PLAN_SUMMARY}"
