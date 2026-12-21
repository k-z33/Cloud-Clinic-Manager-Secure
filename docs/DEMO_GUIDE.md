# Demo, Screenshot & Screen-Recording Guide (macOS)

## 0. Start the stack
```bash
npm run setup     # once
npm run demo      # terminal 1 — emulators + seed + opens http://localhost:5000
```
No Java? Use Docker:
```bash
docker compose up -d emulators
docker compose exec emulators npm --prefix functions install
docker compose exec emulators npm --prefix functions run seed
open http://localhost:5000
```
Recording: **⌘ + Shift + 5** (screen recording) · Screenshot: **⌘ + Shift + 4** (or **⌘ + Shift + 3** full screen).

## 1. Suggested 3-minute recording (storyline)
| Time | Scene | What to say |
| :-- | :-- | :-- |
| 0:00 | Terminal: `npm test` (or `npm run test:functions && npm run test:ui`) | "Every security claim is backed by automated tests." |
| 0:25 | Terminal 2: `npm run verify` | "Black-box checks: anonymous reads are 403, wrong logins are indistinguishable, the 6th attempt is locked out." |
| 0:55 | Browser `http://localhost:5000`: log in to **Demo Heart Clinic** → PIN screen | "Clinic password gets a device session only — no patient data yet." |
| 1:15 | Enter reception PIN `222237` → Queue/Book; open a patient | "Reception sees a masked CNIC and cannot edit clinical fields." |
| 1:45 | Log out → doctor PIN `333346`; record services | "Doctor writes only recorded services; a billing mismatch raises an alert." |
| 2:10 | Log out → owner PIN `111115` → **Audit** tab | "Every view and change is in an append-only trail." |
| 2:35 | Emulator UI `http://localhost:4000` → Firestore → show `clinicsPrivate` has only hashes | "No PINs or passwords in clear text, anywhere." |
| 2:50 | Second window: **Second Demo Clinic** can't see Clinic A | "Tenant isolation is enforced by Firestore rules, not by the UI." |

## 2. Screenshot checklist (save in `docs/screenshots/`)
1. `01-tests-passing.png` — `npm test` output
2. `02-verify-report.png` — `npm run verify` (all ✔)
3. `03-login-pin-gate.png` — PIN screen after clinic login
4. `04-queue-owner.png` — owner dashboard/queue
5. `05-audit-trail.png` — Audit tab
6. `06-emulator-firestore-hashes.png` — `clinicsPrivate` document in Emulator UI (hashes only)
7. `07-rules-denied.png` — a denied write in the Emulator UI/requests tab or a failed rules test
8. `08-android.png`, `09-ios.png` — app running on emulator/simulator

Then embed them in the README, e.g. `![Verify report](docs/screenshots/02-verify-report.png)`.

## 3. Show the "before vs after"
Open `docs/SECURITY_REVIEW.md` side by side with `firestore.rules` and the verify report — recruiters see the *problem → fix → evidence* chain in one screen.
