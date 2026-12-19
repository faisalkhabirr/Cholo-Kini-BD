# Backups and restore

> **Names are frozen on purpose.** `/etc/cholokini`, `/opt/cholokini`,
> `cholokini-backup.*`, the `cholokini-backups` bucket and the
> `cholokini_backup` role kept the pre-rename name after the move to
> ThreeCart. They are internal only. Do not rename them during the brand
> migration; a typo here is silent data loss.

Status (2026-12-08 Asia/Dhaka): the staging VPS backup path is live end to end.
`cholokini-backups` is a private bucket with a bucket-scoped token,
`/etc/cholokini/rclone.conf` is root `0600`, the healthchecks.io ping URL is
configured, and the first real upload and a restore **from R2** passed. The
drill restored the `20:09:47Z` object in **9 s**: 6 migrations, 8 products, 7
ledger rows, 1 user, 20 MB. The first unattended timer run fired at
`20:34:32Z` on 2026-12-07 and passed in **7 s**, producing
`cholokini-20261207T203434Z.dump.age`, updating the heartbeat, and pinging
healthchecks.

> **Key custody warning.** The usable age key is the one created
> `2026-12-07T02:27:45Z` (public key `age1wua…`). As of 2026-12-08 its only copy
> is `~/.config/cholokini/age.key` on the owner's machine. Move it to offline
> storage and keep a second copy; without it the backups cannot be restored.

The five objects uploaded before `20:07Z` on 2026-12-07 were encrypted to an
earlier age recipient whose private key was not retained. They are
unrecoverable and will age out under the 30-day retention; do not use them for
a drill. The `20:07:28Z` and later objects use the offline key above.

Outstanding: UptimeRobot monitors and the Sentry DSN (see
`docs/ops/monitoring.md`).

Installed state (2026-12-13):

| Component | State |
|---|---|
| `age`, `rclone` | installed on the host (`rclone` 1.60.1) |
| `cholokini_backup` role | exists, `login`, granted `pg_read_all_data` |
| age keypair | public key in both env files; private key held offline at `~/.config/cholokini/age.key` on the owner's machine (verified to match the recipient on 2026-12-13) |
| `/etc/cholokini/backup.env` | root-owned, mode `0600`; one `BACKUP_PING_URL`; staging database `postgres` |
| `/etc/cholokini/backup-prod.env` | root-owned, mode `0600`; production database `threecart`; prefix `db/prod` |
| `/opt/cholokini` scripts and units | installed; `cholokini-backup.timer` and `threecart-backup.timer` enabled and started. Reference unit files for both live in `deploy/systemd/` |
| `/etc/cholokini/rclone.conf` | present, root-owned, mode `0600` |
| `cholokini-backups` bucket | private; bucket-scoped token with Object Read & Write |
| `BACKUP_PING_URL` | configured for staging; production uses its own heartbeat file |

## What runs

- `cholokini-backup.timer` fires `cholokini-backup.service` every night at
  02:30 Asia/Dhaka, with `Persistent=true` so a missed run happens after boot.
- `threecart-backup.timer` fires `threecart-backup.service` at 03:00
  Asia/Dhaka against `/etc/cholokini/backup-prod.env` (database `threecart`,
  prefix `db/prod`, objects named `threecart-…`, separate heartbeat
  `/var/lib/cholokini-backup/last-success-prod`). The two runs never overlap,
  and pruning is scoped to its own prefix.
- `scripts/backup-db.sh` runs on the VPS host. `pg_dump` runs inside a
  `postgres:16-alpine` container attached to the Coolify network, so the
  database stays internal and nothing is published on port 5432.
- The dump is validated with `pg_restore --list`, encrypted with `age` on the
  host, uploaded with `rclone`, and its remote size is compared with the local
  size before the run is considered successful.
- Uploads pass `--s3-no-head`. Without it, rclone 1.60.1 sends a
  `HEAD …?versionId=` after the PUT; R2 answers `501 Not Implemented` and
  rclone retries the upload. The size check after the upload is the integrity
  check.
- Objects: `db/daily/cholokini-<UTC timestamp>.dump.age`, plus a Sunday copy
  under `db/weekly/`. Daily copies are kept 30 days, weekly copies 84 days
  (30 daily + 12 weekly).
- The heartbeat file and the healthchecks.io ping are updated only after a
  verified upload.

Why systemd and not pg-boss: the backup must still run when the app, the
worker, or pg-boss is down. This is the same reason it does not live in
`src/server/jobs`.

RPO is 24 hours. RTO target is under 2 hours, proven by the drill below.

## Setup (one time)

### 1. Bucket and token

Create a Cloudflare R2 bucket named `cholokini-backups`, separate from the
media bucket. Create an R2 API token scoped to **only that bucket** with
**Object Read & Write**. Do not reuse the media token.

### 2. Database role

Use a dedicated read-only role, not the application or superuser role:

```sql
create role cholokini_backup login password '<generated>';
grant pg_read_all_data to cholokini_backup;
```

Run it against the application database, for example:

```bash
docker ps --format '{{.Names}}' | grep -i postgres
docker exec -it <postgres-container> psql -U postgres -d postgres
```

Generate the password with `openssl rand -base64 24`. `pg_read_all_data`
requires PostgreSQL 14+; staging and production are 16. If row-level security
is added later, grant `bypassrls` to this role or the dump will silently omit
rows the role cannot see.

### 3. Encryption key

```bash
install -d -m 0700 /etc/cholokini
age-keygen -o /etc/cholokini/age.key
age-keygen -y /etc/cholokini/age.key   # prints the public key
```

Copy `/etc/cholokini/age.key` to offline storage (password manager or an
encrypted USB stick) and keep the public key in the env file. Without the
private key, the backups cannot be restored by anyone, including you. Before
the first backup, confirm that `age-keygen -y /etc/cholokini/age.key` prints
exactly the value in `BACKUP_AGE_RECIPIENT`.

### 4. rclone remote

Run this on the VPS so the secret never enters shell history or a command line:

```bash
read -rp 'R2 account ID: ' R2_ACCOUNT_ID
read -rsp 'R2 access key ID: ' R2_ACCESS_KEY_ID; echo
read -rsp 'R2 secret access key: ' R2_SECRET_ACCESS_KEY; echo
umask 077
cat > /etc/cholokini/rclone.conf <<EOF
[r2]
type = s3
provider = Cloudflare
access_key_id = $R2_ACCESS_KEY_ID
secret_access_key = $R2_SECRET_ACCESS_KEY
endpoint = https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com
no_check_bucket = true
EOF
unset R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY
chmod 600 /etc/cholokini/rclone.conf
```

`no_check_bucket=true` avoids a failed `HeadBucket` when the token is scoped to
a single bucket.

### 5. Packages and files

```bash
apt-get update && apt-get install -y age rclone
install -d -m 0755 /opt/cholokini
# copy the repository (or at least scripts/, deploy/, docs/ops/) to /opt/cholokini
install -m 0644 /opt/cholokini/deploy/systemd/cholokini-backup.service /etc/systemd/system/
install -m 0644 /opt/cholokini/deploy/systemd/cholokini-backup.timer /etc/systemd/system/
systemctl daemon-reload
```

### 6. Configuration

Create `/etc/cholokini/backup.env`, owned by root with mode `0600`:

```bash
DATABASE_URL=postgresql://cholokini_backup:<password>@<db-host>:5432/postgres
BACKUP_AGE_RECIPIENT=age1...
RCLONE_REMOTE=r2
R2_BUCKET=cholokini-backups
BACKUP_HEARTBEAT_FILE=/var/lib/cholokini-backup/last-success
BACKUP_PING_URL=https://hc-ping.com/<uuid>
RCLONE_CONFIG=/etc/cholokini/rclone.conf
```

`<db-host>` is the host already used by the application's `DATABASE_URL`; copy
it from Coolify and swap only the role and password. Verify the network name:

```bash
docker network ls | grep -i coolify
```

The default `BACKUP_DOCKER_NETWORK=coolify` must match. Values are sourced by
bash, so quote any value that contains spaces or `#`.

### 7. First run

```bash
/opt/cholokini/scripts/backup-db.sh --check
systemctl enable --now cholokini-backup.timer
systemctl start cholokini-backup.service
journalctl -u cholokini-backup.service -n 50 --no-pager
rclone --config /etc/cholokini/rclone.conf lsf r2:cholokini-backups/db/daily
```

`--check` validates the age recipient, the rclone credentials, and the Docker
daemon without dumping anything. `--dry-run` dumps and encrypts but does not
upload.

## Restore drill

Gate 2 requires a restore into a scratch database in under two hours. Run the
drill monthly and before launch.

```bash
# 1. Recreate an empty scratch database owned by the restoring role. Do this
#    before every drill: pg_restore --clean cannot clean a previously restored
#    pg-boss partition set. Never run these drops against the app database.
docker ps --format '{{.Names}}' | grep -i postgres
docker exec -it <postgres-container> psql -U postgres \
  -c 'DROP DATABASE IF EXISTS cholokini_restore WITH (FORCE)'
docker exec -it <postgres-container> psql -U postgres \
  -c 'CREATE DATABASE cholokini_restore OWNER <restore-role>'

# 2. Copy the age identity from offline storage, restore the newest backup,
#    then shred the copy.
install -m 0600 /path/from/offline/age.key /root/cholokini-age.key
TARGET='postgresql://<restore-role>:<password>@<db-host>:5432/cholokini_restore'
BACKUP_ENV_FILE=/etc/cholokini/backup.env \
  /opt/cholokini/scripts/restore-db.sh \
  --latest \
  --identity /root/cholokini-age.key \
  --target "$TARGET"
shred -u /root/cholokini-age.key
```

The scratch database must be owned by the role in the target URL, or that role
needs `CREATE` on the database; otherwise `pg_restore` fails with
`permission denied for database`. The script refuses a target whose name does
not contain `restore`, `scratch`, or `drill` unless `--force` is passed,
restores with `--exit-on-error`, and prints migration/product/order/ledger
counts plus the elapsed RTO. It fails if migrations are missing, if products
are empty (override with `--allow-empty` for a schema-only drill), or if the
RTO exceeds 7200 seconds.

Record each drill:

| Date | Object | Size | RTO | Counts | Result |
|---|---|---|---|---|---|
| 2026-12-07 | local-remote drill dump (R2 pending) | 1.2 MB encrypted | 8 s | migrations 6, products 8, orders 0, ledger 7, 19 MB | pass — pipeline only, not an R2 drill |
| 2026-12-08 | `db/daily/cholokini-20261207T200947Z.dump.age` | 1.4 MB encrypted | 9 s | migrations 6, products 8, orders 0, ledger 7, users 1, 20 MB | **pass — real R2 download, decrypt, and restore** |
| 2026-12-13 | `db/prod/daily/threecart-20261212T231715Z.dump.age` | 168 KB encrypted | 12 s | products 7, orders 0, users 1, categories 4, ledger 7, settings 15, rates 64 | **pass — production drill: real R2 download, decrypt, restore into a throwaway PG16 container, exact row-count match; key shredded after** |

Drill notes (2026-12-08):

- The first R2 attempt failed with `age: error: no identity matched any of the
  recipients`. The env had an earlier recipient whose private key was not
  retained. It was changed to the key we hold, and a fresh backup was taken
  before the successful drill.
- The second attempt failed with `permission denied for database`: the scratch
  DB was owned by `postgres` while the target role was `cholokini_backup`.
  Recreating it with the correct owner fixed it.
- The VPS copy of the key was shredded after the drill; `shred -u` is not a
  guarantee on every filesystem, so treat the host as having held the key.

Drop the scratch database afterwards:

```bash
docker exec -it <postgres-container> dropdb -U <owner> cholokini_restore
```

For a real disaster, the same script works against a fresh database. The age
identity must be retrieved from offline storage first.

## Monitoring

- `BACKUP_PING_URL` (healthchecks.io) is pinged only after the upload size
  check passes. The check is configured for a 26-hour period so a missing
  nightly run alerts.
- The heartbeat file is `/var/lib/cholokini-backup/last-success`. Anything
  older than 26 hours means the last run failed.
- Journal: `journalctl -u cholokini-backup.service --since -7d`.
- Quick freshness check from any machine with the rclone config:

```bash
rclone lsl r2:cholokini-backups/db/daily | sort -k2 | tail -3
```

## Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| `cannot read /etc/cholokini/backup.env` | wrong owner/mode or `BACKUP_ENV_FILE` | `chown root:root`, `chmod 600` |
| `missing required command: age` | packages not installed | `apt-get install -y age rclone` |
| `cannot list r2:...` | token, bucket, or endpoint wrong | re-run `rclone lsd r2:cholokini-backups` as root |
| `pg_dump: error: connection to server ...` | database host not resolvable on the network | check `BACKUP_DOCKER_NETWORK` against `docker network ls`; confirm the app URL host |
| `dump is not a readable pg_dump archive` | truncated dump or disk full | check `df -h /tmp`, re-run manually |
| `upload size mismatch` | interrupted upload | re-run; check R2 bucket permissions |
| `WARN: could not prune` | token lacks delete permission | token needs Object Read & Write |
| `501 Not Implemented` after upload | rclone versioned HEAD on R2 | keep `--s3-no-head`; upgrade rclone if it returns |
| `age: error: no identity matched any of the recipients` | `BACKUP_AGE_RECIPIENT` does not match the identity | use the key whose public key is in `backup.env`; re-run a drill after any key change |
| `permission denied for database` during restore | scratch DB owner is not the restore role | recreate with `OWNER <restore-role>` or `ALTER DATABASE … OWNER TO` |

## Security

- Backups contain customer names, phones, addresses, and order history. The
  bucket is private; objects are encrypted with age before they leave the VPS.
- `/etc/cholokini/backup.env` and `rclone.conf` are `0600` root-only. The age
  private key is kept offline; only the public key is on the server. The current
  only copy is `~/.config/cholokini/age.key` on the owner's machine — move it to
  offline storage and keep a second copy.
- The R2 token is scoped to the backup bucket only. Rotate it if the VPS is
  rebuilt.
- The script never prints `DATABASE_URL`, the age key, or the R2 secret.
