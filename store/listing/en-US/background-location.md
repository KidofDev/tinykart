# Declaration: background location (Google Play)

## Which feature uses background location?

Timing a karting session started by the user. When the driver locks the screen or switches apps during a session, Chrono Karting keeps receiving GPS positions to detect every crossing of the finish line and sector lines and compute lap times. Without background location, laps driven with the screen off would be lost.

## Why it is core to the app

Lap timing is the app's main feature. Many drivers keep the phone in a pocket or a mount where the screen locks, and listen to lap times through an earpiece (voice announcements). Timing must therefore continue without an active screen.

## When and how

- Off by default. The driver turns it on ("Keep timing with screen off"), after an in-app explanation screen shown before the system prompt.
- Only between "Start" and the end of the session; a foreground service shows a persistent notification for the whole time.
- Stops automatically when the session ends. Never outside a session, never at device boot.

## Data

Positions are stored only on the device, in the session. They are not transmitted, not shared and not used for advertising.

## Video (to record)

30 s max, in simulator mode: explanation screen → "Allow all the time" system prompt → running session → screen locked with the notification visible → unlock, laps counted → session ended, notification gone.
