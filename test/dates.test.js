import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, eachNight, isWeekend, nightsBetween, parseIsoDate, rangesOverlap, todayInManila } from '../src/utils/dates.js';

describe('parseIsoDate', () => {
  test('accepts a real calendar date', () => {
    assert.equal(parseIsoDate('2026-12-24').toISOString(), '2026-12-24T00:00:00.000Z');
  });
  test('rejects impossible dates that JavaScript would silently roll over', () => {
    assert.equal(parseIsoDate('2026-02-31'), null);
    assert.equal(parseIsoDate('2026-13-01'), null);
  });
  test('rejects other formats', () => {
    assert.equal(parseIsoDate('12/24/2026'), null);
    assert.equal(parseIsoDate(20261224), null);
  });
  test('boundary: accepts Feb 29 only in leap years', () => {
    assert.ok(parseIsoDate('2028-02-29'));
    assert.equal(parseIsoDate('2027-02-29'), null);
  });
});

describe('nightsBetween / eachNight / addDays', () => {
  test('counts nights, not days', () => {
    assert.equal(nightsBetween('2026-12-24', '2026-12-27'), 3);
    assert.deepEqual(eachNight('2026-12-24', '2026-12-26'), ['2026-12-24', '2026-12-25']);
  });
  test('crosses month and year boundaries correctly', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(nightsBetween('2026-12-30', '2027-01-02'), 3);
  });
  test('boundary: same-day range has zero nights', () => {
    assert.equal(nightsBetween('2026-12-24', '2026-12-24'), 0);
    assert.deepEqual(eachNight('2026-12-24', '2026-12-24'), []);
  });
});

describe('isWeekend', () => {
  test('Saturday and Sunday are weekend days', () => {
    assert.equal(isWeekend('2026-12-12'), true); // Saturday
    assert.equal(isWeekend('2026-12-13'), true); // Sunday
  });
  test('Friday and Monday are not', () => {
    assert.equal(isWeekend('2026-12-11'), false);
    assert.equal(isWeekend('2026-12-14'), false);
  });
});

describe('rangesOverlap', () => {
  const stay = { checkIn: '2026-12-24', checkOut: '2026-12-26' };
  test('detects a stay inside another', () => {
    assert.equal(rangesOverlap(stay, { checkIn: '2026-12-25', checkOut: '2026-12-26' }), true);
  });
  test('separate stays do not overlap', () => {
    assert.equal(rangesOverlap(stay, { checkIn: '2026-12-28', checkOut: '2026-12-30' }), false);
  });
  test('boundary: back-to-back stays (same-day turnover) do not overlap', () => {
    assert.equal(rangesOverlap(stay, { checkIn: '2026-12-26', checkOut: '2026-12-28' }), false);
    assert.equal(rangesOverlap(stay, { checkIn: '2026-12-22', checkOut: '2026-12-24' }), false);
  });
});

describe('todayInManila', () => {
  test('uses Philippine time, not the server clock', () => {
    // 2026-12-07 17:30 UTC is already 01:30 on Dec 8 in Manila (UTC+8).
    assert.equal(todayInManila(new Date('2026-12-07T17:30:00Z')), '2026-12-08');
  });
  test('boundary: just before midnight in Manila is still the same day', () => {
    assert.equal(todayInManila(new Date('2026-12-07T15:59:59Z')), '2026-12-07');
  });
});
