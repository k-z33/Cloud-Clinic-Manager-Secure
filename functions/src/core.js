'use strict';
/**
 * Pure security helpers (no I/O): hashing, input policy, lockout maths.
 * Everything here is unit-tested in test/core.test.js.
 */
const crypto = require('crypto');

// scrypt parameters (OWASP-recommended range). Stored inside each hash so they can be upgraded later.
const SCRYPT = { N: 32768, r: 8, p: 1, keylen: 32, maxmem: 64 * 1024 * 1024 };

/** Server-side secret ("pepper"). In production it comes from Secret Manager (AUTH_PEPPER). */
function pepper() {
  const p = process.env.AUTH_PEPPER;
  if (p) return p;
  if (process.env.FUNCTIONS_EMULATOR === 'true' || process.env.FIRESTORE_EMULATOR_HOST || process.env.NODE_ENV === 'test') {
    return 'dev-only-pepper-never-use-in-production';
  }
  throw new Error('AUTH_PEPPER is not configured'); // fail closed
}

const prehash = (secret) => crypto.createHmac('sha256', pepper()).update(String(secret)).digest();

const scryptAsync = (input, salt, o) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(input, salt, o.keylen, { N: o.N, r: o.r, p: o.p, maxmem: o.maxmem }, (e, k) => (e ? reject(e) : resolve(k)))
  );

async function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(prehash(secret), salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifySecret(secret, stored) {
  try {
    const [alg, N, r, p, saltB64, hashB64] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const key = await scryptAsync(prehash(secret), Buffer.from(saltB64, 'base64'), {
      N: +N, r: +r, p: +p, keylen: expected.length, maxmem: SCRYPT.maxmem,
    });
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch (_) {
    return false;
  }
}

/** A throw-away hash used so unknown clinics cost the same time as known ones (no timing oracle). */
let dummy;
const dummyHash = () => (dummy = dummy || hashSecret('dummy-secret-for-timing-equalisation'));

// ---------- input policy ----------
const COMMON_PASSWORDS = new Set([
  'password123', 'password1234', '1234567890', '123456789a', 'qwertyuiop', 'clinic12345', 'admin12345',
  'welcome123', 'changeme123', 'letmein1234', 'iloveyou123', 'password@123', 'pakistan123',
]);
const WEAK_PINS = new Set(['1234', '4321', '1212', '2580', '0852', '1004', '2000', '1357', '2468', '123123', '112233', '654321', '123321', '121212', '12345', '1234567', '12345678']);

function validatePassword(pw) {
  if (typeof pw !== 'string' || !pw) return 'Password is required.';
  if (pw.length < 10) return 'Password must be at least 10 characters.';
  if (pw.length > 128) return 'Password must be at most 128 characters.';
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (classes < 3) return 'Use at least 3 of: lowercase, uppercase, digits, symbols.';
  if (COMMON_PASSWORDS.has(pw.toLowerCase())) return 'That password is too common.';
  return null;
}

function validatePin(pin) {
  if (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) return 'PIN must be 4 to 8 digits.';
  if (/^(\d)\1+$/.test(pin)) return 'PIN cannot repeat a single digit.';
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'PIN cannot be a straight sequence.';
  if (WEAK_PINS.has(pin)) return 'That PIN is too common.';
  return null;
}

const ROLES = ['owner', 'doctor', 'reception'];

/** Validates any subset of {owner,doctor,reception}; PINs must be unique across roles. */
function validatePinSet(pins, { requireAll = false } = {}) {
  if (!pins || typeof pins !== 'object') return 'PINs are required.';
  const given = ROLES.filter((r) => pins[r] !== undefined && pins[r] !== '');
  if (requireAll && given.length !== ROLES.length) return 'Owner, doctor and receptionist PINs are all required.';
  if (!given.length) return 'Enter at least one PIN.';
  for (const r of given) {
    const e = validatePin(pins[r]);
    if (e) return `${r[0].toUpperCase() + r.slice(1)} PIN: ${e}`;
  }
  if (new Set(given.map((r) => pins[r])).size !== given.length) return 'Each role needs a different PIN.';
  return null;
}

const slugify = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

function validateClinicName(name) {
  if (typeof name !== 'string') return 'Clinic name is required.';
  const n = name.trim();
  if (n.length < 3 || n.length > 60) return 'Clinic name must be 3 to 60 characters.';
  if (!/^[\p{L}\p{N} .,'&-]+$/u.test(n)) return 'Clinic name contains unsupported characters.';
  if (!slugify(n)) return 'Clinic name needs letters or digits.';
  return null;
}

// ---------- identifiers & codes ----------
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const keyFor = (ns, value) => `${ns}_${sha256(value).slice(0, 32)}`;

function newClinicId() {
  const A = 'abcdefghijklmnopqrstuvwxyz234567'; // base32, 20 chars = 100 bits
  return Array.from(crypto.randomBytes(20)).map((b) => A[b % 32]).join('');
}

function genRecoveryCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
  const c = Array.from(crypto.randomBytes(12)).map((b) => A[b % 32]).join('');
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}
const normalizeCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---------- lockout / rate-limit maths ----------
const LOCK = { maxFails: 5, baseMs: 15 * 60 * 1000, capMs: 24 * 60 * 60 * 1000 };

/** After 5 failures lock for 15 min, after 10 for 30 min, 20 min... capped at 24h. */
function afterFailure(state, now) {
  const fails = ((state && state.fails) || 0) + 1;
  let lockedUntil = (state && state.lockedUntil) || 0;
  if (fails % LOCK.maxFails === 0) {
    const level = fails / LOCK.maxFails - 1;
    lockedUntil = now + Math.min(LOCK.baseMs * 2 ** level, LOCK.capMs);
  }
  return { fails, lockedUntil };
}
const isLocked = (state, now) => !!state && (state.lockedUntil || 0) > now;

function windowCount(state, now, windowMs) {
  if (!state || !state.windowStart || now - state.windowStart >= windowMs) return { count: 1, windowStart: now };
  return { count: (state.count || 0) + 1, windowStart: state.windowStart };
}

module.exports = {
  SCRYPT, LOCK, ROLES,
  hashSecret, verifySecret, dummyHash,
  validatePassword, validatePin, validatePinSet, validateClinicName, slugify,
  sha256, keyFor, newClinicId, genRecoveryCode, normalizeCode,
  afterFailure, isLocked, windowCount,
};
