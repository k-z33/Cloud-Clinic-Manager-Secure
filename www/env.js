/* Runtime environment + Content-Security-Policy.
 * Default = LOCAL EMULATOR mode (safe: synthetic data, nothing leaves your machine).
 * `npm run mode:prod` rewrites the block between the MODE markers from config/firebase.prod.json. */
(function () {
  /*MODE-START*/
  var MODE = 'emulator'; // 'emulator' | 'production'
  var FIREBASE = {"projectId":"demo-clinic-manager","apiKey":"demo-api-key","authDomain":"demo-clinic-manager.firebaseapp.com","appId":"demo-app-id"};
  var REGION = 'asia-south1';
  /*MODE-END*/
  var host = (typeof location !== 'undefined' && location.hostname) || 'localhost';
  window.ENV = {
    mode: MODE,
    firebase: FIREBASE,
    region: REGION,
    emulatorHost: host,          // Android emulator/device: use `adb reverse` (scripts/android_reverse.sh), so this stays "localhost"
    idleMinutes: 10,             // auto-lock (HIPAA 164.312(a)(2)(iii))
    offlinePersistence: false    // true caches PHI in IndexedDB on the device; see docs/SECURITY_REVIEW.md before enabling
  };

  var connect = MODE === 'emulator'
    ? "'self' http://" + host + ":* ws://" + host + ":* http://127.0.0.1:* ws://127.0.0.1:*"
    : "'self' https://*.googleapis.com https://*.cloudfunctions.net https://*.run.app";
  var csp = [
    "default-src 'none'",
    "script-src 'self'",
    "script-src-attr 'unsafe-inline'",   // inline onclick="" handlers (tracked as tech-debt in docs/SECURITY_REVIEW.md)
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src " + connect,
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ');
  var m = document.createElement('meta');
  m.httpEquiv = 'Content-Security-Policy';
  m.content = csp;
  document.head.appendChild(m);
})();
