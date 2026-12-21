# Android & iOS (Capacitor) on your Mac

The native apps wrap the same `www/` web app. In dev mode they talk to the **local emulators on your Mac**.

## One-time
```bash
npm run mobile:setup
```
Creates `android/` and `ios/` (both git-ignored — recreate any time), patches iOS to allow plain-HTTP to localhost (dev only), and runs `npx cap sync`.

Requirements: Android Studio (+ an AVD or USB device), Xcode, CocoaPods (`brew install cocoapods`).

## Android
```bash
npm run demo           # terminal 1 (emulators + seed)
npm run android        # terminal 2: adb reverse 9099/8080/5001 → localhost, then run
# or: npx cap open android → Run ▶ in Android Studio (run `bash scripts/android_reverse.sh` first)
```
`adb reverse` makes the emulator/device see your Mac's emulators as `localhost`, so the emulators stay bound to 127.0.0.1 (not exposed on your LAN).

## iOS
```bash
npm run demo
npx cap open ios       # choose a Simulator → Run ▶
```
The Simulator shares the Mac's network, so `localhost` works. A **physical iPhone** cannot reach your Mac's `localhost`: bind emulators to your LAN IP (`host: "0.0.0.0"` in a copy of `firebase.json`) **only on a trusted network**, and set `emulatorHost` in `www/env.js` to your Mac's IP.

## Troubleshooting
| Symptom | Fix |
| :-- | :-- |
| "Could not reach the server" on login | Emulators not running, or (Android) `adb reverse` not set — run `bash scripts/android_reverse.sh` |
| Blank screen on Android | `npx cap sync` after any change in `www/`; check `adb logcat \| grep -i chromium` |
| iOS "App Transport Security" error | Re-run `npm run mobile:setup` (adds `NSAllowsLocalNetworking`) |
| Changes not showing | `npx cap copy` (or `sync`) after editing `www/` |

## Production builds
```bash
npm run mode:prod      # needs config/firebase.prod.json; sets HTTPS scheme, disables cleartext/mixed content
npx cap sync
# iOS: remove NSAllowsLocalNetworking from Info.plist; Android: sign with a release keystore
npm run mode:dev       # switch back before committing
```
Change `appId` in `capacitor.config.json` (default `com.example.clinicmanager`) to your own reverse-domain id before publishing.
