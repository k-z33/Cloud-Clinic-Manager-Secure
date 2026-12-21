#!/usr/bin/env node
/* node scripts/set-mode.js emulator|production
 * Rewrites the MODE block in www/env.js and the dev/prod switches in capacitor.config.json. */
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const mode = process.argv[2];
if (!['emulator', 'production'].includes(mode)) { console.error('usage: set-mode.js emulator|production'); process.exit(1); }
let firebase = { projectId: 'demo-clinic-manager', apiKey: 'demo-api-key', authDomain: 'demo-clinic-manager.firebaseapp.com', appId: 'demo-app-id' };
let region = 'asia-south1';
if (mode === 'production') {
  const f = path.join(root, 'config', 'firebase.prod.json');
  if (!fs.existsSync(f)) { console.error('Missing config/firebase.prod.json (copy config/firebase.prod.example.json and fill it in).'); process.exit(1); }
  const c = JSON.parse(fs.readFileSync(f, 'utf8'));
  firebase = c.firebase; region = c.region || region;
  if (!firebase.projectId || /^YOUR_/.test(firebase.projectId) || /^demo-/.test(firebase.projectId)) { console.error('config/firebase.prod.json still has placeholder values.'); process.exit(1); }
}
const envPath = path.join(root, 'www', 'env.js');
const block = `/*MODE-START*/\n  var MODE = '${mode}'; // 'emulator' | 'production'\n  var FIREBASE = ${JSON.stringify(firebase)};\n  var REGION = '${region}';\n  /*MODE-END*/`;
const src = fs.readFileSync(envPath, 'utf8');
if (!/\/\*MODE-START\*\/[\s\S]*\/\*MODE-END\*\//.test(src)) { console.error('MODE markers not found in env.js'); process.exit(1); }
fs.writeFileSync(envPath, src.replace(/\/\*MODE-START\*\/[\s\S]*\/\*MODE-END\*\//, block));

const capPath = path.join(root, 'capacitor.config.json');
const cap = JSON.parse(fs.readFileSync(capPath, 'utf8'));
if (mode === 'production') { cap.server = { androidScheme: 'https' }; cap.android = { allowMixedContent: false }; }
else { cap.server = { androidScheme: 'http', cleartext: true }; cap.android = { allowMixedContent: true }; }
fs.writeFileSync(capPath, JSON.stringify(cap, null, 2) + '\n');
console.log(`[set-mode] ${mode.toUpperCase()} -> www/env.js + capacitor.config.json updated. Run "npx cap sync" for mobile builds.`);
if (mode === 'production') console.log('[set-mode] Do NOT commit www/env.js in production mode (npm run check:env will fail CI).');
