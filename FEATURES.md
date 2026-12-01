# StayDesk features

This describes the current prototype, not a production-readiness guarantee.

## Shared experience

- Role selection and sign-in for owner, tenant and super admin.
- Branded session-loading screen; a failed session restore retains the token and offers retry. An `online` event retries restoration; browser connectivity indicators do not guarantee the server is reachable.
- Mobile-oriented layouts, bottom navigation and safe-area spacing. Capacitor Android and iOS projects wrap the web app, but device compatibility and release builds are not yet verified.
- Native startup displays a configuration warning when an HTTPS API endpoint is missing or still uses the bundled placeholder.
- Signup screens validate locally only: no account or approval request is created.
- Prototype sessions expire after 30 minutes, can be revoked on sign-out and are kept in memory rather than persistent browser storage. The current role is checked from PostgreSQL on each request. This is not production-grade login.
- Users can change their password, which revokes all their sessions, and save their name and phone; a resident with one linked tenant record can also update or clear their emergency phone. Email changes and account deletion requests are not implemented.
- The application API stores its records in PostgreSQL. Local development uses a fresh synthetic dataset rather than importing the former SQLite data. Existing SQLite files, if any, are not removed.
- Application routes use typed authentication, read and write persistence interfaces with PostgreSQL implementations. A different database would need its own adapter, schema and migration.
- A preliminary Compose demo and encrypted-backup command are supplied for operator-provisioned encrypted storage. The existing local database is not encrypted, and the deployment and backup/restore path have not been verified on InstaBox.
- GitHub Actions checks the web build and automated tests against disposable PostgreSQL and HTTPS test configurations, and builds an Android debug app. It does not deploy or build iOS.

## Property owner

- Switch assigned properties; manage rooms, beds and resident check-in, edit, checkout and restoration.
- New resident records no longer create or link portal accounts automatically. Secure resident-account provisioning is not yet available.
- Record rent already received by UPI, cash, bank transfer, cheque or other method, including partial payments, references and receipts. These are manual records, **not** in-app transactions.
- Review rent balances and open WhatsApp reminders; record expenses and review financial summaries.
- Review maintenance tickets and post notices. Export a property dataset as a passphrase-encrypted file and decrypt it back to JSON locally. This is not a full database backup or an in-app restore.
- Dashboard check-in request figures include placeholder data; do not treat them as live metrics.

## Resident

- View the recorded stay, current rent balance, payment history and receipts.
- Online payments are **coming soon**: there is no payment submission, verification or gateway. Contact the property manager to arrange payment.
- View roommates and phone numbers only when the server returns shared contact information.
- Submit and review maintenance tickets and stay requests; view property notices.

## Super admin

- View organization-scoped property statistics and management audit entries; create properties for assigned members. Tenant events are not included in this audit view.
- Super-admin property reads, mutations, receipts and exports are scoped to assigned organization membership; unassigned properties remain inaccessible to this role. Existing local demo records need explicit assignment after migration.

## Product owner

- The separate `owner.html` prototype offers read-only organization trees, names of super admins and admins, and active resident-record counts per admin, without client names or details.
- A separate platform-owner role is blocked from property and resident APIs. The website keeps its session only in memory. Creation and assignment of real organizations and accounts, subscription and offer management, costs and organization deletion are not yet implemented.
- Scope tests exercise two organizations, but a full independent authorization review and production security controls remain outstanding.

## Before release

Real account onboarding and recovery, mobile packaging and device testing, transport and storage encryption, secure secrets and sessions, authorization review, scalable PostgreSQL infrastructure, monitoring, reliable backups and an actual payment provider are not complete. See [README.md](README.md) and [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

## New PostgreSQL backend foundation (separate from the prototype)

- Local-only service verifies signed Keycloak bearer tokens against the configured issuer and API audience.
- Migrations model organizations, properties, owners, location admins, resident stays, rooms, beds, notices and expenses. Property listing/detail, room listing/creation, notice listing/creation and expense listing/creation/deletion use database-backed access checks; tests cover organization and property boundaries. Room deletion and occupancy management remain unfinished.
- Resident profiles, bed-assignment history, manual rent records, complaints and requests now have PostgreSQL tables with scoped references and active-bed uniqueness. Bed assignment is blocked during maintenance and occupied beds cannot be put into maintenance. These tables are not complete user-facing workflows; checkout and identity access synchronization are not implemented. Synthetic development data can be seeded without importing SQLite.
- HTTP handlers use a typed storage interface with a PostgreSQL adapter; a fake adapter exercises the HTTP contract. Any alternative adapter must enforce subject and property scope in each data operation and pass equivalent isolation tests. No alternative database adapter is implemented.
- These endpoints and rules are **not connected to the prototype UI or its existing routes**. Expense mutations record basic audit metadata, but deletion is permanent and a complete, tamper-resistant financial audit trail is unfinished. Other business APIs, Keycloak-hosted login, provisioning, backup encryption and production TLS remain unfinished. Readiness requires both the migrated database and a reachable identity provider.
