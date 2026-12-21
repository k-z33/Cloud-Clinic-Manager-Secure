# Security Policy

This is a **portfolio / educational project** built on synthetic data. It is not certified for production
handling of real patient information. See [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) for the full
list of controls and the *known residual risks*.

## Reporting a vulnerability
Open a private security advisory on GitHub (Security → Advisories → *Report a vulnerability*) or email the
maintainer listed on the GitHub profile. Please include steps to reproduce. Do not include real patient data.

## Supported versions
Only the `main` branch is maintained.

## Handling secrets
- No credentials are committed. `npm run check:env` and the CI `gitleaks` job enforce this.
- Production values live in Secret Manager (`AUTH_PEPPER`) and the untracked `config/firebase.prod.json`.
