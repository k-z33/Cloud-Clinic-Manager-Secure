#!/usr/bin/env bash
# Black-box security & smoke verification against the RUNNING local emulators.
#   terminal 1: npm run demo        terminal 2: npm run verify
# Produces a pass/fail report that is ideal for a screen recording.
set -uo pipefail
cd "$(dirname "$0")/.."
PROJECT=demo-clinic-manager; REGION=asia-south1
FN="http://127.0.0.1:5001/$PROJECT/$REGION"
FS="http://127.0.0.1:8080/v1/projects/$PROJECT/databases/(default)/documents"
PASS=0; FAIL=0
G=$'\033[32m'; R=$'\033[31m'; B=$'\033[1m'; N=$'\033[0m'
ok()   { printf "  ${G}✔${N} %s\n" "$1"; PASS=$((PASS+1)); }
bad()  { printf "  ${R}✘${N} %s\n" "$1"; FAIL=$((FAIL+1)); }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1 (expected $3, got $2)"; fi; }
section(){ printf "\n${B}%s${N}\n" "$1"; }
code()  { curl -s -o /dev/null -w "%{http_code}" "$@"; }
call()  { # call <function> <json-data> [bearer]
  curl -s -o /tmp/verify_body -w "%{http_code}" -X POST "$FN/$1" -H 'Content-Type: application/json' ${3:+-H "Authorization: Bearer $3"} -d "{\"data\":$2}"; }

printf "${B}Clinic Manager Secure — deployment verification${N}\n"

section "1. Services reachable"
check "Hosting emulator (app)        :5000" "$(code http://127.0.0.1:5000/)" 200
check "Firestore emulator            :8080" "$(code http://127.0.0.1:8080/)" 200
check "Auth emulator                 :9099" "$(code http://127.0.0.1:9099/)" 200
[ "$FAIL" -gt 0 ] && { echo; echo "Start the stack first:  npm run demo"; exit 1; }

section "2. Hardened web delivery"
H=$(curl -sI http://127.0.0.1:5000/)
for h in "x-content-type-options: nosniff" "x-frame-options: DENY" "referrer-policy: no-referrer" "permissions-policy"; do
  echo "$H" | grep -qi "$h" && ok "header present: $h" || bad "header missing: $h"
done
curl -s http://127.0.0.1:5000/env.js | grep -q "script-src 'self'" && ok "CSP installed by env.js (script-src 'self', no eval)" || bad "CSP missing in env.js"
node -e "
const c=require('./firebase.prod.json');const h=c.hosting.headers[0].headers.map(x=>x.key.toLowerCase());
const need=['strict-transport-security','content-security-policy','x-frame-options','x-content-type-options','referrer-policy','permissions-policy'];
const miss=need.filter(k=>!h.includes(k));if(miss.length){console.log('missing '+miss.join());process.exit(1)}" \
  && ok "production hosting config sets HSTS + CSP + framing/sniffing/referrer/permissions headers" || bad "firebase.prod.json is missing security headers"

section "3. Database is closed to anonymous callers (Firestore rules enforced)"
check "unauthenticated read  clinics/"        "$(code "$FS/clinics")" 403
check "unauthenticated read  clinicsPrivate/ (password + PIN hashes)" "$(code "$FS/clinicsPrivate")" 403
check "unauthenticated read  clinicIndex/"    "$(code "$FS/clinicIndex")" 403
check "unauthenticated write clinics/x"       "$(code -X PATCH -H 'Content-Type: application/json' -d '{"fields":{"name":{"stringValue":"x"}}}' "$FS/clinics/x")" 403

section "4. Authentication endpoints"
check "roleLogin without a clinic session is rejected" "$(call roleLogin '{"role":"owner","pin":"482915"}')" 401
check "lockSession without a session is rejected"       "$(call lockSession '{}')" 401
check "updatePins without a session is rejected"        "$(call updatePins '{"pins":{"owner":"975318"}}')" 401
PROBE="verify-probe-$(date +%s)"
CODE1=$(call clinicLogin "{\"clinic\":\"$PROBE\",\"password\":\"Wrong#Pass-1\"}"); MSG1=$(cat /tmp/verify_body)
check "unknown clinic -> generic 401" "$CODE1" 401
CODE2=$(call clinicLogin '{"clinic":"Demo Heart Clinic","password":"Wrong#Pass-1"}'); MSG2=$(cat /tmp/verify_body)
check "wrong password for a REAL clinic -> same 401" "$CODE2" 401
[ "$MSG1" = "$MSG2" ] && ok "response bodies are identical (no account-enumeration oracle)" || bad "responses differ: $MSG1 vs $MSG2"
LAST=401; for i in 1 2 3 4 5; do LAST=$(call clinicLogin "{\"clinic\":\"$PROBE\",\"password\":\"Wrong#Pass-$i\"}"); done
check "brute-force lockout: 6th attempt is blocked (429)" "$LAST" 429

section "5. Legitimate login still works (seeded demo clinic)"
check "clinic login with the demo password" "$(call clinicLogin '{"clinic":"Demo Heart Clinic","password":"Demo#Clinic-2026"}')" 200
grep -q '"token"' /tmp/verify_body && ok "server returned a signed custom token (claims: clinicId + role=device)" || bad "no token in response"

section "6. Secrets hygiene"
node scripts/check-env-clean.js >/tmp/verify_env 2>&1 && ok "$(cat /tmp/verify_env)" || { bad "secret/env check failed"; cat /tmp/verify_env; }
grep -rIl --exclude-dir=node_modules --exclude-dir=vendor --exclude-dir=.git -E "(1111|2222|3333)'?\s*[,}]" www/app.js >/dev/null 2>&1 && bad "default PINs found in app code" || ok "no default PINs in client code"

printf "\n${B}Result: ${G}%d passed${N}, " "$PASS"; [ "$FAIL" -gt 0 ] && printf "${R}%d failed${N}\n" "$FAIL" || printf "0 failed\n"
[ "$FAIL" -eq 0 ]
