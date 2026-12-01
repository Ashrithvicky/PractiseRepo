# StayDesk: pending work and resources

This is a checklist for deciding what to implement next. The application remains a prototype: use synthetic data only, not real customer data.

## Intended InstaBox environment

- One machine with 4 virtual CPUs, 8 GB RAM and approximately 20 GB of storage, as described by the project owner. Confirm the machine's actual template, permissions, storage capacity and persistent disk before deployment.
- The 20 GB is storage capacity; it is **not automatically an encrypted database volume**. An encrypted filesystem can potentially be created within that storage, but Linux device-mapper support, administrator access, space requirements and the provider's rules must be verified first. Do not format or overwrite an existing disk without an explicit decision and backup.
- This single machine is suitable for development or a small demonstration only. It has not been tested or sized for 500,000 customers or 100,000 concurrent users.

## Database encryption and recovery

- [ ] Decide where PostgreSQL data and WAL will reside on InstaBox and obtain the necessary administrator permissions.
- [ ] Provision and verify a dedicated encrypted filesystem, such as LUKS/dm-crypt, without changing unrelated data. Confirm the provider supports the chosen setup.
- [ ] Place a separate PostgreSQL cluster on the encrypted filesystem and connect the app to it. The existing local Windows PostgreSQL cluster is **not confirmed encrypted** and has not been moved.
- [ ] Keep encryption keys and recovery material securely outside the server; decide who can unlock the volume, how keys are rotated and how access is recovered after a restart.
- [ ] Protect database logs, temporary files, swap and snapshots as appropriate; volume encryption does not protect data from someone with access to the unlocked machine.
- [ ] Configure independently encrypted off-machine backups, monitor them and test restoration to an isolated database. The preliminary backup script has not been tested on InstaBox.
- [ ] Test restart and fail-closed behavior on the actual encrypted and unencrypted filesystems. The demo database container now checks the device backing its data directory rather than relying on a copyable marker; this has only been tested with simulated devices, not Docker or InstaBox. A host or Docker administrator can still override the container or alter the machine.

## Deployment and transport

- [ ] Verify the provided Docker image and Compose configuration on the chosen InstaBox machine, including persistence, startup, shutdown and database connectivity.
- [ ] Establish trusted HTTPS for the app and decide how connections between services and PostgreSQL are protected. Never expose PostgreSQL directly to the internet.
- [ ] Configure a domain and certificates if needed; verify the provider's published-port behavior. A private port's authentication with the Android app has not been tested.
- [ ] Replace demo accounts and development credentials with secure provisioning and separately managed secrets before any public deployment.
- [ ] Set up monitoring, logs, alerts, upgrades, capacity testing and a tested disaster-recovery process.
- [ ] Review InstaBox plan limits, pause behavior, storage and costs before depending on it for availability.

## Application and security

- [ ] Implement secure account registration, tenant-account provisioning, password recovery, abuse protection and production-ready session management.
- [ ] Complete and independently verify organization, property and role isolation, including access changes and checkout behavior.
- [ ] Implement secure customer organization creation and membership provisioning; the existing demo organization is assigned separately and the product-owner website is currently read-only.
- [ ] Add reviewed product-owner controls for subscription prices, offers and permanent organization deletion, including confirmation, impact and retention handling. Infrastructure costs and paid status are not currently measured.
- [ ] Protect native authentication tokens using suitable device storage; complete privacy, retention and deletion workflows.
- [ ] Complete an independent security review and resolve its findings before using real personal data.
- [ ] Implement a new database adapter, initialization and data migration only if switching away from PostgreSQL; only the PostgreSQL implementation exists today.
- [ ] Replace placeholder dashboard figures with real data and verify the remaining UI and business workflows.
- [ ] Integrate and verify an online payment provider only when that feature is prioritized. Current payment records are manual.

## Mobile delivery

- [ ] Connect an Android debug APK to a verified, device-reachable HTTPS API and test the complete app on real Android devices.
- [ ] Test the iOS app on a Mac and real devices; prepare signing and store-release requirements for both platforms.
- [ ] Review and test mobile privacy, offline behavior, accessibility and secure authentication.

See [SETUP.md](SETUP.md) for the current local setup, preliminary deployment configuration and Android build instructions, and [FEATURES.md](FEATURES.md) for the current feature status.
