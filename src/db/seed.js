import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { addDays, rangesOverlap, todayInManila } from '../utils/dates.js';
import { quoteStay } from '../services/pricing.js';
import { fixedHolidaysFor } from '../services/holidays.js';
import { BOOKING_NOTES, DEMO_PASSWORDS, FIRST_NAMES, LAST_NAMES, UNIT_TYPES } from './seed-data.js';
import { PHOTO_SETS, photosForUnit } from '../services/photos.js';
import { openDatabase, get } from './client.js';

// Sample data loader: `npm run seed` wipes the database and loads it
// fresh. The server also calls seedDatabase() on its own when it starts
// with an empty database (see server.js).
//
// Booking dates are generated relative to TODAY, so the demo always shows
// guests arriving today, people in-house, upcoming weekends and past
// stays, whatever day the seed runs. A seeded random generator keeps the
// data the same from run to run.

const USERS_PER_ROLE = 22;
const BOOKING_TARGET = 150;

/** mulberry32: tiny seeded pseudo-random generator, so every seed run produces the same data. */
function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The three demo log-ins carry the usual Filipino placeholder names, so
 * nobody mistakes them for a real person. No generated account reuses them.
 */
export const DEMO_NAMES = Object.freeze({ owner: 'Pedro Reyes', staff: 'Maria Santos', guest: 'Juan Dela Cruz' });

function buildPeople(random, count) {
  const names = new Set();
  const reserved = new Set(Object.values(DEMO_NAMES));
  while (names.size < count) {
    const first = FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)];
    const last = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
    if (!reserved.has(`${first} ${last}`)) names.add(`${first} ${last}`);
  }
  return [...names];
}

const slug = (name) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]+/g, '.');

async function buildUsers(random) {
  const people = buildPeople(random, USERS_PER_ROLE * 3);
  const users = [];
  const roles = ['owner', 'staff', 'guest'];
  for (const [roleIndex, role] of roles.entries()) {
    for (let i = 0; i < USERS_PER_ROLE; i += 1) {
      // The first account of each role is the easy-to-remember demo log-in.
      const name = i === 0 ? DEMO_NAMES[role] : people[roleIndex * USERS_PER_ROLE + i];
      const email =
        i === 0
          ? { owner: 'owner@baybay.test', staff: 'staff@baybay.test', guest: 'guest@example.com' }[role]
          : role === 'guest'
            ? `${slug(name)}${i}@example.com`
            : `${slug(name)}@baybay.test`;
      users.push({
        name,
        email,
        phone: `0999${String(roleIndex * 1000 + i).padStart(7, '0')}`, // 0999… : clearly fake numbers
        role,
        passwordHash: await bcrypt.hash(DEMO_PASSWORDS[role], config.bcryptRounds),
      });
    }
  }
  return users;
}

function buildUnits() {
  const units = [];
  const counters = { C: 0, R: 0 };
  for (const [prefix, name, kind, count, capacity, rate, description, amenities] of UNIT_TYPES) {
    for (let n = 1; n <= count; n += 1) {
      counters[prefix] += 1;
      units.push({
        code: `${prefix}-${String(counters[prefix]).padStart(2, '0')}`,
        name: `${name} ${n}`,
        kind,
        capacity,
        baseRate: rate,
        description,
        amenities,
        // Three photos of this type, starting at a different one per unit, so each has its own cover.
        photos: photosForUnit(PHOTO_SETS[name], n),
      });
    }
  }
  return units;
}

/**
 * Lay out bookings without overlaps: pick a unit and dates, keep them only
 * if that unit is free, and repeat until the target count is reached.
 * Each booking's status follows from where it sits relative to today.
 */
function planBookings(random, units, guestIds, today) {
  const taken = new Map(units.map((_, index) => [index, []]));
  const holidays = new Map();
  for (const year of [Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) {
    for (const { date, name } of fixedHolidaysFor(year)) holidays.set(date, name);
  }
  const pick = (list) => list[Math.floor(random() * list.length)];
  const plans = [];

  // A few guaranteed scenarios first, so the demo always has them.
  // `nights` is the number of days booked (check-out day not counted).
  const scripted = [
    { kind: 'cottage', offset: 0, nights: 1, status: 'confirmed' }, // arriving today
    { kind: 'room', offset: 0, nights: 2, status: 'pending' }, // arriving today, not yet paid
    { kind: 'room', offset: -1, nights: 3, status: 'checked_in' }, // in-house
    { kind: 'room', offset: -2, nights: 2, status: 'checked_in' }, // checking out today
    { kind: 'cottage', offset: -1, nights: 2, status: 'checked_in' }, // checks out tomorrow
  ];

  let attempts = 0;
  while (plans.length < BOOKING_TARGET && attempts < 5000) {
    attempts += 1;
    const script = scripted[plans.length];
    let unitIndex = Math.floor(random() * units.length);
    if (script && units[unitIndex].kind !== script.kind) {
      unitIndex = units.findIndex((candidate, index) => candidate.kind === script.kind && index >= unitIndex);
      if (unitIndex === -1) unitIndex = units.findIndex((candidate) => candidate.kind === script.kind);
    }
    const unit = units[unitIndex];
    let offset = script ? script.offset : Math.floor(random() * 75) - 40; // 40 days back to 35 ahead
    // Beach demand is weekend-heavy (the case: double bookings on weekends), so
    // most random stays are nudged to start on a Saturday.
    if (!script && random() < 0.6) {
      const weekday = new Date(`${addDays(today, offset)}T00:00:00Z`).getUTCDay();
      offset += (6 - weekday + 7) % 7;
    }
    const nights = script ? script.nights : unit.kind === 'cottage' ? 1 + Math.floor(random() * 2) : 1 + Math.floor(random() * 4);
    const checkIn = addDays(today, offset);
    const checkOut = addDays(checkIn, nights);
    if (taken.get(unitIndex).some((range) => rangesOverlap(range, { checkIn, checkOut }))) continue;

    let status = script?.status;
    if (!status) {
      const roll = random();
      if (checkOut <= today) status = roll < 0.82 ? 'checked_out' : roll < 0.92 ? 'cancelled' : 'no_show';
      else if (checkIn <= today) status = 'checked_in';
      else status = roll < 0.62 ? 'confirmed' : roll < 0.8 ? 'pending' : 'cancelled';
    }
    // Rooms only take guests up to capacity, never over.
    const guests = Math.max(1, Math.min(unit.capacity, Math.round(unit.capacity * (0.5 + random() * 0.5))));
    const quote = quoteStay({ baseRate: unit.baseRate, checkIn, checkOut, holidays });

    // Every real stay, past or future, occupies its unit. Only a cancelled
    // booking leaves the dates free (it may overlap a later booking).
    if (status !== 'cancelled') {
      taken.get(unitIndex).push({ checkIn, checkOut });
    }
    // Every sixth booking belongs to the demo guest, so guest@example.com has history to show.
    const guestId = plans.length % 6 === 0 ? guestIds[0] : pick(guestIds);
    plans.push({ unitIndex, checkIn, checkOut, nights, guests, status, quote, guestId, note: pick(BOOKING_NOTES) });
  }
  return plans;
}

// How busy each month is at a Lingayen beach, January to December, for the
// past-year history: summer (March to May) and the December holidays are
// peak; the rainy months (July to September) are quiet.
const MONTH_DEMAND = [0.6, 0.5, 0.85, 1, 1, 0.6, 0.35, 0.3, 0.3, 0.45, 0.55, 0.9];
const HISTORY_TARGET = 240;

/**
 * About a year of finished stays before the recent ones, so the owner's
 * monthly and annual stats have something to compare. They have their own
 * random generator, so adding them didn't change the 150 recent bookings,
 * and they end before the recent ones start (41 days ago), so nothing overlaps.
 */
function planHistory(units, guestIds, today) {
  const random = createRandom(20251208);
  const taken = new Map(units.map((_, index) => [index, []]));
  const holidays = new Map();
  for (const year of [Number(today.slice(0, 4)) - 2, Number(today.slice(0, 4)) - 1, Number(today.slice(0, 4))]) {
    for (const { date, name } of fixedHolidaysFor(year)) holidays.set(date, name);
  }
  const plans = [];
  let attempts = 0;
  while (plans.length < HISTORY_TARGET && attempts < 20000) {
    attempts += 1;
    let offset = -(42 + Math.floor(random() * 360)); // 42 to 401 days ago
    if (random() < 0.6) {
      const weekday = new Date(`${addDays(today, offset)}T00:00:00Z`).getUTCDay();
      offset -= (weekday + 1) % 7; // back to the Saturday before
    }
    const checkIn = addDays(today, offset);
    if (random() > MONTH_DEMAND[Number(checkIn.slice(5, 7)) - 1]) continue;
    const unitIndex = Math.floor(random() * units.length);
    const unit = units[unitIndex];
    const nights = unit.kind === 'cottage' ? 1 + Math.floor(random() * 2) : 1 + Math.floor(random() * 4);
    const checkOut = addDays(checkIn, nights);
    if (checkOut > addDays(today, -41)) continue;
    if (taken.get(unitIndex).some((range) => rangesOverlap(range, { checkIn, checkOut }))) continue;
    const roll = random();
    const status = roll < 0.88 ? 'checked_out' : roll < 0.96 ? 'cancelled' : 'no_show';
    if (status !== 'cancelled') taken.get(unitIndex).push({ checkIn, checkOut });
    const guests = Math.max(1, Math.min(unit.capacity, Math.round(unit.capacity * (0.5 + random() * 0.5))));
    const quote = quoteStay({ baseRate: unit.baseRate, checkIn, checkOut, holidays });
    const guestId = plans.length % 9 === 0 ? guestIds[0] : guestIds[Math.floor(random() * guestIds.length)];
    plans.push({
      unitIndex,
      checkIn,
      checkOut,
      nights,
      guests,
      status,
      quote,
      guestId,
      note: BOOKING_NOTES[Math.floor(random() * BOOKING_NOTES.length)],
    });
  }
  return plans;
}

const SEED_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export async function seedDatabase(db, { today = todayInManila(), quiet = false } = {}) {
  const random = createRandom(20261208);
  const log = (message) => !quiet && console.log(message);

  // Wipe in foreign-key order: children before parents.
  await db.batch(
    [
      'DELETE FROM audit_logs',
      'DELETE FROM payments',
      'DELETE FROM bookings',
      'DELETE FROM sessions',
      'DELETE FROM units',
      'DELETE FROM users',
      // AUTOINCREMENT remembers the highest id ever used. Reset that too,
      // so a re-seeded database always has units 1–22 and booking links stay stable.
      'DELETE FROM sqlite_sequence',
    ],
    'write',
  );

  const now = new Date().toISOString();
  const users = await buildUsers(random);
  await db.batch(
    users.map((user) => ({
      sql: 'INSERT INTO users (name, email, phone, password_hash, role, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
      args: [user.name, user.email, user.phone, user.passwordHash, user.role, now],
    })),
    'write',
  );

  const units = buildUnits();
  await db.batch(
    units.map((unit) => ({
      sql: `INSERT INTO units (code, name, kind, capacity, base_rate, description, amenities, photos, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      args: [
        unit.code,
        unit.name,
        unit.kind,
        unit.capacity,
        unit.baseRate,
        unit.description,
        JSON.stringify(unit.amenities),
        JSON.stringify(unit.photos),
        now,
        now,
      ],
    })),
    'write',
  );

  const userRows = (await db.execute('SELECT id, role FROM users ORDER BY id')).rows;
  const unitRows = (await db.execute('SELECT id FROM units ORDER BY id')).rows;
  const guestIds = userRows.filter((row) => row.role === 'guest').map((row) => Number(row.id));
  const staffIds = userRows.filter((row) => row.role !== 'guest').map((row) => Number(row.id));
  // The recent bookings keep ids 1–150 (and their links); the past year's stays come after them.
  const plans = [...planBookings(random, units, guestIds, today), ...planHistory(units, guestIds, today)];

  const statements = [];
  const usedReferences = new Set();
  plans.forEach((plan, index) => {
    const bookingId = index + 1;
    let reference;
    do {
      let suffix = '';
      for (let i = 0; i < 4; i += 1) suffix += SEED_CODE_ALPHABET[Math.floor(random() * SEED_CODE_ALPHABET.length)];
      reference = `BB-${plan.checkIn.replaceAll('-', '')}-${suffix}`;
    } while (usedReferences.has(reference));
    usedReferences.add(reference);

    // Pending bookings were made within the last few hours, so their 24-hour hold is still active.
    // Everything else was booked 3–22 days before arrival, but never "in the future".
    // The time of day (8 AM–9 PM Manila) comes from the reference, so the random sequence, and so
    // the rest of the sample data, stays the same.
    let createdDate = addDays(plan.checkIn, -(3 + Math.floor(random() * 20)));
    if (createdDate >= today) createdDate = addDays(today, -1 - Math.floor(random() * 5));
    const minuteOfDay = [...reference.slice(-4)].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) % 780;
    const createdAt =
      plan.status === 'pending'
        ? new Date(Date.now() - (30 + (minuteOfDay % 240)) * 60 * 1000).toISOString()
        : new Date(Date.parse(`${createdDate}T00:00:00.000Z`) + minuteOfDay * 60 * 1000).toISOString();
    const staffId = staffIds[Math.floor(random() * staffIds.length)];

    statements.push({
      sql: `INSERT INTO bookings (id, reference, unit_id, guest_id, check_in, check_out, nights, guests, total_amount, down_payment,
                                  status, notes, created_by, cancel_reason, checked_in_at, checked_out_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        bookingId,
        reference,
        Number(unitRows[plan.unitIndex].id),
        plan.guestId,
        plan.checkIn,
        plan.checkOut,
        plan.nights,
        plan.guests,
        plan.quote.total,
        plan.quote.downPayment,
        plan.status,
        plan.note,
        plan.guestId,
        plan.status === 'cancelled' ? 'Change of plans' : null,
        ['checked_in', 'checked_out'].includes(plan.status) ? `${plan.checkIn}T06:00:00.000Z` : null,
        plan.status === 'checked_out' ? `${plan.checkOut}T03:30:00.000Z` : null,
        createdAt,
        now,
      ],
    });
    statements.push({
      sql: "INSERT INTO audit_logs (actor_id, action, entity, entity_id, details, created_at) VALUES (?, 'booking.created', 'booking', ?, ?, ?)",
      args: [
        plan.guestId,
        bookingId,
        JSON.stringify({ reference, checkIn: plan.checkIn, checkOut: plan.checkOut, total: plan.quote.total }),
        createdAt,
      ],
    });

    // Payments that match each status: confirmed and later have the down
    // payment; checked-out stays are fully paid; some in-house guests have
    // settled early.
    const payments = [];
    // A no-show must have been confirmed first (TRANSITIONS only allows confirmed → no_show), so it has a down payment.
    const paidDownPayment = ['confirmed', 'checked_in', 'checked_out', 'no_show'].includes(plan.status);
    const downPaidOn = addDays(createdAt.slice(0, 10), 1) < today ? addDays(createdAt.slice(0, 10), 1) : today;
    if (paidDownPayment) payments.push({ kind: 'down_payment', amount: plan.quote.downPayment, at: downPaidOn });
    if (plan.status === 'checked_out' || (plan.status === 'checked_in' && random() < 0.4)) {
      payments.push({ kind: 'balance', amount: plan.quote.balance, at: plan.checkIn });
    }
    for (const payment of payments) {
      const roll = random();
      const method = payment.kind === 'balance' ? (roll < 0.6 ? 'cash' : 'gcash') : roll < 0.5 ? 'online' : roll < 0.8 ? 'gcash' : 'bank_transfer';
      const paidAt = `${payment.at}T0${1 + Math.floor(random() * 8)}:${String(Math.floor(random() * 60)).padStart(2, '0')}:00.000Z`;
      payment.paidAt = paidAt;
      payment.method = method;
      statements.push({
        sql: `INSERT INTO payments (booking_id, kind, method, amount, status, reference_no, provider, channel, recorded_by, paid_at, created_at, updated_at)
              VALUES (?, ?, ?, ?, 'paid', ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          bookingId,
          payment.kind,
          method,
          payment.amount,
          `${method === 'online' ? 'PAY' : 'OR'}-SEED-${String(statements.length).padStart(5, '0')}`,
          method === 'online' ? 'xendit' : 'front_desk',
          method === 'online' ? (random() < 0.7 ? 'GCASH' : 'PAYMAYA') : null,
          method === 'online' ? null : staffId,
          paidAt,
          paidAt,
          paidAt,
        ],
      });
    }

    // The booking's history, matching what the live system would have recorded.
    const audit = (action, actorId, details, at) =>
      statements.push({
        sql: "INSERT INTO audit_logs (actor_id, action, entity, entity_id, details, created_at) VALUES (?, ?, 'booking', ?, ?, ?)",
        args: [actorId, action, bookingId, JSON.stringify(details), at],
      });
    for (const payment of payments) {
      audit(
        'payment.received',
        payment.method === 'online' ? null : staffId,
        { amount: payment.amount, method: payment.method, kind: payment.kind },
        payment.paidAt,
      );
      if (payment.kind === 'down_payment') {
        audit('booking.status_changed', null, { from: 'pending', to: 'confirmed', reason: 'Down payment received' }, payment.paidAt);
      }
    }
    if (['checked_in', 'checked_out'].includes(plan.status)) {
      audit('booking.status_changed', staffId, { from: 'confirmed', to: 'checked_in' }, `${plan.checkIn}T06:00:00.000Z`);
    }
    if (plan.status === 'checked_out') {
      audit('booking.status_changed', staffId, { from: 'checked_in', to: 'checked_out' }, `${plan.checkOut}T03:30:00.000Z`);
    }
    if (plan.status === 'no_show') {
      audit('booking.status_changed', staffId, { from: 'confirmed', to: 'no_show' }, `${plan.checkIn}T12:00:00.000Z`);
    }
    if (plan.status === 'cancelled') {
      audit(
        'booking.status_changed',
        plan.guestId,
        { from: 'pending', to: 'cancelled', reason: 'Change of plans' },
        `${addDays(createdAt.slice(0, 10), 1)}T05:00:00.000Z`,
      );
    }
  });
  await db.batch(statements, 'write');

  const counts = {};
  for (const table of ['users', 'units', 'bookings', 'payments']) {
    counts[table] = (await get(db, `SELECT COUNT(*) AS n FROM ${table}`)).n;
  }
  const roleCounts = (await db.execute('SELECT role, COUNT(*) AS n FROM users GROUP BY role')).rows.map((row) => `${row.role}: ${row.n}`);
  log(`[seed] users ${counts.users} (${roleCounts.join(', ')}), units ${counts.units}, bookings ${counts.bookings}, payments ${counts.payments}`);
  log(
    `[seed] demo log-ins: owner@baybay.test / ${DEMO_PASSWORDS.owner}, staff@baybay.test / ${DEMO_PASSWORDS.staff}, guest@example.com / ${DEMO_PASSWORDS.guest}`,
  );
  return counts;
}

// Run directly with `npm run seed` (not when imported by the server).
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = await openDatabase(config.databaseUrl);
  await seedDatabase(db);
  db.close();
  console.log(`[seed] done. Stays were laid out around today, ${todayInManila()}.`);
}
