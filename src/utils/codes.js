import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';

// Booking references are what guests read out at the front desk, so they
// skip characters that look alike when handwritten or spoken
// (0/O, 1/I/L): "BB-20261224-7K3Q", never "BB-20261224-0O1I".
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

/**
 * Only the SHA-256 of a session token is stored. If the database ever
 * leaked, the hashes alone could not be used to log in as anyone.
 */
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

/** Compare two secrets in constant time, so response timing can't leak how much of a guess was right. */
export function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''));
  const right = Buffer.from(String(b ?? ''));
  return left.length === right.length && timingSafeEqual(left, right);
}
