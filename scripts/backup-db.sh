#!/usr/bin/env bash
#
# Nightly encrypted PostgreSQL backup to Cloudflare R2.
#
# Runs on the VPS from cholokini-backup.service (systemd), not from pg-boss:
# backups must keep working when the app, the worker, or pg-boss is down.
#
#   systemctl start cholokini-backup.service   # manual run
#   scripts/backup-db.sh --check               # validate config, no dump
#   scripts/backup-db.sh --dry-run             # dump + encrypt, no upload
#
# Configuration lives in /etc/cholokini/backup.env (mode 0600). The format and
# the one-time setup are documented in docs/ops/backups.md.
set -Eeuo pipefail
umask 077

SCRIPT="$(basename "$0")"
ENV_FILE="${BACKUP_ENV_FILE:-/etc/cholokini/backup.env}"
MODE="run"

usage() {
  cat <<'USAGE'
Usage: backup-db.sh [--check | --dry-run]

  --check    Validate configuration and credentials, then exit without dumping.
  --dry-run  Dump and encrypt to a temporary directory, then exit before upload.

Environment (normally sourced from /etc/cholokini/backup.env):
  DATABASE_URL                 PostgreSQL connection string used by pg_dump.
  BACKUP_AGE_RECIPIENT         age public key (age1...).
  RCLONE_REMOTE                rclone remote name, for example "r2".
  R2_BUCKET                    Bucket that receives the encrypted dumps.
  BACKUP_PREFIX                Key prefix inside the bucket (default: db).
  BACKUP_NAME_PREFIX           Filename prefix (default: cholokini; production uses threecart).
  BACKUP_PG_MODE               "docker" (default) or "host".
  BACKUP_DOCKER_NETWORK        Docker network shared with PostgreSQL (default: coolify).
  BACKUP_PG_IMAGE              Image that provides pg_dump/pg_restore (default: postgres:16-alpine).
  BACKUP_DAILY_RETENTION_DAYS  Daily copies kept (default: 30).
  BACKUP_WEEKLY_RETENTION_DAYS Weekly copies kept (default: 84).
  BACKUP_HEARTBEAT_FILE        Optional file updated after a successful upload.
  BACKUP_PING_URL              Optional healthchecks.io-style ping URL.
  RCLONE_CONFIG                rclone config path (default: /etc/cholokini/rclone.conf).
USAGE
}

for arg in "$@"; do
  case "$arg" in
    --check) MODE="check" ;;
    --dry-run) MODE="dry-run" ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      printf 'unknown argument: %s\n\n' "$arg" >&2
      usage >&2
      exit 2
      ;;
  esac
done

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() {
  log "ERROR: $*" >&2
  exit 1
}
trap 'log "ERROR: ${SCRIPT} failed at line ${LINENO}" >&2' ERR

[[ -r "$ENV_FILE" ]] || die "cannot read $ENV_FILE (run as root or set BACKUP_ENV_FILE)"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT is required}"
: "${RCLONE_REMOTE:?RCLONE_REMOTE is required}"
: "${R2_BUCKET:?R2_BUCKET is required}"

case "$DATABASE_URL" in
  postgres://* | postgresql://*) ;;
  *) die "DATABASE_URL must be a postgres:// or postgresql:// URL" ;;
esac

BACKUP_PREFIX="${BACKUP_PREFIX:-db}"
BACKUP_NAME_PREFIX="${BACKUP_NAME_PREFIX:-cholokini}"
BACKUP_PG_MODE="${BACKUP_PG_MODE:-docker}"
BACKUP_DOCKER_NETWORK="${BACKUP_DOCKER_NETWORK:-coolify}"
BACKUP_PG_IMAGE="${BACKUP_PG_IMAGE:-postgres:16-alpine}"
BACKUP_DAILY_RETENTION_DAYS="${BACKUP_DAILY_RETENTION_DAYS:-30}"
BACKUP_WEEKLY_RETENTION_DAYS="${BACKUP_WEEKLY_RETENTION_DAYS:-84}"
BACKUP_HEARTBEAT_FILE="${BACKUP_HEARTBEAT_FILE:-}"
BACKUP_PING_URL="${BACKUP_PING_URL:-}"
RCLONE_CONFIG="${RCLONE_CONFIG:-/etc/cholokini/rclone.conf}"
export RCLONE_CONFIG

case "$BACKUP_PG_MODE" in
  docker | host) ;;
  *) die "BACKUP_PG_MODE must be docker or host" ;;
esac

need() { command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"; }
need age
need rclone
[[ -n "$BACKUP_PING_URL" ]] && need curl
if [[ "$BACKUP_PG_MODE" == "docker" || "$MODE" == "check" ]]; then
  need docker
fi
if [[ "$BACKUP_PG_MODE" == "host" ]]; then
  need pg_dump
fi

rclone_cmd() { rclone --config "$RCLONE_CONFIG" "$@"; }

if [[ "$MODE" == "check" ]]; then
  log "checking age recipient"
  printf 'cholokini-backup-probe' | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" >/dev/null ||
    die "BACKUP_AGE_RECIPIENT is not a valid age public key"

  if [[ "$BACKUP_PG_MODE" == "docker" ]]; then
    docker info >/dev/null 2>&1 || die "cannot talk to the Docker daemon"
    if ! docker image inspect "$BACKUP_PG_IMAGE" >/dev/null 2>&1; then
      log "WARN: $BACKUP_PG_IMAGE is not pulled yet; the first run will pull it"
    fi
  fi

  log "checking rclone remote $RCLONE_REMOTE:$R2_BUCKET"
  rclone_cmd lsd "$RCLONE_REMOTE:$R2_BUCKET" >/dev/null ||
    die "cannot list $RCLONE_REMOTE:$R2_BUCKET; check the remote, token, and bucket name"

  log "check OK"
  exit 0
fi

started=$SECONDS
work="$(mktemp -d "${TMPDIR:-/tmp}/cholokini-backup.XXXXXX")"
trap 'rm -rf "$work"' EXIT
dump="$work/db.dump"
encrypted="$work/db.dump.age"

log "dumping database (mode=$BACKUP_PG_MODE)"
if [[ "$BACKUP_PG_MODE" == "host" ]]; then
  pg_dump \
    --format=custom \
    --compress=9 \
    --no-owner \
    --no-privileges \
    --file "$dump" \
    --dbname "$DATABASE_URL"
else
  # Run pg_dump inside the Coolify network so the internal database hostname
  # resolves without publishing PostgreSQL on the host. The URL is passed by
  # environment, never on the command line.
  docker run --rm \
    --network "$BACKUP_DOCKER_NETWORK" \
    -e DATABASE_URL \
    "$BACKUP_PG_IMAGE" \
    pg_dump \
    --format=custom \
    --compress=9 \
    --no-owner \
    --no-privileges \
    --dbname "$DATABASE_URL" >"$dump"
fi

[[ -s "$dump" ]] || die "pg_dump produced an empty file"

log "validating dump"
if command -v pg_restore >/dev/null 2>&1; then
  pg_restore --list "$dump" >/dev/null || die "dump is not a readable pg_dump archive"
else
  docker run --rm \
    -v "$work:/backup:ro" \
    "$BACKUP_PG_IMAGE" \
    pg_restore --list /backup/db.dump >/dev/null ||
    die "dump is not a readable pg_dump archive"
fi

log "encrypting with age"
age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$encrypted" "$dump"
rm -f "$dump"

plain_bytes="$(stat -c %s "$encrypted" 2>/dev/null || stat -f %z "$encrypted")"

if [[ "$MODE" == "dry-run" ]]; then
  log "dry run OK: encrypted dump is ${plain_bytes} bytes, upload skipped"
  exit 0
fi

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
name="${BACKUP_NAME_PREFIX}-${timestamp}.dump.age"
daily="$RCLONE_REMOTE:$R2_BUCKET/$BACKUP_PREFIX/daily/$name"

# --s3-no-head avoids rclone's post-upload HEAD with ?versionId, which R2
# answers with 501; the size check below is the integrity check.
log "uploading $daily"
rclone_cmd copyto "$encrypted" "$daily" --immutable --s3-no-head

remote_bytes="$(rclone_cmd lsl "$daily" | awk 'NR == 1 { print $1 }')"
[[ "$remote_bytes" == "$plain_bytes" ]] ||
  die "upload size mismatch: local=$plain_bytes remote=${remote_bytes:-missing}"

if [[ "$(date -u +%u)" == "7" ]]; then
  weekly="$RCLONE_REMOTE:$R2_BUCKET/$BACKUP_PREFIX/weekly/$name"
  log "uploading weekly copy $weekly"
  if ! rclone_cmd copyto "$encrypted" "$weekly" --immutable --s3-no-head; then
    log "WARN: weekly copy failed; the daily copy is still valid"
  fi
fi

log "pruning daily copies older than ${BACKUP_DAILY_RETENTION_DAYS}d"
rclone_cmd delete "$RCLONE_REMOTE:$R2_BUCKET/$BACKUP_PREFIX/daily" \
  --include "*.dump.age" \
  --min-age "${BACKUP_DAILY_RETENTION_DAYS}d" ||
  log "WARN: could not prune daily copies"

log "pruning weekly copies older than ${BACKUP_WEEKLY_RETENTION_DAYS}d"
rclone_cmd delete "$RCLONE_REMOTE:$R2_BUCKET/$BACKUP_PREFIX/weekly" \
  --include "*.dump.age" \
  --min-age "${BACKUP_WEEKLY_RETENTION_DAYS}d" ||
  log "WARN: could not prune weekly copies"

if [[ -n "$BACKUP_HEARTBEAT_FILE" ]]; then
  install -d -m 0755 "$(dirname "$BACKUP_HEARTBEAT_FILE")"
  printf '%s %s\n' "$timestamp" "$daily" >"$BACKUP_HEARTBEAT_FILE.tmp"
  mv "$BACKUP_HEARTBEAT_FILE.tmp" "$BACKUP_HEARTBEAT_FILE"
fi

if [[ -n "$BACKUP_PING_URL" ]]; then
  curl -fsS --max-time 10 --retry 2 "$BACKUP_PING_URL" >/dev/null ||
    log "WARN: healthcheck ping failed"
fi

elapsed=$((SECONDS - started))
log "backup OK: $daily (${plain_bytes} bytes, ${elapsed}s)"
