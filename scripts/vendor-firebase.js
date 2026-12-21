#!/usr/bin/env node
/* Copies the Firebase "compat" browser bundles from node_modules into www/vendor so the app
 * loads NO third-party scripts at runtime (strict CSP: script-src 'self') and works offline. */
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'node_modules', 'firebase');
const dst = path.join(__dirname, '..', 'www', 'vendor');
const files = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js', 'firebase-functions-compat.js'];
if (!fs.existsSync(src)) { console.log('[vendor] firebase package not installed yet - skipping'); process.exit(0); }
fs.mkdirSync(dst, { recursive: true });
for (const f of files) fs.copyFileSync(path.join(src, f), path.join(dst, f));
const v = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')).version;
console.log(`[vendor] copied ${files.length} Firebase SDK bundles (v${v}) -> www/vendor`);
