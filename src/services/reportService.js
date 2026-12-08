import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { all, get } from '../db/client.js';
import { addDays, eachNight, nightsBetween, todayInManila } from '../utils/dates.js';
import { STATUS_LABELS, STAY_STATUSES } from './bookingRules.js';
import { toBookingDto } from './bookingService.js';

// Owner reports: occupancy (how full the resort was) and income (money
// actually received), over any date range.
//
// Occupancy counts only real stays (confirmed, checked in, checked out),
// date by date, clipped to the report window: each cottage day of use and
// each room night is one "unit-date". A 3-night stay starting the day
// before the window counts 2 nights, not 3.

const EXPORT_DIR = path.join(process.cwd(), 'exports');

export function countOverlapNights(stay, from, to) {
  const start = stay.check_in > from ? stay.check_in : from;
  const end = stay.check_out < to ? stay.check_out : to;
  return start < end ? nightsBetween(start, end) : 0;
}

/** Percent with one decimal, and no division-by-zero surprises when a range has no units. */
export const toPercent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

/**
 * @param {string} from  first night included, "YYYY-MM-DD"
 * @param {string} to    day after the last night (exclusive), like a check-out date
 */
export async function getSummary(db, { from, to }) {
  const nightsInRange = nightsBetween(from, to);
  const units = await all(db, 'SELECT id, code, name, kind FROM units WHERE is_active = 1');
  const statusList = STAY_STATUSES.map(() => '?').join(', ');
  const stays = await all(
    db,
    `SELECT unit_id, check_in, check_out FROM bookings WHERE status IN (${statusList}) AND check_in < ? AND ? < check_out`,
    [...STAY_STATUSES, to, from],
  );

  // Booked nights per unit, built up in one pass over the stays.
  const nightsByUnit = new Map(units.map((unit) => [unit.id, 0]));
  let bookedUnitNights = 0;
  for (const stay of stays) {
    const nights = countOverlapNights(stay, from, to);
    bookedUnitNights += nights;
    nightsByUnit.set(stay.unit_id, (nightsByUnit.get(stay.unit_id) ?? 0) + nights);
  }

  const capacityUnitNights = units.length * nightsInRange;
  const byKind = { cottage: { booked: 0, capacity: 0 }, room: { booked: 0, capacity: 0 } };
  for (const unit of units) {
    byKind[unit.kind].booked += nightsByUnit.get(unit.id) ?? 0;
    byKind[unit.kind].capacity += nightsInRange;
  }

  // Occupancy per calendar night, for the chart.
  const occupancyByNight = eachNight(from, to).map((night) => {
    const occupied = stays.filter((stay) => stay.check_in <= night && night < stay.check_out).length;
    return { date: night, occupied, rate: toPercent(occupied, units.length) };
  });

  // Income = payments actually received in the window (by paid date, Manila time).
  const payments = await all(
    db,
    `SELECT amount, method, channel, kind, substr(datetime(paid_at, '+8 hours'), 1, 10) AS paid_date
       FROM payments WHERE status = 'paid' AND substr(datetime(paid_at, '+8 hours'), 1, 10) >= ?
        AND substr(datetime(paid_at, '+8 hours'), 1, 10) < ?`,
    [from, to],
  );
  const incomeByMethod = {};
  const incomeByKind = { down_payment: 0, balance: 0 };
  let incomeTotal = 0;
  for (const payment of payments) {
    incomeTotal += payment.amount;
    incomeByMethod[payment.method] = (incomeByMethod[payment.method] ?? 0) + payment.amount;
    incomeByKind[payment.kind] += payment.amount;
  }

  const statusCounts = await all(db, 'SELECT status, COUNT(*) AS count FROM bookings WHERE check_in < ? AND ? < check_out GROUP BY status', [
    to,
    from,
  ]);

  const topUnits = units
    .map((unit) => ({ code: unit.code, name: unit.name, kind: unit.kind, nights: nightsByUnit.get(unit.id) ?? 0 }))
    .sort((a, b) => b.nights - a.nights)
    .slice(0, 5);

  return {
    range: { from, to, nights: nightsInRange },
    occupancy: {
      rate: toPercent(bookedUnitNights, capacityUnitNights),
      bookedUnitNights,
      capacityUnitNights,
      byKind: Object.fromEntries(
        Object.entries(byKind).map(([kind, { booked, capacity }]) => [kind, { booked, capacity, rate: toPercent(booked, capacity) }]),
      ),
      byNight: occupancyByNight,
    },
    income: {
      total: incomeTotal,
      payments: payments.length,
      byMethod: incomeByMethod,
      byKind: incomeByKind,
    },
    bookingsByStatus: Object.fromEntries(statusCounts.map((row) => [row.status, row.count])),
    topUnits,
  };
}

/**
 * Front desk "today" board: who arrives, who leaves, who is in-house.
 * A room's guest leaves on the check-out date (by 12 noon). A day-use
 * cottage's guest leaves at 5 PM on the last day of use, the day before the
 * stored check-out date, so cottages count as "checking out" one day earlier.
 */
export async function getToday(db, today = todayInManila()) {
  const select = `
    SELECT b.*, u.code AS unit_code, u.name AS unit_name, u.kind AS unit_kind, u.capacity AS unit_capacity,
           g.name AS guest_name, g.email AS guest_email, g.phone AS guest_phone,
           COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid'), 0) AS amount_paid
      FROM bookings b JOIN units u ON u.id = b.unit_id JOIN users g ON g.id = b.guest_id`;
  const [arrivals, departures, inHouse] = await Promise.all([
    all(db, `${select} WHERE b.check_in = ? AND b.status IN ('pending', 'confirmed') ORDER BY u.code`, [today]),
    all(
      db,
      `${select} WHERE b.status = 'checked_in'
         AND ((u.kind = 'room' AND b.check_out <= ?) OR (u.kind = 'cottage' AND b.check_out <= ?))
       ORDER BY b.check_out, u.code`,
      [today, addDays(today, 1)],
    ),
    all(db, `${select} WHERE b.status = 'checked_in' ORDER BY u.code`),
  ]);
  const { awaiting } = await get(db, "SELECT COUNT(*) AS awaiting FROM bookings WHERE status = 'pending'");
  return {
    today,
    arrivals: arrivals.map(toBookingDto),
    departures: departures.map(toBookingDto),
    inHouse: inHouse.map(toBookingDto),
    awaitingPayment: awaiting,
  };
}

/** Quote a CSV field: wrap in quotes, double any quotes inside. Stops commas in names breaking columns. */
export function csvField(value) {
  const text = value === null || value === undefined ? '' : String(value);
  // A leading = + - @ makes spreadsheets run the cell as a formula ("CSV
  // injection"); prefix a quote so a guest name like "=HYPERLINK(...)" stays text.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function toCsv(header, rows) {
  return [header, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n');
}

/**
 * Write the bookings in a range to exports/bookings_<from>_to_<to>.csv and
 * return the file path. The file is also kept on disk, so the owner has a
 * record of exactly what was exported.
 */
export async function exportBookingsCsv(db, { from, to }) {
  const rows = await all(
    db,
    `SELECT b.reference, b.status, b.check_in, b.check_out, b.nights, b.guests, b.total_amount, b.down_payment,
            u.code AS unit_code, u.name AS unit_name, u.kind AS unit_kind, g.name AS guest_name, g.email AS guest_email,
            COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid'), 0) AS amount_paid
       FROM bookings b JOIN units u ON u.id = b.unit_id JOIN users g ON g.id = b.guest_id
      WHERE b.check_in < ? AND ? < b.check_out
      ORDER BY b.check_in, u.code`,
    [to, from],
  );

  const header = [
    'Reference',
    'Status',
    'Unit',
    'Guest',
    'Email',
    'Type',
    'First day',
    'Check-out date',
    'Days or nights',
    'Guests',
    'Total (PHP)',
    'Paid (PHP)',
    'Balance (PHP)',
  ];
  const csv = toCsv(
    header,
    rows.map((row) => [
      row.reference,
      STATUS_LABELS[row.status],
      `${row.unit_code} ${row.unit_name}`,
      row.guest_name,
      row.guest_email,
      row.unit_kind === 'cottage' ? 'Day use (8 AM-5 PM)' : 'Overnight',
      row.check_in,
      // A cottage guest leaves at 5 PM on the last day of use; a room guest by noon on the check-out date.
      row.unit_kind === 'cottage' ? addDays(row.check_out, -1) : row.check_out,
      `${row.nights} ${row.unit_kind === 'cottage' ? 'day' : 'night'}${row.nights === 1 ? '' : 's'}`,
      row.guests,
      row.total_amount,
      row.amount_paid,
      row.total_amount - row.amount_paid,
    ]),
  );

  await mkdir(EXPORT_DIR, { recursive: true });
  const filePath = path.join(EXPORT_DIR, `bookings_${from}_to_${addDays(to, -1)}.csv`);
  // A UTF-8 byte-order mark so Excel shows "Ñ" in names like "Peñaranda" correctly.
  await writeFile(filePath, `﻿${csv}`, 'utf8');
  return { filePath, rowCount: rows.length };
}
