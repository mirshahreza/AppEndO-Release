#!/usr/bin/env bash
# appendo-server.sh — the one server-side script for every product (issue #200).
# Both deploy paths run it: the Built-repo workflows (git-push, default) and `appendo release --via ssh`.
# Same archive, same steps, same lock, same ledger. No product-specific code: everything comes from
# ${DEPLOY_ROOT}/appendo-server.env, written by `appendo server setup`.
#
#   appendo-server.sh ping | setup-check | setup [--apply] | lock-status | print-unit <a|b>
#   appendo-server.sh unpack <archive.tar.gz> [sha256]   -> prints the release dir; refuses a file with another sha256
#   appendo-server.sh fetch-git <tag>                    -> prints the release dir (Built repo checkout)
#   appendo-server.sh db  <release-dir> [--contract] [--by <who>] [--via git|ssh]
#   appendo-server.sh app <release-dir> [--maintenance] [--by <who>] [--via git|ssh]
#   appendo-server.sh sync-workspace <release-dir> <slot>  -> release workspace files into the slot's live workspace
#   appendo-server.sh slot-extras <slot-dir> [live-slot-dir] -> slot copies, package overlay + links (also part of app)
#   appendo-server.sh db-tasks <release-dir>            -> opt-in db tasks (also part of db)
#   appendo-server.sh reset-second-factor <username>    -> remove two-step sign-in from an account (lost phone and codes)
#   appendo-server.sh status | logs [lines] | ledger [lines]
#
# Rules: no rollback (fix forward); the old slot keeps serving when the new one fails its checks;
# database changes are additive unless --contract; never touches SQL Server settings; no backups.
set -euo pipefail

DEPLOY_ROOT="${APPENDO_DEPLOY_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
CONF="${DEPLOY_ROOT}/appendo-server.env"
[[ -f "${CONF}" ]] && source "${CONF}"
PRODUCT="${PRODUCT:?PRODUCT missing in appendo-server.env}"
SLOT_A_PORT="${SLOT_A_PORT:-3000}"
SLOT_B_PORT="${SLOT_B_PORT:-3001}"
APP_USER="${APP_USER:-${PRODUCT}}"
SERVICE_MANAGER="${SERVICE_MANAGER:-systemd}"   # systemd | process
PROXY="${PROXY:-nginx}"                         # nginx | file
SYSTEMD_DIR="${SYSTEMD_DIR:-/etc/systemd/system}"
NODE_BIN="${NODE_BIN:-$(command -v node || echo /usr/bin/node)}"
HEALTH_WAIT_SECS="${HEALTH_WAIT_SECS:-240}"
PERSISTENT="${PERSISTENT:-settings.json}"
GIT_REMOTE="${GIT_REMOTE:-}"
STATE="${DEPLOY_ROOT}/.appendo"
LEDGER="${STATE}/ledger.jsonl"
NGINX_UPSTREAM="${NGINX_UPSTREAM:-/etc/nginx/conf.d/${PRODUCT}-upstream.conf}"
NGINX_UPSTREAM_FORMAT="${NGINX_UPSTREAM_FORMAT:-upstream}" # upstream: a whole block | server: one line an existing block includes
LIVE_LINK="${LIVE_LINK:-}"         # symlink to the live slot: adopted at setup, moved on every switch
SLOT_COPY="${SLOT_COPY:-}"         # folders each slot keeps its own copy of (copied from the live slot, without tmp/ and locks/)
LINKS="${LINKS:-}"                 # slot links: path=target, trailing ? = only when the target exists
OVERLAY_DIR="${OVERLAY_DIR:-}"     # precompiled package UI in the release (merged into OVERLAY_INTO of the slot)
OVERLAY_INTO="${OVERLAY_INTO:-packages-storage}"
RELEASE_PUBLIC_KEYS="${RELEASE_PUBLIC_KEYS:-}" # keys a release must be signed with; empty: not checked
LEGACY_UNITS="${LEGACY_UNITS:-}"   # older single-app units: disabled at setup (never started next to the slots)

log() { printf '%s [appendo-server %s] %s\n' "$(date -u '+%FT%TZ')" "${PRODUCT}" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }
json_get() { "${NODE_BIN}" -e 'const f=require(process.argv[1]);const v=process.argv[2].split(".").reduce((o,k)=>o==null?o:o[k],f);process.stdout.write(v==null?"":typeof v==="object"?JSON.stringify(v):String(v))' "$1" "$2"; }
port_of() { [[ "$1" == "a" ]] && echo "${SLOT_A_PORT}" || echo "${SLOT_B_PORT}"; }
other() { [[ "$1" == "a" ]] && echo b || echo a; }
active_slot() {
  if [[ -f "${STATE}/active-slot" ]]; then cat "${STATE}/active-slot"; return; fi
  # A server set up before #200 has no state yet: its live link tells which slot serves.
  if [[ -n "${LIVE_LINK}" && -L "${LIVE_LINK}" ]]; then
    case "$(readlink -f "${LIVE_LINK}")" in
      "${DEPLOY_ROOT}/slots/a") echo a; return;;
      "${DEPLOY_ROOT}/slots/b") echo b; return;;
    esac
  fi
  echo ""
}
upstream_text() { # port
  if [[ "${NGINX_UPSTREAM_FORMAT}" == "server" ]]; then printf 'server 127.0.0.1:%s;\n' "$1"
  else printf 'upstream %s_app { server 127.0.0.1:%s; }\n' "${PRODUCT//-/_}" "$1"; fi
}
unit_of() { echo "${PRODUCT}-app-$1.service"; }

ledger() { # part result via by archive slot detail
  mkdir -p "${STATE}"
  "${NODE_BIN}" -e 'const [part,result,via,by,hash,slot,detail]=process.argv.slice(1);process.stdout.write(JSON.stringify({at:new Date().toISOString(),product:process.env.P,part,result,via,by,archive:hash,slot,detail})+"\n")' \
    "$1" "$2" "$3" "$4" "$5" "$6" "$7" | P="${PRODUCT}" tee -a "${LEDGER}" >/dev/null
}

with_lock() { # name, then command — one db run and one app run at a time per product, shared by git and ssh
  local name="$1"; shift
  mkdir -p "${STATE}"
  exec {LOCK_FD}>"${STATE}/${name}.lock"
  if ! flock -w "${LOCK_WAIT_SECS:-1800}" "${LOCK_FD}"; then die "another ${name} run is still going (lock ${STATE}/${name}.lock)"; fi
  "$@"
}

copy_tree() { # src dst — mirror, keeping persistent links and slot-copied dirs
  if command -v rsync >/dev/null 2>&1; then
    local ex=(); for p in ${PERSISTENT} ${SLOT_COPY} node_modules .lock-hash .appendo-workers-disabled logs; do ex+=(--exclude "/${p}"); done
    rsync -a --delete "${ex[@]}" "$1/" "$2/"
  else
    mkdir -p "$2"
    find "$2" -mindepth 1 -maxdepth 1 $(for p in ${PERSISTENT} ${SLOT_COPY} node_modules .lock-hash .appendo-workers-disabled logs; do printf -- "! -name %s " "${p}"; done) -exec rm -rf {} +
    cp -a "$1/." "$2/"
  fi
}

# ---------- setup ----------
setup_missing() {
  local missing=()
  for d in slots/a slots/b releases artifacts persistent .appendo; do [[ -d "${DEPLOY_ROOT}/${d}" ]] || missing+=("dir ${d}"); done
  [[ -f "${DEPLOY_ROOT}/maintenance/index.html" ]] || missing+=("maintenance page")
  if [[ "${SERVICE_MANAGER}" == "systemd" ]]; then
    for s in a b; do [[ -f "${SYSTEMD_DIR}/$(unit_of "${s}")" ]] || missing+=("unit $(unit_of "${s}")"); done
    [[ -f "${SYSTEMD_DIR}/${PRODUCT}-health.timer" ]] || missing+=("health timer")
  fi
  if [[ "${PROXY}" == "nginx" ]]; then [[ -f "${NGINX_UPSTREAM}" ]] || missing+=("nginx switch ${NGINX_UPSTREAM}"); fi
  local live; live="$(active_slot)"
  [[ -f "${STATE}/active-slot" || -z "${live}" ]] || missing+=("record live slot ${live} (from ${LIVE_LINK}) in .appendo/active-slot")
  if [[ "${SERVICE_MANAGER}" == "systemd" ]]; then
    for u in ${LEGACY_UNITS}; do
      if [[ "$(systemctl is-enabled "${u}" 2>/dev/null || true)" == "enabled" ]]; then missing+=("disable older unit ${u} at boot"); fi
    done
    if [[ -n "${live}" && "$(systemctl is-enabled "$(unit_of "${live}")" 2>/dev/null || true)" != "enabled" ]]; then missing+=("enable $(unit_of "${live}") at boot"); fi
  fi
  printf '%s\n' "${missing[@]+"${missing[@]}"}"
}

# Units written before #327 listen on every network card and have no sandbox. They still work, so this is a
# warning and never stops a release; `setup --apply` adds the missing lines as a drop-in.
HARDENING_DROPIN="50-appendo-hardening.conf"
unit_outdated() {
  [[ "${SERVICE_MANAGER}" == "systemd" ]] || return 0
  local s unit
  for s in a b; do
    unit="${SYSTEMD_DIR}/$(unit_of "${s}")"
    [[ -f "${unit}" ]] || continue
    if ! grep -qs '^Environment=APPENDO_LISTEN_HOST=' "${unit}" "${unit}.d/"*.conf || ! grep -qs '^NoNewPrivileges=' "${unit}" "${unit}.d/"*.conf; then
      printf '%s\n' "unit $(unit_of "${s}") listens on every network card or has no sandbox"
    fi
  done
}

# Folders the app writes that a symlink puts outside the deploy root.
external_write_paths() {
  local entry target root; root="$(readlink -f "${DEPLOY_ROOT}")"
  for entry in "${DEPLOY_ROOT}"/persistent/* "${DEPLOY_ROOT}"/slots/?/*; do
    [[ -L "${entry}" ]] || continue
    target="$(readlink -f "${entry}" 2>/dev/null || true)"
    if [[ -n "${target}" && "${target}" != "${DEPLOY_ROOT}"/* && "${target}" != "${root}"/* ]]; then echo "${target}"; fi
  done | sort -u
}

hardening_lines() { # [Service] lines: nginx is the only way in, and the app writes only below the deploy root
  local home="true" app_home p
  app_home="$(getent passwd "${APP_USER}" 2>/dev/null | cut -d: -f6 || true)"
  for p in "${DEPLOY_ROOT}" "$(readlink -f "${NODE_BIN}" 2>/dev/null || echo "${NODE_BIN}")" "${app_home}" $(external_write_paths); do
    case "${p}/" in /home/*|/root/*) home="read-only";; esac
  done
  cat <<LINES
Environment=APPENDO_LISTEN_HOST=127.0.0.1
Environment=npm_config_cache=${DEPLOY_ROOT}/persistent/npm-cache
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=${DEPLOY_ROOT}
LINES
  for p in $(external_write_paths); do echo "ReadWritePaths=-${p}"; done
  cat <<LINES
ProtectHome=${home}
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
UMask=0027
LINES
}

# systemd reads this file as root before it starts the app; the app user never needs to open it.
protect_secrets_env() {
  local f="${DEPLOY_ROOT}/persistent/secrets.env"
  if [[ "${SERVICE_MANAGER}" == "systemd" && -f "${f}" ]]; then
    { chown root:root "${f}" && chmod 0600 "${f}"; } || log "WARNING: could not make ${f} readable by root only"
  fi
}

unit_text() { # slot
  local s="$1" port; port="$(port_of "$1")"
  cat <<UNIT
[Unit]
Description=${PRODUCT} app slot ${s}
After=network.target

[Service]
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${DEPLOY_ROOT}/slots/${s}
Environment=APPENDO_DEPLOY_COPY_ONLY=1
Environment=NODE_ENV=production
Environment=PORT=${port}
Environment=APPENDO_SLOT=${s}
Environment=APPENDO_PRODUCT=${PRODUCT}
Environment=APPENDO_INSTANCE=${PRODUCT}-prod
$(hardening_lines)
EnvironmentFile=-${DEPLOY_ROOT}/persistent/secrets.env
ExecStart=${NODE_BIN} dist/server.cjs
Restart=on-failure
RestartSec=2

[Install]
WantedBy=multi-user.target
UNIT
}

write_unit() { unit_text "$1" > "${SYSTEMD_DIR}/$(unit_of "$1")"; }

cmd_setup() {
  local apply="${1:-}"
  local missing; missing="$(setup_missing)"
  local outdated; outdated="$(unit_outdated)"
  if [[ -z "${missing}" && -z "${outdated}" ]]; then echo "ready: both slots, switch and maintenance page exist"; return 0; fi
  if [[ -n "${missing}" ]]; then echo "missing:"; while IFS= read -r line; do echo "  - ${line}"; done <<< "${missing}"; fi
  if [[ -n "${outdated}" ]]; then echo "to harden (a release still works):"; while IFS= read -r line; do echo "  - ${line}"; done <<< "${outdated}"; fi
  if [[ "${apply}" != "--apply" ]]; then echo "plan only; re-run with --apply (owner approval needed on a real server)"; return 0; fi
  mkdir -p "${DEPLOY_ROOT}"/{slots/a,slots/b,releases,artifacts,persistent/npm-cache,.appendo,maintenance}
  refresh_maintenance_page "$(dirname "${BASH_SOURCE[0]}")"
  local live; live="$(active_slot)"
  if [[ ! -f "${STATE}/active-slot" && -n "${live}" ]]; then echo "${live}" > "${STATE}/active-slot"; echo "adopted: slot ${live} is live (from ${LIVE_LINK})"; fi
  if [[ "${SERVICE_MANAGER}" == "systemd" ]]; then
    if [[ -n "${outdated}" ]]; then
      for s in a b; do
        [[ -f "${SYSTEMD_DIR}/$(unit_of "${s}")" ]] || continue
        mkdir -p "${SYSTEMD_DIR}/$(unit_of "${s}").d"
        { echo "[Service]"; hardening_lines; } > "${SYSTEMD_DIR}/$(unit_of "${s}").d/${HARDENING_DROPIN}"
        echo "hardened $(unit_of "${s}") with ${HARDENING_DROPIN}; it applies at the next start of the slot (the next release)"
      done
    fi
    for s in a b; do [[ -f "${SYSTEMD_DIR}/$(unit_of "${s}")" ]] || write_unit "${s}"; done
    if [[ ! -f "${SYSTEMD_DIR}/${PRODUCT}-health.timer" ]]; then
      cat > "${SYSTEMD_DIR}/${PRODUCT}-health.service" <<UNIT
[Unit]
Description=${PRODUCT} ready check
[Service]
Type=oneshot
ExecStart=/bin/sh -c 'curl -fsS --max-time 10 http://127.0.0.1/api/ready >/dev/null || logger -t ${PRODUCT}-health "api/ready did not answer ready"'
UNIT
      cat > "${SYSTEMD_DIR}/${PRODUCT}-health.timer" <<UNIT
[Unit]
Description=${PRODUCT} ready check every 5 minutes
[Timer]
OnBootSec=5min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
UNIT
      systemctl daemon-reload && systemctl enable --now "${PRODUCT}-health.timer"
    fi
    systemctl daemon-reload
    for u in ${LEGACY_UNITS}; do
      if [[ "$(systemctl is-enabled "${u}" 2>/dev/null || true)" == "enabled" ]]; then
        if [[ "$(systemctl is-active "${u}" 2>/dev/null || true)" == "active" ]]; then die "${u} is running; hand it over to a slot first"; fi
        systemctl disable "${u}" >/dev/null 2>&1; echo "disabled older unit ${u} at boot (it was not running)"
      fi
    done
    if [[ -n "${live}" && "$(systemctl is-enabled "$(unit_of "${live}")" 2>/dev/null || true)" != "enabled" ]]; then
      systemctl enable "$(unit_of "${live}")" >/dev/null 2>&1; echo "enabled $(unit_of "${live}") at boot"
    fi
  fi
  if [[ "${PROXY}" == "nginx" && ! -f "${NGINX_UPSTREAM}" ]]; then
    upstream_text "${SLOT_A_PORT}" > "${NGINX_UPSTREAM}"
    echo "wrote ${NGINX_UPSTREAM}; point the site's proxy_pass at http://${PRODUCT//-/_}_app and serve ${DEPLOY_ROOT}/maintenance when it is 503"
  fi
  chown -R "${APP_USER}:${APP_USER}" "${DEPLOY_ROOT}/slots" "${DEPLOY_ROOT}/persistent" 2>/dev/null || true
  protect_secrets_env
  echo "setup applied"
}

# ---------- release signature (#327 D5) ----------
# With RELEASE_PUBLIC_KEYS in appendo-server.env, only a release signed with one of those keys is used. The check runs
# from this installed script on the unpacked files, before the release may replace the script, touch the database or a slot.
verify_release() { # unpacked release-dir expected-hash-prefix
  if [[ -z "${RELEASE_PUBLIC_KEYS}" ]]; then
    log "WARNING: releases are not checked for a signature (server.releaseKeys in the product file is empty)"; return 0
  fi
  "${NODE_BIN}" - "$1" "${RELEASE_PUBLIC_KEYS}" "$2" <<'NODE' >&2 || return 1
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const [root, keys, wanted] = process.argv.slice(2);
const stop = (why) => { console.error('release signature: ' + why); process.exit(1); };
try {
  const info = JSON.parse(fs.readFileSync(path.join(root, 'appendo-artifact.json'), 'utf8'));
  // The build hashes the release while hash and builtAt are still empty, before it adds these files.
  const blank = JSON.stringify({ ...info, hash: '', builtAt: '' }, null, 2) + '\n';
  const added = new Set(['appendo-artifact.sig.json', 'app/appendo-artifact.json']);
  const h = crypto.createHash('sha256');
  const walk = (rel) => {
    for (const name of fs.readdirSync(path.join(root, rel)).sort()) {
      const r = rel ? rel + '/' + name : name;
      if (r === '.github' || added.has(r)) continue; // .github: the Built repo's workflows, not used on the server
      const st = fs.lstatSync(path.join(root, r));
      if (st.isDirectory()) walk(r);
      else if (!st.isFile()) stop(r + ' is not a regular file');
      else h.update(r + '\0').update(r === 'appendo-artifact.json' ? blank : fs.readFileSync(path.join(root, r))).update('\0');
    }
  };
  walk('');
  const hash = h.digest('hex');
  if (hash !== info.hash) stop('the files are not the ones that were built');
  if (!hash.startsWith(wanted)) stop('this is another release than its name says');
  const copy = path.join(root, 'app', 'appendo-artifact.json');
  if (fs.existsSync(copy) && !fs.readFileSync(copy).equals(fs.readFileSync(path.join(root, 'appendo-artifact.json')))) stop('app/appendo-artifact.json was changed');
  const file = path.join(root, 'appendo-artifact.sig.json');
  if (!fs.existsSync(file)) stop('the release is not signed');
  const { schema, signatures } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (schema !== 'appendo-release-signature' || !Array.isArray(signatures)) stop('the signature file is not readable');
  const signed = Buffer.from('appendo-release/v1\n' + hash + '\n', 'utf8');
  const ok = keys.split(/\s+/).filter(Boolean).some((text) => {
    const key = crypto.createPublicKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'spki' });
    return key.asymmetricKeyType === 'ed25519'
      && signatures.some((s) => crypto.verify(null, signed, key, Buffer.from(String(s && s.signature), 'base64')));
  });
  if (!ok) stop('the release is not signed with a key this server trusts');
  console.error('release signature: ok (' + info.version + ')');
} catch (error) { stop(error.message); }
NODE
}
# Later steps add node_modules to the release folder, so the result is kept here instead of checked again.
verified_mark() { echo "${STATE}/verified/$(basename "$1")"; }
accept_release() { # unpacked tmp-dir final-dir
  if ! verify_release "$1" "$(basename "$2")"; then rm -rf "$1"; die "release refused; nothing was changed"; fi
  rm -rf "$2"; mv "$1" "$2"
  if [[ -n "${RELEASE_PUBLIC_KEYS}" ]]; then mkdir -p "${STATE}/verified"; : > "$(verified_mark "$2")"; fi
}
is_accepted() { # release-dir — unpacked before, and checked if this server checks
  [[ -f "$1/appendo-artifact.json" ]] && { [[ -z "${RELEASE_PUBLIC_KEYS}" ]] || [[ -f "$(verified_mark "$1")" ]]; }
}
require_accepted() { # release-dir, before db and app
  local dir; dir="$(readlink -f "$1")"
  [[ "$(dirname "${dir}")" == "$(readlink -f "${DEPLOY_ROOT}/releases")" ]] || [[ -z "${RELEASE_PUBLIC_KEYS}" ]] || die "$1 is not a release folder of this server"
  is_accepted "${dir}" || die "$1 was not checked for a signature; deliver the release again"
}

# ---------- releases ----------
cmd_unpack() {
  local archive="$1" expected="${2:-}" hash dir
  if [[ -n "${expected}" && "$(sha256sum < "${archive}" | cut -c1-64)" != "${expected}" ]]; then die "$(basename "${archive}") is not the file that was built (sha256 differs)"; fi
  hash="$(basename "${archive}" .tar.gz)"; hash="${hash##*-}"
  dir="${DEPLOY_ROOT}/releases/${hash}"
  if ! is_accepted "${dir}"; then
    rm -rf "${dir}.tmp"; mkdir -p "${dir}.tmp"
    tar -xzf "${archive}" -C "${dir}.tmp"
    accept_release "${dir}.tmp" "${dir}"
  fi
  echo "${dir}"
}

cmd_fetch_git() {
  local tag="$1" cache="${DEPLOY_ROOT}/.deploy-git" hash dir
  [[ -n "${GIT_REMOTE}" ]] || die "GIT_REMOTE is not set in appendo-server.env"
  if [[ ! -d "${cache}/.git" ]]; then git clone --quiet --no-checkout "${GIT_REMOTE}" "${cache}"; fi
  git -C "${cache}" fetch --quiet origin --tags --force
  git -C "${cache}" checkout --quiet -f "${tag}"
  hash="$(json_get "${cache}/appendo-artifact.json" hash)"
  [[ -n "${hash}" ]] || die "${tag} has no appendo-artifact.json"
  dir="${DEPLOY_ROOT}/releases/${hash:0:12}"
  if ! is_accepted "${dir}"; then
    rm -rf "${dir}.tmp"; mkdir -p "${dir}.tmp"
    git -C "${cache}" archive "${tag}" | tar -x -C "${dir}.tmp"
    accept_release "${dir}.tmp" "${dir}"
  fi
  echo "${dir}"
}

sync_workspace() { # release-dir slot — additive copy into the live workspace, like the old deploy-release.sh
  local src="$1/workspace-sync" slot_ws="${DEPLOY_ROOT}/slots/$2/workspace" live d
  [[ -d "${src}" ]] || return 0
  live="$(readlink -f "${slot_ws}" 2>/dev/null || true)"; [[ -n "${live}" ]] || live="${slot_ws}"
  mkdir -p "${live}"
  if [[ -f "${src}/.appendo-dirs" ]]; then
    while IFS= read -r d; do
      if [[ -n "${d}" && "${d}" != *..* ]]; then mkdir -p "${live}/${d}"; fi
    done < "${src}/.appendo-dirs"
  fi
  if command -v rsync >/dev/null 2>&1; then rsync -a --exclude /.appendo-dirs "${src}/" "${live}/"
  else cp -a "${src}/." "${live}/"; rm -f "${live}/.appendo-dirs"; fi
  chown -R "${APP_USER}:${APP_USER}" "${live}" 2>/dev/null || true
  log "synced workspace files from the release into ${live}"
}

copy_slot_dirs() { # live-slot-dir next-slot-dir — incremental per-slot sync; the live slot is only read
  local from_root="$1" to_root="$2" p src
  for p in ${SLOT_COPY}; do
    src=""
    if [[ -n "${from_root}" && -d "${from_root}/${p}" ]]; then src="$(readlink -f "${from_root}/${p}")"
    elif [[ -d "${DEPLOY_ROOT}/persistent/${p}" ]]; then src="$(readlink -f "${DEPLOY_ROOT}/persistent/${p}")"; fi
    [[ -n "${src}" ]] || continue # nothing to copy from: keep what the slot has
    if [[ -L "${to_root}/${p}" ]]; then rm -f "${to_root}/${p}"; fi
    mkdir -p "${to_root}/${p}"
    if command -v rsync >/dev/null 2>&1; then
      rsync -a --delete --exclude '/tmp/' --exclude '/locks/' "${src}/" "${to_root}/${p}/"
      rm -rf "${to_root:?}/${p}/tmp" "${to_root:?}/${p}/locks"
    else
      rm -rf "${to_root:?}/${p}"; mkdir -p "${to_root}/${p}"
      (cd "${src}" && tar -cf - --exclude ./tmp --exclude ./locks .) | (cd "${to_root}/${p}" && tar -xf -)
    fi
    mkdir -p "${to_root}/${p}/tmp" "${to_root}/${p}/locks"
    log "synced ${p} from ${src} into ${to_root}/${p} (incremental, without tmp/ and locks/)"
  done
}

apply_package_overlay() { # slot-dir — the old deploy-release.sh apply_package_runtime_overlay
  local root="$1" overlay="$1/${OVERLAY_DIR}" store="$1/${OVERLAY_INTO}" state base dest
  [[ -n "${OVERLAY_DIR}" && -d "${overlay}/runtimes" ]] || return 0
  log "copy precompiled package UI into ${OVERLAY_INTO}"
  mkdir -p "${store}/runtimes" "${store}/installed"
  if command -v rsync >/dev/null 2>&1; then rsync -a --checksum "${overlay}/runtimes/" "${store}/runtimes/"; else cp -a "${overlay}/runtimes/." "${store}/runtimes/"; fi
  for state in "${overlay}/installed/"*.install-state.json; do
    [[ -f "${state}" ]] || continue
    base="$(basename "${state}")"; dest="${store}/installed/${base}"
    if [[ ! -f "${dest}" ]]; then cp "${state}" "${dest}"; continue; fi
    "${NODE_BIN}" -e '
      const fs = require("fs");
      const incoming = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      const current = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
      if (typeof incoming.activeVersion === "string" && incoming.activeVersion) current.activeVersion = incoming.activeVersion;
      current.status = "installed";
      if (current.enabled === undefined) current.enabled = true;
      current.updatedAt = incoming.updatedAt || new Date().toISOString();
      fs.writeFileSync(process.argv[2], JSON.stringify(current, null, 2) + "\n");
    ' "${state}" "${dest}"
  done
}

install_links() { # slot-dir — e.g. public -> dist, CHANGELOG.md -> source/CHANGELOG.md (only when present)
  local root="$1" spec p t optional
  for spec in ${LINKS}; do
    p="${spec%%=*}"; t="${spec#*=}"; optional=""
    [[ "${t}" == *"?" ]] && { optional=1; t="${t%?}"; }
    [[ "${p}" != *..* && "${t}" != *..* ]] || die "bad link ${spec}"
    if [[ -n "${optional}" && ! -e "${root}/${t}" ]]; then continue; fi
    if [[ -d "${root}/${p}" && ! -L "${root}/${p}" ]]; then
      # The archive may ship a real folder there (e.g. public/release-info.json): keep its files in the target.
      if [[ -d "${root}/${t}" ]]; then cp -an "${root}/${p}/." "${root}/${t}/" 2>/dev/null || true; fi
      rm -rf "${root:?}/${p}"
    fi
    ln -sfn "${t}" "${root}/${p}"
  done
}

run_db_tasks() { # release-dir — opt-in steps after the numbered changes; never against the legacy database
  local rel="$1" list="$1/db/tasks/tasks.json" n i id file opt
  [[ -f "${list}" ]] || return 0
  if [[ -f "${DEPLOY_ROOT}/persistent/opt-in.env" ]]; then set -a; source "${DEPLOY_ROOT}/persistent/opt-in.env"; set +a; fi
  n="$(json_get "${list}" length)"
  for ((i = 0; i < n; i++)); do
    id="$(json_get "${list}" "${i}.id")"; file="$(json_get "${list}" "${i}.file")"; opt="$(json_get "${list}" "${i}.optIn")"
    [[ "${id}" == "empty-db-bootstrap" ]] && continue # run by do_db, only on an empty database
    [[ "${opt}" =~ ^[A-Z][A-Z0-9_]*$ ]] || die "bad opt-in name for db task ${id}"
    if [[ "${!opt:-0}" != "1" ]]; then log "db task ${id}: skipped (set ${opt}=1 to run it)"; continue; fi
    db_runner "${rel}" check-target >&2 || { log "db task ${id}: refused (target check failed)"; return 1; }
    log "db task ${id}"
    ( cd "${rel}/app" && APPENDO_SETTINGS_PATH="${DEPLOY_ROOT}/persistent/settings.json" NODE_PATH="$(node_path_for "${rel}")" \
        "${NODE_BIN}" -r "${rel}/db/tasks/no-legacy-guard.cjs" "${rel}/db/tasks/${file}" ) >&2 || { log "db task ${id} failed"; return 1; }
  done
}

node_path_for() { # a node_modules the db runner can use: the release's own packages first
  local s lock c; s="$(active_slot)"
  [[ -d "$1/app/node_modules" ]] && { echo "$1/app/node_modules"; return; }
  # A slot installed from the same package-lock.json (its .lock-hash) holds the release's own packages: link it, so
  # ESM imports inside the release resolve them too. No registry needed.
  lock="$(sha256sum "$1/app/package-lock.json" 2>/dev/null | cut -c1-64 || true)"
  for c in a b; do
    if [[ -n "${lock}" && -d "${DEPLOY_ROOT}/slots/${c}/node_modules" && "${lock}" == "$(cat "${DEPLOY_ROOT}/slots/${c}/.lock-hash" 2>/dev/null)" ]]; then
      ln -sfn "${DEPLOY_ROOT}/slots/${c}/node_modules" "$1/app/node_modules"; echo "$1/app/node_modules"; return
    fi
  done
  # No slot matches this package-lock.json (dependencies changed since the last app release, or a fresh server):
  # install the release's own packages into its app/node_modules. NODE_PATH alone is not enough: ESM imports in the
  # release ignore NODE_PATH and resolve only from node_modules folders next to the importing file.
  if [[ -f "$1/app/package-lock.json" ]]; then
    (cd "$1/app" && npm ci --omit=dev --no-audit --no-fund --ignore-scripts --legacy-peer-deps >&2) && { echo "$1/app/node_modules"; return; }
    log "npm ci for the release failed; falling back to an app slot's node_modules"
    rm -rf "$1/app/node_modules"
  fi
  # Fallback: link a slot's node_modules (linked, not only NODE_PATH, so ESM imports resolve too).
  for c in "${DEPLOY_ROOT}/slots/${s:-a}/node_modules" "${DEPLOY_ROOT}/slots/$(other "${s:-a}")/node_modules"; do
    [[ -d "${c}" ]] && { ln -sfn "${c}" "$1/app/node_modules"; echo "$1/app/node_modules"; return; }
  done
  echo "${APPENDO_NODE_PATH:-}"
}

load_secrets_env() { # persistent/secrets.env (systemd EnvironmentFile format, root-only) for the db steps; values never printed, legacy keys never loaded
  local f="${DEPLOY_ROOT}/persistent/secrets.env" line key val
  [[ -r "${f}" ]] || return 0
  while IFS= read -r line || [[ -n "${line}" ]]; do
    line="${line%$'\r'}"
    [[ -z "${line}" || "${line}" == \#* || "${line}" != *=* ]] && continue
    key="${line%%=*}"; val="${line#*=}"
    [[ "${key}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    [[ "${key^^}" =~ (^LEGACY_|MEMBERSV2|^VERTICAL_LEGACY) ]] && continue
    if [[ ${#val} -ge 2 && ( ( "${val:0:1}" == '"' && "${val: -1}" == '"' ) || ( "${val:0:1}" == "'" && "${val: -1}" == "'" ) ) ]]; then val="${val:1:${#val}-2}"; fi
    export "${key}=${val}"
  done < "${f}"
}

db_runner() { # release-dir args... (every db call decrypts the target password: app-step check-min too)
  local rel="$1"; shift
  load_secrets_env
  NODE_PATH="$(node_path_for "${rel}")" "${NODE_BIN}" "${rel}/db/appendo-db.cjs" "$@" \
    --settings "${DEPLOY_ROOT}/persistent/settings.json" --steps "${rel}/db"
}

do_db() {
  local rel="$1" contract="$2" by="$3" via="$4" hash; hash="$(json_get "${rel}/appendo-artifact.json" hash)"
  load_secrets_env # the db password is a passwordCipher: the runner and tasks need APPENDO_CREDENTIAL_MASTER_KEY
  local live=""; local s; s="$(active_slot)"
  [[ -n "${s}" && -f "${DEPLOY_ROOT}/slots/${s}/appendo-artifact.json" ]] && live="${DEPLOY_ROOT}/slots/${s}/appendo-artifact.json"
  log "db ${contract:+contract }from $(json_get "${rel}/appendo-artifact.json" version)"
  # Empty database (fresh install): bootstrap the control-plane baseline and the install-path schema first.
  if [[ -z "${contract}" && -f "${rel}/db/tasks/bootstrap-empty-database.cjs" ]] && db_runner "${rel}" is-empty >&2; then
    db_runner "${rel}" check-target >&2 || die "empty-database bootstrap refused (target check failed)"
    log "db: empty database; empty-database bootstrap"
    ( cd "${rel}/app" && APPENDO_SETTINGS_PATH="${DEPLOY_ROOT}/persistent/settings.json" NODE_PATH="$(node_path_for "${rel}")" \
        APPENDO_DB_BASELINE="${rel}/db/baseline/0000_baseline.sql" \
        "${NODE_BIN}" -r "${rel}/db/tasks/no-legacy-guard.cjs" "${rel}/db/tasks/bootstrap-empty-database.cjs" ) >&2 \
      || { ledger db failed "${via}" "${by}" "${hash:0:12}" "" "empty-database bootstrap"; die "empty-database bootstrap failed; the app was not touched"; }
  fi
  # Second apply: changes held back because their required objects came from the db tasks.
  if db_runner "${rel}" apply ${contract:+--contract} ${live:+--live-artifact "${live}"} >&2 && run_db_tasks "${rel}" \
     && db_runner "${rel}" apply ${contract:+--contract} ${live:+--live-artifact "${live}"} >&2; then
    ledger db ok "${via}" "${by}" "${hash:0:12}" "" "${contract:+contract}"
  else
    ledger db failed "${via}" "${by}" "${hash:0:12}" "" "${contract:+contract}"; die "database step failed; the app was not touched (fix forward with a new release)"
  fi
}

wait_ready() { # port version [slot]
  local port="$1" want="$2" slot="${3:-}" i
  for ((i = 0; i < HEALTH_WAIT_SECS; i += 1)); do
    if [[ "${SERVICE_MANAGER}" == "process" && -n "${slot}" && -f "${STATE}/slot-${slot}.pid" ]] && ! kill -0 "$(cat "${STATE}/slot-${slot}.pid")" 2>/dev/null; then
      log "slot ${slot} process exited before it was ready (see ${STATE}/slot-${slot}.log)"; return 1
    fi
    if curl -fsS --max-time 3 "http://127.0.0.1:${port}/api/ready" 2>/dev/null | grep -q '"status":"ready"'; then
      curl -fsS --max-time 5 -o /dev/null "http://127.0.0.1:${port}/" || { log "smoke check (GET /) failed on :${port}"; return 1; }
      # A slot that just started can be busy and answer late: no answer is asked again, a wrong version fails at once.
      local got="" try
      for ((try = 1; try <= 5; try += 1)); do
        got="$(curl -fsS --max-time 5 "http://127.0.0.1:${port}/api/about" | "${NODE_BIN}" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).version||"")}catch{}})')" || true
        [[ -z "${got}" ]] || break
        log "no version from /api/about on :${port} yet (try ${try} of 5)"
        [[ "${try}" == 5 ]] || sleep 2
      done
      [[ "${got}" == "${want}" ]] || { log "version on :${port} is '${got}', expected '${want}'"; return 1; }
      return 0
    fi
    sleep 1
  done
  log "/api/ready did not say ready on :${port} within ${HEALTH_WAIT_SECS}s"; return 1
}

slot_start() {
  if [[ "${SERVICE_MANAGER}" == "systemd" ]]; then systemctl start "$(unit_of "$1")"; return; fi
  local dir="${DEPLOY_ROOT}/slots/$1" port; port="$(port_of "$1")"
  # The subshell drops the release lock's fd, so the slot process never holds the lock after this run ends.
  ( if [[ -n "${LOCK_FD:-}" ]]; then exec {LOCK_FD}>&-; fi
    cd "${dir}" || exit 1
    APPENDO_LISTEN_HOST="${APPENDO_LISTEN_HOST:-127.0.0.1}" PORT="${port}" APPENDO_SLOT="$1" APPENDO_PRODUCT="${PRODUCT}" APPENDO_INSTANCE="${PRODUCT}-prod" NODE_ENV=production APPENDO_DEPLOY_COPY_ONLY=1 \
      nohup "${NODE_BIN}" dist/server.cjs </dev/null >>"${STATE}/slot-$1.log" 2>&1 & echo $! > "${STATE}/slot-$1.pid" )
}
slot_stop() {
  if [[ "${SERVICE_MANAGER}" == "systemd" ]]; then systemctl stop "$(unit_of "$1")" || true; return; fi
  local pidf="${STATE}/slot-$1.pid"
  if [[ -f "${pidf}" ]]; then kill "$(cat "${pidf}")" 2>/dev/null || true; rm -f "${pidf}"; fi
}
switch_to() { # slot | maintenance
  if [[ "${PROXY}" == "nginx" ]]; then
    local before; before="$(cat "${NGINX_UPSTREAM}" 2>/dev/null || true)"
    if [[ "$1" == "maintenance" ]]; then upstream_text 9 > "${NGINX_UPSTREAM}"; else upstream_text "$(port_of "$1")" > "${NGINX_UPSTREAM}"; fi
    if ! nginx -t >/dev/null 2>&1; then
      printf '%s\n' "${before}" > "${NGINX_UPSTREAM}"; die "nginx -t failed with the new switch; the previous switch file is back"
    fi
    systemctl reload nginx || nginx -s reload
  fi
  if [[ -n "${LIVE_LINK}" && "$1" != "maintenance" ]]; then ln -sfn "${DEPLOY_ROOT}/slots/$1" "${LIVE_LINK}"; fi
  echo "$1" > "${STATE}/proxy-target"
}

# The maintenance page follows the release: its texts come from the culture packs (one culture per URL).
refresh_maintenance_page() { # dir holding maintenance.html
  local page="$1/maintenance.html"
  [[ -f "${page}" ]] || return 0
  mkdir -p "${DEPLOY_ROOT}/maintenance"
  cp "${page}" "${DEPLOY_ROOT}/maintenance/index.html.new" && mv -f "${DEPLOY_ROOT}/maintenance/index.html.new" "${DEPLOY_ROOT}/maintenance/index.html"
}

do_app() {
  local rel="$1" maintenance="$2" by="$3" via="$4"
  local version hash cur next port
  version="$(json_get "${rel}/appendo-artifact.json" version)"; hash="$(json_get "${rel}/appendo-artifact.json" hash)"
  refresh_maintenance_page "${rel}/server"
  db_runner "${rel}" check-min --artifact "${rel}/appendo-artifact.json" >&2 \
    || { ledger app refused "${via}" "${by}" "${hash:0:12}" "" "database behind"; die "the database is behind this app. First: appendo release ${PRODUCT} prod db"; }
  cur="$(active_slot)"
  if [[ -n "${cur}" && "$(json_get "${DEPLOY_ROOT}/slots/${cur}/appendo-artifact.json" hash 2>/dev/null || true)" == "${hash}" ]]; then
    log "slot ${cur} already runs ${version} (${hash:0:12}); nothing to do"; return 0
  fi
  if [[ -z "${maintenance}" && -n "$(setup_missing)" ]]; then
    die "slots are not ready. Run: appendo server setup ${PRODUCT} prod, or release with --maintenance"
  fi
  local outdated; outdated="$(unit_outdated)"
  if [[ -n "${outdated}" ]]; then log "WARNING: ${outdated//$'\n'/; }. Run: appendo server setup ${PRODUCT} prod --apply"; fi
  protect_secrets_env
  next="$( [[ -z "${cur}" ]] && echo a || other "${cur}")"; port="$(port_of "${next}")"
  log "deploying ${version} (${hash:0:12}) into slot ${next} (live: ${cur:-none})"
  slot_stop "${next}"
  mkdir -p "${DEPLOY_ROOT}/slots/${next}" "${DEPLOY_ROOT}/persistent"
  copy_tree "${rel}/app" "${DEPLOY_ROOT}/slots/${next}"
  cp "${rel}/appendo-artifact.json" "${DEPLOY_ROOT}/slots/${next}/appendo-artifact.json"
  log "copied release tree into slot ${next}"
  for p in ${PERSISTENT}; do # first release on a server set up before #200: the live slot's copy becomes the persistent one
    local from="${DEPLOY_ROOT}/slots/${cur}/${p}"
    if [[ -n "${cur}" && ! -e "${DEPLOY_ROOT}/persistent/${p}" && ! -L "${DEPLOY_ROOT}/persistent/${p}" && ( -e "${from}" || -L "${from}" ) ]]; then
      cp -a "${from}" "${DEPLOY_ROOT}/persistent/${p}"; log "carried ${p} from slot ${cur} into persistent/"
    fi
  done
  for p in ${PERSISTENT}; do
    [[ -e "${DEPLOY_ROOT}/persistent/${p}" ]] || continue
    rm -rf "${DEPLOY_ROOT}/slots/${next}/${p}"; ln -s "${DEPLOY_ROOT}/persistent/${p}" "${DEPLOY_ROOT}/slots/${next}/${p}"
  done
  # Issue #280: the product Edge models only find a default data source with this id. Idempotent, backs settings.json up, fails loudly.
  if [[ -f "${rel}/server/default-data-source.cjs" ]]; then
    "${NODE_BIN}" "${rel}/server/default-data-source.cjs" "${DEPLOY_ROOT}/persistent/settings.json" "${DEPLOY_ROOT}/persistent/backups" >&2 \
      || { ledger app failed "${via}" "${by}" "${hash:0:12}" "${next}" "default data source id"; die "the default data source of persistent/settings.json cannot be set to ds_default_local (see above); slot ${cur:-none} keeps serving. Fix settings.json by hand."; }
    # It ran as root and may have rewritten the file: the app user must still read it (slot start failed with EACCES).
    chown "${APP_USER}:${APP_USER}" "${DEPLOY_ROOT}/persistent/settings.json" && chmod 0640 "${DEPLOY_ROOT}/persistent/settings.json"
  fi
  sync_workspace "${rel}" "${next}"
  copy_slot_dirs "${cur:+${DEPLOY_ROOT}/slots/${cur}}" "${DEPLOY_ROOT}/slots/${next}"
  apply_package_overlay "${DEPLOY_ROOT}/slots/${next}"
  install_links "${DEPLOY_ROOT}/slots/${next}"
  local lock_new lock_old="" nm_changed=0
  lock_new="$(sha256sum "${DEPLOY_ROOT}/slots/${next}/package-lock.json" 2>/dev/null | cut -c1-64 || true)"
  [[ -n "${cur}" ]] && lock_old="$(sha256sum "${DEPLOY_ROOT}/slots/${cur}/package-lock.json" 2>/dev/null | cut -c1-64 || true)"
  if [[ ! -d "${DEPLOY_ROOT}/slots/${next}/node_modules" || "${lock_new}" != "$(cat "${DEPLOY_ROOT}/slots/${next}/.lock-hash" 2>/dev/null)" ]]; then
    nm_changed=1
    if [[ -n "${cur}" && -n "${lock_new}" && "${lock_new}" == "${lock_old}" && -d "${DEPLOY_ROOT}/slots/${cur}/node_modules" ]]; then
      log "node_modules: copying from slot ${cur} (lock hash matched)"
      rm -rf "${DEPLOY_ROOT}/slots/${next}/node_modules"; cp -a "${DEPLOY_ROOT}/slots/${cur}/node_modules" "${DEPLOY_ROOT}/slots/${next}/node_modules"
      log "node_modules: copied from slot ${cur}"
    elif [[ -f "${DEPLOY_ROOT}/slots/${next}/package-lock.json" ]]; then
      log "node_modules: running npm ci --omit=dev --prefer-offline"
      (cd "${DEPLOY_ROOT}/slots/${next}" && npm ci --omit=dev --prefer-offline --no-audit --no-fund --ignore-scripts --legacy-peer-deps >&2)
      log "node_modules: npm ci done"
    fi
    [[ -n "${lock_new}" ]] && echo "${lock_new}" > "${DEPLOY_ROOT}/slots/${next}/.lock-hash"
  else
    log "node_modules: up-to-date (lock hash matched; skipped npm ci)"
  fi
  chown "${APP_USER}:${APP_USER}" "${DEPLOY_ROOT}/slots/${next}" 2>/dev/null || true
  local entry base skip_sc
  for entry in "${DEPLOY_ROOT}/slots/${next}"/* "${DEPLOY_ROOT}/slots/${next}"/.[!.]*; do
    [[ -e "${entry}" || -L "${entry}" ]] || continue
    base="$(basename "${entry}")"
    [[ "${base}" == "node_modules" && "${nm_changed}" -eq 0 ]] && continue
    skip_sc=0
    for p in ${SLOT_COPY}; do [[ "${base}" == "${p}" ]] && skip_sc=1; done
    [[ "${skip_sc}" -eq 1 ]] && continue
    chown -hR "${APP_USER}:${APP_USER}" "${entry}" 2>/dev/null || true
  done
  if [[ -n "${OVERLAY_INTO}" && -d "${DEPLOY_ROOT}/slots/${next}/${OVERLAY_INTO}" ]]; then
    chown "${APP_USER}:${APP_USER}" "${DEPLOY_ROOT}/slots/${next}/${OVERLAY_INTO}" 2>/dev/null || true
    for sub in runtimes installed objects deployments manifests tmp locks index.json; do
      [[ -e "${DEPLOY_ROOT}/slots/${next}/${OVERLAY_INTO}/${sub}" ]] && chown -hR "${APP_USER}:${APP_USER}" "${DEPLOY_ROOT}/slots/${next}/${OVERLAY_INTO}/${sub}" 2>/dev/null || true
    done
  fi
  touch "${DEPLOY_ROOT}/slots/${next}/.appendo-workers-disabled"
  chown "${APP_USER}:${APP_USER}" "${DEPLOY_ROOT}/slots/${next}/.appendo-workers-disabled" 2>/dev/null || true
  log "ownership synced for slot ${next}"
  if [[ -n "${maintenance}" && -n "${cur}" ]]; then
    log "maintenance: stopping slot ${cur} first"; switch_to maintenance; slot_stop "${cur}"
  fi
  log "starting slot ${next} on :${port}"
  slot_start "${next}"
  if ! wait_ready "${port}" "${version}" "${next}"; then
    slot_stop "${next}"
    ledger app failed "${via}" "${by}" "${hash:0:12}" "${next}" "checks failed"
    if [[ -n "${maintenance}" ]]; then die "new slot ${next} failed its checks; maintenance page stays up. Fix forward with a new release."; fi
    die "new slot ${next} failed its checks; slot ${cur:-none} keeps serving. Fix forward with a new release."
  fi
  log "slot ${next} ready on :${port}; switching proxy"
  switch_to "${next}"
  echo "${next}" > "${STATE}/active-slot"
  if [[ "${SERVICE_MANAGER}" == "systemd" ]]; then # the live slot starts at boot, the idle one does not
    systemctl enable "$(unit_of "${next}")" >/dev/null 2>&1 || true
    if [[ -n "${cur}" ]]; then systemctl disable "$(unit_of "${cur}")" >/dev/null 2>&1 || true; fi
  fi
  [[ -n "${cur}" && -z "${maintenance}" ]] && slot_stop "${cur}"
  rm -f "${DEPLOY_ROOT}/slots/${next}/.appendo-workers-disabled"
  ledger app ok "${via}" "${by}" "${hash:0:12}" "${next}" "${version}"
  log "slot ${next} live with ${version}; previous slot stopped"
}

cmd_status() {
  local cur; cur="$(active_slot)"
  for s in a b; do
    local f="${DEPLOY_ROOT}/slots/${s}/appendo-artifact.json" v="-" h="stopped" port; port="$(port_of "${s}")"
    [[ -f "${f}" ]] && v="$(json_get "${f}" version)"
    curl -fsS --max-time 3 "http://127.0.0.1:${port}/api/ready" 2>/dev/null | grep -q '"status":"ready"' && h="ready"
    printf '%s\t%s\t%s\t%s\t%s\n' "${s}" "$( [[ "${s}" == "${cur}" ]] && echo active || echo idle)" "${port}" "${v}" "${h}"
  done
}

cmd_reset_second_factor() { # username — the live slot's own script; runs in an empty folder, so root leaves no files in the slot
  local s slot tmp status=0; s="$(active_slot)"
  [[ -n "${s}" ]] || die "no live slot"
  slot="${DEPLOY_ROOT}/slots/${s}"
  [[ -f "${slot}/dist/reset-second-factor.cjs" ]] || die "this release has no dist/reset-second-factor.cjs; deploy a newer one"
  load_secrets_env
  tmp="$(mktemp -d)"
  ( cd "${tmp}" && NODE_ENV=production APPENDO_SETTINGS_PATH="${DEPLOY_ROOT}/persistent/settings.json" \
      "${NODE_BIN}" "${slot}/dist/reset-second-factor.cjs" "$1" ) || status=$?
  rm -rf "${tmp}"
  return "${status}"
}

parse_common() { BY="${USER:-unknown}"; VIA="ssh"; CONTRACT=""; MAINT=""
  while [[ $# -gt 0 ]]; do case "$1" in
    --by) BY="$2"; shift 2;; --via) VIA="$2"; shift 2;; --contract) CONTRACT=1; shift;; --maintenance) MAINT=1; shift;; *) shift;;
  esac; done; }

cmd="${1:-}"; shift || true
case "${cmd}" in
  ping) echo "pong ${PRODUCT}";;
  setup-check) setup_missing;;
  setup) cmd_setup "${1:-}";;
  print-unit) unit_text "${1:?slot}";;
  lock-status) for n in db app; do mkdir -p "${STATE}"; exec {f}>"${STATE}/${n}.lock"; if flock -n "${f}"; then echo "${n} free"; else echo "${n} busy"; fi; done;;
  unpack) cmd_unpack "${1:?archive}" "${2:-}";;
  fetch-git) cmd_fetch_git "${1:?tag}";;
  db) rel="${1:?release dir}"; shift; parse_common "$@"; require_accepted "${rel}"; with_lock db do_db "${rel}" "${CONTRACT}" "${BY}" "${VIA}";;
  app) rel="${1:?release dir}"; shift; parse_common "$@"; require_accepted "${rel}"; with_lock app do_app "${rel}" "${MAINT}" "${BY}" "${VIA}";;
  sync-workspace) sync_workspace "${1:?release dir}" "${2:?slot}";;
  slot-extras) if [[ -n "${2:-}" ]]; then copy_slot_dirs "$2" "${1:?slot dir}"; fi; apply_package_overlay "${1:?slot dir}"; install_links "${1}";;
  db-tasks) load_secrets_env; run_db_tasks "${1:?release dir}";;
  verify-applied) rel="${1:?release dir}"; db_runner "${rel}" verify;;
  reset-second-factor) cmd_reset_second_factor "${1:?username}";;
  status) cmd_status;;
  logs) s="$(active_slot)"; n="${1:-200}"
        if [[ "${SERVICE_MANAGER}" == "systemd" ]]; then journalctl -u "$(unit_of "${s:-a}")" -n "${n}" --no-pager; else tail -n "${n}" "${STATE}/slot-${s:-a}.log"; fi;;
  ledger) tail -n "${1:-20}" "${LEDGER}" 2>/dev/null || true;;
  *) sed -n '2,17p' "$0"; exit 2;;
esac
