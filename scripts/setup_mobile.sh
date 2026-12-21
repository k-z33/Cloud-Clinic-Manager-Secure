#!/usr/bin/env bash
# Creates the native Android + iOS projects (Capacitor) for LOCAL emulator testing.   npm run mobile:setup
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/set-mode.js emulator
[ -d node_modules ] || npm install --no-audit --no-fund
if [ ! -d android ]; then npx cap add android; fi
if [ "$(uname)" = "Darwin" ] && [ ! -d ios ]; then
  command -v pod >/dev/null || { echo "✘ CocoaPods missing:  brew install cocoapods"; exit 1; }
  npx cap add ios
fi
# iOS: allow plain-http to localhost for the local emulators (development builds only)
PLIST=ios/App/App/Info.plist
if [ -f "$PLIST" ] && ! /usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity" "$PLIST" >/dev/null 2>&1; then
  /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" "$PLIST"
  /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" "$PLIST"
  echo "✔ iOS ATS: NSAllowsLocalNetworking enabled (REMOVE before a production build — scripts/set-mode.js production reminds you)"
fi
npx cap sync
cat <<MSG

✔ Native projects ready.
  Android :  npm run demo            (terminal 1)
             npm run android         (terminal 2: adb reverse + run on emulator/device)
             or: npx cap open android
  iOS     :  npx cap open ios        (choose a Simulator, press Run)   — Simulator reaches localhost directly
MSG
