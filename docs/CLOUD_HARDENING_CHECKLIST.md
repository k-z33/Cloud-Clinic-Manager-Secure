# Cloud Hardening Checklist (Firebase / Google Cloud)

Tick these before any real deployment. ✅ = already enforced by this repo, ☐ = deployment task for you.

## Project & identity
- ☐ One Firebase project **per client**, in a region close to the clinic (functions default: `asia-south1`; Firestore location is permanent — choose at creation)
- ☐ Sign the provider's **Business Associate Agreement** and confirm every service you use is covered by it
- ☐ Least-privilege IAM: no shared owner accounts, 2-step verification on all console users, separate deployer service account for CI
- ☐ Organisation policy / budget alerts so a runaway bill or abuse is noticed

## Authentication & secrets
- ✅ Credentials verified server-side only; hashes in a server-only collection
- ☐ `firebase functions:secrets:set AUTH_PEPPER` with a random 32-byte value (`openssl rand -base64 32`); never reuse across clients; back it up — losing it invalidates every password/PIN
- ☐ Enable **App Check** (reCAPTCHA Enterprise / App Attest / Play Integrity), then deploy functions with `ENFORCE_APP_CHECK=true`
- ☐ Restrict the Web API key (HTTP referrers / app IDs) in Google Cloud Console
- ☐ Disable unused sign-in providers in Authentication → Sign-in method (this app only uses custom tokens)

## Firestore
- ✅ `firestore.rules` deployed from the repo (`npm run deploy:rules`) — default deny, tenant isolation, field-level RBAC
- ☐ Enable **Point-in-time recovery** and scheduled backups; test a restore quarterly
- ☐ Enable **Cloud Audit Logs → Data Access** for Firestore (closes the "client-side read log is best-effort" gap)
- ☐ Delete protection on the database; TTL policy for old `auditLogs` per your retention rule (e.g. 6 years for HIPAA documentation)

## Functions
- ✅ `maxInstances` capped, secrets bound via Secret Manager, errors masked
- ☐ Alert on: elevated `resource-exhausted` (lockouts), 5xx rate, unusual registration volume
- ☐ Keep the runtime current (Node 20 → 22 when supported); Dependabot PRs reviewed weekly

## Hosting / web
- ✅ HSTS, CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP/CORP (`firebase.prod.json`)
- ☐ Submit the domain to the HSTS preload list only after you are sure about HTTPS everywhere
- ☐ Custom domain + managed TLS certificate

## Mobile
- ☐ Production builds use `npm run mode:prod` (HTTPS scheme, no cleartext, no ATS exception) — remove `NSAllowsLocalNetworking` from `Info.plist`
- ☐ Release-sign Android with a keystore stored in a secrets manager (never committed); enable Play App Signing
- ☐ Enforce device passcode/encryption via MDM for clinic-owned tablets; remote-wipe procedure documented

## Operations
- ☐ Incident runbook: who is called, how a clinic is locked out/closed, how to rotate `AUTH_PEPPER` (forces password reset for all clinics), breach-notification timeline
- ☐ Quarterly: review audit logs, rotate deployer credentials, run `npm audit`, re-run `npm test` and `npm run verify` against a staging project
