#!/usr/bin/env bash
# Lets an Android emulator/USB device reach the emulators running on your Mac as "localhost".
set -euo pipefail
ADB="$(command -v adb || echo "${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb")"
[ -x "$ADB" ] || { echo "✘ adb not found. Install Android Studio or add platform-tools to PATH."; exit 1; }
for p in 9099 8080 5001; do "$ADB" reverse tcp:$p tcp:$p; done
echo "✔ adb reverse set for 9099 (auth), 8080 (firestore), 5001 (functions)"
