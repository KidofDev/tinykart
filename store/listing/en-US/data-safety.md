# Google Play: Data safety (answers)

| Question                                                                    | Answer                                                                                                |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Does your app collect or share any of the required user data types?         | **No**                                                                                                |
| Is all of the user data collected by your app encrypted in transit?         | Not applicable (no data transmitted). Map tiles are downloaded over HTTPS.                            |
| Do you provide a way for users to request that their data be deleted?       | Not applicable (no data collected). Users erase everything in Settings > Data, or by uninstalling.    |

Shown on the listing: "No data collected" · "No data shared with third parties".

## Rationale (keep in case of review)

- Positions, sessions, tracks, settings: processed **on the device only** (Google defines collection as transmitting data off the device).
- Sharing and export: initiated by the user towards the app of their choice (excluded from Google's definition of sharing).
- Background location ("Keep timing with screen off" option, active session only), including the low-accuracy request that keeps the KartBox link alive: processed on the device, not stored, never transmitted.
- Map tiles: a request to the map provider to display an area; the app sends neither a live position nor any identifier.
- No analytics, ads or crash-reporting SDK; `AD_ID` permission blocked; Android cloud backup disabled (`allowBackup: false`).

## Apple: App Privacy

"**Data Not Collected**". Same reasoning: nothing leaves the device beyond the real-time serving of map tiles. Binary privacy manifest: `NSPrivacyTracking = false`, no collected data types.
