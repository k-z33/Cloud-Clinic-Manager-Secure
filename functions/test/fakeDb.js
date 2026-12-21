'use strict';
// Minimal in-memory stand-in for the parts of Firestore/Auth the service uses.
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && v.constructor === Object;
const merge = (a, b) => {
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = isObj(b[k]) && isObj(out[k]) ? merge(out[k], b[k]) : b[k];
  return out;
};

function makeFake() {
  const store = new Map();
  let autoId = 0;
  const snap = (path) => ({ exists: store.has(path), data: () => (store.has(path) ? structuredClone(store.get(path)) : undefined) });
  const docRef = (path) => ({
    path,
    get: async () => snap(path),
    set: async (d, o) => { store.set(path, o && o.merge ? merge(store.get(path) || {}, d) : d); },
    delete: async () => { store.delete(path); },
  });
  const db = {
    doc: docRef,
    collection: (p) => ({ add: async (d) => { const path = `${p}/auto${++autoId}`; store.set(path, d); return docRef(path); } }),
    runTransaction: async (fn) => fn({
      get: async (ref) => snap(ref.path),
      set: (ref, d, o) => { store.set(ref.path, o && o.merge ? merge(store.get(ref.path) || {}, d) : d); },
    }),
  };
  const auth = { createCustomToken: async (uid, claims) => JSON.stringify({ uid, claims }) };
  const FieldValue = { serverTimestamp: () => '__ts__' };
  return { db, auth, FieldValue, store };
}
module.exports = { makeFake };
