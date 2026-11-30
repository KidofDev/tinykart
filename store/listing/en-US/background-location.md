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

**Not in simulator mode**: the simulator replays a recorded trace, with no location prompt, no foreground service and no notification, so it would not show the declared use. Record it with the **phone's GPS**, on a real Android device running a `preview` or `production` build, outdoors (car park or large open area, on foot or by bike). 30 s max, no misleading edits, ideally filmed with a second phone or the system screen recorder.

1. Setup (off camera): reinstall the app to reset permissions; GPS source = phone (no KartBox); create a small track by hand in the car park (Tracks → new → finish line placed on the map, or "drive a lap" by walking a loop).
2. Settings → turn on **"Keep timing with screen off"**: the app's **explanation screen** appears (why, only during a session, nothing leaves the phone).
3. System prompt → **"Allow all the time"** (Android 11+: the app opens the location settings page, show the choice).
4. Home → **Start** a session on that track: the timer runs.
5. **Lock the screen** and pull down the shade: Chrono Karting's **foreground service notification** is visible.
6. Walk a lap to cross the line with the screen locked, then **return to the app**: the lap done with the screen off is counted.
7. **Stop** the session (long press): the notification disappears.

Upload the video to YouTube as "unlisted" and paste the link in the form.
