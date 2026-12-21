# 🏥 Clinic Manager Secure — Secure Cloud-Based Healthcare Application Deployment

> **A multi-tenant clinic management app (PWA + Android + iOS) re-engineered from a working prototype into a security-hardened cloud deployment: server-side authentication, tenant isolation and role-based access in Firestore rules, append-only audit logging, strict CSP, secrets hygiene, automated tests, CI/CD security gates, and a one-command local demo.**

![Node](https://img.shields.io/badge/Node-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%7C%20Firestore%20%7C%20Functions-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Mobile](https://img.shields.io/badge/Mobile-Android%20%7C%20iOS%20(Capacitor)-3880FF?style=for-the-badge&logo=capacitor&logoColor=white)
![Security](https://img.shields.io/badge/Security-RBAC%20%7C%20Audit%20Log%20%7C%20CSP%20%7C%20scrypt-C0392B?style=for-the-badge)
![Frameworks](https://img.shields.io/badge/Mapped%20to-HIPAA%20%7C%20NIST%20CSF%202.0-00A9E0?style=for-the-badge)
![Data](https://img.shields.io/badge/Data-100%25%20Synthetic-F59E0B?style=for-the-badge)

* **Author:** Dr. Kainat Zahra Khalil, BDS · EduQual Level 6 Diploma in AI Operations (Al Nafi — Enterprise Cyber Defense track)
* **Repository:** [github.com/k-z33/Cloud-Clinic-Manager-Secure](https://github.com/k-z33/Cloud-Clinic-Manager-Secure)
* **Built:** December 2026 · **Status:** Complete for portfolio use (limitations documented, not hidden)

---

## 🎯 What This Project Is

A real, working clinic app (walk-in/advance bookings, live queue, billing with doctor-vs-reception mismatch alerts, pharma-rep visits, reports) that started as a prototype where **role checks, password verification and PIN storage all lived in the browser** — fine for a demo, unacceptable for patient data.

This repository is the **secure deployment of that app**. Every design decision answers one question:

> *"If an attacker, a curious staff member, or another clinic tries this — what exactly stops them, and how do we prove it?"*

The write-up of what was wrong, what changed, and what is still risky is in [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md) — including a before/after table of seven concrete findings from a code review of the prototype.

---

## 👩‍💻 Skills Demonstrated

| Domain | What Was Actually Built |
| :--- | :--- |
| **Secure Cloud Architecture** | Firebase serverless stack (Auth + Firestore + Cloud Functions + Hosting) with per-tenant isolation, region pinning, least-privilege design and prod/dev config separation |
| **Identity & Access Management** | Custom-token auth minted only after server-side checks; `{clinicId, role}` claims; 3 roles + a data-less `device` state; idle auto-lock; forced re-lock on app restart |
| **Authorization as Code** | `firestore.rules`: tenant isolation, field-level write permissions per role, input validation, document-ID injection guard, default-deny — with 20+ rules unit tests |
| **Credential Security** | scrypt (N=32768) + server-side pepper (Secret Manager), constant-time compare, password/PIN policy, one-time rotating recovery codes |
| **Attack Resistance** | Escalating lockout (5 fails → 15 min → … → 24 h), per-IP rate limits, no account-enumeration oracle, timing equalisation for unknown clinics |
| **Audit & Accountability** | Append-only tenant audit trail (client + server events), role/uid anti-spoofing and anti-backdating in rules, owner-only viewer |
| **AppSec / Frontend hardening** | Strict CSP (`script-src 'self'`, no eval, no third-party origins — Firebase SDK vendored), output escaping incl. quotes, PHI masking, PHI purged from memory on lock |
| **DevSecOps** | GitHub Actions: unit + UI + rules tests, gitleaks secret scan, `npm audit`, CodeQL, Dependabot, env-leak guard |
| **Container hardening** | Non-root nginx, read-only rootfs, `cap_drop: ALL`, `no-new-privileges`, localhost-only port publishing |
| **GRC / Compliance** | Threat model (STRIDE), HIPAA Security Rule control mapping, cloud hardening checklist, honest residual-risk register |
| **Mobile** | Capacitor Android + iOS builds that run against the local emulators |

---

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph Client["Client (PWA · Android · iOS)"]
    UI[App UI<br/>strict CSP, PHI masking, idle lock]
  end
  subgraph Firebase["Firebase project (one per client / region-pinned)"]
    FN["Cloud Functions<br/>clinicLogin · roleLogin · lockSession<br/>updatePins · changePassword · recovery"]
    AU[Firebase Auth<br/>custom tokens]
    FS[("Firestore<br/>+ security rules")]
    SM[[Secret Manager<br/>AUTH_PEPPER]]
  end
  UI -- "1 password / PIN (TLS)" --> FN
  FN -- "scrypt verify, lockout, audit" --> FS
  FN -- "2 custom token {clinicId, role}" --> UI
  UI -- "3 sign in" --> AU
  UI -- "4 reads/writes with claims" --> FS
  SM -.-> FN
```

**Session ladder** — what a device can do at each step:

| State | How you get it | Can read | Can write |
| :--- | :--- | :--- | :--- |
| signed out | — | nothing | nothing |
| `device` | clinic name + password (server-verified) | clinic name, public config | nothing |
| `reception` | + receptionist PIN | tenant data | register patients, billing, queue movement |
| `doctor` | + doctor PIN | tenant data | recorded services + acknowledgements only |
| `owner` | + owner PIN | tenant data + audit trail | everything incl. config, deletes |

Full diagrams and data model: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

---

## 🔐 Security Controls at a Glance

| Layer | Control | Where |
| :--- | :--- | :--- |
| Identity | Server-side password/PIN verification, signed custom tokens | `functions/src/service.js` |
| Tenant isolation | `request.auth.token.clinicId == {cid}` on every path | `firestore.rules` |
| RBAC | Field-level update rights per role (reception ≠ doctor ≠ owner) | `firestore.rules` |
| Secrets | scrypt + pepper in Secret Manager; no PINs/hashes readable by any client | `functions/src/core.js` |
| Brute force | Escalating lockout + IP rate limits, identical errors for unknown clinics | `functions/src/service.js` |
| Audit | Append-only `auditLogs`, spoof- and back-date-proof | `firestore.rules`, `www/app.js` |
| Transport & browser | CSP, HSTS, X-Frame-Options, Referrer/Permissions-Policy, no CDN scripts | `firebase.prod.json`, `www/env.js` |
| Data minimisation | CNIC masked for reception, PHI dropped from memory on lock, audit targets are IDs not names | `www/app.js` |
| Supply chain | Locked deps, Dependabot, `npm audit`, CodeQL, gitleaks | `.github/` |

---

## ▶️ Run It on macOS (≈ 5 minutes)

**Prerequisites:** Node 20+ (`brew install node`) and Java 17+ for the Firestore emulator (`brew install openjdk@17`).  
No Java? Use Docker instead: `docker compose up emulators` (see [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md)).

```bash
unzip clinic-manager-secure.zip && cd clinic-manager-secure
npm run setup          # installs deps, vendors Firebase SDK, runs backend + UI tests
npm run demo           # starts emulators, seeds synthetic data, opens http://localhost:5000
```

In a **second terminal**:

```bash
npm run verify         # black-box security checks against the running stack (great for screen recording)
npm test               # backend + UI + Firestore-rules tests
```

### Demo credentials (synthetic, local emulator only)

| Clinic | Password | Owner PIN | Doctor PIN | Reception PIN |
| :--- | :--- | :--- | :--- | :--- |
| `Demo Heart Clinic` | `Demo#Clinic-2026` | `482915` | `731946` | `205837` |
| `Second Demo Clinic` | `Other#Clinic-2026` | `135790` | `246801` | `357913` |

Use two browser windows (one per clinic) to demonstrate tenant isolation.

---

## 📱 Android & iOS on your Mac

```bash
npm run mobile:setup   # creates android/ and ios/ projects, patches iOS for local emulators, syncs
npm run demo           # terminal 1
npm run android        # terminal 2 — adb reverse + run on emulator/USB device
npx cap open ios       # then press ▶ in Xcode (Simulator reaches localhost directly)
```
Requirements: Android Studio + an AVD, Xcode + CocoaPods (`brew install cocoapods`). Details and troubleshooting: [`docs/MOBILE.md`](docs/MOBILE.md).

---

## 🧪 Test Suites

| Suite | Command | Needs | Covers |
| :--- | :--- | :--- | :--- |
| Backend logic | `npm run test:functions` | Node only | hashing, pepper fail-closed, password/PIN policy, lockout maths, registration, login, role login, tenant separation, recovery-code single-use, no secrets in audit logs |
| UI smoke | `npm run test:ui` | Node only | CSP present, no data listeners before PIN, logout/idle lock purge PHI & downgrade token, persisted elevated session downgraded on start, XSS escaping, CNIC masking by role |
| Firestore rules | `npm run test:rules` | Java + emulator | tenant isolation across all roles, device role has no PHI, field-level role rights, validation, server-only collections, append-only audit log |
| Deployment verify | `npm run verify` | running demo | headers, anonymous DB access = 403, enumeration-safe login errors, brute-force lockout = 429, secrets hygiene |

> Add your own run output / screenshots under `docs/screenshots/` (see the capture list in [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md)) so reviewers can see the evidence at a glance.

---

## 📁 Repository Layout

```text
clinic-manager-secure/
├── README.md · SECURITY.md · LICENSE
├── firestore.rules                 # tenant isolation + RBAC + validation + audit trail rules
├── firebase.json                   # emulator + dev hosting config
├── firebase.prod.json              # production hosting (HSTS, CSP, …) / deploy config
├── functions/                      # Cloud Functions (server-side auth)
│   ├── index.js                    #   callable endpoints
│   ├── src/core.js                 #   scrypt, policies, lockout maths (pure, unit-tested)
│   ├── src/service.js              #   business logic with injected deps
│   ├── scripts/seed.js             #   synthetic demo data (emulator only)
│   └── test/                       #   in-memory fakes + tests
├── www/                            # the app (PWA / Capacitor web dir)
│   ├── index.html · app.js · style.css · env.js (CSP) · firebase-init.js · sw.js · manifest
│   └── vendor/                     #   Firebase SDK copied locally by `npm install`
├── tests/                          # rules tests (emulator) + UI smoke tests (jsdom)
├── scripts/                        # setup, demo, verify, mobile, mode switch, secret guard
├── docs/                           # architecture, threat model, security review, HIPAA map, checklists
├── Dockerfile · docker-compose.yml · Dockerfile.emulators · nginx/   # hardened containers
├── capacitor.config.json · resources/icon.png
└── .github/                        # CI, CodeQL, Dependabot
```

---

## ⚠️ Known Limitations & Scope Notes (documented, not hidden)

* **Synthetic data only.** Not validated for real PHI. Before any real use: sign the provider's BAA, complete a formal risk analysis, and get an independent penetration test.
* **Role-level identities, not per-person accounts.** Staff share a PIN per role, so the audit trail shows *role*, not *person*. Per-user accounts + MFA are the recommended next step.
* **PINs are low-entropy by nature.** Mitigated by server-only storage, scrypt + pepper and lockout — but a combined database + pepper compromise would make offline guessing practical.
* **Role changes take effect at next token refresh (≤ 1 h).** Token revocation on PIN change is not implemented.
* **CSP keeps `script-src-attr 'unsafe-inline'` / inline styles** because the UI uses inline `onclick=` handlers (tracked refactor).
* **Client-side audit of record views is best-effort** (a modified client could skip it). Authentication events are logged server-side and are authoritative; enable Cloud Audit data-access logs for the rest.
* **Offline persistence is off by default** (it would cache PHI unencrypted on the device).
* **Rules/functions were designed for the Firebase emulators first**; production deployment steps are in [`docs/DEPLOY_PRODUCTION.md`](docs/DEPLOY_PRODUCTION.md) and need a Blaze-plan Firebase project for Cloud Functions.

---

## 📜 License / Use

MIT — portfolio and educational project. Not legal advice, not a compliance certification, and not a production medical system.

---

## 👤 Author

**Dr. Kainat Zahra Khalil** — BDS · PMDC-registered Dental Surgeon · EduQual Level 6 Diploma in AI Operations

Combining a clinical healthcare background with hands-on cloud security, GRC and AI operations — focused on **Healthcare Security / Cloud Security / SOC & AI Governance** roles and long-term healthcare cybersecurity innovation.

* **GitHub:** [@k-z33](https://github.com/k-z33)
* **Related projects:** [MedAudit-GRC](https://github.com/k-z33/MedAudit-GRC) · [Healthcare_IOMT-EDR](https://github.com/k-z33/Healthcare_IOMT-EDR)
