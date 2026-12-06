// Strips invisible characters that have no business in a form field but
// slip in through copy-paste from old documents or buggy mobile keyboards:
// null and control bytes, zero-width spaces, and the right-to-left
// override marks that can make "evil.exe" display as "exe.live". They pass
// every visible check, so they're removed before validation even sees the
// input. Passwords are left exactly as typed.

const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g;
const UNTOUCHED_KEYS = new Set(['password', 'currentPassword']);

function clean(value, key) {
  if (typeof value === 'string') return UNTOUCHED_KEYS.has(key) ? value : value.replace(INVISIBLE, '');
  if (Array.isArray(value)) return value.map((item) => clean(item, key));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, clean(child, childKey)]));
  }
  return value;
}

export function sanitizeBody(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = clean(req.body);
  }
  next();
}
