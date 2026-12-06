import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isEmail, isPhMobile, normalizePhone, passwordProblem } from '../src/utils/validators.js';
import { parseCookies } from '../src/utils/cookies.js';
import { bookingReference, safeEqual } from '../src/utils/codes.js';
import { countOverlapNights, csvField, toCsv, toPercent } from '../src/services/reportService.js';

describe('isPhMobile', () => {
  test('accepts the three ways people write PH mobile numbers', () => {
    for (const number of ['09171234567', '639171234567', '+639171234567', '0917 123 4567', '0917-123-4567']) {
      assert.equal(isPhMobile(number), true, number);
    }
  });
  test('rejects landlines, short numbers and text', () => {
    for (const number of ['075-123-4567', '0917123456', 'call me', '']) assert.equal(isPhMobile(number), false, number);
  });
  test('boundary: normalizes spacing before storing', () => {
    assert.equal(normalizePhone('0917 123-4567'), '09171234567');
  });
});

describe('isEmail', () => {
  test('accepts normal addresses', () => assert.equal(isEmail('juan.delacruz@example.com'), true));
  test('rejects missing @ or domain', () => {
    assert.equal(isEmail('juan.example.com'), false);
    assert.equal(isEmail('juan@localhost'), false);
  });
  test('boundary: rejects addresses over 254 characters', () => assert.equal(isEmail(`${'a'.repeat(250)}@x.com`), false));
});

describe('passwordProblem', () => {
  test('accepts a password with letters and numbers', () => assert.equal(passwordProblem('beach2026'), null));
  test('rejects letters-only or numbers-only', () => {
    assert.match(passwordProblem('beachbeach'), /letter and one number/);
    assert.match(passwordProblem('12345678'), /letter and one number/);
  });
  test('boundary: 7 characters is too short, 8 is enough', () => {
    assert.match(passwordProblem('beach26'), /at least 8/);
    assert.equal(passwordProblem('beach268'), null);
  });
});

describe('parseCookies', () => {
  test('reads cookies from the header', () => {
    assert.deepEqual(parseCookies('a=1; baybay_session=abc%3D'), { a: '1', baybay_session: 'abc=' });
  });
  test('ignores a malformed cookie instead of throwing', () => {
    assert.deepEqual(parseCookies('bad=%E0%A4%A; ok=1'), { ok: '1' });
  });
  test('boundary: empty or missing header gives no cookies', () => {
    assert.deepEqual(parseCookies(''), {});
    assert.deepEqual(parseCookies(undefined), {});
  });
});

describe('codes', () => {
  test('booking references carry the check-in date and avoid look-alike characters', () => {
    const reference = bookingReference('2026-12-24');
    assert.match(reference, /^BB-20261224-[2-9A-HJ-NP-Z]{4}$/);
    assert.doesNotMatch(reference.slice(-4), /[01IOL]/);
  });
  test('safeEqual compares secrets', () => {
    assert.equal(safeEqual('secret-token', 'secret-token'), true);
    assert.equal(safeEqual('secret-token', 'secret-tokem'), false);
  });
  test('boundary: different lengths or missing values are never equal', () => {
    assert.equal(safeEqual('abc', 'abcd'), false);
    assert.equal(safeEqual(undefined, 'secret-token'), false);
  });
});

describe('report helpers', () => {
  test('counts only the nights of a stay inside the report window', () => {
    // 3-night stay starting the day before the window: 2 nights count.
    assert.equal(countOverlapNights({ check_in: '2026-11-30', check_out: '2026-12-03' }, '2026-12-01', '2027-01-01'), 2);
  });
  test('a stay outside the window counts zero', () => {
    assert.equal(countOverlapNights({ check_in: '2026-11-20', check_out: '2026-11-22' }, '2026-12-01', '2027-01-01'), 0);
  });
  test('boundary: percent of zero capacity is 0, not NaN', () => {
    assert.equal(toPercent(5, 0), 0);
    assert.equal(toPercent(1, 3), 33.3);
  });
  test('CSV fields are quoted so commas and quotes in names stay in one column', () => {
    assert.equal(toCsv(['Guest'], [['Cruz, "Jun"']]), '"Guest"\r\n"Cruz, ""Jun"""');
  });
  test('CSV cells that start like a formula are neutralized', () => {
    assert.equal(csvField('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  });
});
