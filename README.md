# TrapPadd Sheets

Offline character sheets for your tabletop games. Each game holds its own Characters and Playable NPCs,
using the same sheet as TrapPadd (identity, status, power & weakness, stats, skills, feats, clothing,
gear, progress, summary, picture), with dice buttons.

**No internet, no accounts, no server, no monthly cost.** Everything is saved on the device it's typed on.
Use **Save backup / Restore backup** on the home screen to keep a copy or to move sheets between your
phone and PC. Restoring merges: it never overwrites a sheet that's newer on this device.

One codebase (`src/`) runs as:

| Platform | How it's packaged | Folder |
|---|---|---|
| Windows | Electron desktop app | `electron/` |
| Android | Capacitor native app | `android/` |
| iPhone / iPad | Capacitor native app | `ios/` |
| Mac (bonus) | Electron | `electron/` |

---

## Windows

The ready-made `TrapPadd-Sheets-Windows-1.0.0.zip`: unzip it anywhere (e.g. Documents), open the folder,
double-click **TrapPadd Sheets.exe**. Right-click it → *Send to → Desktop (create shortcut)* for a shortcut.
Windows may show "Windows protected your PC" the first time because the app isn't signed: click
**More info → Run anyway**.

Want a proper installer instead? See *Easiest: let GitHub build it* below, or on a Windows PC with Node.js:
`npm install` then `npm run dist:win`.

## Android

### Easiest: let GitHub build it
1. Make a free GitHub repo and upload this whole folder to it (GitHub Desktop is easiest).
2. Open the repo's **Actions** tab. The "Build apps" run starts on its own; wait ~5 minutes.
3. Open the finished run → **Artifacts** → download *TrapPadd-Sheets-Android* (an `.apk`) and
   *TrapPadd-Sheets-Windows-Installer*.
4. Send the `.apk` to your phone, open it, and allow "Install unknown apps" when Android asks.

### Or with Android Studio (on your Mac mini)
1. Install Node.js 22+ and Android Studio.
2. In this folder: `npm install` then `npm run cap:sync`.
3. `npx cap open android`, wait for Gradle to finish, plug in the phone, press ▶ Run.
   For a file to share: *Build → Build App Bundle(s)/APK(s) → Build APK(s)*.

## iPhone / iPad (needs the Mac mini)

Apple only allows iOS apps to be built on a Mac with Xcode.
1. Install Xcode (App Store) and Node.js 22+.
2. In this folder: `npm install` then `npm run cap:sync`.
3. `npx cap open ios`. In Xcode click the **App** project → *Signing & Capabilities* → pick your
   Apple ID as Team (a free Apple ID works).
4. Plug in the iPhone, choose it at the top, press ▶. On the phone: *Settings → General → VPN & Device
   Management* → trust your Apple ID.

A free Apple ID install expires after 7 days (just press ▶ again). To keep it permanently or give it to
your players, you need the Apple Developer Program ($99/yr) and TestFlight.

## Mac (optional)
`npm install` then `npm run dist:mac` → a `.dmg` in `release/`.

## Changing the app
Edit files in `src/`, then `npm run dev` to try it in a browser, and `npm run cap:sync` before
rebuilding the phone apps.

## Moving characters over from TrapPadd
The restore button accepts TrapPadd Sheets backup files (`.json`). The old TrapPadd database is paused
while Floot hosting is off; once it's reachable, its characters can be converted into one of these
backup files and restored.
