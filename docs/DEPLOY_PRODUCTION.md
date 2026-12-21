# Deploying to a real Firebase project

> Requires the **Blaze (pay-as-you-go)** plan because Cloud Functions need it. A single small clinic typically costs very little, but set a budget alert.

1. **Create the project** (one per client) at https://console.firebase.google.com → enable **Firestore** (production mode, region e.g. `asia-south1`) and **Authentication** (initialise it; no sign-in providers are required — the app uses custom tokens).
2. **Register a Web app** → copy the config → `cp config/firebase.prod.example.json config/firebase.prod.json` and fill it in.
3. **Link the project:** `npx firebase login && npx firebase use --add` (choose the project; this edits `.firebaserc` locally — don't commit client project ids if you publish the repo).
4. **Set the pepper secret:**
   ```bash
   openssl rand -base64 32 | npx firebase functions:secrets:set AUTH_PEPPER --data-file -
   ```
5. **Deploy backend + rules:**
   ```bash
   npm run deploy:rules
   npm run deploy:functions
   ```
6. **Switch the app to production and deploy hosting:**
   ```bash
   npm run mode:prod
   npm run deploy:hosting
   npm run mode:dev        # restore emulator config before committing
   ```
7. **Harden:** work through [CLOUD_HARDENING_CHECKLIST.md](CLOUD_HARDENING_CHECKLIST.md) (App Check, backups/PITR, audit logs, key restrictions).
8. **Smoke test** on a phone: register a clinic, store the recovery code, log in with each role, confirm another clinic cannot see the data.

Region note: if you change the Functions region, set `REGION` in `config/firebase.prod.json` **and** `FUNCTIONS_REGION` for the deploy so client and server agree.
