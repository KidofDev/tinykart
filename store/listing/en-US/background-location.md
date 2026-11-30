# Declaration: background location (Google Play)

## Which feature uses background location?

A single feature: **timing a karting session started by the user** while the screen is locked or the app is in the background. Depending on the selected GPS source, it takes two forms:

1. **Phone GPS** (precise location, several updates per second): the app keeps receiving positions to detect every crossing of the finish line and sector lines and compute lap times. Without it, laps driven with the screen off would be lost.
2. **KartBox GPS unit over Bluetooth**: timing positions come from the unit. The app additionally starts a **low-accuracy location request (about one update per minute)**. It carries the **foreground service** (location type) that keeps the session and the Bluetooth link to the unit alive with the screen locked, and it enables the **fallback**: if the unit drops out (battery, range, lost link), the app automatically switches to the phone's GPS at full accuracy so no lap is lost, then returns to the unit as soon as it reconnects.

## Why it is core to the app

Lap timing is the app's main feature. Many drivers keep the phone in a pocket or a mount where the screen locks, and listen to lap times through an earpiece (voice announcements). Timing must therefore continue without an active screen, whether the source is the phone or the unit; with the unit, the automatic switch to the phone's GPS prevents losing a session when the Bluetooth link is interrupted.

## When and how

- **Off by default.** The driver turns it on ("Keep timing with screen off"), after an in-app explanation screen shown before the system prompt. With the option off: no background location at all, whatever the source.
- **Only during an active session**, between "Start" and the end of the session; a foreground service shows a persistent notification for the whole time, with the phone as with the unit.
- Stops automatically when the session ends. Never outside a session, never at device boot.

## Data

Positions are stored only on the device, in the session. With the unit, the phone's low-accuracy positions are only used to keep the service running and are not stored; during a fallback, the phone's full-accuracy GPS feeds the session until the unit is back. Nothing is transmitted, shared or used for advertising.

## Video (to record)

**Not in simulator mode**: the simulator replays a recorded trace, with no location prompt, no foreground service and no notification, so it would not show the declared use. Record it on a real Android device running a `preview` or `production` build, outdoors (car park or large open area, on foot or by bike). Short (about 30 s per part), no misleading edits, ideally filmed with a second phone or the system screen recorder.

### Part 1: phone GPS

1. Setup (off camera): reinstall the app to reset permissions; GPS source = phone; create a small track by hand in the car park (Tracks → new → finish line placed on the map, or "drive a lap" by walking a loop).
2. Settings → turn on **"Keep timing with screen off"**: the app's **explanation screen** appears (why, only during a session, nothing leaves the phone).
3. System prompt → **"Allow all the time"** (Android 11+: the app opens the location settings page, show the choice).
4. Home → **Start** a session on that track: the timer runs.
5. **Lock the screen** and pull down the shade: Chrono Karting's **foreground service notification** is visible.
6. Walk a lap to cross the line with the screen locked, then **return to the app**: the lap done with the screen off is counted.
7. **Stop** the session (long press): the notification disappears.

### Part 2: KartBox unit (if a unit is available)

1. Unit switched on outdoors and paired (Settings → KartBox unit), "Keep timing with screen off" still on.
2. **Start** a session: the source indicator shows the unit.
3. **Lock the screen**: the same service notification is visible; walk a lap.
4. **Switch the unit off** (or walk away from it), return to the app: the source has switched to the phone's GPS and laps keep being counted.
5. **Stop** the session: the notification disappears.

If no unit is available when recording, film part 1 only and state in the form: "With the KartBox Bluetooth unit, the same option and the same notification apply; location drops to low accuracy and is used to keep the session alive and for the automatic fallback to the phone's GPS."

Upload the video to YouTube as "unlisted" and paste the link in the form.
