'use strict';
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeFake } = require('./fakeDb');
const makeService = require('../src/service');

const PINS = { owner: '482915', doctor: '731946', reception: '205837' };
const PW = 'Demo#Clinic-2026';
const req = (data, auth, ip = '1.2.3.4') => ({ data, auth, rawRequest: { ip } });
const tokenOf = async (fake, t) => JSON.parse(t);
const asAuth = (claims) => ({ uid: `${claims.clinicId}:${claims.role}`, token: claims });
const code = async (p) => p.then(() => 'ok', (e) => e.code);

async function setup(opts = {}) {
  const fake = makeFake();
  let clock = 1_700_000_000_000;
  const svc = makeService({ ...fake, now: () => clock });
  const reg = await svc.registerClinic(req({ name: 'Demo Heart Clinic', doctor: 'Dr. Demo', password: PW, pins: PINS }));
  return { fake, svc, reg, advance: (ms) => (clock += ms) };
}

test('register creates tenant, never stores secrets in clear, returns device token', async () => {
  const { fake, reg } = await setup();
  assert.match(reg.clinicId, /^[a-z2-7]{20}$/);
  assert.match(reg.recoveryCode, /^[A-Z2-9]{4}-/);
  const claims = JSON.parse(reg.token);
  assert.deepEqual(claims.claims, { clinicId: reg.clinicId, role: 'device' });
  const priv = fake.store.get(`clinicsPrivate/${reg.clinicId}`);
  const blob = JSON.stringify(priv);
  for (const secret of [PW, ...Object.values(PINS), reg.recoveryCode]) assert.ok(!blob.includes(secret), 'plaintext secret leaked');
  assert.match(priv.pw, /^scrypt\$/);
  // public docs contain no hashes
  assert.ok(!JSON.stringify(fake.store.get(`clinics/${reg.clinicId}`)).includes('scrypt'));
  assert.ok(!JSON.stringify(fake.store.get(`clinics/${reg.clinicId}/config/clinic`)).includes('pin'));
});

test('register rejects weak input and duplicate names', async () => {
  const { svc } = await setup();
  assert.equal(await code(svc.registerClinic(req({ name: 'Other Clinic', password: 'short', pins: PINS }))), 'invalid-argument');
  assert.equal(await code(svc.registerClinic(req({ name: 'Other Clinic', password: PW, pins: { owner: '1111', doctor: '2222', reception: '3333' } }))), 'invalid-argument');
  assert.equal(await code(svc.registerClinic(req({ name: 'DEMO  heart clinic', password: PW, pins: PINS }))), 'already-exists');
});

test('clinic login: correct password works, wrong and unknown are indistinguishable', async () => {
  const { svc, reg } = await setup();
  const ok = await svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: PW }));
  assert.equal(ok.clinicId, reg.clinicId);
  const wrong = await svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: 'Wrong#Pass-1' })).catch((e) => e);
  const unknown = await svc.clinicLogin(req({ clinic: 'No Such Clinic', password: PW })).catch((e) => e);
  assert.equal(wrong.code, 'unauthenticated');
  assert.equal(unknown.code, 'unauthenticated');
  assert.equal(wrong.message, unknown.message);
});

test('lockout after 5 failures applies equally to existing and unknown clinics, then expires', async () => {
  const { svc, advance } = await setup();
  for (const name of ['Demo Heart Clinic', 'Ghost Clinic']) {
    for (let i = 0; i < 5; i++) assert.equal(await code(svc.clinicLogin(req({ clinic: name, password: 'Wrong#Pass-1' }, undefined, `9.9.9.${i}`))), 'unauthenticated');
    assert.equal(await code(svc.clinicLogin(req({ clinic: name, password: PW }, undefined, '8.8.8.8'))), 'resource-exhausted', `${name} should be locked even with the right password`);
  }
  advance(15 * 60 * 1000 + 1000);
  assert.equal(await code(svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: PW }, undefined, '8.8.8.8'))), 'ok');
});

test('per-IP rate limit blocks credential stuffing across many clinic names', async () => {
  const { svc } = await setup();
  let last;
  for (let i = 0; i < 31; i++) last = await code(svc.clinicLogin(req({ clinic: `probe ${i}`, password: 'x' }, undefined, '7.7.7.7')));
  assert.equal(last, 'resource-exhausted');
});

test('role login issues role claims only for the right PIN; lockout per role', async () => {
  const { svc, reg } = await setup();
  const device = asAuth({ clinicId: reg.clinicId, role: 'device' });
  for (const r of Object.keys(PINS)) {
    const out = await svc.roleLogin(req({ role: r, pin: PINS[r] }, device));
    assert.deepEqual(JSON.parse(out.token).claims, { clinicId: reg.clinicId, role: r });
  }
  assert.equal(await code(svc.roleLogin(req({ role: 'owner', pin: PINS.doctor }, device))), 'permission-denied');
  assert.equal(await code(svc.roleLogin(req({ role: 'owner', pin: '1111' }, device))), 'permission-denied');
  assert.equal(await code(svc.roleLogin(req({ role: 'admin', pin: '482915' }, device))), 'invalid-argument');
  assert.equal(await code(svc.roleLogin(req({ role: 'owner', pin: PINS.owner }, undefined))), 'unauthenticated');
  for (let i = 0; i < 3; i++) await code(svc.roleLogin(req({ role: 'owner', pin: '999999' }, device)));
  // 2 failures were counted above + 3 now = 5 -> locked, even for the correct PIN
  assert.equal(await code(svc.roleLogin(req({ role: 'owner', pin: PINS.owner }, device))), 'resource-exhausted');
  // reception is a separate counter
  assert.equal(await code(svc.roleLogin(req({ role: 'reception', pin: PINS.reception }, device))), 'ok');
});

test('a role token for clinic A cannot be used to act on clinic B', async () => {
  const { svc, reg } = await setup();
  const regB = await svc.registerClinic(req({ name: 'Second Clinic', password: PW, pins: { owner: '135790', doctor: '246801', reception: '357913' } }, undefined, '2.2.2.2'));
  const ownerA = asAuth({ clinicId: reg.clinicId, role: 'owner' });
  await svc.updatePins(req({ pins: { reception: '864209' } }, ownerA));
  // B's PINs are untouched
  const deviceB = asAuth({ clinicId: regB.clinicId, role: 'device' });
  assert.equal(await code(svc.roleLogin(req({ role: 'reception', pin: '357913' }, deviceB))), 'ok');
  assert.equal(await code(svc.roleLogin(req({ role: 'reception', pin: '864209' }, deviceB))), 'permission-denied');
});

test('owner-only operations reject doctor/reception/device', async () => {
  const { svc, reg } = await setup();
  for (const role of ['device', 'doctor', 'reception']) {
    const a = asAuth({ clinicId: reg.clinicId, role });
    assert.equal(await code(svc.updatePins(req({ pins: { reception: '864209' } }, a))), 'permission-denied');
    assert.equal(await code(svc.changePassword(req({ oldPassword: PW, newPassword: 'New#Password-77' }, a))), 'permission-denied');
    assert.equal(await code(svc.newRecoveryCode(req({ password: PW }, a))), 'permission-denied');
  }
});

test('change password requires the old one and the new policy', async () => {
  const { svc, reg } = await setup();
  const owner = asAuth({ clinicId: reg.clinicId, role: 'owner' });
  assert.equal(await code(svc.changePassword(req({ oldPassword: 'Wrong#Pass-1', newPassword: 'New#Password-77' }, owner))), 'permission-denied');
  assert.equal(await code(svc.changePassword(req({ oldPassword: PW, newPassword: 'weak' }, owner))), 'invalid-argument');
  assert.equal(await code(svc.changePassword(req({ oldPassword: PW, newPassword: 'New#Password-77' }, owner))), 'ok');
  assert.equal(await code(svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: PW }, undefined, '5.5.5.5'))), 'unauthenticated');
  assert.equal(await code(svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: 'New#Password-77' }, undefined, '5.5.5.6'))), 'ok');
});

test('recovery code is single-use and rotates', async () => {
  const { svc, reg } = await setup();
  const r1 = await svc.resetPasswordWithRecovery(req({ clinic: 'Demo Heart Clinic', recoveryCode: reg.recoveryCode.toLowerCase(), newPassword: 'Recovered#Pass-5' }));
  assert.notEqual(r1.recoveryCode, reg.recoveryCode);
  assert.equal(await code(svc.resetPasswordWithRecovery(req({ clinic: 'Demo Heart Clinic', recoveryCode: reg.recoveryCode, newPassword: 'Another#Pass-55' }))), 'unauthenticated');
  assert.equal(await code(svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: 'Recovered#Pass-5' }))), 'ok');
  // a weak new password does not burn the code
  assert.equal(await code(svc.resetPasswordWithRecovery(req({ clinic: 'Demo Heart Clinic', recoveryCode: r1.recoveryCode, newPassword: 'weak' }))), 'invalid-argument');
  assert.equal(await code(svc.resetPasswordWithRecovery(req({ clinic: 'Demo Heart Clinic', recoveryCode: r1.recoveryCode, newPassword: 'Second#Reset-88' }))), 'ok');
});

test('forgot-PIN flow needs the clinic password', async () => {
  const { svc, reg } = await setup();
  const device = asAuth({ clinicId: reg.clinicId, role: 'device' });
  assert.equal(await code(svc.resetPinsWithPassword(req({ password: 'Wrong#Pass-1', pins: { owner: '975318' } }, device))), 'permission-denied');
  assert.equal(await code(svc.resetPinsWithPassword(req({ password: PW, pins: { owner: '975318' } }, device))), 'ok');
  assert.equal(await code(svc.roleLogin(req({ role: 'owner', pin: '975318' }, device))), 'ok');
  assert.equal(await code(svc.roleLogin(req({ role: 'owner', pin: PINS.owner }, device))), 'permission-denied');
});

test('lockSession downgrades to the device role', async () => {
  const { svc, reg } = await setup();
  const out = await svc.lockSession(req({}, asAuth({ clinicId: reg.clinicId, role: 'owner' })));
  assert.deepEqual(JSON.parse(out.token).claims, { clinicId: reg.clinicId, role: 'device' });
  assert.equal(await code(svc.lockSession(req({}, undefined))), 'unauthenticated');
});

test('security-relevant events are written to the tenant audit log (no secrets inside)', async () => {
  const { svc, fake, reg } = await setup();
  await svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: 'Wrong#Pass-1' })).catch(() => {});
  await svc.clinicLogin(req({ clinic: 'Demo Heart Clinic', password: PW }));
  const logs = [...fake.store].filter(([k]) => k.startsWith(`clinics/${reg.clinicId}/auditLogs/`)).map(([, v]) => v);
  const actions = logs.map((l) => l.action);
  assert.ok(actions.includes('clinic_registered') && actions.includes('clinic_login_failed') && actions.includes('clinic_login'));
  const blob = JSON.stringify(logs);
  assert.ok(!blob.includes(PW) && !blob.includes('1.2.3.4'), 'audit must not hold passwords or raw IPs');
});
