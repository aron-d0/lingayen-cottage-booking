import { authenticate, createSession, createUser, deleteSession } from '../services/userService.js';
import { clearSessionCookie, setSessionCookie } from '../middleware/auth.js';

// Controllers translate HTTP into service calls and back: read the
// validated input, call the service, send JSON with the right status.
// Business rules live in services/, not here.

export async function register(req, res) {
  const user = await createUser(req.db, { ...req.valid.body, role: 'guest' });
  const session = await createSession(req.db, user.id);
  setSessionCookie(res, session.token, session.expiresAt);
  res.status(201).json({ user });
}

export async function login(req, res) {
  const user = await authenticate(req.db, req.valid.body);
  const session = await createSession(req.db, user.id);
  setSessionCookie(res, session.token, session.expiresAt);
  res.json({ user });
}

export async function logout(req, res) {
  await deleteSession(req.db, req.sessionToken);
  clearSessionCookie(res);
  res.status(204).end();
}

export function me(req, res) {
  res.json({ user: req.user });
}
