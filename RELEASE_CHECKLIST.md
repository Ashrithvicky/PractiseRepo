# StayDesk Release Checklist

## Prototype acceptance & Core Features
- [x] Add/edit tenant: name, phone, optional ID reference, emergency contact, room/bed, joining date, rent, deposit.
- [x] Validate room capacity and prevent duplicate bed assignment.
- [x] Record full and partial rent payments by month.
- [x] Confirm outstanding balance = monthly rent less payments recorded for that tenant/month, with floor at zero.
- [x] Generate receipt with reference, amount, date, rent period, method, tenant and room/bed.
- [x] Open WhatsApp reminder and review pre-filled text before sending.
- [x] Add expense; confirm monthly net cash flow = payments received that month minus expenses dated in that month.
- [x] Check out tenant; verify bed becomes vacant and payment history remains.
- [x] Confirm roommate phone visibility only when sharing consent is recorded.
- [x] Export an encrypted property dataset and recover its JSON locally.

## Production readiness (not yet verified)
- [ ] Complete an independent authorization, authentication and tenant-isolation review.
- [ ] Ensure demo accounts are absent; implement secure credential lifecycle and abuse protection.
- [ ] Configure and verify TLS for clients, services and the database.
- [ ] Encrypt database storage, WAL and complete automated backups; protect the raw export API with TLS and define key management and recovery.
- [ ] Review and minimize personal data, retention, deletion, device storage and audit coverage.
- [ ] Design, deploy and test PostgreSQL, monitoring, capacity, backups and disaster recovery.
- [ ] Build and test actual Android and iOS applications on devices.
- [ ] Integrate and verify a payment provider before enabling online payments.

## Google Play release
- [ ] Confirm unique final application ID (`com.staydesk.pgmanager`).
- [ ] Set target API to current Play Console requirement.
- [ ] Generate signed Android App Bundle (.aab) and securely back up upload key.
- [ ] Complete listing, screenshots, icon, content rating, app access instructions and privacy policy URL.
- [ ] Complete Data safety and permissions declarations accurately.
- [ ] Run internal testing; follow account-specific closed-testing requirements.
- [ ] Review Play Console warnings before production release.
