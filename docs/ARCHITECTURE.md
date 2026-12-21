# Architecture

## Components

| Component | Tech | Responsibility |
| :--- | :--- | :--- |
| App (`www/`) | Vanilla JS PWA, Capacitor for Android/iOS | UI, session state, idle lock, PHI masking. Holds **no secrets** and makes **no trust decisions**. |
| Cloud Functions (`functions/`) | Node 20, `firebase-functions` v2 callable | Verifies clinic password / PINs, enforces lockout & rate limits, mints custom tokens, writes server audit events |
| Firestore + rules | `firestore.rules` | The actual authorization boundary: tenant isolation, role/field permissions, validation, append-only audit |
| Firebase Auth | custom tokens | Carries `{clinicId, role}` claims to the rules engine |
| Secret Manager | `AUTH_PEPPER` | Server-side secret mixed into every scrypt hash |
| Hosting | Firebase Hosting / nginx container | Static delivery with security headers |

## Login & role elevation

```mermaid
sequenceDiagram
  participant U as App
  participant F as Cloud Function
  participant D as Firestore (server-only docs)
  participant A as Firebase Auth
  U->>F: clinicLogin(name, password)
  F->>D: lockout/rate check → load hash
  F->>F: scrypt verify (dummy hash if clinic unknown)
  F-->>U: custom token {clinicId, role: device}
  U->>A: signInWithCustomToken
  Note over U: role=device → config only, NO patient data
  U->>F: roleLogin(role, pin)   [needs device session]
  F->>D: per-role lockout → verify PIN hash
  F-->>U: custom token {clinicId, role}
  U->>A: signInWithCustomToken
  Note over U: Firestore listeners start only now
  U->>F: lockSession()  (logout / idle / app restart)
  F-->>U: token {clinicId, role: device}  → PHI purged from memory
```

## Firestore data model

```text
clinicIndex/{slug}                 server-only   login name → clinicId
clinicsPrivate/{clinicId}          server-only   scrypt hashes: password, 3 PINs, recovery code; metadata
_security/{key}                    server-only   lockout & rate-limit counters (keys are salted hashes)

clinics/{clinicId}                 tenant        { name }                       (no secrets)
clinics/{clinicId}/config/clinic   tenant        timings, services, prices      (owner writes; never PINs)
clinics/{clinicId}/patients/{id}   tenant staff  PHI — field-level write rights per role
clinics/{clinicId}/reps/{id}       tenant staff  pharma-rep visits
clinics/{clinicId}/breaks/{id}     tenant staff  doctor breaks
clinics/{clinicId}/auditLogs/{id}  owner read    append-only
```

`clinicId` is a random 100-bit identifier, not the clinic name (the prototype used the name, which made tenants guessable).

## Deployment topologies

1. **Local emulators (demo / screenshots / recording)** — `npm run demo`. Project id `demo-clinic-manager` (the `demo-` prefix makes the tools refuse to touch real cloud resources).
2. **Firebase production** — one Firebase project per client, `asia-south1`, functions + rules + hosting via `firebase.prod.json`. See [DEPLOY_PRODUCTION.md](DEPLOY_PRODUCTION.md).
3. **Containers** — `docker compose up emulators` (no Java needed) and a hardened nginx image for the static PWA.
