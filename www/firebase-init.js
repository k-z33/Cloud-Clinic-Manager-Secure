/* Initialises Firebase and, in emulator mode, points every SDK at the local emulators. */
(function () {
  firebase.initializeApp(ENV.firebase);
  var fauth = firebase.auth();
  var fdb = firebase.firestore();
  var ffn = firebase.app().functions(ENV.region);

  if (ENV.mode === 'emulator') {
    var h = ENV.emulatorHost;
    fauth.useEmulator('http://' + h + ':9099', { disableWarnings: true });
    fdb.useEmulator(h, 8080);
    ffn.useEmulator(h, 5001);
    console.info('[Clinic Manager] EMULATOR MODE -> ' + h + ' (auth 9099, firestore 8080, functions 5001)');
  }
  if (ENV.offlinePersistence) {
    fdb.enablePersistence({ synchronizeTabs: true }).catch(function () { /* multi-tab / unsupported: ignore */ });
  }
  window.fauth = fauth; window.fdb = fdb; window.ffn = ffn;
})();
