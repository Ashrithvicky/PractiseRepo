# Local setup

Use synthetic/demo data only. This setup is for local evaluation, not public hosting.

## Prerequisites

- Node 24 LTS or newer, npm and a local PostgreSQL server.
- A terminal in the `pgplatform` directory.
- The prototype binds to loopback only; testing on a phone requires a separately secured deployment. Local HTTP is not safe for real data.

## Start the prototype

```powershell
npm ci
$env:DATABASE_URL = 'postgresql://staydesk_dev@127.0.0.1:55432/staydesk_dev'
$env:PGPASSFILE = Join-Path (Get-Location) 'data\postgres-dev-secrets\pgpass.conf'
$env:JWT_SECRET = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
$env:STAYDESK_DEMO_SEED = 'false'
npm run dev
```

Start the local PostgreSQL cluster first as described below. The application uses the `staydesk_app_dev` schema in `staydesk_dev`; it is already initialized with synthetic data on this machine. On a fresh dedicated `staydesk_dev` database, with `DATABASE_URL` and `PGPASSFILE` set, run `npm run db:app:init` once before starting the app. It creates the schema and sample data and refuses an existing schema. It does not import the old SQLite data. If initialization fails, inspect the schema before retrying; do not remove an existing schema containing data.

Open `http://localhost:5173` on the same machine. Vite proxies `/api` to the PostgreSQL-backed Express server at `http://localhost:5000`. Restart any previously running API process after switching versions.

| Role | Demo email | Demo password |
| --- | --- | --- |
| Owner | owner@staydesk.in | Owner@123 |
| Tenant | arun@staydesk.in | Tenant@123 |
| Super admin | superadmin@staydesk.in | SuperAdmin@123 |

These are public demonstration credentials. Never expose this seeded instance to the internet or use it for customer data. Disabling the flag later does not remove existing demo accounts.

### Product-owner prototype and existing demo organizations

The separate owner website is available at `http://localhost:5173/owner.html` while Vite is running, or `http://localhost:5000/owner.html` from the built application. Both use the same PostgreSQL API. It is read-only and shows organization and staff names and counts of active resident records, not client names. Billing, offers, measured infrastructure costs, account provisioning and permanent deletion are not implemented. Do not expose it or use real data: platform-owner login has no MFA, and transport and database encryption are incomplete.

After upgrading an existing synthetic demo schema, with `DATABASE_URL` and `PGPASSFILE` set as above, run `npm run db:demo:organization`. It assigns only the existing demo owner and super-admin accounts and their unassigned properties, and refuses conflicting assignments. Fresh demo seeds already have this assignment. Other existing accounts and properties are not automatically assigned. Restart every older API process: old code continues to grant super-admins broad property access.

Create a separate **development-only** product-owner account after choosing an email and strong, unique password. Never use these credentials for production or place them in a repository or a `VITE_` variable. In PowerShell, with the database environment set:

```powershell
$env:STAYDESK_OWNER_EMAIL = 'replace-with-your-development-email@example.invalid'
$secret = Read-Host 'Development product-owner password' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $env:STAYDESK_OWNER_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  npm run db:demo:owner
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Remove-Item Env:\STAYDESK_OWNER_PASSWORD -ErrorAction SilentlyContinue
}
```

The password must contain at least 12 characters and at most 72 UTF-8 bytes. The command creates an account only in the dedicated local development schema and fails on duplicate email. The password is temporarily present in the child process environment; use only a trusted local machine. This is not a production account-provisioning process.

The server reads `PORT`, `DATABASE_URL`, `PGPASSFILE`, `JWT_SECRET` and `STAYDESK_DEMO_SEED` from its process environment. The optional `STAYDESK_APP_SCHEMA` defaults to `staydesk_app_dev`; only that schema and uniquely named test schemas are accepted. Migrations run on startup. A JWT secret of at least 32 characters is required. Keep a generated secret private and stable between restarts if sessions should remain valid. `.env.production` is read by Vite for client build settings, **not** automatically loaded into the Node server process. There is no customer account provisioning flow; the product-owner command above is development-only.

Sign-out revokes the current server session when the server is reachable. The app keeps the access token in memory only, removes the old stored token, and requires sign-in again after a reload or 30 minutes. If revocation fails, the app clears its local session and warns that the server session can remain valid until expiry. Checkout revokes a linked resident's sessions and prevents new requests and access to current roommates and notices; residents can sign back in to see their own records. Creating a resident record does not create or link an account. Existing accounts previously created with a shared default password are not reset automatically and must not be used for real customers.

In the prototype profile, users can save their name and phone; residents with one linked tenant record can also save or clear their emergency phone. Email changes and account deletion requests are not implemented. If multiple tenant records are linked to one account, profile updates fail until an administrator resolves the ambiguous links. Changing a password requires the current password and a different new password of at least 12 characters and at most 72 UTF-8 bytes. A successful change revokes all sessions for that account, requiring a new sign-in. Local HTTP is for synthetic data only.

Sign-in has a per-process limit of 20 attempts per fixed minute per connection IP. Behind a reverse proxy, connections can share a budget; public deployment needs edge rate limits, a verified proxy configuration, and abuse protection for password changes.

## Build and run the web bundle

```powershell
npm run build
npm start
```

The second command serves the API under `/api`, the app at `http://localhost:5000/`, and the product-owner portal at `http://localhost:5000/owner.html`. `npx tsc --noEmit` checks both client and server types; `npm run build` alone builds the frontend but is not a TypeScript check.

With `STAYDESK_TEST_DATABASE_URL` and `PGPASSFILE` configured as below, run the focused authorization checks with `node --experimental-strip-types --test tests\authorization.test.mjs`.

## Continuous integration

The GitHub Actions CI workflow installs the lockfile dependencies on Node 24, checks TypeScript, builds both web interfaces, and runs the Node suites with coverage reporting. It starts an isolated PostgreSQL 16 service with disposable CI-only credentials and requires OpenSSL so that the PostgreSQL integration and HTTPS handshake tests run rather than skip. It also exercises both built sites in Playwright Chromium against disposable PostgreSQL schemas. Separate jobs build the shared Docker image and sync Capacitor and build an Android debug APK using JDK 21 and Android API 36.

The workflow uploads a debug APK as an artifact for seven days. Set the GitHub Actions repository variable `STAYDESK_DEMO_API_URL` to the device-reachable HTTPS API URL ending in `/api` before building it; this value is public in the APK. Without it, the native app shows a configuration warning. On pushes to the repository's default branch, the image is published to GitHub Container Registry after the test job passes. Other branches and pull requests build without publishing. CI does not deploy to the VM, build or sign an iOS app, sign a production Android release, test real devices, enforce a repository-wide coverage threshold, or establish production readiness. To run equivalent tests locally, set `STAYDESK_TEST_DATABASE_URL` and `PGPASSFILE` for the dedicated test database as described below, set `STAYDESK_TEST_OPENSSL` to an installed OpenSSL executable, then run `node --experimental-strip-types --experimental-test-coverage --test tests\*.test.mjs`. Never point the tests at a production database.

With the same test database configuration, run `npm run build`, `npx playwright install chromium`, and `npm run test:browser`. The browser suite launches its own loopback API and serves the built pages; do not start a development server for it.

## Local HTTPS

The prototype can serve its built web app and API over HTTPS on loopback. A development-only self-signed certificate and private key were created in the Git-ignored `data\local-tls` directory, restricted to the current Windows user. They are not for deployment. From the project directory:

```powershell
npm run build
$env:DATABASE_URL = 'postgresql://staydesk_dev@127.0.0.1:55432/staydesk_dev'
$env:PGPASSFILE = Join-Path (Get-Location) 'data\postgres-dev-secrets\pgpass.conf'
$env:JWT_SECRET = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
$env:STAYDESK_DEMO_SEED = 'false'
$env:STAYDESK_TLS_KEY_FILE = Join-Path (Get-Location) 'data\local-tls\localhost-key.pem'
$env:STAYDESK_TLS_CERT_FILE = Join-Path (Get-Location) 'data\local-tls\localhost-cert.pem'
npm start
```

In another terminal, verify the certificate and endpoint without disabling verification:

```powershell
curl.exe --fail --cacert data\local-tls\localhost-cert.pem https://127.0.0.1:5000/api/health
```

The self-signed certificate is not trusted by browsers by default. Do not bypass browser certificate warnings; a trusted local development certificate and appropriate trust configuration are needed for browser testing. Both TLS file variables must be present or startup fails. `npm run dev` uses an HTTP Vite proxy and is not the HTTPS workflow. This setup does not encrypt the databases or establish TLS to PostgreSQL. The prototype explicitly refuses `NODE_ENV=production`.

The local HTTPS integration test generates a temporary certificate using OpenSSL and an isolated PostgreSQL schema. Set `STAYDESK_TEST_OPENSSL` to the OpenSSL executable and `STAYDESK_TEST_DATABASE_URL` and `PGPASSFILE` as below, then run `node --experimental-strip-types --test tests\https.test.mjs`; without OpenSSL or the database URL, the HTTPS handshake test is skipped.

## Encrypted property exports

The owner Backup & Export screen encrypts the current property JSON export in the browser using AES-256-GCM and a key derived from the entered passphrase with PBKDF2-SHA-256 (600,000 iterations and a fresh random salt). A fresh random nonce is used for each export. Choose a strong, unique passphrase of at least 12 characters and keep it separately from the `.staydesk` file. The app does not save it: a lost passphrase cannot be recovered. Back up the passphrase securely; encryption cannot compensate for a weak or reused passphrase.

Use **Recover an export** and the same passphrase to download decrypted JSON. This creates a plaintext file: protect and delete it when no longer needed. There is no automatic database restore. Exports are limited to 16 MiB before encryption and omit some data, including complaints, notices, stay requests and accounts; they are not complete disaster-recovery backups.

This feature requires Web Crypto in a secure context, such as HTTPS or `localhost`. The current API sends the export to the browser as plaintext and is protected only when the connection itself uses HTTPS. Local PostgreSQL files, database logs, any old SQLite files, old downloads and direct API exports remain unencrypted. Do not use real personal data in this prototype.

Run the cryptography tests with `npm run test:backup`.

## PostgreSQL backend foundation

The active application's PostgreSQL routes and schema are in `server\postgres`; they use numeric IDs compatible with the current UI. The older `server-next` foundation is separate and does not serve that UI. Both listen only on `127.0.0.1`; production mode is deliberately disabled. A dedicated PostgreSQL development cluster has been initialized in `data\postgres-dev-19`, listening on `127.0.0.1:55432`, with a `staydesk_dev` database. Its separate password file is `data\postgres-dev-secrets\pgpass.conf`, restricted to the current Windows user. Do not share or commit this file.

This cluster uses a development superuser and is **not encrypted**; use synthetic data only. It is not a production configuration. The server is a separate process and is not automatically started when Windows restarts. If it is not already running, start it in its own PowerShell window:

```powershell
& 'C:\Postgress\bin\postgres.exe' -D (Join-Path (Get-Location) 'data\postgres-dev-19') -p 55432 -h 127.0.0.1
```

In another terminal, from the project directory:

```powershell
$env:DATABASE_URL = 'postgresql://staydesk_dev@127.0.0.1:55432/staydesk_dev'
$env:PGPASSFILE = Join-Path (Get-Location) 'data\postgres-dev-secrets\pgpass.conf'
npm run db:migrate
$env:STAYDESK_TEST_DATABASE_URL = $env:DATABASE_URL
npm run test:backend
npx tsc --noEmit
```

The development backend only accepts local PostgreSQL URLs without query parameters; supply the password via `PGPASSFILE`, not the URL. Migrations create the organization/property authorization, room/bed, notice and expense tables; they do not migrate SQLite data or seed accounts. The PostgreSQL test creates and removes a uniquely named temporary schema in the specified test database. Without `STAYDESK_TEST_DATABASE_URL`, that integration test is skipped. Use a dedicated test database, never a production database.

Migration 006 also creates resident profiles, bed assignments, manual rent payments, complaints and requests. Foreign keys constrain these records to their property and organization; active assignments are unique by resident and bed. The database prevents maintenance and active assignment from overlapping. The schema alone does not provide complete resident APIs, synchronize checkout with access, or connect the existing UI.

To insert a small synthetic dataset into the dedicated local `staydesk_dev` database, with `DATABASE_URL` and `PGPASSFILE` set as above, run:

```powershell
npm run db:seed:demo
```

The command applies migrations and refuses to seed if any organization already exists; it never reads or imports SQLite. It is disabled in production mode. The seed includes placeholder identity subjects, not working Keycloak accounts, so it cannot yet be used to sign into the app. The local development database has already been seeded once; repeat runs are intentionally refused.

In the separate foundation, HTTP handlers depend on `server-next\storage.ts`; `server-next\postgresStorage.ts` provides its PostgreSQL adapter. The active application's routes use authentication, read and write persistence interfaces assembled in `server\postgres\persistence.ts`, with PostgreSQL implementations. Replacing PostgreSQL requires another adapter implementing those contracts, database-specific startup and migrations, data migration, and equivalent authorization and concurrency tests. Every adapter must enforce authorization within each data operation and preserve atomicity and concurrent bed-assignment rules; an earlier route-level access check alone is not sufficient. A second adapter has not been implemented.

The remaining backend unit tests can run without PostgreSQL or Keycloak:

```powershell
Remove-Item Env:\STAYDESK_TEST_DATABASE_URL -ErrorAction SilentlyContinue
npm run test:backend
npx tsc --noEmit
```

Once a local Keycloak server and realm are configured, set the exact realm issuer and the intended **API** audience in the process environment, then start:

```powershell
$env:KEYCLOAK_ISSUER = 'http://127.0.0.1:8080/realms/staydesk'
$env:KEYCLOAK_AUDIENCE = 'staydesk-api'
npm run dev:backend
```

For this development workspace, portable Keycloak 26.8.2 and Temurin JDK 25 were downloaded, checksum-verified and extracted under the Git-ignored `data\local-runtime` directory without changing the system Java installation. A temporary loopback-only Keycloak development instance was started to verify its issuer and public keys, then stopped and its synthetic test database removed. This did not configure a persistent realm, administrator, application client or login. Development-mode Keycloak and its embedded database are not a production identity setup.

`BACKEND_PORT` is optional and defaults to `5100`. The Keycloak realm must sign access tokens with RS256 and include `staydesk-api` (or your chosen audience) in the access token audience; configure an appropriate audience mapper on Keycloak. Use a distinct API audience, not the public login client ID. The issuer must exactly match the `iss` claim. No credentials or private keys belong in these variables.

`GET http://127.0.0.1:5100/api/health` checks the process. `/api/ready` returns 503 when the latest migration or identity-provider keys are unavailable. `/api/session` accepts a Keycloak bearer access token and returns its verified subject; `/api/properties` and `/api/properties/:id` return only properties accessible to that subject. Organization owners and assigned property admins can list and create rooms at `/api/properties/:id/rooms`. Creation accepts `roomNumber`, integer `floor`, integer `capacity` (1–12), nonnegative `rentPerBed` (at most two decimal places), `roomType` and boolean `hasBathroom`; it creates the corresponding vacant beds atomically. Duplicate room numbers return 409. At `/api/properties/:id/notices`, owners and assigned admins can list and create notices (`title`, `message` and `priority` of `normal`, `high` or `urgent`); active residents can list them. Inaccessible properties return 404. These new endpoints are not yet a replacement for the existing UI's workflows. Invalid tokens return 401 and identity-provider failures return 503. Do not pass real tokens in shell history or logs. Keycloak and the browser/mobile PKCE login are not provisioned or integrated yet; actual interoperability still needs testing against the chosen Keycloak setup.

Owners and assigned admins can list and create expenses at `/api/properties/:id/expenses`, and delete them at `/api/properties/:id/expenses/:expenseId`. Creation accepts nonempty `category` (up to 100 characters), `note` (up to 1,000 characters), a valid `date` (`YYYY-MM-DD`), and a positive numeric `amount` up to 99,999,999.99 with at most two decimal places. Listing optionally filters by `period=YYYY-MM`; deletion returns 204 on success, or 404 for a missing or inaccessible expense. Creation and deletion atomically record the subject, property, expense ID, action and time in `expense_audit`. Only test data is appropriate: deletion is permanent, the audit does not retain expense details, and audit access, tamper resistance and retention are not implemented.

The new property endpoints use PostgreSQL memberships, but there is no membership-provisioning API or application integration yet. They do not protect the existing prototype routes. No database or backup encryption, TLS, or secure native token storage is provided by this foundation yet.

For a separately hosted API, set `VITE_API_URL` to its full HTTPS API URL (including `/api`) when building the client. A `VITE_` variable is embedded in the web bundle and is public: never put credentials or encryption keys in it. The API must explicitly allow the app's origin when CORS is hardened.

## Android and iOS development

The `android/` and `ios/` projects use Capacitor with the temporary identifier `com.staydesk.pgmanager`. Confirm the final identifier before publishing. The same React code is used for web and native apps. The generated native icons and splash images use the existing files in `assets/`.

```powershell
npm run test:mobile
npm run mobile:sync
npm run mobile:android
```

`mobile:sync` builds the web bundle and copies it into both native projects. Run it after web or Capacitor configuration changes. `mobile:assets` regenerates native icons and splash screens. `mobile:android` opens Android Studio; Android builds require Android Studio, an SDK including API 36, and JDK 21. For iOS, on a Mac with Xcode run `npm ci`, `npm run mobile:sync` and `npm run mobile:ios`. A Mac, Xcode, Apple signing/provisioning and an Apple developer account are required for an iOS device build and distribution.

For an Android debug APK, with JDK 21 and the SDK configured:

```powershell
Set-Location android
.\gradlew.bat assembleDebug
Set-Location ..
```

The output is `android\app\build\outputs\apk\debug\app-debug.apk`. A debug APK is for local testing, not store release.

Before syncing, set the build-time variable `VITE_API_URL` to the real, device-reachable HTTPS API URL ending in `/api`, with no trailing slash:

```powershell
$env:VITE_API_URL = 'https://api.example.com/api'
npm run mobile:sync
```

Replace the example with your own **secure** backend; no real backend has been provisioned yet. A device's `localhost` refers to the device itself, not this computer. The native app rejects missing, HTTP, malformed and bundled placeholder API URLs and displays a setup warning. The backend must allow the native app's configured origin when CORS is restricted. `VITE_` variables are public; never include secrets.

Do not use the generated applications for real customer data: the current backend lacks verified encryption and production authentication. Android backup and cleartext HTTP are disabled, and the app no longer persists bearer tokens. If persistent login is added, use an OS-backed credential store for refresh credentials and implement revocation/rotation. Test startup, connectivity, safe areas, forms, downloads and authentication on real Android and iOS devices. Signed store packages and privacy disclosures are separate release steps.

## Preliminary InstaBox demo

The provided `Dockerfile`, `deploy/compose.demo.yaml` and scripts are for a **synthetic-data-only private demo**, not production. They have not been run on InstaBox or validated with Docker in this workspace. The API still rejects `NODE_ENV=production`; demo credentials are public and login, authorization, rate limiting, native token storage and operational controls are not ready for public use. Do not publish the database port or use real personal data.

If the InstaBox kernel lacks dm-crypt, the existing encrypted local-database stack cannot run. See **Local unencrypted Docker demo** or **Managed PostgreSQL demo** below for separate options; do not disable its LUKS guard or format the existing disk.

The documented InstaBox default Linux machine includes Docker and a persistent `/data` disk; templates and plans differ. Confirm Docker Compose, `findmnt`, `mountpoint`, `lsblk`, `cryptsetup`, and kernel dm-crypt support on your actual machine. InstaBox's published web port provides an HTTPS URL; its proxy forwards traffic to the machine over HTTP. The supplied stack uses HTTP on the host/container network and does **not** encrypt PostgreSQL connections between containers. Its published application port is bound only to host loopback. A private InstaBox port is recommended for a browser demo, but its access cookie or token must also work with the Android WebView and the application's bearer-token header; that integration has not been implemented or tested. Do not expose this prototype publicly as a workaround.

1. An administrator must provision a **new, empty** LUKS/dm-crypt encrypted filesystem on persistent storage, mount it, and protect the recovery key separately. Verify that `/data` persistence and kernel support are suitable for your plan. Do not format, move or delete the current local Windows database or any existing disk. Disk encryption protects data and PostgreSQL WAL while locked, not against a compromised running server; host logs, swap, snapshots, other paths, the network and backups need their own protections. Encrypted swap/root and operational recovery must be configured separately.
2. Create a real `pgdata` directory inside the unlocked encrypted mount. Set `STAYDESK_ENCRYPTED_DATA_DIR` to the mount point, not the subdirectory. `deploy/start-demo.sh` checks the mount and `pgdata` device; the database container separately checks the actual mounted data directory's device in Linux sysfs and refuses to start unless it reports a LUKS-backed device-mapper UUID. It also refuses external WAL symlinks and existing external tablespaces. This check applies even if Compose is started directly; it fails closed if sysfs is unavailable. Use the checked script and do not create external tablespaces or nested mounts while PostgreSQL is running. An administrator with Docker or host control can override the entrypoint or alter the host, so this is not protection against a compromised host. Automatic container restarts are disabled.
3. Store four protected files outside the repository in `STAYDESK_SECRETS_DIR`: `postgres_password` (bootstrap only), `app_db_password` (a different random lowercase hex value of at least 32 characters), `pgpass` (one line in the form `db:5432:staydesk_dev:staydesk_app:<app_db_password>`), and `jwt_secret`. Do not include literal angle brackets. Restrict access to each file to host administrators and the relevant container user; the database process must be able to read `app_db_password` and the Node user (UID 1000) must be able to read `pgpass` and `jwt_secret`. Set `pgpass` mode to `0600`. The demo API owns its schema for startup migrations but is not a cluster superuser; production should use separate migration and DML-only runtime identities. The init script runs only for a new PostgreSQL data directory. An existing demo cluster must be upgraded by its operator (create the app role and transfer application schema and object ownership), or restored into a separate fresh encrypted demo volume; do not delete the original volume. Keep keys out of Git, build arguments and GitHub variables.
4. On the machine, deploy a GitHub-built image using the steps below, or build from source by setting the two directory variables and running `bash deploy/start-demo.sh` with `STAYDESK_APP_IMAGE` unset. The first run creates a fresh synthetic schema and demo accounts with publicly documented credentials. PostgreSQL data stays in `pgdata`; the script does not migrate local data. If using the InstaBox web proxy, publish only port `5000` as a private port after reviewing its access rules. Never publish port `5432`. Stop with `docker compose -f deploy/compose.demo.yaml down` without `-v`; after a machine restart unlock and mount storage, then run the checked start script again.
5. To build an Android debug APK, configure `STAYDESK_DEMO_API_URL` in GitHub Actions as described above, then download the `staydesk-android-debug` artifact from that run. It is a test build, not a Play Store release. A phone's `localhost` is not the server. Browser private-port authentication and native access must be resolved and tested before connecting an APK.

### Deploy a GitHub-built image from the VM terminal

1. Push or merge the workflow and project to the GitHub repository's default branch. Wait for the tests and `publish-demo-image` job to pass, then copy the commit SHA and the full `ghcr.io/...@sha256:...` image reference from the Actions run summary. Keep the package private and grant your VM operator's GitHub account read access.
2. On the InstaBox **x86-64** Linux VM, use a dedicated checkout of the repository on persistent storage, with current Docker Compose supporting `pull --policy` and `up --wait`. For private source code, authenticate Git separately using read-only repository access. Sign in to GHCR as the same Linux user who will run Compose, with a GitHub personal access token (classic) scoped to `read:packages`. Do not paste the token directly into a command or store it in the repository:

   ```bash
   read -rp 'GitHub username: ' GHCR_USER
   read -rsp 'GHCR read token: ' GHCR_TOKEN; printf '\n'
   printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USER" --password-stdin
   unset GHCR_TOKEN
   ```

3. From the VM checkout, replace the example values below with the two values from Actions and your prepared host paths. Do not continue if fetching or switching to the published commit fails.

   ```bash
   git fetch origin && git switch --detach YOUR_PUBLISHED_COMMIT_SHA

   export STAYDESK_APP_IMAGE='ghcr.io/your-org/your-repo@sha256:YOUR_PUBLISHED_DIGEST'
   export STAYDESK_ENCRYPTED_DATA_DIR=/mnt/staydesk-encrypted
   export STAYDESK_SECRETS_DIR=/path/to/protected/secrets
   bash deploy/start-demo.sh
   docker compose -f deploy/compose.demo.yaml ps
   curl --fail http://127.0.0.1:5000/api/health
   ```

   The script checks the encrypted mount, pulls the missing app and official PostgreSQL 16 images, starts them without a VM-side build, and waits for both health checks. Validate sign-in and a demo property over your private HTTPS route; `/api/health` alone does not exercise a database query. If the startup command fails, check `docker compose -f deploy/compose.demo.yaml logs --tail=80 db app` on the VM. For later updates, take an encrypted backup first and repeat with the new commit and digest. A push alone will not change the running VM, and rolling back an image does not reverse database migrations.

For an encrypted logical backup, install the independently maintained `age` tool on the demo host. Keep its private identity **off** that host in a protected recovery location; set `STAYDESK_BACKUP_RECIPIENT` to its public recipient and `STAYDESK_BACKUP_DIR` to an existing protected backup directory, then run `bash deploy/backup-demo.sh`. The script streams `pg_dump` into `age`, removes incomplete output on failure and does not write a plaintext dump. Store encrypted backups off-machine, protect the recovery key and regularly test restoration to an isolated fresh database. This backup command and recovery have not been tested on InstaBox; a logical dump also does not replace a complete disaster-recovery plan.

InstaBox's free machines may pause and have runtime limits; they are not an availability or capacity guarantee for a production service. An own-domain setup needs a separately configured domain, certificate and reverse proxy. See [InstaBox port documentation](https://instabox.sh/docs/access/ports) and [custom-domain documentation](https://instabox.sh/docs/access/custom-domains).

## Local unencrypted Docker demo on InstaBox

**Only for a private, short-lived demo using synthetic data. PostgreSQL data, WAL, local secrets and backups are not encrypted at rest; database connections between containers use plaintext.** Demo account passwords are publicly documented. Do not enter real names, contact details, payment data or reused passwords. A running administrator or any user with Docker access can read data and secrets. Stop and use an encrypted host or managed database instead if these conditions are unacceptable. This stack is separate from the LUKS-protected stack and does not change its guard.

The app container serves `/`, `/owner.html` and `/api`; the PostgreSQL container has no published port. The Android app runs on the phone, not in Docker. A separate frontend container is not required for this prototype. The steps below have not been run on InstaBox or a real Android device.

### 1. Publish and select the image

Push the updated repository and merge it into the repository's **default branch**. In GitHub Actions, wait for the test and `publish-demo-image` jobs to pass. Copy the full commit SHA and `ghcr.io/...@sha256:...` image reference from the run summary. A push alone will not deploy the VM. For a private repository and package, the VM operator needs separate read access to Git and GHCR.

If Git metadata was deleted locally, recover the original repository history from GitHub before committing; do not force-push a newly initialized repository. Review the intended files and ignored secrets before staging.

### 2. Prepare the VM once

In the InstaBox Debian VM terminal, use a root shell on a machine you administer. Check Docker and persistent disk first:

```bash
sudo -i
docker version
docker compose version
df -h /data
findmnt -T /data
```

InstaBox documents `/data` as persistent; confirm this applies to your machine. Don't continue if Docker is unavailable, the disk is full, or `/data` isn't persistent. Never format `/data` or the previously created LUKS file. These commands create a **new** directory; `mkdir` fails if it exists. Do not rerun this section on updates:

```bash
set -euo pipefail
umask 077
BASE=/data/staydesk-local-demo
mkdir -m 700 "$BASE"
mkdir -m 700 "$BASE/pgdata" "$BASE/secrets"
export STAYDESK_LOCAL_DATA_DIR="$BASE"
export STAYDESK_SECRETS_DIR="$BASE/secrets"
```

Download the official PostgreSQL image and generate four new, distinct secrets without printing them. The file-based Compose secrets are bind mounts: the database container's postgres user must read its two files, and the app container's Node user (UID 1000) must read its two files.

```bash
docker pull postgres:16-bookworm
PG_UID="$(docker run --rm --entrypoint id postgres:16-bookworm -u postgres)"
PG_GID="$(docker run --rm --entrypoint id postgres:16-bookworm -g postgres)"
(
  set -euo pipefail
  set -o noclobber
  cd "$STAYDESK_SECRETS_DIR"
  openssl rand -hex 32 > postgres_password
  openssl rand -hex 32 > app_db_password
  openssl rand -hex 48 > jwt_secret
  printf 'db:5432:staydesk_dev:staydesk_app:%s\n' "$(< app_db_password)" > pgpass
  chown "$PG_UID:$PG_GID" postgres_password app_db_password
  chown 1000:1000 pgpass jwt_secret
  chmod 600 postgres_password app_db_password pgpass jwt_secret
)
```

Never paste secret contents into chat or GitHub. Keep these files for restarts; generating new ones won't change credentials in an already-initialized database.

### 3. Get the code and start both containers

Clone the GitHub repository into a **new directory**, using your own repository URL and approved Git authentication. Do not put credentials in the URL or overwrite an existing checkout:

```bash
cd "$BASE"
read -rp 'GitHub repository HTTPS clone URL: ' REPO_URL
git clone "$REPO_URL" repo
cd repo
read -rp 'Commit SHA from GitHub Actions: ' RELEASE_SHA
git switch --detach "$RELEASE_SHA"
git rev-parse HEAD
```

Confirm the output matches the successful Actions run. Authenticate Docker to GHCR for a private package with a classic GitHub token granting `read:packages`; enter it only at the prompt:

```bash
read -rp 'GitHub username: ' GH_USER
read -rsp 'GitHub package read token: ' GH_TOKEN
printf '\n'
printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GH_USER" --password-stdin
unset GH_TOKEN
```

Provide the full image reference from the same Actions run. The acknowledgement is specific to this **unencrypted** demo:

```bash
read -rp 'Full ghcr.io/...@sha256:... reference: ' STAYDESK_APP_IMAGE
export STAYDESK_APP_IMAGE
export STAYDESK_UNENCRYPTED_DEMO_ACK=synthetic-data-only
bash deploy/start-local-demo.sh
docker compose -f deploy/compose.local-demo.yaml ps
curl --fail --show-error http://127.0.0.1:5000/api/health
```

Both services should be healthy. The first run initializes the new PostgreSQL data directory, creates the application role and schema, and inserts synthetic demo records. The health endpoint only checks the API process. To verify actual seeded database data:

```bash
docker compose -f deploy/compose.local-demo.yaml exec -T db \
  psql -U staydesk_dev -d staydesk_dev -v ON_ERROR_STOP=1 \
  -c 'SELECT count(*) AS demo_organizations FROM staydesk_app_dev.organizations;'
```

The count should be greater than zero. If startup fails, inspect `docker compose -f deploy/compose.local-demo.yaml logs --tail=80 db app` on the VM. Do not delete the data directory as a troubleshooting shortcut.

For the product-owner portal, create a **development-only** owner account in the demo database. This prompts without echo; choose a fresh password of at least 12 characters. Privileged Docker/VM users can inspect the environment while the command runs. The parentheses keep the password out of the parent shell.

```bash
(
  read -rp 'Development product-owner email: ' STAYDESK_OWNER_EMAIL
  read -rsp 'New development password: ' STAYDESK_OWNER_PASSWORD
  printf '\n'
  export STAYDESK_OWNER_EMAIL STAYDESK_OWNER_PASSWORD
  docker compose -f deploy/compose.local-demo.yaml run --rm --no-deps \
    -e STAYDESK_OWNER_EMAIL -e STAYDESK_OWNER_PASSWORD app \
    node --experimental-strip-types server/postgres/configureDemo.ts create-owner
)
```

### 4. Private HTTPS from an Android phone

One option is [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve). Install Tailscale on the Debian VM following its [official Linux instructions](https://tailscale.com/docs/install/linux), then run:

```bash
sudo tailscale up
tailscale status
sudo tailscale serve --bg http://127.0.0.1:5000
tailscale serve status
```

Complete the sign-in and enable HTTPS certificates when prompted. Install Tailscale on the Android phone from its official source, sign in to the same tailnet, and connect it. Tailnet access rules must permit the phone to reach this VM. Copy the `https://...ts.net` URL displayed by `tailscale serve status` and, on the phone, visit `https://...ts.net/api/health`, `/`, and `/owner.html`. Sign in with a demo account listed earlier in this file and confirm a demo property loads. Never use Tailscale Funnel or a public port for this prototype. This route, certificate issuance and Tailscale's VM networking compatibility have not yet been verified on InstaBox; stop and investigate if they fail. An InstaBox private browser cookie does not automatically transfer to Android's app WebView.

### 5. Build the Android APK

After phone HTTPS access works, set GitHub Actions repository variable `STAYDESK_DEMO_API_URL` to the exact HTTPS URL from step 4 **plus `/api`**, with no trailing slash, token or credentials. Run CI again, download the `staydesk-android-debug` artifact, and install the newly built APK. Keep Tailscale connected on the phone; the prior APK cannot be updated by changing the server alone. This is a debug build, not a Play Store release.

For a later update, preserve the original directories and secret files, export the four variables again, check out the matching new commit, and run the start script with the new image digest. The app migrates the database on startup; image rollback does not reverse migrations. Keep backups off the VM, encrypted separately, and test restore before relying on them. After a VM stop or reboot, check Docker and Tailscale status and start the services again; this stack deliberately has no automatic restart policy.

## Managed PostgreSQL demo

This alternative runs only the app container on InstaBox; a dedicated Neon project hosts the PostgreSQL data. It requires the updated image and repository commit containing `deploy/compose.managed-demo.yaml`. It has **not** been validated against a live Neon project or InstaBox. Neon documents encryption at rest and encrypted transport, but you must independently check the selected plan's backup, recovery, region, account access, usage limits and costs. The application still has public demo credentials and unfinished security; only use synthetic data on a private HTTPS route. The VM's credential files, logs, swap and snapshots are not encrypted by this setup. A privileged VM user or process with Docker access can read the credentials.

1. In Neon, create a **new dedicated project for this synthetic demo**, then create a database named exactly `staydesk_demo` and select its owner role. Obtain the **direct** PostgreSQL connection URI for that database, not the pooler endpoint. The URI must contain `sslmode=require` or `sslmode=verify-full` and may also contain `channel_binding=require`; no other query options are accepted. Treat the whole URI as a password. Never commit it, put it in a `VITE_` variable, send it in chat, or use a real customer database. The application enforces TLS certificate and hostname verification even when the URI says `sslmode=require`.
2. Push and merge the new code into the repository's default branch. Wait for the GitHub Actions `publish-demo-image` job and copy its commit SHA and digest-pinned image reference. On InstaBox, use a dedicated checkout at that exact commit, and sign in to GHCR as described above. Keep the existing LUKS file unchanged.
3. On the VM as root, create a **new** secret directory outside the checkout. The `mkdir` fails if it already exists; don't overwrite earlier credentials. `database_url` and `jwt_secret` must be readable by the container's Node user (UID 1000). The secret URL is entered without echo and written without a newline:

   ```bash
   set -euo pipefail
   umask 077
   export STAYDESK_SECRETS_DIR=/data/staydesk-managed-secrets
   mkdir -m 700 "$STAYDESK_SECRETS_DIR"
   read -rsp 'Paste the Neon database URI: ' NEON_URL; printf '\n'
   ( set -o noclobber; printf '%s' "$NEON_URL" > "$STAYDESK_SECRETS_DIR/database_url" )
   unset NEON_URL
   ( set -o noclobber; openssl rand -hex 48 > "$STAYDESK_SECRETS_DIR/jwt_secret" )
   chown 1000:1000 "$STAYDESK_SECRETS_DIR/database_url" "$STAYDESK_SECRETS_DIR/jwt_secret"
   chmod 600 "$STAYDESK_SECRETS_DIR/database_url" "$STAYDESK_SECRETS_DIR/jwt_secret"
   ```

4. In the exact checkout, set the published image digest and initialize the new database **once**. This command creates `staydesk_app_dev`, migrates it and inserts synthetic records; it fails if the schema already exists. If initialization fails after creating the schema, stop and investigate rather than rerunning or deleting it. A dedicated database owner with schema creation rights is needed for initialization and migrations.

   ```bash
   export STAYDESK_APP_IMAGE='ghcr.io/your-org/your-repo@sha256:YOUR_PUBLISHED_DIGEST'
   docker compose -f deploy/compose.managed-demo.yaml pull --policy missing app
   docker compose -f deploy/compose.managed-demo.yaml run --rm --no-deps app \
     node --experimental-strip-types server/postgres/managedInit.ts
   bash deploy/start-managed-demo.sh
   docker compose -f deploy/compose.managed-demo.yaml ps
   curl --fail http://127.0.0.1:5000/api/health
   ```

   Check sign-in and seeded property data through a private HTTPS route too; the HTTP health response alone does not test the database. The InstaBox private-port cookie is not automatically shared with the Android WebView. A VPN with a trusted HTTPS endpoint is one possible route, but its compatibility with your InstaBox VM and phone must be checked. Never make this prototype public to work around that.
5. To create a separate **development-only** product-owner account after startup, enter a fresh password of at least 12 characters in a trusted VM terminal. The password is temporarily visible to privileged Docker/host users in the container environment. Do not reuse the short password disclosed in chat.

   ```bash
   read -rp 'Development owner email: ' STAYDESK_OWNER_EMAIL
   read -rsp 'New development owner password: ' STAYDESK_OWNER_PASSWORD; printf '\n'
   export STAYDESK_OWNER_EMAIL STAYDESK_OWNER_PASSWORD
   docker compose -f deploy/compose.managed-demo.yaml run --rm --no-deps \
     -e STAYDESK_OWNER_EMAIL -e STAYDESK_OWNER_PASSWORD app \
     node --experimental-strip-types server/postgres/configureDemo.ts create-owner
   unset STAYDESK_OWNER_PASSWORD
   ```

For updates, take and verify an encrypted backup first, then select the matching new commit and image digest and run `bash deploy/start-managed-demo.sh`. Do not repeat initialization. Rollback of an image does not reverse database migrations. Backups and restore testing, VM restart behavior and the actual private mobile route remain to be verified.

## Important limitations

The existing local PostgreSQL cluster was initialized on an unverified filesystem and was not moved: encrypting it requires a verified encrypted destination, administrator access, and a tested recovery key and restore plan. For a public deployment, provision encrypted PostgreSQL storage (including WAL), verify trusted database TLS, encrypt backups independently and restore one into an isolated environment before migrating data. Retained SQLite files, logs and exported JSON need separate protection. Local prototype HTTPS is optional and self-signed; production TLS is not configured. Neither server has been production security- or load-tested. Do not mistake the scripts above for a secure deployment.
