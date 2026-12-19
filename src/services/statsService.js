import { all } from '../db/client.js';
import { addDays, nightsBetween } from '../utils/dates.js';
import { badRequest } from '../utils/httpError.js';
import { STAY_STATUSES } from './bookingRules.js';
import { countOverlapNights, toPercent } from './reportService.js';

// Monthly and yearly statistics for the owner: how each cottage and room
// is selling, compared with the period before.
//
// Three numbers per unit, each with one clear meaning:
//   days booked  real stays only (confirmed, checked in, checked out),
//                counted inside the period: a stay from Jan 30 to Feb 2
//                gives January 2 days and February 1
//   bookings     those stays that start (check in) in the period
//   revenue      money actually paid in during the period (by paid date,
//                Manila time), whatever the stay's dates. The same rule as
//                "Income received" on the report, so the two always agree.
// Occupancy = days booked ÷ days in the period.

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "month" + "2026-12" or "year" + "2026" → the date range, its label and the period before. */
export function periodRange(period, value) {
  if (period === 'month') {
    const match = /^(\d{4})-(\d{2})$/.exec(value ?? '');
    const month = match ? Number(match[2]) : 0;
    if (!match || month < 1 || month > 12) throw badRequest('Choose a month like 2026-12.', { value: 'Choose a month.' });
    const year = Number(match[1]);
    const from = `${match[1]}-${match[2]}-01`;
    const to = month === 12 ? `${year + 1}-01-01` : `${match[1]}-${String(month + 1).padStart(2, '0')}-01`;
    const previous = month === 1 ? `${year - 1}-12` : `${match[1]}-${String(month - 1).padStart(2, '0')}`;
    return { period, value, from, to, label: `${MONTH_NAMES[month - 1]} ${year}`, previous };
  }
  if (period === 'year') {
    const year = Number(value);
    if (!/^\d{4}$/.test(value ?? '') || year < 2000 || year > 2100) throw badRequest('Choose a year like 2026.', { value: 'Choose a year.' });
    return { period, value, from: `${year}-01-01`, to: `${year + 1}-01-01`, label: String(year), previous: String(year - 1) };
  }
  throw badRequest('Period must be "month" or "year".', { period: 'Monthly or annual.' });
}

const change = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null); // null: nothing to compare with

async function measure(db, { from, to }) {
  const statusList = STAY_STATUSES.map(() => '?').join(', ');
  const [units, stays, payments] = await Promise.all([
    all(db, 'SELECT id, code, name, kind, is_active FROM units ORDER BY code'),
    all(db, `SELECT unit_id, check_in, check_out FROM bookings WHERE status IN (${statusList}) AND check_in < ? AND ? < check_out`, [
      ...STAY_STATUSES,
      to,
      from,
    ]),
    all(
      db,
      `SELECT b.unit_id, p.amount, substr(datetime(p.paid_at, '+8 hours'), 1, 7) AS paid_month
         FROM payments p JOIN bookings b ON b.id = p.booking_id
        WHERE p.status = 'paid' AND substr(datetime(p.paid_at, '+8 hours'), 1, 10) >= ? AND substr(datetime(p.paid_at, '+8 hours'), 1, 10) < ?`,
      [from, to],
    ),
  ]);
  const daysInRange = nightsBetween(from, to);
  const perUnit = new Map(units.map((unit) => [unit.id, { ...unit, days: 0, bookings: 0, revenue: 0 }]));
  for (const stay of stays) {
    const row = perUnit.get(stay.unit_id);
    row.days += countOverlapNights(stay, from, to);
    if (stay.check_in >= from && stay.check_in < to) row.bookings += 1;
  }
  for (const payment of payments) perUnit.get(payment.unit_id).revenue += payment.amount;
  // Inactive units only count if they did something in the period.
  const rows = [...perUnit.values()].filter((row) => row.is_active === 1 || row.days || row.revenue || row.bookings);
  return { rows, payments, stays, daysInRange };
}

function totalsOf({ rows, daysInRange }) {
  const sum = (key, list = rows) => list.reduce((total, row) => total + row[key], 0);
  const byKind = Object.fromEntries(
    ['cottage', 'room'].map((kind) => {
      const ofKind = rows.filter((row) => row.kind === kind);
      return [
        kind,
        {
          units: ofKind.length,
          revenue: sum('revenue', ofKind),
          days: sum('days', ofKind),
          bookings: sum('bookings', ofKind),
          occupancy: toPercent(sum('days', ofKind), ofKind.length * daysInRange),
        },
      ];
    }),
  );
  return {
    revenue: sum('revenue'),
    bookings: sum('bookings'),
    days: sum('days'),
    occupancy: toPercent(sum('days'), rows.length * daysInRange),
    byKind,
  };
}

export async function getStats(db, { period, value }) {
  const range = periodRange(period, value);
  const before = periodRange(period, range.previous);
  const [now, then] = await Promise.all([measure(db, range), measure(db, before)]);
  const totals = totalsOf(now);
  const previous = totalsOf(then);

  // Best sellers first: most days booked, then most revenue, then by code so ties are stable.
  const units = now.rows
    .map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      kind: row.kind,
      days: row.days,
      bookings: row.bookings,
      revenue: row.revenue,
      occupancy: toPercent(row.days, now.daysInRange),
    }))
    .sort((a, b) => b.days - a.days || b.revenue - a.revenue || a.code.localeCompare(b.code));
  units.forEach((unit, index) => {
    unit.rank = index + 1;
  });

  const result = {
    period,
    value: range.value,
    label: range.label,
    range: { from: range.from, to: range.to, days: now.daysInRange },
    previous: { value: before.value, label: before.label, ...previous },
    totals,
    change: {
      revenue: change(totals.revenue, previous.revenue),
      bookings: change(totals.bookings, previous.bookings),
      days: change(totals.days, previous.days),
      occupancy: previous.occupancy > 0 ? Math.round((totals.occupancy - previous.occupancy) * 10) / 10 : null, // percentage points
    },
    units,
  };

  if (period === 'year') {
    // Twelve months of revenue (cottages and rooms apart) and days booked.
    const kindOf = new Map(now.rows.map((row) => [row.id, row.kind]));
    result.months = MONTH_NAMES.map((name, i) => {
      const month = `${range.value}-${String(i + 1).padStart(2, '0')}`;
      const monthFrom = `${month}-01`;
      const monthTo = i === 11 ? `${Number(range.value) + 1}-01-01` : `${range.value}-${String(i + 2).padStart(2, '0')}-01`;
      const paid = now.payments.filter((payment) => payment.paid_month === month);
      const revenue = (kind) => paid.filter((payment) => kindOf.get(payment.unit_id) === kind).reduce((total, payment) => total + payment.amount, 0);
      const days = now.stays.reduce((total, stay) => total + countOverlapNights(stay, monthFrom, monthTo), 0);
      return { month, label: name.slice(0, 3), cottage: revenue('cottage'), room: revenue('room'), days };
    });
  }
  return result;
}

/** Top units by days booked over the last 30 days, for the "Popular" tag guests see. */
export async function popularUnitIds(db, today, limit = 3) {
  const from = addDays(today, -30);
  const statusList = STAY_STATUSES.map(() => '?').join(', ');
  const stays = await all(
    db,
    `SELECT unit_id, check_in, check_out FROM bookings WHERE status IN (${statusList}) AND check_in < ? AND ? < check_out`,
    [...STAY_STATUSES, today, from],
  );
  const days = new Map();
  for (const stay of stays) days.set(stay.unit_id, (days.get(stay.unit_id) ?? 0) + countOverlapNights(stay, from, today));
  return [...days.entries()]
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([id]) => id);
}
