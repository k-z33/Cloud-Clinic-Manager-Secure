'use strict';
/**
 * UI smoke test: loads the real www/app.js in jsdom against a mocked Firebase layer.
 * Verifies the security-relevant client behaviour without any emulator:
 *  - no patient listeners exist until a role PIN is verified
 *  - logging out / idle timeout drops PHI and downgrades the session
 *  - CNIC masking per role, HTML/quote escaping, no hard-coded PINs in the DOM
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const WWW = path.join(__dirname, '..', 'www');
const APP = fs.readFileSync(path.join(WWW, 'app.js'), 'utf8');
const ENVJS = fs.readFileSync(path.join(WWW, 'env.js'), 'utf8');
const wins = [];
test.after(() => wins.forEach((w) => { try { w.close(); } catch (_) {} }));   // stops app timers so node can exit
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function boot({ signedIn = null, idleMinutes = 10, patients = [] } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="envbar"></div><div id="app"></div><div id="toast"></div></body></html>',
    { runScripts: 'dangerously', url: 'http://localhost:5000/' });
  const w = dom.window;
  wins.push(w);
  const calls = [];          // callable invocations
  const listeners = {};      // collection path -> active count
  let user = signedIn;
  const handlers = {
    clinicLogin: () => ({ clinicId: 'c1', name: 'Demo Clinic', token: 'T-device' }),
    registerClinic: () => ({ clinicId: 'c1', name: 'Demo Clinic', recoveryCode: 'ABCD-EFGH-JKLM', token: 'T-device' }),
    roleLogin: (d) => ({ token: 'T-' + d.role }),
    lockSession: () => ({ token: 'T-device' }),
  };
  w.firebase = {
    auth: Object.assign(() => ({}), { Auth: { Persistence: { LOCAL: 'local', SESSION: 'session' } } }),
    firestore: { FieldValue: { serverTimestamp: () => '__ts__' } },
  };
  const snapDocs = (arr) => ({ docs: arr.map((p) => ({ id: p.id, data: () => { const { id, ...r } = p; return r; } })) });
  const coll = (p) => {
    const sub = (cb) => { listeners[p] = (listeners[p] || 0) + 1; setTimeout(() => cb(p.endsWith('/patients') ? snapDocs(patients) : snapDocs([])), 0); return () => { listeners[p]--; }; };
    const q = { where: () => q, orderBy: () => q, limit: () => q, onSnapshot: (cb) => sub(cb), add: async (d) => { calls.push(['audit.add', d]); } };
    return q;
  };
  w.fauth = {
    get currentUser() { return user; },
    onAuthStateChanged: (cb) => { setTimeout(() => cb(user), 0); return () => {}; },
    setPersistence: async () => {},
    signInWithCustomToken: async (t) => { calls.push(['signIn', t]); user = { uid: 'u', getIdTokenResult: async () => ({ claims: { clinicId: 'c1', role: t.replace('T-', '') } }) }; },
    signOut: async () => { calls.push(['signOut']); user = null; },
  };
  w.fdb = {
    doc: (p) => ({ get: async () => ({ exists: true, data: () => ({ name: 'Demo Clinic' }) }), onSnapshot: (cb) => { listeners[p] = (listeners[p] || 0) + 1; setTimeout(() => cb({ exists: true, data: () => ({ name: 'Demo Clinic', services: [{ n: 'Consultation', p: 1500 }], off: 0 }) }), 0); return () => { listeners[p]--; }; } }),
    collection: coll,
  };
  w.ffn = { httpsCallable: (name) => async (data) => { data = JSON.parse(JSON.stringify(data || {})); calls.push([name, data]); return { data: handlers[name](data || {}) }; } };

  // env.js first (installs CSP + window.ENV), then override idle for tests, then the real app
  const run = (code) => { const s = w.document.createElement('script'); s.textContent = code; w.document.body.appendChild(s); };
  run(ENVJS);
  w.ENV.idleMinutes = idleMinutes;
  run(APP);
  const $ = (s) => w.document.querySelector(s);
  const html = () => w.document.getElementById('app').innerHTML;
  return { w, $, html, calls, listeners, run, handlers, setUser: (u) => { user = u; } };
}

test('env.js installs a strict CSP before anything else', () => {
  const { w } = boot();
  const csp = w.document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-eval/);
  assert.match(csp, /base-uri 'none'/);
});

test('signed-out app starts on the login screen and shows no PIN defaults', async () => {
  const t = boot(); await tick();
  assert.match(t.html(), /Register new clinic/);
  assert.match(t.html(), /Clinic password/);
  assert.doesNotMatch(t.html(), /1111|2222|3333/);
});

test('clinic login -> device state: NO patient/rep/break listeners until a PIN is verified', async () => {
  const t = boot(); await tick();
  t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'Demo#Clinic-2026';
  t.run('clinicLogin()'); await tick(60);
  assert.deepEqual(t.calls.find((c) => c[0] === 'clinicLogin')[1], { clinic: 'Demo Clinic', password: 'Demo#Clinic-2026' });
  assert.match(t.html(), /Sign in/);            // PIN screen
  assert.match(t.html(), /Demo Clinic/);
  const patientListeners = Object.keys(t.listeners).filter((k) => /patients|reps|breaks|auditLogs/.test(k) && t.listeners[k] > 0);
  assert.deepEqual(patientListeners, []);
});

test('role PIN login starts data listeners (audit only for owner); logout stops them and downgrades the token', async () => {
  const t = boot(); await tick();
  t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'x'; t.run('clinicLogin()'); await tick(60);
  t.run("loginRole='owner'"); t.$('#pin').value = '482915'; t.run('pinLogin()'); await tick(60);
  assert.deepEqual(t.calls.find((c) => c[0] === 'roleLogin')[1], { role: 'owner', pin: '482915' });
  for (const k of ['patients', 'reps', 'breaks', 'auditLogs']) assert.ok(t.listeners[`clinics/c1/${k}`] === 1, `${k} listener should be active`);
  assert.match(t.html(), /Dashboard/);
  assert.match(t.html(), /Audit/);
  t.run('logout()'); await tick(60);
  for (const k of ['patients', 'reps', 'breaks', 'auditLogs']) assert.equal(t.listeners[`clinics/c1/${k}`], 0, `${k} listener must be removed`);
  assert.ok(t.calls.some((c) => c[0] === 'lockSession'));
  assert.equal(t.calls.filter((c) => c[0] === 'signIn').pop()[1], 'T-device');
  assert.match(t.html(), /Sign in/);
});

test('reception never gets an audit listener; wrong PIN shows the server message', async () => {
  const t = boot(); await tick();
  t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'x'; t.run('clinicLogin()'); await tick(60);
  t.handlers.roleLogin = () => { const e = new Error('Invalid PIN.'); e.code = 'functions/permission-denied'; throw e; };
  t.$('#pin').value = '000000'; t.run('pinLogin()'); await tick(60);
  assert.match(t.html(), /Invalid PIN\./);
  t.handlers.roleLogin = (d) => ({ token: 'T-' + d.role });
  t.run("loginRole='reception'"); t.$('#pin').value = '205837'; t.run('pinLogin()'); await tick(60);
  assert.ok(!t.listeners['clinics/c1/auditLogs']);
  assert.ok(t.listeners['clinics/c1/patients'] === 1);
});

test('idle timeout locks the session automatically', async () => {
  const t = boot({ idleMinutes: 0.001 }); await tick();   // 60 ms
  t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'x'; t.run('clinicLogin()'); await tick(60);
  t.run("loginRole='doctor'"); t.$('#pin').value = '731946'; t.run('pinLogin()'); await tick(30);
  assert.ok(t.listeners['clinics/c1/patients'] === 1);
  await tick(250);
  assert.equal(t.listeners['clinics/c1/patients'], 0);
  assert.match(t.html(), /Locked after inactivity/);
});

test('a persisted elevated session is downgraded to device on app start', async () => {
  const user = { uid: 'u', getIdTokenResult: async () => ({ claims: { clinicId: 'c1', role: 'owner' } }) };
  const t = boot({ signedIn: user }); await tick(80);
  assert.ok(t.calls.some((c) => c[0] === 'lockSession'));
  assert.match(t.html(), /Sign in/);
  assert.ok(!t.listeners['clinics/c1/patients']);
});

test('registration shows the one-time recovery code and requires confirmation', async () => {
  const t = boot(); await tick();
  t.run("setAuth('signup')");
  t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'Demo#Clinic-2026'; t.$('#ap2').value = 'Demo#Clinic-2026';
  t.$('#s1').value = '482915'; t.$('#s2').value = '731946'; t.$('#s3').value = '205837';
  t.run('clinicSignup()'); await tick(60);
  assert.match(t.html(), /ABCD-EFGH-JKLM/);
  t.run('codeDone()'); assert.match(t.$('#rce').textContent, /confirm/i);
});

test('mismatched passwords never reach the server', async () => {
  const t = boot(); await tick();
  t.run("setAuth('signup')");
  t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'a'; t.$('#ap2').value = 'b';
  t.$('#s1').value = '1'; t.$('#s2').value = '2'; t.$('#s3').value = '3';
  t.run('clinicSignup()'); await tick(30);
  assert.ok(!t.calls.some((c) => c[0] === 'registerClinic'));
});

test('patient data is HTML/quote-escaped and CNIC is masked for reception but not for the doctor', async () => {
  const patients = [{ id: 'p1', name: `<img src=x onerror=alert(1)>O'Brien`, phone: '0300', city: 'Multan', service: 'Consultation', svcs: [{ n: 'Consultation', p: 1500 }], fee: 1500, paid: 0,
    date: new Date().toLocaleDateString('en-CA'), token: 1, status: 'waiting', type: 'walkin', at: Date.now(), cnic: '36302-1234567-9', age: '40', gender: 'Male' }];
  const t = boot({ patients }); await tick();
  t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'x'; t.run('clinicLogin()'); await tick(60);
  t.run("loginRole='reception'"); t.$('#pin').value = '205837'; t.run('pinLogin()'); await tick(80);
  t.run("tab='queue';render()"); await tick(20);
  const h = t.html();
  assert.ok(!h.includes('<img src=x'), 'raw HTML must not be injected');
  assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;O'Brien/); // innerHTML serialises &#39; back to ' in text nodes
  t.run("openP('p1')"); await tick(20);
  assert.ok(!t.html().includes('36302-1234567-9'), 'reception must not see the full CNIC');
  assert.match(t.html(), /•••••-•••••••-9/);
  t.run('logout()'); await tick(60);
  t.run("loginRole='doctor'"); t.$('#pin').value = '731946'; t.run('pinLogin()'); await tick(80);
  t.run("openP('p1')"); await tick(20);
  assert.ok(t.html().includes('36302-1234567-9'), 'doctor sees the full CNIC');
});

test('every tab renders for every role without runtime errors (settings has no PIN fields, audit tab is owner-only)', async () => {
  const day = new Date().toLocaleDateString('en-CA');
  const patients = [
    { id: 'p1', name: 'Ali Khan', phone: '0300', city: 'Multan', service: 'Consultation', svcs: [{ n: 'Consultation', p: 1500 }], dsvcs: [{ n: 'ECG', p: 1500 }], fee: 1500, paid: 0, date: day, token: 1, status: 'waiting', type: 'walkin', at: Date.now() },
    { id: 'p2', name: 'Sara Bibi', phone: '0301', city: 'Lodhran', service: 'ECG', svcs: [{ n: 'ECG', p: 1500 }], fee: 1500, paid: 1500, date: day, token: 2, status: 'done', type: 'advance', time: '16:00', at: Date.now(), start: Date.now() - 600000, end: Date.now() - 300000, ct: 300000 },
  ];
  const tabsByRole = { owner: ['book', 'queue', 'schedule', 'pharma', 'stats', 'patients', 'audit', 'settings'], doctor: ['queue', 'schedule', 'pharma', 'stats'], reception: ['book', 'queue', 'schedule', 'pharma'] };
  for (const [role, tabs] of Object.entries(tabsByRole)) {
    const t = boot({ patients }); await tick();
    t.$('#an').value = 'Demo Clinic'; t.$('#ap').value = 'x'; t.run('clinicLogin()'); await tick(60);
    t.run(`loginRole='${role}'`); t.$('#pin').value = '482915'; t.run('pinLogin()'); await tick(80);
    for (const tab of tabs) {
      t.run(`tab='${tab}';render()`);
      assert.ok(t.html().length > 200, `${role}/${tab} rendered`);
    }
    if (role === 'owner') {
      t.run("tab='settings';render()");
      const h = t.html();
      assert.match(h, /Change PINs/);
      assert.doesNotMatch(h, /value="1111"|value="2222"|value="3333"/);
      assert.match(h, /Demo data/);               // emulator mode only
      t.run("tab='audit';render()");
      assert.match(t.html(), /Audit trail/);
    } else {
      assert.doesNotMatch(t.html(), /Audit trail/);
    }
  }
});
