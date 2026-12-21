'use strict';
/**
 * Business logic for authentication. Dependencies are injected so the same code runs
 * in Cloud Functions, in the seed script, and in unit tests (against an in-memory fake).
 *
 * Data model (all server-only collections are denied to clients by firestore.rules):
 *   clinicIndex/{slug}          -> { clinicId }                       (login-name -> tenant id)
 *   clinicsPrivate/{clinicId}   -> { pw, pins{role}, recovery, ... }  (scrypt hashes only)
 *   _security/{key}             -> lockout + rate-limit counters
 *   clinics/{clinicId}          -> { name }                           (readable by that tenant)
 *   clinics/{clinicId}/config/clinic, patients, reps, breaks, auditLogs
 */
const { HttpsError } = require('firebase-functions/v2/https');
const core = require('./core');

const GENERIC_LOGIN = 'Invalid clinic name or password.';
const GENERIC_PIN = 'Invalid PIN.';
const GENERIC_RECOVERY = 'Invalid clinic name or recovery code.';
const LOCKED = 'Too many attempts. Please wait and try again later.';

const DEFAULT_SERVICES = [{ n: 'Consultation', p: 1500 }];

module.exports = function makeService({ db, auth, FieldValue, now = () => Date.now() }) {
  // ---------- rate limiting & lockout (stored in _security, keyed by hashes) ----------
  const secRef = (key) => db.doc(`_security/${key}`);

  async function assertNotLocked(key) {
    const s = (await secRef(key).get()).data();
    if (core.isLocked(s, now())) throw new HttpsError('resource-exhausted', LOCKED);
  }
  async function recordFailure(key) {
    await db.runTransaction(async (tx) => {
      const ref = secRef(key);
      const s = (await tx.get(ref)).data();
      tx.set(ref, { ...core.afterFailure(s, now()), updatedAt: now() });
    });
  }
  async function recordSuccess(key) {
    await secRef(key).delete();
  }
  async function rateLimit(key, max, windowMs) {
    await db.runTransaction(async (tx) => {
      const ref = secRef(key);
      const s = (await tx.get(ref)).data();
      const w = core.windowCount(s, now(), windowMs);
      if (w.count > max) throw new HttpsError('resource-exhausted', LOCKED);
      tx.set(ref, { ...w, updatedAt: now() });
    });
  }

  // ---------- helpers ----------
  async function audit(clinicId, { action, role = 'system', ok = true, ip }) {
    try {
      await db.collection(`clinics/${clinicId}/auditLogs`).add({
        at: FieldValue.serverTimestamp(),
        uid: `server:${role}`,
        role,
        action,
        target: ok ? 'ok' : 'denied',
        ...(ip ? { src: core.sha256(ip).slice(0, 12) } : {}),
      });
    } catch (_) { /* audit must never break the main flow */ }
  }

  const token = (clinicId, role) =>
    auth.createCustomToken(`${clinicId}:${role}`, { clinicId, role });

  async function loadPrivate(clinicId) {
    return (await db.doc(`clinicsPrivate/${clinicId}`).get()).data();
  }

  function requireTenant(req) {
    const t = req.auth && req.auth.token;
    if (!t || !t.clinicId) throw new HttpsError('unauthenticated', 'Sign in to the clinic first.');
    return t;
  }
  function requireOwner(req) {
    const t = requireTenant(req);
    if (t.role !== 'owner') throw new HttpsError('permission-denied', 'Owner PIN required for this action.');
    return t;
  }
  const ipOf = (req) => (req.rawRequest && req.rawRequest.ip) || 'unknown';

  /** Verify the clinic password for an already-signed-in device (change password / reset PINs). */
  async function checkPassword(clinicId, password) {
    const key = core.keyFor('pwcheck', clinicId);
    await assertNotLocked(key);
    const priv = await loadPrivate(clinicId);
    const good = priv && typeof password === 'string' && (await core.verifySecret(password, priv.pw));
    if (!good) {
      await recordFailure(key);
      await audit(clinicId, { action: 'password_check_failed', ok: false });
      throw new HttpsError('permission-denied', 'Wrong clinic password.');
    }
    await recordSuccess(key);
    return priv;
  }

  // ---------- public operations ----------
  async function registerClinic(req) {
    const { name, doctor, password, pins } = req.data || {};
    await rateLimit(core.keyFor('ip_register', ipOf(req)), 5, 60 * 60 * 1000);
    const problem =
      core.validateClinicName(name) || core.validatePassword(password) || core.validatePinSet(pins, { requireAll: true });
    if (problem) throw new HttpsError('invalid-argument', problem);
    if (doctor != null && (typeof doctor !== 'string' || doctor.length > 80)) {
      throw new HttpsError('invalid-argument', 'Doctor name is too long.');
    }

    const cleanName = name.trim();
    const slug = core.slugify(cleanName);
    const clinicId = core.newClinicId();
    const recoveryCode = core.genRecoveryCode();
    const [pw, owner, docPin, reception, rec] = await Promise.all([
      core.hashSecret(password),
      core.hashSecret(pins.owner),
      core.hashSecret(pins.doctor),
      core.hashSecret(pins.reception),
      core.hashSecret(core.normalizeCode(recoveryCode)),
    ]);

    await db.runTransaction(async (tx) => {
      const idxRef = db.doc(`clinicIndex/${slug}`);
      if ((await tx.get(idxRef)).exists) {
        throw new HttpsError('already-exists', 'A clinic with this name already exists. Please choose a different name.');
      }
      tx.set(idxRef, { clinicId, createdAt: now() });
      tx.set(db.doc(`clinics/${clinicId}`), { name: cleanName, createdAt: now() });
      tx.set(db.doc(`clinics/${clinicId}/config/clinic`), {
        name: cleanName, doctor: (doctor || '').trim(), hours: '', phone: '', open: '15:00', close: '21:00', off: 0, services: DEFAULT_SERVICES,
      });
      tx.set(db.doc(`clinicsPrivate/${clinicId}`), {
        slug, name: cleanName, pw,
        pins: { owner, doctor: docPin, reception },
        recovery: { hash: rec, createdAt: now() },
        createdAt: now(),
      });
    });
    await audit(clinicId, { action: 'clinic_registered', ip: ipOf(req) });
    return { clinicId, name: cleanName, recoveryCode, token: await token(clinicId, 'device') };
  }

  async function clinicLogin(req) {
    const { clinic, password } = req.data || {};
    const slug = core.slugify(clinic);
    if (!slug || typeof password !== 'string' || !password || password.length > 128) {
      throw new HttpsError('unauthenticated', GENERIC_LOGIN);
    }
    await rateLimit(core.keyFor('ip_login', ipOf(req)), 30, 10 * 60 * 1000);
    // Lock state is keyed by the typed name, whether or not the clinic exists -> no enumeration oracle.
    const key = core.keyFor('login', slug);
    await assertNotLocked(key);

    const idx = (await db.doc(`clinicIndex/${slug}`).get()).data();
    const priv = idx ? await loadPrivate(idx.clinicId) : null;
    const good = await core.verifySecret(password, priv ? priv.pw : await core.dummyHash());

    if (!idx || !priv || !good) {
      await recordFailure(key);
      if (idx) await audit(idx.clinicId, { action: 'clinic_login_failed', ok: false, ip: ipOf(req) });
      throw new HttpsError('unauthenticated', GENERIC_LOGIN);
    }
    await recordSuccess(key);
    await audit(idx.clinicId, { action: 'clinic_login', ip: ipOf(req) });
    return { clinicId: idx.clinicId, name: priv.name, token: await token(idx.clinicId, 'device') };
  }

  async function roleLogin(req) {
    const t = requireTenant(req);
    const { role, pin } = req.data || {};
    if (!core.ROLES.includes(role) || typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
      throw new HttpsError('invalid-argument', GENERIC_PIN);
    }
    const key = core.keyFor('pin', `${t.clinicId}:${role}`);
    await assertNotLocked(key);
    const priv = await loadPrivate(t.clinicId);
    const good = await core.verifySecret(pin, priv && priv.pins && priv.pins[role] ? priv.pins[role] : await core.dummyHash());
    if (!priv || !good) {
      await recordFailure(key);
      await audit(t.clinicId, { action: `pin_failed_${role}`, role, ok: false, ip: ipOf(req) });
      throw new HttpsError('permission-denied', GENERIC_PIN);
    }
    await recordSuccess(key);
    await audit(t.clinicId, { action: 'role_login', role, ip: ipOf(req) });
    return { token: await token(t.clinicId, role) };
  }

  /** Downgrade to the data-less "device" role (logout / idle timeout / app start). */
  async function lockSession(req) {
    const t = requireTenant(req);
    return { token: await token(t.clinicId, 'device') };
  }

  async function updatePins(req) {
    const t = requireOwner(req);
    const pins = (req.data || {}).pins;
    const problem = core.validatePinSet(pins);
    if (problem) throw new HttpsError('invalid-argument', problem);
    const update = {};
    for (const r of core.ROLES) if (pins[r]) update[r] = await core.hashSecret(pins[r]);
    await db.doc(`clinicsPrivate/${t.clinicId}`).set({ pins: update, pinsChangedAt: now() }, { merge: true });
    await audit(t.clinicId, { action: 'pins_changed', role: 'owner' });
    return { ok: true };
  }

  async function resetPinsWithPassword(req) {
    const t = requireTenant(req);
    const { password, pins } = req.data || {};
    const problem = core.validatePinSet(pins);
    if (problem) throw new HttpsError('invalid-argument', problem);
    await checkPassword(t.clinicId, password);
    const update = {};
    for (const r of core.ROLES) if (pins[r]) update[r] = await core.hashSecret(pins[r]);
    await db.doc(`clinicsPrivate/${t.clinicId}`).set({ pins: update, pinsChangedAt: now() }, { merge: true });
    await audit(t.clinicId, { action: 'pins_reset_with_password' });
    return { ok: true };
  }

  async function changePassword(req) {
    const t = requireOwner(req);
    const { oldPassword, newPassword } = req.data || {};
    const problem = core.validatePassword(newPassword);
    if (problem) throw new HttpsError('invalid-argument', problem);
    await checkPassword(t.clinicId, oldPassword);
    await db.doc(`clinicsPrivate/${t.clinicId}`).set({ pw: await core.hashSecret(newPassword), pwChangedAt: now() }, { merge: true });
    await audit(t.clinicId, { action: 'password_changed', role: 'owner' });
    return { ok: true };
  }

  async function newRecoveryCode(req) {
    const t = requireOwner(req);
    await checkPassword(t.clinicId, (req.data || {}).password);
    const code = core.genRecoveryCode();
    await db.doc(`clinicsPrivate/${t.clinicId}`).set(
      { recovery: { hash: await core.hashSecret(core.normalizeCode(code)), createdAt: now() } }, { merge: true });
    await audit(t.clinicId, { action: 'recovery_code_regenerated', role: 'owner' });
    return { recoveryCode: code };
  }

  async function resetPasswordWithRecovery(req) {
    const { clinic, recoveryCode, newPassword } = req.data || {};
    const slug = core.slugify(clinic);
    const code = core.normalizeCode(recoveryCode);
    if (!slug || code.length !== 12) throw new HttpsError('unauthenticated', GENERIC_RECOVERY);
    await rateLimit(core.keyFor('ip_recovery', ipOf(req)), 10, 60 * 60 * 1000);
    const key = core.keyFor('recovery', slug);
    await assertNotLocked(key);

    const idx = (await db.doc(`clinicIndex/${slug}`).get()).data();
    const priv = idx ? await loadPrivate(idx.clinicId) : null;
    const good = await core.verifySecret(code, priv && priv.recovery ? priv.recovery.hash : await core.dummyHash());
    if (!idx || !priv || !priv.recovery || !good) {
      await recordFailure(key);
      if (idx) await audit(idx.clinicId, { action: 'recovery_failed', ok: false, ip: ipOf(req) });
      throw new HttpsError('unauthenticated', GENERIC_RECOVERY);
    }
    const problem = core.validatePassword(newPassword); // checked AFTER the code so typos do not burn the code
    if (problem) throw new HttpsError('invalid-argument', problem);

    const fresh = core.genRecoveryCode();
    await db.doc(`clinicsPrivate/${idx.clinicId}`).set({
      pw: await core.hashSecret(newPassword), pwChangedAt: now(),
      recovery: { hash: await core.hashSecret(core.normalizeCode(fresh)), createdAt: now() },
    }, { merge: true });
    await recordSuccess(key);
    await recordSuccess(core.keyFor('login', slug));
    await audit(idx.clinicId, { action: 'password_reset_with_recovery', ip: ipOf(req) });
    return { clinicId: idx.clinicId, name: priv.name, recoveryCode: fresh };
  }

  return {
    registerClinic, clinicLogin, roleLogin, lockSession, updatePins,
    resetPinsWithPassword, changePassword, newRecoveryCode, resetPasswordWithRecovery,
    _internal: { audit, rateLimit, assertNotLocked, recordFailure },
  };
};
