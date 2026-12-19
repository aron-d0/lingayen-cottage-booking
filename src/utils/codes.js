import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';

// Booking codes skip look-alike characters (0/O, 1/I/L).
const REFERENCE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function bookingReference(checkIn) {
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  }
  return `BB-${checkIn.replaceAll('-', '')}-${suffix}`;
}

/** A session token the browser keeps in a cookie. 32 random bytes = not guessable. */
export const newSessionToken = () => randomBytes(32).toString('base64url');

/** Store only the SHA-256 of session tokens. */
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

/** Constant-time comparison. */
export function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''));
  const right = Buffer.from(String(b ?? ''));
  return left.length === right.length && timingSafeEqual(left, right);
}
