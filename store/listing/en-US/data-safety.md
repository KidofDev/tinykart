# Google Play: Data safety (answers) — version with optional accounts

Fill in when submitting the version that includes accounts. If the app ships **without** a
configured backend (no `EXPO_PUBLIC_SUPABASE_*`), keep the former "No data collected" answer (git
history of this file).

## General questions

| Question | Answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | **Yes** (collection only, and only for users who create an account) |
| Is all of the user data collected by your app encrypted in transit? | **Yes** (HTTPS/TLS to Supabase) |
| Do you provide a way for users to request that their data be deleted? | **Yes**: in the app (Settings → Account → Delete my account) and through the web page `docs/delete-account/` (URL to enter under "Data deletion") |
| Can users choose whether their data is collected? | **Yes**: the account is optional ("Continue without an account") |

## Data types collected

For each type: collected, **not shared**, **not processed ephemerally**, **optional**, purposes
**App functionality** and **Account management**.

| Category | Type | Purposes |
| --- | --- | --- |
| Personal info | Email address | App functionality, Account management |
| Personal info | Name (driver profile first name) | App functionality |
| Personal info | User IDs | App functionality, Account management |
| Location | Precise location (GPS traces of saved sessions) | App functionality |
| App activity | Other user-generated content (sessions, laps, tracks, karts, setup notes) | App functionality |

**Not collected**: approximate location, contacts, photos, audio, messages, financial info, health,
advertising ID, web browsing, diagnostics, crash logs.

Shown on the listing: "No data shared with third parties" · "Data is encrypted in transit" · "You
can request that data be deleted".

## Rationale (keep in case of review)

- **Without an account**, nothing leaves the device, as before.
- **With an account**, the upload to Supabase (processor, EU hosting) is only for backup and sync.
  Google excludes service providers from "sharing".
- Google sign-in: the app receives an identity token; Google receives no app data.
- Background location: unchanged, processed on the device. Only **saved** session traces are backed
  up with the account, never the low-accuracy KartBox keep-alive location.
- No analytics, advertising or crash-reporting SDK. `AD_ID` permission blocked. Android cloud backup
  disabled (`allowBackup: false`).

## Apple: App Privacy (App Store label)

"Data Linked to You". No data used for tracking. Single purpose: **App Functionality**.

| Apple category | Type |
| --- | --- |
| Contact Info | Email Address; Name |
| Location | Precise Location |
| User Content | Other User Content |
| Identifiers | User ID |

Binary privacy manifest (`app.json` → `ios.privacyManifests`): `NSPrivacyTracking = false`, and the
types `EmailAddress`, `Name`, `PreciseLocation`, `OtherUserContent`, `UserID`, each linked to the
user, no tracking, purpose `AppFunctionality`.
