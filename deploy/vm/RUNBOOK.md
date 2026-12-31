# barakahstore.org on the shared VM: runbook

Production (`main` → GitHub Environment `prod`) runs on the Vultr VM that also serves
mediguideapp.com: Ubuntu 24.04, 1 vCPU, about 1 GB RAM plus 2.4 GB swap, nginx behind Cloudflare,
certbot for TLS. Login user `arefin` (sudo asks for a password).

```text
Cloudflare ──443──> nginx (sites-enabled/barakahstore) ──> 127.0.0.1:3100  barakah-app  (the CI image)
                                                                             │
CI runner ──ssh tunnel 15432──────────────────────────────> 127.0.0.1:5432  barakah-postgres (volume pgdata)
```

Everything lives in `/opt/barakah`:

| File                                                | Written by                                           | Holds                                   |
| --------------------------------------------------- | ---------------------------------------------------- | --------------------------------------- |
| `docker-compose.yml`, `deploy.sh`, `postgres-init/` | CI, every deploy                                     | the stack definition (from this folder) |
| `.env` (600)                                        | `setup.sh` once; `deploy.sh` updates `BARAKAH_IMAGE` | image tag, Postgres passwords           |
| `app.env` (600)                                     | `setup.sh` once, from `app.env.template`             | the API's environment and secrets       |

Nothing here touches the mediguideapp.com site, its certificates or its systemd units.

## 1. Cloudflare DNS (owner, once)

In the `barakahstore.org` zone:

1. `A` record `barakahstore.org` → `149.28.157.20`, and `CNAME` `www` → `barakahstore.org`.
   Create both as **DNS only** (grey cloud) so certbot can reach the VM in step 2.
2. SSL/TLS → Overview → **Full (strict)**.
3. After step 2 has issued the certificate, switch both records to **Proxied** (orange cloud).

Three Cloudflare settings decide whether pages reach visitors as the app wrote them:

- **Rocket Loader: off** (Speed). It rewrites script tags, and the page's
  Content-Security-Policy then blocks them.
- **Email Address Obfuscation: off** (Scrape Shield). It replaces the email addresses staff read
  in `/admin` with a placeholder that a script has to undo.
- **Managed robots.txt: off** (the AI crawler settings), or check that
  `https://barakahstore.org/robots.txt` still ends with the app's `Sitemap:` line. The app serves
  its own.

## 2. Set the VM up (owner, once; safe to re-run)

From the repository root on your machine:

```sh
scp -r deploy/vm arefin@149.28.157.20:~/barakah-deploy
ssh -t arefin@149.28.157.20 'sudo bash ~/barakah-deploy/setup.sh'
```

`setup.sh` installs Docker (Ubuntu's `docker.io` + `docker-compose-v2`), adds `arefin` to the
`docker` group, creates `/opt/barakah` with fresh secrets, starts Postgres, installs the nightly
backup timer, enables the nginx site and runs certbot. If certbot fails (DNS not pointing at the VM
yet), fix step 1 and run the command it prints.

Log out and back in once afterwards so `arefin` can use Docker without sudo.

## 3. A deploy key for CI (owner, once)

```sh
ssh-keygen -t ed25519 -f ~/.ssh/barakah_deploy -N "" -C "barakah-ci"
ssh-copy-id -i ~/.ssh/barakah_deploy.pub arefin@149.28.157.20
ssh-keyscan -t ed25519 149.28.157.20      # output goes in VM_KNOWN_HOSTS below
```

A separate key from mediguide's, so either can be revoked alone.

## 4. GitHub environment `prod` (owner, once)

Settings → Environments → `prod`. **Add a required reviewer first**: the deploy job migrates the
production database.

Secrets:

| Name             | Value                                                                              |
| ---------------- | ---------------------------------------------------------------------------------- |
| `VM_HOST`        | `149.28.157.20`                                                                    |
| `VM_USER`        | `arefin`                                                                           |
| `VM_SSH_KEY`     | contents of `~/.ssh/barakah_deploy` (the private key)                              |
| `VM_KNOWN_HOSTS` | the `ssh-keyscan` line from step 3                                                 |
| `DIRECT_URL`     | `postgresql://barakah_app:<APP_DB_PASSWORD>@127.0.0.1:15432/barakah?schema=public` |

Read the password on the VM with `grep APP_DB_PASSWORD /opt/barakah/.env`. The host and port are
the runner's end of the SSH tunnel, not the VM's.

Variable (not secret): `PUBLIC_BASE_URL` = `https://barakahstore.org`.

## 5. Deploy

Push to `main`. After Verify and Publish image, the deploy job:

1. streams the image to the VM over SSH (the VM holds no registry credential);
2. copies this folder's stack files to `/opt/barakah`;
3. opens the tunnel and runs `prisma migrate deploy`, then `prisma/rls/001_enable_rls.sql`;
4. runs `deploy.sh <image>`: swaps the app container, waits for `/api/v1/health/ready`, and puts
   the previous image back if it does not answer (the job then fails);
5. checks `https://barakahstore.org/api/v1/health/ready` through Cloudflare.

## Checks

```sh
ssh arefin@149.28.157.20
cd /opt/barakah && docker compose ps
docker compose logs --tail 100 app
curl -s 127.0.0.1:3100/api/v1/health/ready
free -m                                  # the VM is small; watch swap
systemctl list-timers barakah-db-backup.timer
```

## Operations

- **Roll back:** `bash /opt/barakah/deploy.sh ghcr.io/araf488/barakah_bazaar:sha-<previous>`. The
  previous image stays on the VM after each deploy; older ones are removed. Migrations are not
  rolled back.
- **Change a setting:** edit `/opt/barakah/app.env`, then `cd /opt/barakah && docker compose up -d app`.
- **Before launch day, fill in the shop's details:** phone, email, opening hours, address,
  registered name, trade licence and DBID live in
  `web/apps/storefront/lib/policies/shopDetails.ts`. Until a phone or an email is there, the
  contact page only says that the details are coming. They ship with a normal deploy.
- **Mail to `support@barakahstore.org`** is received by Cloudflare Email Routing (Compute, Email
  Service, Email Routing) and forwarded to the shop's Gmail. Its MX, SPF and DKIM records are
  managed there; Brevo's records only send. Any other address at the domain is refused.
- **Try online payment before launch:** in `app.env` set `PAYMENT_PROVIDER=sslcommerz`,
  `PAYMENT_API_URL=https://sandbox.sslcommerz.com`, `PAYMENT_SANDBOX_ALLOWED=true`, the sandbox
  store's `PAYMENT_STORE_ID` and `PAYMENT_STORE_PASSWORD`, and `PAYMENT_FALLBACK_EMAIL`, then restart
  the app as above. Anyone can then mark an order paid with a test card, so **do not send out an
  order paid online while this is on**. Checkout tells shoppers it is a test.
- **Launch day, end the payment test first:** set the live store's id and password with
  `PAYMENT_API_URL=https://securepay.sslcommerz.com`, or `PAYMENT_PROVIDER=noop`, and
  `PAYMENT_SANDBOX_ALLOWED=false`. Otherwise the app refuses to start in the next step.
- **Launch day, open the shop to search engines:** set `SEARCH_LISTING_ENABLED=true` in `app.env`
  and restart the app as above. Check that `https://barakahstore.org/robots.txt` now ends with a
  `Sitemap:` line, then submit that sitemap in Google Search Console. Until then the shop works
  for everyone, and every page asks not to be listed. An `app.env` without the line means `false`.
- **Restore a backup:** plain dumps are in `/var/backups/barakah` (14 days, root only). Restore
  into an empty database with
  `docker exec -i barakah-postgres pg_restore -U barakah_admin -d barakah --clean < FILE`. Off the
  VM, use the encrypted copies on the owner's Mac (below).
- **Storage:** product pictures live in a Cloudflare R2 bucket and are served from the domain
  connected to it. Without `STORAGE_PROVIDER=r2` and the five `R2_*` settings in `app.env`, staff
  cannot add pictures and health reports storage as `disabled`; with only some of them the app
  refuses to start. The bucket needs a CORS rule that lets `https://barakahstore.org` send `PUT`
  with a `Content-Type` header, because the browser sends each picture straight to R2.
  Removing a picture in `/admin` deletes its file as well, so the R2 token needs **Object Read &
  Write**. Cloudflare and browsers may go on showing a copy they already hold for a few hours: to
  end that at once, purge the picture's address (Cloudflare, Caching, Configuration, Custom Purge).

## First SUPER_ADMIN (or nobody can sign in to /admin)

Every staff account comes from an invitation, and only a SUPER_ADMIN can send one. When there is
no SUPER_ADMIN able to sign in (a fresh database, or lost credentials), open one from `app.env`.
No email is sent and nothing is logged with the token, so this works while `EMAIL_PROVIDER=noop`.

1. Choose a token on your own machine:
   `openssl rand -base64 48 | tr '+/' '-_' | tr -d '='` (32 to 128 characters of `A-Za-z0-9-_`).
2. Add both lines to `/opt/barakah/app.env`, then `cd /opt/barakah && docker compose up -d app`:
   ```
   BOOTSTRAP_SUPER_ADMIN_EMAIL=you@example.com
   BOOTSTRAP_SUPER_ADMIN_TOKEN=<the token>
   ```
3. Open `https://barakahstore.org/admin/accept-invitation?token=<the token>` within 7 days, choose
   a password, then sign in at `/admin/sign-in` and enrol the authenticator app. Save the recovery
   codes it shows.
4. Delete both lines from `app.env` and restart the app again.

`docker compose logs app | grep -i bootstrap` says what start-up did. The address must not already
have an account (a customer account included): use a different address, or ask an existing
SUPER_ADMIN to change its role. A used or expired token is refused: choose a new one and restart.

## Off-site backups (owner's Mac)

Each nightly dump is also encrypted with [age](https://age-encryption.org) to the owner's public
key into `/var/backups/barakah-offsite` (14 days), and the owner's Mac pulls it daily. The VM
holds only the public key: neither the VM nor anyone who reaches it can read those copies. The
pull key can do one thing: read that folder through `rrsync -ro` (no shell, no writes, no
forwarding).

Set up once, in this order:

1. **On the Mac:** `brew install age rsync` (macOS's own `openrsync` is refused by `rrsync`).
2. **Keys on the Mac:**

   ```sh
   mkdir -p ~/.config/barakah && age-keygen -o ~/.config/barakah/backup-age-key.txt
   chmod 600 ~/.config/barakah/backup-age-key.txt
   ssh-keygen -t ed25519 -f ~/.ssh/barakah_backup -N "" -C "barakah-backup-pull"
   ```

   Save `backup-age-key.txt` in a password manager as well: without it no copy can be opened.

3. **On the VM:**

   ```sh
   scp deploy/vm/setup-offsite-backup.sh deploy/vm/db-backup.sh ~/.ssh/barakah_backup.pub arefin@149.28.157.20:~/barakah-deploy/
   ssh -t arefin@149.28.157.20 "sudo bash ~/barakah-deploy/setup-offsite-backup.sh $(grep -o 'age1[0-9a-z]*' ~/.config/barakah/backup-age-key.txt) ~/barakah-deploy/barakah_backup.pub"
   ```

   It installs `age`, stores the public key, creates the outbox, authorises the pull key read-only
   and makes the first encrypted copy.

4. **Back on the Mac:** `bash deploy/mac/install-backup-pull.sh`. It pulls now, then daily at 10:00
   and at login, into `~/Backups/barakahstore` (60 days), and shows a macOS notification if a pull
   fails or the newest copy is more than two days old. Log:
   `~/Library/Logs/barakah-backup-pull.log`.

**Restore from a Mac copy:**

```sh
age -d -i ~/.config/barakah/backup-age-key.txt ~/Backups/barakahstore/barakah-YYYY-MM-DD.dump.age > restore.dump
scp restore.dump arefin@149.28.157.20:~/
ssh arefin@149.28.157.20 'docker exec -i barakah-postgres pg_restore -U barakah_admin -d barakah --clean < ~/restore.dump && rm ~/restore.dump'
```

## Limits to know

- **Memory.** Measured locally: the app about 130 MB at rest, Postgres about 25 MB, capped at
  448 MB and 256 MB. Add Docker (about 80 MB) to mediguide's roughly 350 MB and the VM is close
  to its 955 MB. If `free -m` shows swap climbing, resize the VM to 2 GB.
- **One VM, no redundancy.** A VM outage takes both sites down; a reboot brings both back
  (`restart: unless-stopped`, enabled systemd units).
