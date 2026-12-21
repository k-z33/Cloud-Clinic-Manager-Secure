'use strict';
/**
 * Seeds the LOCAL EMULATORS with two synthetic clinics (all data is fictional).
 *   npm run seed        (emulators must be running: npm run emulators)
 * Refuses to run against anything except the emulators.
 */
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-clinic-manager';
process.env.GCLOUD_PROJECT = PROJECT;
if (!/^demo-/.test(PROJECT)) { console.error('Refusing to seed a non-demo project.'); process.exit(1); }

const admin = require('firebase-admin');
admin.initializeApp({ projectId: PROJECT });
const makeService = require('../src/service');
const svc = makeService({ db: admin.firestore(), auth: admin.auth(), FieldValue: admin.firestore.FieldValue });
const { Timestamp } = admin.firestore;
const core = require('../src/core');
const TEMP_PINS = { owner: '482915', doctor: '731946', reception: '205837' };

const DEMO = {
  a: { name: 'Demo Heart Clinic', doctor: 'Dr. Demo Cardiologist', password: 'Demo#Clinic-2026', pins: { owner: '482915', doctor: '731946', reception: '205837' } },
  b: { name: 'Second Demo Clinic', doctor: 'Dr. Other', password: 'Other#Clinic-2026', pins: { owner: '135790', doctor: '246801', reception: '357913' } },
};

const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];
const MN = ['Ahmed Raza', 'Muhammad Aslam', 'Imran Hussain', 'Bilal Ahmad', 'Tariq Mehmood', 'Usman Ghani', 'Abdul Rehman', 'Faisal Iqbal', 'Ghulam Abbas', 'Kashif Ali'];
const FN = ['Fatima Bibi', 'Ayesha Khan', 'Zainab Noor', 'Saima Parveen', 'Nasreen Akhtar', 'Khadija Rauf', 'Shazia Kausar', 'Hina Tariq', 'Mariam Siddiq', 'Amna Javed'];
const CITY = ['Multan', 'Lodhran', 'Khanewal', 'Bahawalpur', 'Vehari', 'Muzaffargarh'];
const REASON = ['Routine checkup', 'Follow-up', 'Chest pain', 'BP concern', 'Referred by another doctor'];
const SERVICES = [{ n: 'Consultation', p: 1500 }, { n: 'ECG', p: 1500 }, { n: 'Echocardiography (Colour Doppler)', p: 1800 }, { n: 'ETT', p: 2000 }, { n: 'Angiography', p: 2000 }];
const dstr = (d) => d.toLocaleDateString('en-CA');
const day = (i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; };

async function wipe() {
  const f = (url, method = 'DELETE') => fetch(url, { method }).catch(() => null);
  await f(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`);
  await f(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/accounts`);
}

async function createClinic(c, ip) {
  const r = await svc.registerClinic({ data: { name: c.name, doctor: c.doctor, password: c.password, pins: TEMP_PINS }, rawRequest: { ip } });
  const demoHashes = {};
  for (const role of core.ROLES) demoHashes[role] = await core.hashSecret(c.pins[role]);
  await admin.firestore().doc(`clinicsPrivate/${r.clinicId}`).set({ pins: demoHashes }, { merge: true });
  const db = admin.firestore();
  await db.doc(`clinics/${r.clinicId}/config/clinic`).set({
    name: c.name, doctor: c.doctor, hours: 'Mon–Sat, 3:00 PM – 9:00 PM · Sunday closed', phone: '0300-0000000',
    open: '15:00', close: '21:00', off: 0, services: SERVICES,
  });
  return r;
}

async function seedPatients(clinicId) {
  const db = admin.firestore();
  const batch = db.batch();
  const nowT = Date.now();
  let count = 0;
  for (let i = 20; i >= 0; i--) {
    const d = day(-i); if (d.getDay() === 0) continue;
    const ds = dstr(d), n = i === 0 ? 7 : 4 + rnd(5);
    for (let t = 1; t <= n; t++) {
      const s = SERVICES[[0, 0, 0, 1, 1, 2, 3, 4][rnd(8)]];
      const female = rnd(2) === 0, protocol = rnd(12) === 0, advance = !protocol && rnd(3) === 0;
      const st = i > 0 ? (rnd(20) === 0 ? 'skipped' : 'done') : t <= 2 ? 'done' : t === 3 ? 'serving' : t === 4 ? 'test' : 'waiting';
      const fee = protocol ? 0 : s.p;
      const paid = st === 'skipped' ? 0 : st === 'done' ? fee : (rnd(2) ? fee : 0);
      const hr = String(15 + Math.min(5, Math.floor(((t - 1) * 6) / n))).padStart(2, '0');
      const at = new Date(`${ds}T${hr}:00`).getTime() + t;
      const ct = (4 + rnd(12)) * 60000;
      const p = {
        type: advance ? 'advance' : 'walkin', time: advance ? `${hr}:${pick(['00', '15', '30', '45'])}` : '',
        name: pick(female ? FN : MN), age: String(25 + rnd(50)), gender: female ? 'Female' : 'Male',
        ptype: rnd(3) ? 'Returning patient' : 'New patient', reason: pick(REASON),
        phone: `03${10 + rnd(40)}${1000000 + rnd(8999999)}`, city: pick(CITY), address: `House ${1 + rnd(200)}, Street ${1 + rnd(20)}`,
        cnic: rnd(3) === 0 ? `36302-${1000000 + rnd(8999999)}-${1 + rnd(9)}` : '',
        service: s.n, svcs: [{ n: s.n, p: s.p }], waived: protocol && fee === 0, fee, paid, protocol, pnote: protocol ? 'Close relative' : '',
        date: ds, token: t, status: st, at,
      };
      if (st === 'done') { p.start = at; p.end = at + ct; p.ct = ct; if (i === 0 || rnd(4) === 0) p.dsvcs = [{ n: s.n, p: s.p }]; }
      if (st === 'serving') { p.start = nowT - 3 * 60000; p.ct = 0; }
      if (st === 'test') { p.ct = 300000; p.ts = nowT - 6 * 60000; p.tests = [{ n: 'ECG', s: nowT - 6 * 60000 }]; }
      if (i === 0 && t === 2) { p.dsvcs = [{ n: s.n, p: s.p }, { n: 'ECG', p: 1500 }]; } // demo billing-mismatch alert
      batch.set(db.doc(`clinics/${clinicId}/patients/seed${ds}t${t}`), p);
      count++;
    }
  }
  for (let k = 0; k < 4; k++) {
    const ds = dstr(day(k === 0 ? 0 : k)); 
    batch.set(db.doc(`clinics/${clinicId}/reps/seedrep${k}`), {
      company: pick(['Getz Pharma', 'Searle Pakistan', 'Abbott', 'Pfizer']), rep: pick(['Adnan Sheikh', 'Sana Iqbal', 'Hassan Raza']),
      phone: '', notes: 'Sample drop', type: 'sched', date: ds, time: '16:30', status: k === 0 ? 'met' : 'waiting', at: nowT,
    });
  }
  await batch.commit();
  return count;
}

async function seedAudit(clinicId) {
  const db = admin.firestore();
  const rows = [['view_patient', 'reception'], ['create_patient', 'reception'], ['billing_update', 'reception'], ['view_patient', 'doctor'], ['ack_mismatch', 'doctor'], ['settings_update', 'owner']];
  let t = Date.now() - rows.length * 120000;
  for (const [action, role] of rows) {
    await db.collection(`clinics/${clinicId}/auditLogs`).add({ at: Timestamp.fromMillis((t += 120000)), uid: `${clinicId}:${role}`, role, action, target: 'seed' });
  }
}

(async () => {
  await wipe();
  const a = await createClinic(DEMO.a, 'seed-a');
  const b = await createClinic(DEMO.b, 'seed-b');
  const n = await seedPatients(a.clinicId);
  await seedPatients(b.clinicId);
  await seedAudit(a.clinicId);
  const line = '─'.repeat(64);
  console.log(`\n${line}\n  SEEDED LOCAL EMULATORS  (project: ${PROJECT}) — all data is synthetic\n${line}`);
  for (const [k, c, r] of [['A', DEMO.a, a], ['B', DEMO.b, b]]) {
    console.log(`\n  Clinic ${k}: "${c.name}"`);
    console.log(`    clinic password : ${c.password}`);
    console.log(`    PINs            : owner ${c.pins.owner} · doctor ${c.pins.doctor} · reception ${c.pins.reception}`);
    console.log(`    recovery code   : ${r.recoveryCode}`);
  }
  console.log(`\n  ${n} patients created for clinic A (+ pharma visits, audit entries).`);
  console.log(`  Open the app: http://localhost:5000     Emulator UI: http://localhost:4000\n${line}\n`);
  process.exit(0);
})().catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });
