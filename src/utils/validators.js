// Shared validation checks.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// PH mobile numbers: 09…, 639… or +639….
const PH_MOBILE = /^(09\d{9}|639\d{9}|\+639\d{9})$/;

export const isEmail = (value) => typeof value === 'string' && value.length <= 254 && EMAIL.test(value);

export const isPhMobile = (value) => typeof value === 'string' && PH_MOBILE.test(value.replace(/[\s-]/g, ''));

/** Strip spaces and dashes so "0917 123-4567" is stored as "09171234567". */
export const normalizePhone = (value) => value.replace(/[\s-]/g, '');

export const normalizeEmail = (value) => value.trim().toLowerCase();

/** At least 8 characters with a letter and a number. */
export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 72) return 'Password must be 72 characters or fewer.'; // bcrypt ignores anything past 72 bytes
  if (!/[a-z]/i.test(password) || !/\d/.test(password)) return 'Password must include at least one letter and one number.';
  return null;
}
