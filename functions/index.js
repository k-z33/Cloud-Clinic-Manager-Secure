'use strict';
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');

admin.initializeApp();
const makeService = require('./src/service');
const svc = makeService({
  db: admin.firestore(),
  auth: admin.auth(),
  FieldValue: admin.firestore.FieldValue,
});

const REGION = process.env.FUNCTIONS_REGION || 'asia-south1';
setGlobalOptions({ region: REGION, maxInstances: 10, memory: '512MiB' });

// In production the pepper lives in Secret Manager:  firebase functions:secrets:set AUTH_PEPPER
const AUTH_PEPPER = defineSecret('AUTH_PEPPER');
const EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';
// Turn on once App Check is configured on the client:  ENFORCE_APP_CHECK=true
const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

const opts = { secrets: EMULATOR ? [] : [AUTH_PEPPER], enforceAppCheck: ENFORCE_APP_CHECK };

/** Wraps a service call: HttpsErrors pass through; anything else is logged WITHOUT payload and masked. */
const callable = (fn) =>
  onCall(opts, async (request) => {
    try {
      return await fn(request);
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      logger.error('unexpected_error', { message: e && e.message });
      throw new HttpsError('internal', 'Unexpected error. Please try again.');
    }
  });

exports.registerClinic = callable(svc.registerClinic);
exports.clinicLogin = callable(svc.clinicLogin);
exports.roleLogin = callable(svc.roleLogin);
exports.lockSession = callable(svc.lockSession);
exports.updatePins = callable(svc.updatePins);
exports.resetPinsWithPassword = callable(svc.resetPinsWithPassword);
exports.changePassword = callable(svc.changePassword);
exports.newRecoveryCode = callable(svc.newRecoveryCode);
exports.resetPasswordWithRecovery = callable(svc.resetPasswordWithRecovery);
