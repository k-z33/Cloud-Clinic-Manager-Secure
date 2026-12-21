# Security Review: prototype → secure deployment

The starting point was a working single-file prototype of the clinic app (Firestore-backed). A code review found
the issues below. This document records **what was wrong, what changed, and what is still risky**.

## A. Findings in the prototype and how they were fixed

| # | Finding (prototype) | Impact | Fix in this repo | Evidence |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Role (owner/doctor/reception) enforced **only in the browser** (`pinLogin`) | Anyone with the Firestore endpoint could bypass the PIN screen and read/write data directly | Roles are **claims inside server-minted tokens**; `firestore.rules` enforces them per collection and per field | `tests/rules.test.js` (role & field tests) |
| 2 | PINs stored **in plain text** in `config/clinic`, defaults `1111/2222/3333` | Anyone who could read the config learned all three PINs | PINs exist only as **scrypt hashes with a server pepper** in a server-only collection; weak/default PINs are rejected; config cannot contain a `pins` field | `functions/test/*`, rules test "PINs can never be stored there" |
| 3 | Clinic password hash + salt downloaded to the browser and verified **client-side** | Hash exfiltration → offline brute force | Verification happens in a Cloud Function; no credential material ever reaches a client | `service.js`, rules deny `clinicsPrivate` |
| 4 | Password hashed with a **single round of SHA-256** | Fast hash: billions of guesses/second | scrypt N=32768, r=8, p=1 + HMAC pepper, constant-time compare | `core.test.js` |
| 5 | Clinic ID = **slug of the clinic name** | Guessable tenant identifiers | Random 100-bit `clinicId`; login by name goes through a server-only index; errors are identical for unknown/wrong | "indistinguishable" tests, `verify` section 4 |
| 6 | Audit trail = array **inside each patient document** | Editable/deletable by any writer; no accountability | Dedicated append-only `auditLogs` (no update/delete), `uid`/`role` must match the token, `at` must equal server time | rules tests "append-only and tamper-evident" |
| 7 | CNIC/phone shown in clear to all roles; no auto-lock; PHI stayed in memory after logout | PII exposure on shared devices | CNIC masked for reception; 10-minute idle lock; logout/lock drops PHI and downgrades the token; restart always re-locks | `ui_smoke.test.js` |

Additional hardening: HTML escaping now includes quotes (attribute-context XSS), document-ID format validation in
rules, strict CSP with a locally vendored SDK (no third-party script origins), emulator-only demo-data tools,
no real clinic details in source defaults.

## B. Residual risks (honest register)

| Risk | Severity | Why it remains | Recommended next step |
| :--- | :-: | :--- | :--- |
| Shared role identities (no per-person accounts) | High | Product decision: staff share a PIN per role | Firebase Auth user accounts + MFA; audit by person |
| Low-entropy PINs | Medium | 4–8 digits are inherently guessable offline if hashes **and** pepper leak | Keep pepper in Secret Manager only; move to per-user passkeys/MFA |
| Role changes/revocation apply at next token refresh (≤ 1 h) | Medium | Tokens are not revoked on PIN/password change | `revokeRefreshTokens` + `checkRevoked`, shorter token life |
| Client-originated audit entries can be skipped by a modified client | Medium | Firestore reads cannot trigger server code | Route PHI reads through callable functions, or enable Cloud Audit data-access logs |
| Open registration (anyone can create a clinic) | Medium | Needed for self-service demo; rate-limited per IP only | App Check + invite codes/CAPTCHA |
| CSP allows `script-src-attr 'unsafe-inline'` and inline styles | Low–Med | UI uses inline `onclick` and `style=` | Refactor to `addEventListener`, class-based styles, then drop `unsafe-inline` |
| Offline cache disabled by default | Low | Enabling it stores PHI unencrypted in IndexedDB | Keep off, or add device-level encryption/MDM controls |
| Lockout can be abused to deny service to a clinic name | Low | Trade-off for brute-force protection | Alerting on lockouts, IP-aware exceptions |
| Not independently penetration-tested | — | Portfolio project | Third-party pentest before real PHI |

## C. What is verified automatically

* `npm run test:functions` — 24 tests (crypto, policies, lockout, registration/login/role/recovery flows against an in-memory fake).
* `npm run test:ui` — 11 tests (CSP, PIN-gated listeners, lock/purge, XSS, masking, every tab for every role).
* `npm run test:rules` — Firestore rules against the emulator (tenant isolation, RBAC, validation, audit).
* `npm run verify` — black-box checks against the running stack.
