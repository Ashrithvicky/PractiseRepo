# StayDesk

StayDesk is a developing PG and hostel management product for property operators and residents. It combines property, occupancy, rent, maintenance and notice workflows in a mobile-oriented web interface.

> **Prototype only. Do not deploy publicly or use real personal or payment data.** The local databases and raw export API are not encrypted, and production TLS and other security controls are not complete. Native projects and production hosting are not ready.

See [FEATURES.md](FEATURES.md) for what works, [resources.md](resources.md) for pending work, and [SETUP.md](SETUP.md) for local setup.

## Local quick start

1. Install Node.js 24 and PostgreSQL 16, then run `npm ci`.
2. Follow [SETUP.md](SETUP.md) to create the local PostgreSQL database and dedicated application schema, configure the API, and load synthetic data if needed. Provision a separate product-owner login using `npm run db:demo:owner` and a fresh password supplied through the process environment.
3. Run `npm run dev`. Open `/` in the Vite server for the app and `/owner.html` for the product-owner portal. For a single same-origin web server, run `npm run build` and `npm start` with the API's local environment configured.

## Repository map

| Area | Responsibility |
|---|---|
| [`src/`](src/) | React and TypeScript app for tenants, property admins and super admins. UI changes belong in `pages/` or `components/`; API requests belong in `services/`. |
| [`src/ownerPortal/`](src/ownerPortal/) and [`owner.html`](owner.html) | Separate React and TypeScript product-owner site. It renders a live organization summary from the same API, not a static report. |
| [`server/postgres/`](server/postgres/) | Active Express API, authentication, domain persistence interfaces, PostgreSQL adapters, SQL migrations and demo seeds. |
| [`server-next/`](server-next/) | Separate experimental Keycloak backend. Not the app's API; currently also provides the shared local database URL validator. |
| [`tests/`](tests/) | Node unit and integration tests plus the Playwright browser smoke suite. |
| [`android/`](android/) and [`ios/`](ios/) | Capacitor native projects. The mobile build wraps the app only, not the owner portal. |
| [`deploy/`](deploy/), [`Dockerfile`](Dockerfile) and [GitHub Actions](.github/workflows/ci.yml) | Private demo Compose stack, shared API/web image, and build and test automation. |

## Tests and continuous integration

- **Node tests:** `node --experimental-strip-types --test tests/*.test.mjs` covers API and permission checks, PostgreSQL writes and constraints, session behavior, encrypted exports, and mobile configuration. Set `STAYDESK_TEST_DATABASE_URL` and configure the TLS and shell tooling as described in [SETUP.md](SETUP.md) to avoid skipping integration checks. The Keycloak tests exercise only the experimental backend.
- **Playwright:** run `npm run build`, `npx playwright install chromium` (`--with-deps chromium` in Linux CI) and `npm run test:browser` with `STAYDESK_TEST_DATABASE_URL` configured. The suite creates and drops its own schema, signs in as all four roles, checks live PostgreSQL-backed screens, and verifies product-owner access restrictions and session revocation. Chromium viewport checks are not Android, iOS or native WebView tests.
- **GitHub Actions:** pushes and pull requests trigger type checks, web and Docker image builds, PostgreSQL/HTTPS tests, Playwright, and a downloadable Android debug build. After tests pass on a push to the default branch, CI publishes the shared API/web image to GitHub Container Registry (GHCR). An operator runs a command on InstaBox to pull and start that image and PostgreSQL. CI does not connect to the VM, sign a release, build iOS, or certify security or capacity.

## PostgreSQL application backend

The normal application server uses PostgreSQL, with numeric identifiers and the existing UI's API contract. Its migrations cover accounts and sessions, properties, rooms, beds, residents, manual payments, expenses, complaints, notices, requests and audit entries. The local development schema is initialized with synthetic records; existing SQLite data is neither imported nor deleted. Property-scoped relationships and active-bed uniqueness are enforced in the database. Integration tests exercise API access, writes, concurrent bed allocation, authorization, restart persistence and local HTTPS; they are not a production security or capacity certification.

The application routes use typed authentication, read and write persistence interfaces with PostgreSQL implementations. Replacing PostgreSQL requires implementing those interfaces for the new database, adapting initialization and migrations, migrating data, and rerunning equivalent isolation and concurrency tests. No second database adapter is included. `server-next/` is an older, separate PostgreSQL and Keycloak foundation with a different UUID-based model. It is not the active application API, and its Keycloak authentication and organization model are not integrated into the UI. Neither backend is production-ready. See [SETUP.md](SETUP.md) for local setup and tests.

The planned data model separates platform operators, PG organizations, organization owners, properties, property-admin assignments and resident stays. On each business request, the eventual API must fetch the property and current membership from the trusted database, enforce its organization and property boundary, and scope the actual query or mutation accordingly. Platform support access needs an explicit separate authorization and audit policy; a platform role is not implicitly a PG owner.

## Product and roles

- **Owner**: manage assigned properties, rooms, residents, manually recorded rent, expenses, complaints, notices and exports.
- **Tenant**: see their stay, payments, receipts, roommates, notices, maintenance tickets and stay requests.
- **Super admin**: see metrics and management audit entries for properties in their assigned organization and create properties.
- **Product owner**: use the separate read-only `owner.html` website to see PG organizations, super-admin and admin names, and active resident-record counts per admin. The API denies this role access to property and resident detail endpoints.

The interface calls the property owner role "Admin" on the sign-in screen. An unassigned super admin has no property access in the updated backend. Existing records are not automatically assigned by migration; see [SETUP.md](SETUP.md) for the synthetic demo. Restart any older API process: old code still grants broad super-admin access. The product-owner dashboard does not yet support subscription prices, offers, payment status, resource costs or organization deletion. [ROLE_ACCESS_MATRIX.md](ROLE_ACCESS_MATRIX.md) is a target policy, not proof that all restrictions are implemented.

On the home screen, choose Tenant, Admin or Super Admin to open the corresponding sign-in and account-creation options. Account-creation screens do not yet provision real accounts.

## Current architecture

```text
React + TypeScript + Tailwind (src/)
  App.tsx                 role-based screens and navigation
  context/AuthContext.tsx session and property selection
  pages/                  owner, tenant, super-admin and sign-in screens
  components/             reusable views, forms and modals
  services/api.ts         fetch client and bearer token
                |
                | HTTP locally; /api proxied by Vite
                v
Express / Node.js (server/postgres/)
  index.ts                PostgreSQL configuration and static web serving
  app.ts                  REST application and domain routers
  persistence.ts          domain persistence interfaces and PostgreSQL wiring
  auth.ts                 bcrypt password hashes and revocable JWT sessions
  migrations/             application schema and constraints
  seed.ts                 synthetic demonstration accounts and records
                |
                v
PostgreSQL                staydesk_dev database, staydesk_app_dev schema
```

`android/` and `ios/` contain Capacitor projects wrapping the same React UI. They use the temporary app ID `com.staydesk.pgmanager`.

The API is a single process with domain routes and PostgreSQL queries. The web build serves both frontends; the native bundle includes only the resident and property-management app. Login issues a revocable 30-minute JWT held only in memory. The app asks for sign-in again after reload or expiry. Passwords use bcrypt hashes; password changes require the current password and revoke that account's sessions. This is not Keycloak login or production-ready authentication.

The prototype profile saves an account's name and phone. For a resident with exactly one linked tenant record, it also updates that record's name, phone and optional emergency phone together. Email changes require verification and are not implemented; ambiguous tenant links are rejected rather than modified.

## Security status and release blockers

- **No database at-rest encryption:** local PostgreSQL, any retained SQLite files and their logs may contain readable data. Password hashing does not encrypt a database. The property export screen encrypts downloaded archives, but the raw API returns plaintext and does not provide database or server-backup encryption.
- **Transport encryption is incomplete:** the prototype supports optional loopback HTTPS with a local certificate, but the development certificate is self-signed and not browser-trusted by default. Production requires trusted HTTPS/TLS, including TLS to the database and other services. Both backends reject production mode.
- **Authentication is not production-ready:** predictable demo accounts can be explicitly seeded; MFA, account recovery, secure account provisioning and distributed abuse protection are absent. The local sign-in limit is per process and per connection IP; it is not suitable as a proxy-aware public rate limit. `JWT_SECRET` must be a high-entropy secret provided to the server process; Vite's `.env.production` does not configure the Node process. Never enable demo seeding on a public deployment.
- **Authorization needs a complete independent review and tests.** Some property and receipt checks are in place, but this is not a security certification. Audit logs do not comprehensively record access.
- **Sensitive data handling is unfinished:** exports may include identity and emergency-contact information; browser/device storage, logging, automated backups, retention, deletion and recovery require a documented security design.
- **Payment integration is absent:** manual ledger entries are not transaction verification. Do not collect card data in this app.
- **Scale is unproven:** PostgreSQL, the single-process API and the current queries have not been tested for 500,000 customers or 100,000 concurrent users.

## Direction: portable hosting and PostgreSQL

The eventual production target is Oracle Cloud. For a **synthetic-data-only** InstaBox demo, the [Compose stack](deploy/compose.demo.yaml) runs PostgreSQL privately and serves `/`, `/owner.html` and `/api` from one application container. See [SETUP.md](SETUP.md) for the required encrypted mount, secrets, private access, and how to deploy a CI-built image by digest. No Kubernetes manifests are included; Compose is the current single-host deployment path. The stack has not been validated on InstaBox, and the existing local database remains unencrypted. The production design still needs production-ready identity, trusted transport across all required paths, secrets management, monitoring and tested encrypted backup/restore.

An alternative [managed PostgreSQL demo stack](deploy/compose.managed-demo.yaml) keeps the app on InstaBox and connects to a dedicated Neon database with certificate-verified TLS. Neon manages database storage encryption; the VM's secret files, logs and other local files are not encrypted by this setup. This path requires explicit initialization and has not been tested with a live Neon account or on InstaBox. See [SETUP.md](SETUP.md) before use. Both stacks remain private, synthetic-data-only prototypes.

For a time-limited synthetic demo on an InstaBox VM without dm-crypt, a separate [local Docker demo](deploy/compose.local-demo.yaml) runs PostgreSQL and the app on the same VM. **Its database, WAL and server secrets are not encrypted at rest; do not use real customer data.** It does not change or bypass the encrypted stack. See the command-by-command [local demo instructions](SETUP.md#local-unencrypted-docker-demo-on-instabox).

The application now uses a local PostgreSQL development schema, but still needs production-ready hosting and independent security and capacity validation. Protect network paths, use a managed secrets/key service or an appropriately secured key-management process, enforce tenant isolation at every data access boundary and test disaster recovery.

The stated customer and concurrency targets require workload definitions (requests per second, traffic patterns, data size, latency and availability), load tests, profiling, capacity planning and a budget. A free-tier instance should be treated as a development environment, not as evidence it can support that production load. PostgreSQL migration, schema constraints, money handling, deployment choices, encryption and operational ownership must be agreed before implementation.

## Mobile delivery

Capacitor projects for Android and iOS are included, but they are not yet production-ready. A native build shows a setup warning until a real HTTPS API URL is configured. The native bundle excludes the product-owner site and no longer persists its token in WebView storage. Production identity integration, real-device testing, release signing and store review remain unfinished. See [SETUP.md](SETUP.md) for builds and [PLAY_STORE_SETUP.md](PLAY_STORE_SETUP.md) for submission requirements.
