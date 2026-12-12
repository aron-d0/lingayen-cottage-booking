import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { all, get, run, nowIso } from '../db/client.js';
import { conflict, forbidden, notFound, unauthorized, badRequest } from '../utils/httpError.js';
import { hashToken, newSessionToken } from '../utils/codes.js';

// Accounts and log-in sessions.
//
// Passwords are hashed with bcrypt (salted, deliberately slow), so the
// database never holds a password, only a hash that can't be reversed.
// The async bcrypt.hash()/compare() are used instead of the *Sync
// versions: hashing takes ~70 ms of CPU, and the async versions let Node
// keep serving other requests in the meantime.

export const ROLES = ['owner', 'staff', 'guest'];

// A real bcrypt hash of a random throwaway password. When someone logs in
// with an email that doesn't exist we still run bcrypt.compare against
// this, so "no such account" takes as long as "wrong password" and
// response timing can't be used to discover which emails are registered.
const DUMMY_HASH = '$2b$10$05n0bfSyvSdPxhGtsSo/aO3aM7zvp.5mNwkRWNbpLEGm9mwadoMM6';

export const toUserDto = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  role: row.role,
  isActive: row.is_active === 1,
  createdAt: row.created_at,
});

export async function createUser(db, { name, email, phone = null, password, role }) {
  if (!ROLES.includes(role)) throw badRequest('Role must be owner, staff or guest.');

  const existing = await get(db, 'SELECT id FROM users WHERE email = ?', [email]);
  if (existing)
    throw conflict('An account with that email already exists. Try logging in instead.', { email: 'Already registered. Log in instead.' });

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  const { lastId } = await run(
    db,
    'INSERT INTO users (name, email, phone, password_hash, role, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
    [name, email, phone, passwordHash, role, nowIso()],
  );
  return getUser(db, lastId);
}

export async function getUser(db, id) {
  const row = await get(db, 'SELECT * FROM users WHERE id = ?', [id]);
  if (!row) throw notFound('User not found.');
  return toUserDto(row);
}

export async function authenticate(db, { email, password }) {
  const row = await get(db, 'SELECT * FROM users WHERE email = ?', [email]);
  const matches = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);

  // Same message whether the email or the password was wrong, on purpose.
  if (!row || !matches) throw unauthorized('Email or password is incorrect.');
  if (row.is_active !== 1) throw forbidden('This account has been deactivated. Please contact the resort.');
  return toUserDto(row);
}

export async function createSession(db, userId) {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + config.sessionDays * 24 * 60 * 60 * 1000).toISOString();
  await run(db, 'INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)', [
    userId,
    hashToken(token),
    expiresAt,
    nowIso(),
  ]);
  return { token, expiresAt };
}

/** The logged-in user for a session token, or null if the token is unknown, expired, or the account is deactivated. */
export async function findSessionUser(db, token) {
  if (!token) return null;
  const row = await get(
    db,
    `SELECT users.* FROM sessions
       JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND users.is_active = 1`,
    [hashToken(token), nowIso()],
  );
  return row ? toUserDto(row) : null;
}

export async function deleteSession(db, token) {
  if (token) await run(db, 'DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
}

export async function listUsers(db, { role, q, limit = 50, offset = 0 }) {
  const where = [];
  const args = [];
  if (role) {
    where.push('role = ?');
    args.push(role);
  }
  if (q) {
    where.push('(name LIKE ? OR email LIKE ?)');
    args.push(`%${q}%`, `%${q}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await all(db, `SELECT * FROM users ${whereSql} ORDER BY role, name LIMIT ? OFFSET ?`, [...args, limit, offset]);
  const { total } = await get(db, `SELECT COUNT(*) AS total FROM users ${whereSql}`, args);
  return { users: rows.map(toUserDto), total };
}

/**
 * Owner-only account management: details (name, email, mobile), a new
 * password, role, and active/deactivated. Only the fields sent change.
 * A new password logs that person out everywhere, except the owner's own
 * browser when they change their own password.
 */
export async function updateUser(db, actor, id, { isActive, role, name, email, phone, password, passwordConfirm }, currentToken = null) {
  const target = await getUser(db, id);
  if ((password !== undefined || passwordConfirm !== undefined) && password !== passwordConfirm) {
    const fields = password === undefined ? { password: 'Type the new password here too.' } : { passwordConfirm: "The two passwords don't match." };
    throw badRequest('Please check the highlighted fields.', fields);
  }
  if (email !== undefined && email !== target.email) {
    const taken = await get(db, 'SELECT id FROM users WHERE email = ? AND id != ?', [email, id]);
    if (taken) throw conflict('Another account already uses that email.', { email: 'Already used by another account.' });
  }
  if (target.id === actor.id && (isActive === false || (role && role !== 'owner'))) {
    // Otherwise the last owner could lock everyone out of the owner pages.
    throw conflict("You can't deactivate or demote your own account.");
  }
  if (role !== undefined && !ROLES.includes(role)) throw badRequest('Role must be owner, staff or guest.');

  const passwordHash = password === undefined ? null : await bcrypt.hash(password, config.bcryptRounds);
  await run(
    db,
    `UPDATE users SET is_active = COALESCE(?, is_active), role = COALESCE(?, role), name = COALESCE(?, name),
            email = COALESCE(?, email), phone = COALESCE(?, phone), password_hash = COALESCE(?, password_hash) WHERE id = ?`,
    [isActive === undefined ? null : Number(isActive), role ?? null, name ?? null, email ?? null, phone ?? null, passwordHash, id],
  );
  if (isActive === false) {
    // Log a deactivated account out everywhere, immediately.
    await run(db, 'DELETE FROM sessions WHERE user_id = ?', [id]);
  } else if (passwordHash) {
    // Anyone still logged in with the old password is logged out (but not the owner doing this, if it's their own).
    await run(db, 'DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?', [id, currentToken ? hashToken(currentToken) : null]);
  }
  return getUser(db, id);
}
