'use strict';
/**
 * Firestore security-rules tests. Run with the emulator:
 *   npm run test:rules          (wraps: firebase emulators:exec --only firestore ...)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const firebase = require('firebase/compat/app');
require('firebase/compat/firestore');

const A = 'clinicaaaaaaaaaaaaaaaa';
const B = 'clinicbbbbbbbbbbbbbbbb';
let env;

const ctx = (clinicId, role) => env.authenticatedContext(`${clinicId}:${role}`, { clinicId, role }).firestore();
const ts = () => firebase.firestore.FieldValue.serverTimestamp();
const today = '2026-12-17';
const patient = (o = {}) => ({ name: 'Test Patient', phone: '0300', date: today, status: 'waiting', fee: 1500, paid: 0, svcs: [{ n: 'Consultation', p: 1500 }], service: 'Consultation', token: 1, at: 1, ...o });

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-clinic-manager',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
test.after(async () => { await env.cleanup(); });
test.beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const id of [A, B]) {
      await db.doc(`clinics/${id}`).set({ name: id });
      await db.doc(`clinics/${id}/config/clinic`).set({ name: id, services: [], off: 0 });
      await db.doc(`clinics/${id}/patients/p1`).set(patient());
      await db.doc(`clinicsPrivate/${id}`).set({ pw: 'scrypt$secret' });
      await db.doc(`clinicIndex/slug-${id}`).set({ clinicId: id });
      await db.doc(`clinics/${id}/auditLogs/a1`).set({ at: new Date(), uid: 'x', role: 'owner', action: 'seed', target: 't' });
    }
  });
});

// ---------- authentication & tenant isolation ----------
test('unauthenticated users can do nothing', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(db.doc(`clinics/${A}`).get());
  await assertFails(db.doc(`clinics/${A}/patients/p1`).get());
  await assertFails(db.collection(`clinics/${A}/patients`).get());
  await assertFails(db.doc(`clinics/${A}/patients/p2`).set(patient()));
});

test('a signed-in user WITHOUT clinic claims (e.g. plain anonymous auth) is denied everywhere', async () => {
  const db = env.authenticatedContext('anon-user').firestore();
  await assertFails(db.doc(`clinics/${A}/patients/p1`).get());
  await assertFails(db.doc(`clinics/${A}/config/clinic`).get());
});

test('TENANT ISOLATION: every role of clinic B is locked out of clinic A', async () => {
  for (const role of ['device', 'reception', 'doctor', 'owner']) {
    const db = ctx(B, role);
    await assertFails(db.doc(`clinics/${A}`).get());
    await assertFails(db.doc(`clinics/${A}/config/clinic`).get());
    await assertFails(db.doc(`clinics/${A}/patients/p1`).get());
    await assertFails(db.collection(`clinics/${A}/patients`).get());
    await assertFails(db.doc(`clinics/${A}/patients/zz`).set(patient()));
    await assertFails(db.doc(`clinics/${A}/patients/p1`).delete());
  }
});

test('device role (clinic password only) sees clinic name + config but NO patient data', async () => {
  const db = ctx(A, 'device');
  await assertSucceeds(db.doc(`clinics/${A}`).get());
  await assertSucceeds(db.doc(`clinics/${A}/config/clinic`).get());
  await assertFails(db.doc(`clinics/${A}/patients/p1`).get());
  await assertFails(db.collection(`clinics/${A}/patients`).get());
  await assertFails(db.collection(`clinics/${A}/reps`).get());
  await assertFails(db.doc(`clinics/${A}/patients/p9`).set(patient()));
});

test('staff roles can read their own tenant', async () => {
  for (const role of ['reception', 'doctor', 'owner']) {
    await assertSucceeds(ctx(A, role).doc(`clinics/${A}/patients/p1`).get());
    await assertSucceeds(ctx(A, role).collection(`clinics/${A}/patients`).where('date', '>=', '2026-01-01').get());
  }
});

test('an unknown role claim is denied', async () => {
  await assertFails(ctx(A, 'admin').doc(`clinics/${A}/patients/p1`).get());
  await assertFails(ctx(A, '').doc(`clinics/${A}/patients/p1`).get());
});

// ---------- server-only collections ----------
test('credential and lockout collections are unreadable and unwritable for every client role', async () => {
  for (const role of ['device', 'reception', 'doctor', 'owner']) {
    const db = ctx(A, role);
    await assertFails(db.doc(`clinicsPrivate/${A}`).get());
    await assertFails(db.doc(`clinicsPrivate/${A}`).set({ pw: 'x' }));
    await assertFails(db.doc(`clinicIndex/slug-${A}`).get());
    await assertFails(db.doc('_security/anything').set({ fails: 0 }));
    await assertFails(db.doc('_security/anything').get());
  }
});

test('default deny: undeclared paths are closed', async () => {
  await assertFails(ctx(A, 'owner').doc('somethingElse/x').get());
  await assertFails(ctx(A, 'owner').doc(`clinics/${A}/unknownCollection/x`).set({ a: 1 }));
});

// ---------- patients: create ----------
test('reception can register a valid waiting patient; invalid payloads are rejected', async () => {
  const db = ctx(A, 'reception');
  await assertSucceeds(db.doc(`clinics/${A}/patients/p2`).set(patient()));
  await assertFails(db.doc(`clinics/${A}/patients/p3`).set(patient({ status: 'done' })));      // cannot self-complete
  await assertFails(db.doc(`clinics/${A}/patients/p3`).set(patient({ fee: -5 })));
  await assertFails(db.doc(`clinics/${A}/patients/p3`).set(patient({ fee: 100, paid: 200 })));  // overpaid
  await assertFails(db.doc(`clinics/${A}/patients/p3`).set(patient({ name: '' })));
  await assertFails(db.doc(`clinics/${A}/patients/p3`).set(patient({ date: 'tomorrow' })));
  await assertFails(db.doc(`clinics/${A}/patients/p3`).set(patient({ name: 'x'.repeat(500) })));
  await assertFails(db.doc(`clinics/${A}/patients/bad id'"><x`).set(patient()));               // document-id injection
});

test('doctor cannot create patients', async () => {
  await assertFails(ctx(A, 'doctor').doc(`clinics/${A}/patients/p2`).set(patient()));
});

test('owner can import historical patients (any valid status)', async () => {
  await assertSucceeds(ctx(A, 'owner').doc(`clinics/${A}/patients/demo-2026-12-01t1`).set(patient({ status: 'done', paid: 1500 })));
});

// ---------- patients: field-level update rights ----------
test('reception can bill and move the queue but cannot write the doctor\'s clinical fields', async () => {
  const doc = ctx(A, 'reception').doc(`clinics/${A}/patients/p1`);
  await assertSucceeds(doc.update({ svcs: [{ n: 'ECG', p: 1500 }], service: 'ECG', fee: 1500 }));
  await assertSucceeds(doc.update({ paid: 1500 }));
  await assertSucceeds(doc.update({ status: 'serving', start: 5, returned: false }));
  await assertFails(doc.update({ dsvcs: [{ n: 'Angiography', p: 2000 }] }));
  await assertFails(doc.update({ ack: true }));
  await assertFails(doc.update({ name: 'Renamed Patient' }));                 // identity fields are immutable for reception
  await assertFails(doc.update({ cnic: '36302-0000000-0' }));
  await assertFails(doc.update({ fee: 1500, paid: 99999 }));                  // would overpay
});

test('doctor can record services and acknowledge, but cannot touch billing or the queue', async () => {
  const doc = ctx(A, 'doctor').doc(`clinics/${A}/patients/p1`);
  await assertSucceeds(doc.update({ dsvcs: [{ n: 'ECG', p: 1500 }], ack: false, log: [{ t: 1, by: 'doctor', m: 'x' }] }));
  await assertSucceeds(doc.update({ ack: true }));
  await assertFails(doc.update({ fee: 0 }));
  await assertFails(doc.update({ paid: 1500 }));
  await assertFails(doc.update({ status: 'done' }));
  await assertFails(doc.update({ svcs: [] }));
});

test('audit log array inside a patient cannot exceed 20 entries', async () => {
  const big = Array.from({ length: 21 }, (_, i) => ({ t: i, by: 'doctor', m: 'x' }));
  await assertFails(ctx(A, 'doctor').doc(`clinics/${A}/patients/p1`).update({ log: big }));
});

test('only the owner can delete patients', async () => {
  await assertFails(ctx(A, 'reception').doc(`clinics/${A}/patients/p1`).delete());
  await assertFails(ctx(A, 'doctor').doc(`clinics/${A}/patients/p1`).delete());
  await assertSucceeds(ctx(A, 'owner').doc(`clinics/${A}/patients/p1`).delete());
});

// ---------- config ----------
test('only the owner edits config, and PINs can never be stored there', async () => {
  const cfg = { name: 'Clinic', doctor: 'Dr', services: [{ n: 'Consultation', p: 1500 }], off: 0 };
  await assertSucceeds(ctx(A, 'owner').doc(`clinics/${A}/config/clinic`).set(cfg));
  await assertFails(ctx(A, 'owner').doc(`clinics/${A}/config/clinic`).set({ ...cfg, pins: { owner: '1111' } }));
  await assertFails(ctx(A, 'reception').doc(`clinics/${A}/config/clinic`).set(cfg));
  await assertFails(ctx(A, 'doctor').doc(`clinics/${A}/config/clinic`).set(cfg));
  await assertFails(ctx(A, 'owner').doc(`clinics/${A}/config/other`).set(cfg));
  await assertFails(ctx(A, 'owner').doc(`clinics/${A}/config/clinic`).set({ ...cfg, off: 9 }));
});

test('clinic root document is never client-writable', async () => {
  for (const role of ['owner', 'reception', 'doctor', 'device']) await assertFails(ctx(A, role).doc(`clinics/${A}`).set({ name: 'hijacked' }));
});

// ---------- reps & breaks ----------
test('pharma reps: reception/owner create, any staff progress the visit, only owner deletes', async () => {
  const rep = { company: 'Acme', rep: 'Sam', date: today, status: 'waiting' };
  await assertSucceeds(ctx(A, 'reception').doc(`clinics/${A}/reps/r1`).set(rep));
  await assertFails(ctx(A, 'doctor').doc(`clinics/${A}/reps/r2`).set(rep));
  await assertSucceeds(ctx(A, 'doctor').doc(`clinics/${A}/reps/r1`).update({ status: 'meeting', start: 1 }));
  await assertFails(ctx(A, 'doctor').doc(`clinics/${A}/reps/r1`).update({ company: 'Other' }));
  await assertFails(ctx(A, 'reception').doc(`clinics/${A}/reps/r1`).delete());
  await assertSucceeds(ctx(A, 'owner').doc(`clinics/${A}/reps/r1`).delete());
});

test('breaks: doctor/owner only', async () => {
  const br = { date: today, start: 1, kind: 'break' };
  await assertSucceeds(ctx(A, 'doctor').doc(`clinics/${A}/breaks/b1`).set(br));
  await assertFails(ctx(A, 'reception').doc(`clinics/${A}/breaks/b2`).set(br));
  await assertSucceeds(ctx(A, 'doctor').doc(`clinics/${A}/breaks/b1`).update({ end: 2 }));
  await assertFails(ctx(A, 'doctor').doc(`clinics/${A}/breaks/b1`).update({ kind: 'stop' }));
});

// ---------- audit trail ----------
test('audit log is append-only and tamper-evident', async () => {
  const entry = (role, uid) => ({ at: ts(), uid, role, action: 'view_patient', target: 'p1' });
  await assertSucceeds(ctx(A, 'reception').collection(`clinics/${A}/auditLogs`).add(entry('reception', `${A}:reception`)));
  await assertFails(ctx(A, 'reception').collection(`clinics/${A}/auditLogs`).add(entry('owner', `${A}:reception`)));      // role spoofing
  await assertFails(ctx(A, 'reception').collection(`clinics/${A}/auditLogs`).add(entry('reception', `${A}:owner`)));      // uid spoofing
  await assertFails(ctx(A, 'reception').collection(`clinics/${A}/auditLogs`).add({ ...entry('reception', `${A}:reception`), at: new Date('2020-01-01') })); // back-dating
  await assertFails(ctx(A, 'reception').collection(`clinics/${A}/auditLogs`).add({ ...entry('reception', `${A}:reception`), extra: 'x' }));
  await assertFails(ctx(A, 'device').collection(`clinics/${A}/auditLogs`).add(entry('device', `${A}:device`)));
  for (const role of ['owner', 'reception', 'doctor']) {
    await assertFails(ctx(A, role).doc(`clinics/${A}/auditLogs/a1`).update({ action: 'edited' }));
    await assertFails(ctx(A, role).doc(`clinics/${A}/auditLogs/a1`).delete());
  }
});

test('only the owner can read the audit trail', async () => {
  await assertSucceeds(ctx(A, 'owner').collection(`clinics/${A}/auditLogs`).get());
  await assertFails(ctx(A, 'reception').collection(`clinics/${A}/auditLogs`).get());
  await assertFails(ctx(A, 'doctor').collection(`clinics/${A}/auditLogs`).get());
  await assertFails(ctx(B, 'owner').collection(`clinics/${A}/auditLogs`).get());
});
