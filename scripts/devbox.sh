#!/usr/bin/env bash
# devbox.sh: run every Docker container of local development on the remote dev box.
#
#   scripts/devbox.sh up       open the SSH connection, the Docker socket and the port mirror
#   scripts/devbox.sh env      print the exports that point Docker clients at the dev box
#   scripts/devbox.sh run [--sync DIR]... [--pull DIR]... -- CMD   run CMD in the runner image on the dev box
#   scripts/devbox.sh status   show the connection, the mirrored ports and the remote containers
#   scripts/devbox.sh down     close everything opened by "up"
#
# Containers run on the dev box. Their published ports must stay on the remote loopback
# (127.0.0.1); the dev box firewall is never opened. Each published port is mirrored to the
# same port number on the local loopback through SSH, so URLs such as
# postgres://...@127.0.0.1:PORT keep working unchanged on this machine.
set -euo pipefail

DEVBOX_HOST=${DEVBOX_HOST:-root@31.220.79.31}
DEVBOX_KEY=${DEVBOX_KEY:-$HOME/.ssh/id_ed25519}
STATE=${DEVBOX_STATE:-$HOME/.devbox}
CTL=$STATE/ssh.ctl
SOCK=$STATE/docker.sock
PIDF=$STATE/mirror.pid
LOG=$STATE/mirror.log

ssh_base() {
  ssh -o BatchMode=yes -o IdentitiesOnly=yes -i "$DEVBOX_KEY" \
    -o ServerAliveInterval=30 -o ServerAliveCountMax=4 -o ExitOnForwardFailure=yes "$@"
}

master_alive() { ssh -S "$CTL" -O check "$DEVBOX_HOST" >/dev/null 2>&1; }

forward() { # forward PORT: mirror remote 127.0.0.1:PORT on local 127.0.0.1:PORT
  local port=$1
  grep -qx "$port" "$STATE/ports" 2>/dev/null && return 0
  if ssh -S "$CTL" -O forward -L "127.0.0.1:$port:127.0.0.1:$port" "$DEVBOX_HOST" 2>>"$LOG"; then
    echo "$port" >> "$STATE/ports"
  fi
}

published_ports() { # published_ports CONTAINER: host ports of the container, one per line
  DOCKER_HOST=unix://$SOCK docker port "$1" 2>/dev/null | sed -n 's/.*:\([0-9][0-9]*\)$/\1/p' | sort -u
}

mirror_loop() {
  export DOCKER_HOST=unix://$SOCK
  for id in $(docker ps -q); do for p in $(published_ports "$id"); do forward "$p"; done; done
  docker events --filter type=container --filter event=start --format '{{.Actor.ID}}' |
    while read -r id; do for p in $(published_ports "$id"); do forward "$p"; done; done
}

up() {
  mkdir -p "$STATE"; chmod 700 "$STATE"
  if ! master_alive; then
    rm -f "$CTL" "$SOCK" "$STATE/ports"
    ssh_base -f -N -M -S "$CTL" -L "$SOCK:/var/run/docker.sock" "$DEVBOX_HOST"
  fi
  if ! { [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; }; then
    nohup bash "$0" _mirror >>"$LOG" 2>&1 &
    echo $! > "$PIDF"
  fi
  DOCKER_HOST=unix://$SOCK docker version --format 'dev box Docker {{.Server.Version}} ready'
  echo "run: eval \"\$($0 env)\""
}

down() {
  [ -f "$PIDF" ] && { pkill -P "$(cat "$PIDF")" 2>/dev/null || true; kill "$(cat "$PIDF")" 2>/dev/null || true; rm -f "$PIDF"; }
  master_alive && ssh -S "$CTL" -O exit "$DEVBOX_HOST" 2>/dev/null || true
  rm -f "$SOCK" "$STATE/ports"
}

ENV_PATTERN='^(TESTCONTAINERS_[A-Z_]*|TEST_[A-Z0-9_]*|BUSINESS_[A-Z0-9_]*|SSO_[A-Z0-9_]*|E2E_[A-Z0-9_]*|PLAYWRIGHT_[A-Z0-9_]*|SOURCING_REPO|IDENTITY_REPO|MANAGER_FIXTURE_REPO|CONSOLE_REPO|GOFLAGS)='
IMAGE=${DEVBOX_IMAGE:-domus-devbox-runner:3}

rsync_to() { # rsync_to DIR: mirror a local directory at the same path on the dev box
  ssh_base "$DEVBOX_HOST" "mkdir -p '$1'"
  rsync -az --delete --exclude node_modules --exclude .next --exclude test-results \
    --exclude playwright-report -e "ssh -o BatchMode=yes -o IdentitiesOnly=yes -i $DEVBOX_KEY" "$1/" "$DEVBOX_HOST:$1/"
}

run() { # run [--sync DIR]... [--pull DIR]... -- COMMAND...: run COMMAND in the runner image on the dev box
  local pulls=() syncs=() d v root envf cmd rc
  while [ $# -gt 0 ] && [ "$1" != "--" ]; do
    case $1 in --pull) pulls+=("$2"); shift 2 ;; --sync) syncs+=("$2"); shift 2 ;; *) echo "usage: $0 run [--sync DIR]... [--pull DIR]... -- COMMAND" >&2; exit 2 ;; esac
  done
  shift || true
  root=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
  syncs+=("$root")
  d=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)
  [ -n "$d" ] && [ "${d#$root/}" = "$d" ] && syncs+=("$d")
  for v in SOURCING_REPO IDENTITY_REPO MANAGER_FIXTURE_REPO CONSOLE_REPO; do
    [ -n "${!v:-}" ] && [ -d "${!v}" ] && syncs+=("$(cd "${!v}" && pwd)")
  done
  [ -n "${BUSINESS_FIXTURE_STATE:-}" ] && mkdir -p "$BUSINESS_FIXTURE_STATE" && pulls+=("$BUSINESS_FIXTURE_STATE")
  for d in ${pulls[@]+"${pulls[@]}"}; do mkdir -p "$d"; done
  for d in "${syncs[@]}" ${pulls[@]+"${pulls[@]}"}; do rsync_to "$d"; done
  envf=/tmp/devbox-env.$$.$RANDOM
  { env | grep -E "$ENV_PATTERN" || true; } | ssh_base "$DEVBOX_HOST" "umask 077; cat > $envf"
  printf -v cmd '%q ' "$@"
  # node_modules is never copied: install it on the dev box when missing or when the lockfile changed
  cmd="for w in '$root'/web '$root'/e2e; do if [ -f \"\$w/package-lock.json\" ] && ! cmp -s \"\$w/package-lock.json\" \"\$w/node_modules/.devbox-lock\"; then (cd \"\$w\" && npm ci --no-audit --no-fund >/dev/null && cp package-lock.json node_modules/.devbox-lock) || exit 1; fi; done; $cmd"
  set +e
  ssh_base "$DEVBOX_HOST" "docker run --rm --network host --pid host --env-file $envf -e TESTCONTAINERS_HOST_OVERRIDE=127.0.0.1 \
    -v /var/run/docker.sock:/var/run/docker.sock -v /Users:/Users -v /private:/private \
    -v devbox-gocache:/root/.cache/go-build -v devbox-gomod:/root/go/pkg/mod -v devbox-npm:/root/.npm \
    -w '$PWD' $IMAGE bash -c $(printf %q "$cmd"); rc=\$?; rm -f $envf; exit \$rc"
  rc=$?
  set -e
  for d in ${pulls[@]+"${pulls[@]}"}; do
    rsync -az -e "ssh -o BatchMode=yes -o IdentitiesOnly=yes -i $DEVBOX_KEY" "$DEVBOX_HOST:$d/" "$d/"
  done
  return $rc
}

status() {
  if master_alive; then echo "connection: up ($DEVBOX_HOST)"; else echo "connection: down"; exit 1; fi
  echo "mirrored ports: $(tr '\n' ' ' < "$STATE/ports" 2>/dev/null)"
  DOCKER_HOST=unix://$SOCK docker ps --format '{{.Names}}  {{.Ports}}'
}

case ${1:-} in
  up) up ;;
  down) down ;;
  status) status ;;
  run) shift; run "$@" ;;
  env) echo "export DOCKER_HOST=unix://$SOCK TESTCONTAINERS_HOST_OVERRIDE=127.0.0.1 TESTCONTAINERS_RYUK_DISABLED=true" ;;
  _mirror) mirror_loop ;;
  *) sed -n '2,12p' "$0"; exit 2 ;;
esac
