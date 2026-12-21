#!/usr/bin/env node
/* CI/pre-commit guard: the repo must only ever contain EMULATOR config and no credentials. */
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const root = path.join(__dirname, '..'); let bad = 0;
const fail = (m) => { console.error('✘ ' + m); bad++; };
const env = fs.readFileSync(path.join(root, 'www', 'env.js'), 'utf8');
if (!/var MODE = 'emulator'/.test(env)) fail("www/env.js is not in 'emulator' mode (run: npm run mode:dev)");
if (!/projectId["']?\s*:\s*["']demo-/.test(env)) fail('www/env.js does not use a demo-* project id');
const cap = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
if (cap.server && cap.server.androidScheme === 'https' && !cap.server.cleartext) { /* prod config committed */ fail('capacitor.config.json looks like a production config'); }
const files = cp.execSync('git ls-files 2>/dev/null || find . -type f -not -path "./node_modules/*" -not -path "./functions/node_modules/*"', { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).map((f) => f.replace(/^\.\//, ''));
const patterns = [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, /"private_key_id"/, /AKIA[0-9A-Z]{16}/];
for (const f of files) {
  if (/^(node_modules|functions\/node_modules|www\/vendor)\//.test(f) || /package-lock\.json$/.test(f) || /^scripts\/check-env-clean\.js$/.test(f)) continue;
  let t; try { t = fs.readFileSync(path.join(root, f), 'utf8'); } catch (_) { continue; }
  for (const p of patterns) if (p.test(t)) fail(`possible secret in ${f}`);
  if (/\.(env|pem|p12|keystore|jks)$/.test(f) || /serviceAccount.*\.json$/i.test(f)) fail(`credential-like file committed: ${f}`);
}
if (bad) { console.error(`\n${bad} problem(s) found.`); process.exit(1); }
console.log('✔ env is emulator-only and no credential patterns found');
