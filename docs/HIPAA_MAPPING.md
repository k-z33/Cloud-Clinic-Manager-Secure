# HIPAA Security Rule — control mapping (illustrative)

> A technical mapping to support portfolio discussion. It is **not** a compliance attestation. Using any cloud
> service for real PHI requires a signed Business Associate Agreement and a formal risk analysis (§164.308(a)(1)).

| HIPAA citation | Requirement | Implementation here | Status |
| :--- | :--- | :--- | :--- |
| §164.312(a)(1) | Access control | Tenant isolation + role/field RBAC in `firestore.rules`; data-less `device` state | ✅ Implemented & tested |
| §164.312(a)(2)(i) | Unique user identification | Role-level identities (`clinicId:role`); per-person accounts not yet implemented | ⚠️ Partial |
| §164.312(a)(2)(iii) | Automatic logoff | 10-minute idle lock; re-lock on app restart | ✅ |
| §164.312(a)(2)(iv) | Encryption & decryption | Provider-managed encryption at rest (Google Cloud); no additional app-layer encryption | ◐ Provider-managed |
| §164.312(b) | Audit controls | Append-only `auditLogs`; server-side auth events; owner viewer | ✅ (client read-logging best-effort) |
| §164.312(c)(1) | Integrity | Schema validation, field-level write limits, no client delete except owner | ✅ |
| §164.312(d) | Person/entity authentication | Server-verified clinic password + per-role PIN; lockout | ⚠️ No MFA |
| §164.312(e)(1) | Transmission security | TLS to Google endpoints; HSTS + CSP `connect-src` allow-list in production | ✅ |
| §164.308(a)(1)(ii)(A) | Risk analysis | `THREAT_MODEL.md`, `SECURITY_REVIEW.md` | ✅ (informal) |
| §164.308(a)(1)(ii)(D) | Information system activity review | Owner audit tab; Cloud Audit Logs recommended | ✅ / ◐ |
| §164.308(a)(5)(ii)(D) | Password management | Password & PIN policy, scrypt, single-use rotating recovery codes | ✅ |
| §164.308(a)(6) | Security incident procedures | Lockout events and failed logins logged; runbook items in the hardening checklist | ◐ |
| §164.308(a)(7) | Contingency plan | Firestore backups/PITR in `CLOUD_HARDENING_CHECKLIST.md` (deployment task) | ◐ Documented |
| §164.310(d)(1) | Device & media controls | Offline cache off, PHI purged on lock, MDM guidance in checklist | ◐ |
| §164.308(b)(1) | Business associates | BAA with cloud provider required before real PHI | 📋 Process |

Related NIST CSF 2.0 outcomes touched: PR.AA (identity & access), PR.DS (data security), PR.PS (platform security), DE.CM (monitoring), GV.SC (supply chain).
