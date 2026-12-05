#!/usr/bin/env bash
#
# Restore an encrypted backup into a scratch database and prove the data is
# there. Used for the monthly drill and for Gate 2 ("restore < 2 hours").
#
#   scripts/restore-db.sh --latest --target postgresql://user:pass@host:5432/cholokini_restore
#   scripts/restore-db.sh --object db/daily/cholokini-20261205T023000Z.dump.age --target ...
#
# The target database must already exist and its name must contain "restore",
# "scratch", or "drill" unless --force is passed. This script never writes to
# the source database.
set -Eeuo pipefail
umask 077

SCRIPT="$(basename "$0")"
ENV_FILE="${BACKUP_ENV_FILE:-/etc/cholokini/backup.env}"
OBJECT=""
LATEST=0
TARGET_URL="${RESTORE_DATABASE_URL:-}"
IDENTITY="${BACKUP_AGE_IDENTITY:-/etc/cholokini/age.key}"
FORCE=0
ALLOW_EMPTY=0
RTO_BUDGET_SECONDS="${RTO_BUDGET_SECONDS:-7200}"

usage() {
  cat <<'USAGE'
Usage: restore-db.sh (--object KEY | --latest) --target URL [options]

  --object KEY          Object key inside the backup bucket, for example
                        db/daily/cholokini-20261205T023000Z.dump.age.
  --latest              Restore the newest object under <prefix>/daily.
  --target URL          Scratch database URL. Also RESTORE_DATABASE_URL.
  --identity FILE       age identity file (default: /etc/cholokini/age.key).
  --force               Allow a target name that does not look like a scratch DB.
  --allow-empty         Do not fail when products or migrations are empty.
  --rto-budget SECONDS  Fail when the drill exceeds this (default: 7200).

Runs pg_restore/psql inside BACKUP_PG_IMAGE on BACKUP_DOCKER_NETWORK, so the
host needs Docker, age, and rclone but no PostgreSQL client.
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --object)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      OBJECT="$2"
      shift 2
      ;;
    --latest)
      LATEST=1
      shift
      ;;
    --target)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      TARGET_URL="$2"
      shift 2
      ;;
    --identity)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      IDENTITY="$2"
      shift 2
      ;;
    --force)
      FORCE=1
      shift
      ;;
    --allow-empty)
      ALLOW_EMPTY=1
      shift
      ;;
    --rto-budget)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      RTO_BUDGET_SECONDS="$2"
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      printf 'unknown argument: %s\n\n' "$1" >&2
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

: "${RCLONE_REMOTE:?RCLONE_REMOTE is required}"
: "${R2_BUCKET:?R2_BUCKET is required}"
: "${TARGET_URL:?--target or RESTORE_DATABASE_URL is required}"

BACKUP_PREFIX="${BACKUP_PREFIX:-db}"
BACKUP_DOCKER_NETWORK="${BACKUP_DOCKER_NETWORK:-coolify}"
BACKUP_PG_IMAGE="${BACKUP_PG_IMAGE:-postgres:16-alpine}"
RCLONE_CONFIG="${RCLONE_CONFIG:-/etc/cholokini/rclone.conf}"
export RCLONE_CONFIG

[[ "$TARGET_URL" == postgres://* || "$TARGET_URL" == postgresql://* ]] ||
  die "target must be a postgres:// or postgresql:// URL"
[[ -r "$IDENTITY" ]] || die "cannot read age identity $IDENTITY (keep it offline; pass --identity)"

target_db() {
  local rest="${1#*://}"
  rest="${rest#*/}"
  rest="${rest%%\?*}"
  printf '%s' "$rest"
}

TARGET_DB="$(target_db "$TARGET_URL")"
[[ -n "$TARGET_DB" && "$TARGET_DB" != "$TARGET_URL" ]] || die "target URL must include a database name"

if [[ "$FORCE" -ne 1 ]]; then
  case "$TARGET_DB" in
    *restore* | *scratch* | *drill*) ;;
    *) die "refusing to restore into \"$TARGET_DB\": the name must contain restore, scratch, or drill (or pass --force)" ;;
  esac
fi

if [[ "$LATEST" -eq 1 && -n "$OBJECT" ]]; then
  die "use either --latest or --object, not both"
fi
if [[ "$LATEST" -eq 0 && -z "$OBJECT" ]]; then
  die "one of --latest or --object is required"
fi

need() { command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"; }
need age
need rclone
need docker
docker info >/dev/null 2>&1 || die "cannot talk to the Docker daemon"

rclone_cmd() { rclone --config "$RCLONE_CONFIG" "$@"; }

if [[ "$LATEST" -eq 1 ]]; then
  OBJECT="$(rclone_cmd lsf --files-only "$RCLONE_REMOTE:$R2_BUCKET/$BACKUP_PREFIX/daily" | sort | tail -n 1)"
  [[ -n "$OBJECT" ]] || die "no backups under $RCLONE_REMOTE:$R2_BUCKET/$BACKUP_PREFIX/daily"
  OBJECT="$BACKUP_PREFIX/daily/$OBJECT"
fi

started=$SECONDS
work="$(mktemp -d "${TMPDIR:-/tmp}/cholokini-restore.XXXXXX")"
trap 'rm -rf "$work"' EXIT

remote="$RCLONE_REMOTE:$R2_BUCKET/$OBJECT"
log "downloading $remote"
rclone_cmd copyto "$remote" "$work/db.dump.age"
[[ -s "$work/db.dump.age" ]] || die "downloaded object is empty"

log "decrypting with $IDENTITY"
age --decrypt --identity "$IDENTITY" --output "$work/db.dump" "$work/db.dump.age"

log "validating archive"
docker run --rm -v "$work:/backup:ro" "$BACKUP_PG_IMAGE" pg_restore --list /backup/db.dump >/dev/null ||
  die "archive is not a readable pg_dump file"

log "restoring into $TARGET_DB"
docker run --rm \
  --network "$BACKUP_DOCKER_NETWORK" \
  -v "$work:/backup:ro" \
  "$BACKUP_PG_IMAGE" \
  pg_restore \
  --clean \
  --if-exists \
  --exit-on-error \
  --no-owner \
  --no-privileges \
  --dbname "$TARGET_URL" \
  /backup/db.dump

query() {
  docker run --rm \
    --network "$BACKUP_DOCKER_NETWORK" \
    "$BACKUP_PG_IMAGE" \
    psql "$TARGET_URL" -tAc "$1"
}

log "checking restored data"
migrations="$(query "select count(*) from drizzle.__drizzle_migrations" 2>/dev/null || true)"
products="$(query "select count(*) from products" 2>/dev/null || true)"
orders="$(query "select count(*) from orders" 2>/dev/null || true)"
ledger="$(query "select count(*) from stock_ledger" 2>/dev/null || true)"
size="$(query "select pg_size_pretty(pg_database_size(current_database()))" 2>/dev/null || true)"

[[ -n "$migrations" && "$migrations" -gt 0 ]] || die "drizzle migrations are missing from the restored database"
if [[ "$ALLOW_EMPTY" -eq 0 ]]; then
  [[ -n "$products" && "$products" -gt 0 ]] || die "products table is empty; pass --allow-empty for a schema-only drill"
fi

elapsed=$((SECONDS - started))
log "restored: migrations=$migrations products=${products:-?} orders=${orders:-?} stock_ledger=${ledger:-?} size=${size:-?}"
log "RTO ${elapsed}s (budget ${RTO_BUDGET_SECONDS}s)"

if [[ "$elapsed" -gt "$RTO_BUDGET_SECONDS" ]]; then
  die "restore exceeded the RTO budget"
fi
log "restore drill OK"
