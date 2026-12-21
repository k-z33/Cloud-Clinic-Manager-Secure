#!/usr/bin/env bash
# One-time setup for macOS/Linux:  npm run setup
set -euo pipefail
cd "$(dirname "$0")/.."
say() { printf "\n\033[1;36m▶ %s\033[0m\n" "$*"; }
need() { command -v "$1" >/dev/null 2>&1 || { echo "✘ $1 not found. $2"; exit 1; }; }

say "Checking prerequisites"
need node "Install Node 20+ :  brew install node"
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
[ "$NODE_MAJOR" -ge 20 ] || { echo "✘ Node $NODE_MAJOR found, need 20+"; exit 1; }
if ! command -v java >/dev/null 2>&1 || ! java -version >/dev/null 2>&1; then
  echo "✘ Java (JDK 17+) is required by the Firestore emulator."
  echo "   Install:  brew install openjdk@17   then follow brew's 'sudo ln -sfn ...' hint, or use Docker: docker compose up emulators"
  exit 1
fi
echo "✔ node $(node -v), $(java -version 2>&1 | head -1)"

say "Installing app dependencies (also vendors the Firebase SDK into www/vendor)"
npm install --no-audit --no-fund
say "Installing Cloud Functions dependencies"
(cd functions && npm install --no-audit --no-fund)

say "Running unit tests (backend + UI smoke)"
npm run test:functions --silent
npm run test:ui --silent

say "Done. Next:  npm run demo     (starts emulators + seeds synthetic data + opens the app)"
