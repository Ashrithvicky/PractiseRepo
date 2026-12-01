# StayDesk Google Play setup

The Android debug APK is for sideloading and synthetic data only. **Do not upload it as a Play release.** Before distribution, verify the production API, account recovery and blocking, organization isolation, database and backup encryption, and on-device sign-in and sign-out. See [SETUP.md](SETUP.md) and [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

## What to prepare

| Area | Information or files to supply |
|---|---|
| Developer account | Personal or organization account, verified legal identity and contact information, and any organization or payments profile details requested by Play Console. |
| Release build | Final application ID, incrementing version code, a release Android App Bundle (`.aab`) signed with the upload key, and Play App Signing enrollment. Confirm the current target API requirement before upload. Store the upload key and recovery information outside the repository. |
| Store listing | App name, short and full descriptions, category, support email, privacy-policy URL, 512×512 icon, 1024×500 feature graphic, and screenshots from the actual app using synthetic data. Supply localized text and screenshots where relevant. |
| App content | Data safety answers, content rating, target audience, ads declaration, permissions declarations if requested, and app-access instructions. Provide working reviewer credentials with synthetic data for sign-in-gated features. Never give reviewers access to real customer records. |
| Account deletion | If users can create accounts, provide the in-app and web deletion paths required by Play, and describe what is deleted, what is retained, and for how long. StayDesk does not yet have a compliant customer account-deletion flow. |
| Test and release | Device test results, tester invitations, release notes, rollout countries, and production-access approval if required. Test Android startup, login, logout, offline recovery, navigation, and role boundaries against a device-reachable trusted HTTPS API. |

Audit the data actually collected by the shipped build, backend and SDKs before completing Data safety. Relevant StayDesk workflows include account contact details, resident records, rent records, maintenance messages and logs. A store declaration must reflect actual collection, transmission, sharing, encryption and deletion; the table is a preparation checklist, not a completed declaration.

Start with internal testing. Google currently requires eligible new personal accounts to run a closed test with at least 12 continuously opted-in testers for at least 14 days before applying for production access. Verify what your account's Dashboard requires.

Official references: [Play Console requirements](https://support.google.com/googleplay/android-developer/answer/10788890), [testing for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465), [app signing](https://developer.android.com/studio/publish/app-signing), [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469), and [target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878).
