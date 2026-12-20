#!/usr/bin/env bash
# private-vertical deploy: git tag → rsync into release-<sha>, carry persistent state, switch app through the two-slot script (no restart of a single unit).
# No npm, no schema, no package promote. node_modules carried from the previous release when absent.

set -euo pipefail

DEPLOY_ROOT="${DEPLOY_ROOT:-/opt/private-vertical}"
PERSISTENT_WORKSPACE="${DEPLOY_ROOT}/persistent-workspace"
APP_LINK="${DEPLOY_ROOT}/app"
APP_USER="${APP_USER:-private-vertical}"
APP_GROUP="${APP_GROUP:-private-vertical}"
GIT_REMOTE="${VERTICAL_PRODUCT_DEPLOY_GIT_REMOTE:-git@github-private-vertical:mirshahreza/AppEndO-private-vertical-Built.git}"
CACHE_REPO="${DEPLOY_ROOT}/.deploy-git"
HEALTH_WAIT_SECS="${HEALTH_WAIT_SECS:-240}"

TAG="${1:?Usage: deploy-release.sh private-vertical/v0.0.39}"

log() { printf '%s %s\n' "$(date '+%F %T %Z')" "$*"; }

die() { log "ERROR: $*"; exit 1; }

need_cmd() { command -v "$1" >/dev/null 2>&1 || die "missing command: $1"; }

need_cmd git
need_cmd rsync
need_cmd systemctl
need_cmd curl

mkdir -p "${DEPLOY_ROOT}"
# Serialize concurrent deploys (two triggers at once corrupt the git cache refs).
if [[ -z "${VERTICAL_DEPLOY_LOCK_HELD:-}" ]]; then
  exec 9>"${DEPLOY_ROOT}/deploy-release.lock"
  log "waiting for deploy lock..."
  flock -w 1800 9 || die "another deploy is still running (lock timeout)"
  export VERTICAL_DEPLOY_LOCK_HELD=1
fi
PREV_RELEASE=""
if [[ -L "${APP_LINK}" ]]; then
  PREV_RELEASE="$(readlink -f "${APP_LINK}")"
fi

if [[ ! -d "${CACHE_REPO}/.git" ]]; then
  log "clone cache ${GIT_REMOTE}"
  git clone --filter=blob:none --no-checkout "${GIT_REMOTE}" "${CACHE_REPO}" \
    || die "git clone failed — check github-private-vertical SSH deploy key"
else
  current_remote="$(git -C "${CACHE_REPO}" remote get-url origin 2>/dev/null || true)"
  if [[ -n "${current_remote}" && "${current_remote}" != "${GIT_REMOTE}" ]]; then
    log "deploy cache remote differs — reclone (${current_remote} -> ${GIT_REMOTE})"
    rm -rf "${CACHE_REPO}"
    git clone --filter=blob:none --no-checkout "${GIT_REMOTE}" "${CACHE_REPO}" \
      || die "git clone failed after remote switch"
  fi
fi

cd "${CACHE_REPO}"
log "fetch ${TAG}"
git fetch origin --tags --force
git checkout -f "${TAG}"
git reset --hard "${TAG}"
if command -v git-lfs >/dev/null 2>&1; then
  git lfs pull
fi

BUNDLED_DEPLOY="${CACHE_REPO}/scripts/server-deploy/deploy-release.sh"
RUNNING_DEPLOY="${DEPLOY_ROOT}/deploy-release.sh"
if [[ -f "${BUNDLED_DEPLOY}" ]]; then
  if ! cmp -s "${BUNDLED_DEPLOY}" "${RUNNING_DEPLOY}" 2>/dev/null; then
    install -m 0755 "${BUNDLED_DEPLOY}" "${RUNNING_DEPLOY}"
    log "deploy script upgraded from release bundle — re-exec"
    exec bash "${RUNNING_DEPLOY}" "$@"
  fi
fi

COMMIT_SHA="$(git rev-parse --short HEAD)"
TARGET="${DEPLOY_ROOT}/release-${COMMIT_SHA}"

carry_from_previous() {
  local from="$1"
  local to="$2"
  local rel
  for rel in settings.json packages-storage deploy.bootstrap.local.json deploy.target.local.json; do
    if [[ ! -e "${from}/${rel}" ]]; then
      continue
    fi
    if [[ -e "${to}/${rel}" ]]; then
      continue
    fi
    log "carry ${rel} from previous release"
    cp -a "${from}/${rel}" "${to}/${rel}"
  done
  if [[ -d "${to}/source/node_modules" || -d "${to}/node_modules" ]]; then
    return
  fi
  if [[ -d "${from}/source/node_modules" ]]; then
    log "carry source/node_modules from previous release"
    mkdir -p "${to}/source"
    cp -a "${from}/source/node_modules" "${to}/source/"
  elif [[ -e "${from}/node_modules" ]]; then
    log "carry node_modules from previous release"
    cp -a "${from}/node_modules" "${to}/"
  fi
}

release_has_node_modules() {
  [[ -d "${1}/source/node_modules" || -d "${1}/node_modules" ]]
}

attach_persistent_workspace() {
  local root="$1"
  mkdir -p "${PERSISTENT_WORKSPACE}"
  if [[ -e "${root}/workspace" && ! -L "${root}/workspace" ]]; then
    if [[ ! -e "${PERSISTENT_WORKSPACE}/platform-registry" ]]; then
      log "migrate one-time inline workspace -> ${PERSISTENT_WORKSPACE}"
      rsync -a "${root}/workspace/" "${PERSISTENT_WORKSPACE}/"
    fi
    rm -rf "${root}/workspace"
  fi
  ln -sfn "${PERSISTENT_WORKSPACE}" "${root}/workspace"
}

sync_vertical_product_designer_from_release() {
  local root="$1"
  local src="${root}/source/workspace/designer"
  local live="${root}/workspace/designer"
  if [[ ! -f "${src}/publish/index.json" ]]; then
    return
  fi
  mkdir -p "${live}"
  rsync -a \
    --exclude 'audit/' \
    --exclude 'preview-logs/' \
    "${src}/" "${live}/"
  log "synced private-vertical designer layouts from release source"
}

sync_vertical_product_data_api_workspace_from_release() {
  local root="$1"
  local src="${root}/source/workspace"
  local live="${root}/workspace"
  if [[ ! -d "${src}/edge-models" ]]; then
    return
  fi
  mkdir -p "${live}/edge-models" "${live}/edge-apis" "${live}/edge-model-studio-meta" \
    "${live}/server-functions/custom"
  rsync -a "${src}/edge-models/" "${live}/edge-models/"
  if [[ -d "${src}/edge-apis" ]]; then
    rsync -a "${src}/edge-apis/" "${live}/edge-apis/"
  fi
  if [[ -d "${src}/edge-model-studio-meta" ]]; then
    rsync -a "${src}/edge-model-studio-meta/" "${live}/edge-model-studio-meta/"
  fi
  if [[ -d "${src}/server-functions/custom" ]]; then
    shopt -s nullglob
    for f in "${src}/server-functions/custom"/vertical-*; do
      cp -f "${f}" "${live}/server-functions/custom/"
    done
    shopt -u nullglob
  fi
  log "synced private-vertical edge-models / server-functions from release source"
}

sync_vertical_product_platform_registry_from_release() {
  local root="$1"
  local snap="${root}/source/scripts/private-vertical-pack/registry-snapshot"
  local live="${root}/workspace/platform-registry"
  if [[ ! -d "${snap}/page-modules" ]]; then
    return
  fi
  mkdir -p "${live}/page-modules" "${live}/route-bindings" "${live}/navigation" "${live}/shells"
  rsync -a "${snap}/page-modules/" "${live}/page-modules/"
  rsync -a "${snap}/route-bindings/" "${live}/route-bindings/"
  cp -f "${snap}/navigation/private-vertical.json" "${live}/navigation/" 2>/dev/null || true
  cp -f "${snap}/shells/private-vertical.json" "${live}/shells/" 2>/dev/null || true
  log "synced private-vertical platform-registry from release snapshot"
}

install_release_links() {
  ln -sfn dist "${TARGET}/public"
  if [[ -f "${TARGET}/source/CHANGELOG.md" ]]; then
    ln -sfn source/CHANGELOG.md "${TARGET}/CHANGELOG.md"
  fi
}

if [[ -d "${TARGET}" && -f "${TARGET}/dist/server.cjs" ]]; then
  log "release-${COMMIT_SHA} already present"
else
  log "sync release-${COMMIT_SHA}"
  rm -rf "${TARGET}"
  mkdir -p "${TARGET}"
  rsync -a \
    --exclude '.git' \
    --exclude 'deploy.target.local.json' \
    --exclude '/workspace/' \
    "${CACHE_REPO}/" "${TARGET}/"
fi

if [[ -n "${PREV_RELEASE}" && -d "${PREV_RELEASE}" ]]; then
  carry_from_previous "${PREV_RELEASE}" "${TARGET}"
fi

apply_package_runtime_overlay() {
  local root="$1"
  local overlay="${root}/packages-storage-overlay"
  local state base dest
  if [[ ! -d "${overlay}/runtimes" ]]; then
    return
  fi
  log "copy precompiled package UI into packages-storage"
  mkdir -p "${root}/packages-storage/runtimes" "${root}/packages-storage/installed"
  rsync -a "${overlay}/runtimes/" "${root}/packages-storage/runtimes/"
  for state in "${overlay}/installed/"*.install-state.json; do
    [[ -f "${state}" ]] || continue
    base="$(basename "${state}")"
    dest="${root}/packages-storage/installed/${base}"
    if [[ ! -f "${dest}" ]]; then
      cp "${state}" "${dest}"
      continue
    fi
    node -e '
      const fs = require("fs");
      const incoming = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      const current = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
      if (typeof incoming.activeVersion === "string" && incoming.activeVersion) {
        current.activeVersion = incoming.activeVersion;
      }
      current.status = "installed";
      if (current.enabled === undefined) current.enabled = true;
      current.updatedAt = incoming.updatedAt || new Date().toISOString();
      fs.writeFileSync(process.argv[2], JSON.stringify(current, null, 2) + "\n");
    ' "${state}" "${dest}"
  done
}

apply_package_runtime_overlay "${TARGET}"

attach_persistent_workspace "${TARGET}"
sync_vertical_product_platform_registry_from_release "${TARGET}"
sync_vertical_product_designer_from_release "${TARGET}"
sync_vertical_product_data_api_workspace_from_release "${TARGET}"
chown -R "${APP_USER}:${APP_GROUP}" "${PERSISTENT_WORKSPACE}" 2>/dev/null || true

if [[ -f "${TARGET}/scripts/server-deploy/deploy-release.sh" ]]; then
  install -m 0755 "${TARGET}/scripts/server-deploy/deploy-release.sh" "${DEPLOY_ROOT}/deploy-release.sh"
  log "updated ${DEPLOY_ROOT}/deploy-release.sh from release"
fi

if ! release_has_node_modules "${TARGET}"; then
  die "no node_modules in new release — copy from a healthy previous release or run one-time npm ci on the server (not part of routine deploy)."
fi

if [[ ! -e "${TARGET}/node_modules" && -d "${TARGET}/source/node_modules" ]]; then
  ln -sfn source/node_modules "${TARGET}/node_modules"
fi

install_release_links
chown -R "${APP_USER}:${APP_GROUP}" "${TARGET}"

# Optional: apply private-vertical SQL before the symlink swap so the new process starts against an up-to-date DB.
# Set APPENDO_DEPLOY_VERTICAL_DB_OBJECTS=1 on the server. --force is not passed; the installer still honors a fingerprint skip.
if [[ "${APPENDO_DEPLOY_VERTICAL_DB_OBJECTS:-0}" == "1" ]]; then
  VERTICAL_DB_SCRIPT="${TARGET}/source/scripts/vertical-phase1/install-vertical-db-objects.ts"
  VERTICAL_TSX="${TARGET}/source/node_modules/tsx/dist/cli.mjs"
  if [[ ! -f "${VERTICAL_DB_SCRIPT}" ]]; then
    VERTICAL_DB_SCRIPT="${TARGET}/scripts/vertical-phase1/install-vertical-db-objects.ts"
    VERTICAL_TSX="${TARGET}/node_modules/tsx/dist/cli.mjs"
  fi
  if [[ ! -f "${VERTICAL_DB_SCRIPT}" || ! -f "${VERTICAL_TSX}" ]]; then
    die "APPENDO_DEPLOY_VERTICAL_DB_OBJECTS=1 but vertical:db-objects or tsx is missing in the release"
  fi
  log "vertical:db-objects before symlink swap"
  (
    cd "${TARGET}"
    APPENDO_SETTINGS_PATH="${PERSISTENT_WORKSPACE}/settings.json" \
      node "${VERTICAL_TSX}" "${VERTICAL_DB_SCRIPT}"
  ) || die "vertical:db-objects failed before swap"
fi

# Two-slot zero-downtime switch. private-vertical.service is never started or restarted here.
# The slot script stages the release into the idle slot, waits for /api/ready, smoke-tests the
# page, then points nginx and the app link at it. A failed switch leaves the live slot running.
# There is no rollback; fix forward.
SWITCH_SCRIPT="${TARGET}/scripts/server-deploy/private-vertical-slot-switch.sh"
if [[ ! -f "${SWITCH_SCRIPT}" ]]; then
  SWITCH_SCRIPT="${DEPLOY_ROOT}/bin/private-vertical-slot-switch.sh"
fi
[[ -f "${SWITCH_SCRIPT}" ]] || die "no private-vertical-slot-switch.sh in the release or in ${DEPLOY_ROOT}/bin; live app was not changed"
[[ -f "${TARGET}/scripts/server-deploy/assert-ready-body.mjs" ]] || die "release has no assert-ready-body.mjs; live app was not changed"
[[ -f /etc/systemd/system/private-vertical-app-a.service && -f /etc/systemd/system/private-vertical-app-b.service ]] \
  || die "two-slot units are not installed; live app was not changed"

log "switch to ${TARGET} with ${SWITCH_SCRIPT}"
READY_WAIT_SECS="${HEALTH_WAIT_SECS}" DEPLOY_ROOT="${DEPLOY_ROOT}" bash "${SWITCH_SCRIPT}" "${TARGET}" \
  || die "slot switch failed; the previous slot keeps serving"
log "DEPLOY_DONE app=${APP_LINK} -> $(readlink -f "${APP_LINK}") release=${TARGET} tag=${TAG} sha=${COMMIT_SHA}"
