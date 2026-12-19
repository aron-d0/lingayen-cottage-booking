import { config } from '../config.js';
import { parseCookies } from '../utils/cookies.js';
import { forbidden, unauthorized } from '../utils/httpError.js';
import { findSessionUser } from '../services/userService.js';

// Session cookie: httpOnly, SameSite=Lax, Secure in production.

export const SESSION_COOKIE = 'baybay_session';

export function setSessionCookie(res, token, expiresAt) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    expires: new Date(expiresAt),
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Runs on every API request: sets req.user to the logged-in user, or null. */
export async function loadUser(req, res, next) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  req.sessionToken = token ?? null;
  req.user = token ? await findSessionUser(req.db, token) : null;
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

/** requireRole('owner') or requireRole('staff', 'owner'). Use after requireAuth. */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}
