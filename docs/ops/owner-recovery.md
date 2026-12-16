# Owner recovery (break-glass)

The admin portal has no public signup or self-service password reset. An Owner
can reset another staff member's password or 2FA from `/admin/staff`, but no
Owner can reset their own 2FA or password from the UI (self-reset is blocked).
If the last active Owner loses their authenticator or password, use the
break-glass command below on the VPS.

## What it does

`scripts/reset-owner-access.ts` runs inside the worker container (it has
`DATABASE_URL`, the app code, and `tsx`). It:

- accepts only an existing `OWNER` account;
- `--reset-2fa` clears the TOTP secret and recovery codes, forcing re-enrollment;
- `--reset-password` generates a one-time temporary password, sets
  `must_change_password=true`, clears lockout/failure counters, and reactivates
  the account;
- revokes all sessions for that Owner;
- writes an `owner.break_glass_recovery` row to `audit_log`;
- prints the temporary password once to stdout (it is never stored in plain
  text, logged by the app, or emailed).

Requires the `must_change_password` migration (`0007`) to be applied for
`--reset-password`. `--reset-2fa` works independently.

## Run on the VPS

Find the worker container for the environment (staging or production):

```bash
ssh root@144.79.218.147
docker ps --format '{{.Names}}\t{{.Image}}' | grep -i threecart
```

Run against **staging** first when validating changes (replace the email):

```bash
docker exec -it <staging-worker-container> \
  ./node_modules/.bin/tsx scripts/reset-owner-access.ts \
  --email owner@example.com --reset-2fa --reset-password
```

Production (only after approval):

```bash
docker exec -it <production-worker-container> \
  ./node_modules/.bin/tsx scripts/reset-owner-access.ts \
  --email <owner-email> --reset-2fa --reset-password
```

Use `--reset-2fa` only, `--reset-password` only, or both. Do not pass secrets
in command-line flags; the command itself generates the temporary password.
Copy the printed temporary password directly into a private channel or the
password manager, then sign in at `/admin/login`; the app forces a password
change and 2FA enrollment before the admin portal opens.

## Verify

1. `audit_log` has an `owner.break_glass_recovery` row for the Owner.
2. Old sessions are rejected (redirect to `/admin/login` / API 401).
3. Signing in with the temporary password routes to `/admin/change-password`,
   then `/admin/setup-2fa`.
4. After enrolling 2FA, `/admin` loads and `/api/v1/admin/me` returns 200.

## Staging drill (performed before production rollout)

Recorded in the rollout notes for the `fix/admin-v2` release: run the command
against a staging Owner account with `--reset-2fa --reset-password`, verify the
audit row, forced password change, and forced 2FA re-enrollment, then confirm
normal admin access is restored.

## Notes

- Do not reset the Owner's 2FA/password by editing tables by hand.
- The script deletes sessions only for the target Owner; other staff stay signed in.
- If the worker container is unavailable, the one-shot `migrator` image is not
  suitable (it has no scripts); recover the worker service from Coolify first.
