# Threat Model (STRIDE)

**System:** multi-tenant clinic app on Firebase. **Assets:** patient records (PHI/PII), clinic credentials (password, PINs, recovery code), billing data, audit trail, availability of the queue during clinic hours.

**Trust boundaries:** (1) device/browser ↔ Firebase (internet), (2) client claims ↔ rules engine, (3) Cloud Functions ↔ server-only Firestore collections, (4) CI/CD ↔ production project.

**Actors:** outsider; curious/malicious staff member (e.g. reception); a different clinic's user; lost/stolen device holder; compromised dependency.

| STRIDE | Threat | Mitigation in this repo | Residual |
| :--- | :--- | :--- | :--- |
| **S**poofing | Guess clinic password / PIN | scrypt + pepper, escalating lockout, per-IP limits, identical error messages, timing equalisation | Low-entropy PINs (see SECURITY_REVIEW) |
| S | Forge a role claim | Claims exist only in tokens signed by the Functions' service account; rules read `request.auth.token` | Token theft from a compromised device |
| S | Spoof another user in the audit trail | Rules require `uid == request.auth.uid` and `role == token.role` | Role-level identity only |
| **T**ampering | Staff edits fields outside their duty (e.g. reception writes clinical services) | Field-level `affectedKeys().hasOnly([...])` per role + schema validation | — |
| T | Edit/delete audit entries | Rules: `update, delete: if false` | Project owner with console access (mitigate with IAM + Cloud Audit Logs) |
| T | Inject script via patient name / IDs | Output escaping (incl. quotes), ID regex in rules, CSP `script-src 'self'` | Inline handlers still allowed (tracked) |
| **R**epudiation | "I never viewed that record" | `view_patient` and mutations logged with role + server time; auth events logged server-side | Client-side read logs are best-effort |
| **I**nfo disclosure | Cross-tenant read | Rules require `claim(clinicId) == {cid}` on every path; 4-role × 6-operation tests | Misconfiguration risk → CI gates |
| I | Credential database leak | Hashes only, server-only collection, pepper in Secret Manager | DB + pepper compromise |
| I | Data left on shared/lost device | Idle lock, PHI purged on lock, restart re-locks, offline cache off, CNIC masking | Screenshots / shoulder-surfing |
| I | Secrets in git | `.gitignore`, `check-env-clean`, gitleaks | — |
| **D**oS | Flood login / registration | Rate limits + lockouts, `maxInstances`, App Check hook (`ENFORCE_APP_CHECK`) | Lockout can lock out a legitimate clinic |
| D | Oversized/abusive writes | Rules validate sizes/types, list caps | Firestore quota abuse by valid users |
| **E**levation | Device-state user reads PHI | `device` role is data-less in rules (tested) | — |
| E | Reception becomes owner | PIN verified server-side per role; owner-only actions re-check the claim in Functions and rules | Shared PIN disclosure |
| E | Malicious dependency | Lockfiles, Dependabot, `npm audit`, CodeQL, vendored SDK pinned by lockfile | Zero-day in dependency |
