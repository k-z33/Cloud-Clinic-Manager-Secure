#!/usr/bin/env bash
# Starts the Firebase emulators, seeds synthetic data and opens the app.   npm run demo
set -euo pipefail
cd "$(dirname "$0")/.."
command -v java >/dev/null 2>&1 || { echo "✘ Java 17+ missing (brew install openjdk@17) — or run: docker compose up emulators"; exit 1; }
[ -d node_modules ] || npm install --no-audit --no-fund
[ -d functions/node_modules ] || (cd functions && npm install --no-audit --no-fund)
node scripts/set-mode.js emulator >/dev/null

for p in 4000 5000 5001 8080 9099; do
  if lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1; then echo "✘ port $p is already in use (stop the other process, or an earlier demo)"; exit 1; fi
done

echo "▶ starting emulators (log: .emulators.log)"
npx firebase emulators:start --project demo-clinic-manager > .emulators.log 2>&1 &
EPID=$!
trap 'echo; echo "▶ stopping emulators"; kill $EPID 2>/dev/null || true' EXIT INT TERM

for i in $(seq 1 90); do
  if curl -s -o /dev/null http://127.0.0.1:8080 && curl -s -o /dev/null http://127.0.0.1:5000 && curl -s -o /dev/null http://127.0.0.1:9099; then break; fi
  kill -0 $EPID 2>/dev/null || { echo "✘ emulators exited early — see .emulators.log"; tail -20 .emulators.log; exit 1; }
  sleep 1
done
sleep 4   # let the functions emulator finish loading
npm run seed --silent
(command -v open >/dev/null && open http://localhost:5000) || true
echo "▶ App: http://localhost:5000   Emulator UI: http://localhost:4000   (Ctrl+C to stop)"
wait $EPID
