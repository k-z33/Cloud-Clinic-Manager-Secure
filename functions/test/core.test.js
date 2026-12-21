'use strict';
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../src/core');

test('hash/verify round trip, salted and non-reversible', async () => {
  const h1 = await c.hashSecret('Correct#Horse-9');
  const h2 = await c.hashSecret('Correct#Horse-9');
  assert.notEqual(h1, h2, 'salt must differ');
  assert.match(h1, /^scrypt\$32768\$8\$1\$/);
  assert.equal(await c.verifySecret('Correct#Horse-9', h1), true);
  assert.equal(await c.verifySecret('wrong', h1), false);
  assert.equal(await c.verifySecret('x', 'garbage'), false);
  assert.equal(await c.verifySecret('x', undefined), false);
});

test('hash depends on the server pepper', async () => {
  const h = await c.hashSecret('482915');
  process.env.AUTH_PEPPER = 'another-pepper';
  assert.equal(await c.verifySecret('482915', h), false);
  delete process.env.AUTH_PEPPER;
  assert.equal(await c.verifySecret('482915', h), true);
});

test('pepper fails closed outside emulator/test', async () => {
  const saved = { n: process.env.NODE_ENV };
  process.env.NODE_ENV = 'production';
  await assert.rejects(() => c.hashSecret('x'), /AUTH_PEPPER/);
  process.env.NODE_ENV = saved.n;
});

test('password policy', () => {
  assert.ok(c.validatePassword('short1A!'));
  assert.ok(c.validatePassword('alllowercaseletters'));
  assert.ok(c.validatePassword('Password123')); // 3 classes but common once lower-cased? -> must be rejected
  assert.equal(c.validatePassword('Demo#Clinic-2026'), null);
  assert.ok(c.validatePassword('x'.repeat(129) + 'A1!'));
  assert.ok(c.validatePassword(undefined));
});

test('PIN policy rejects the old defaults and weak patterns', () => {
  for (const bad of ['1111', '2222', '3333', '1234', '0000', '4321', '123456', '12', 'abcd', '123456789', '1212'])
    assert.ok(c.validatePin(bad), `should reject ${bad}`);
  for (const good of ['482915', '7319', '205837']) assert.equal(c.validatePin(good), null);
});

test('PIN set must be unique across roles', () => {
  assert.ok(c.validatePinSet({ owner: '482915', doctor: '482915', reception: '205837' }));
  assert.equal(c.validatePinSet({ owner: '482915', doctor: '731946', reception: '205837' }, { requireAll: true }), null);
  assert.ok(c.validatePinSet({ owner: '482915' }, { requireAll: true }));
  assert.equal(c.validatePinSet({ doctor: '731946' }), null);
});

test('clinic name validation and slug', () => {
  assert.ok(c.validateClinicName('ab'));
  assert.ok(c.validateClinicName('<script>alert(1)</script>'));
  assert.equal(c.validateClinicName("Dr. Khalil's Heart Clinic"), null);
  assert.equal(c.slugify('  Demo Heart Clinic! '), 'demo-heart-clinic');
});

test('ids and recovery codes', () => {
  const id = c.newClinicId();
  assert.match(id, /^[a-z2-7]{20}$/);
  assert.notEqual(id, c.newClinicId());
  const code = c.genRecoveryCode();
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(c.normalizeCode(code).length, 12);
  assert.equal(c.normalizeCode(' ab-cd '), 'ABCD');
});

test('lockout escalates and caps', () => {
  const t0 = 1_000_000;
  let s;
  for (let i = 1; i <= 4; i++) { s = c.afterFailure(s, t0); assert.equal(c.isLocked(s, t0), false); }
  s = c.afterFailure(s, t0); // 5th
  assert.equal(c.isLocked(s, t0), true);
  assert.equal(s.lockedUntil, t0 + 15 * 60 * 1000);
  assert.equal(c.isLocked(s, t0 + 15 * 60 * 1000 + 1), false);
  for (let i = 6; i <= 10; i++) s = c.afterFailure(s, t0);
  assert.equal(s.lockedUntil, t0 + 30 * 60 * 1000);
  for (let i = 11; i <= 200; i++) s = c.afterFailure(s, t0);
  assert.ok(s.lockedUntil <= t0 + 24 * 3600 * 1000);
});

test('rate-limit window', () => {
  assert.deepEqual(c.windowCount(undefined, 100, 1000), { count: 1, windowStart: 100 });
  assert.deepEqual(c.windowCount({ count: 3, windowStart: 100 }, 500, 1000), { count: 4, windowStart: 100 });
  assert.deepEqual(c.windowCount({ count: 3, windowStart: 100 }, 1200, 1000), { count: 1, windowStart: 1200 });
});
