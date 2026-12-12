import { all, get, run, nowIso } from '../db/client.js';
import { conflict, notFound } from '../utils/httpError.js';

// Cottages and rooms ("units"). Both are booked the same way, check-in date
// to check-out date, and charged per day at the unit's base rate.

export const UNIT_KINDS = ['cottage', 'room'];

export function toUnitDto(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    kind: row.kind,
    capacity: row.capacity,
    baseRate: row.base_rate,
    description: row.description,
    amenities: JSON.parse(row.amenities),
    isActive: row.is_active === 1,
  };
}

export async function listUnits(db, { kind, minGuests, includeInactive = false } = {}) {
  const where = [];
  const args = [];
  if (!includeInactive) where.push('is_active = 1');
  if (kind) {
    where.push('kind = ?');
    args.push(kind);
  }
  if (minGuests) {
    where.push('capacity >= ?');
    args.push(minGuests);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await all(db, `SELECT * FROM units ${whereSql} ORDER BY kind, base_rate, code`, args);
  return rows.map(toUnitDto);
}

export async function getUnit(db, id, { includeInactive = false } = {}) {
  const row = await get(db, 'SELECT * FROM units WHERE id = ?', [id]);
  if (!row || (!includeInactive && row.is_active !== 1)) throw notFound('That cottage or room does not exist.');
  return toUnitDto(row);
}

export async function createUnit(db, input) {
  const clash = await get(db, 'SELECT id FROM units WHERE code = ?', [input.code]);
  if (clash) throw conflict(`Unit code ${input.code} is already used.`, { code: 'Already used by another unit.' });
  const now = nowIso();
  const { lastId } = await run(
    db,
    `INSERT INTO units (code, name, kind, capacity, base_rate, description, amenities, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.code,
      input.name,
      input.kind,
      input.capacity,
      input.baseRate,
      input.description ?? '',
      JSON.stringify(input.amenities ?? []),
      input.isActive === false ? 0 : 1,
      now,
      now,
    ],
  );
  return getUnit(db, lastId, { includeInactive: true });
}

export async function updateUnit(db, id, input) {
  await getUnit(db, id, { includeInactive: true });
  const clash = await get(db, 'SELECT id FROM units WHERE code = ? AND id <> ?', [input.code, id]);
  if (clash) throw conflict(`Unit code ${input.code} is already used.`, { code: 'Already used by another unit.' });
  await run(
    db,
    `UPDATE units SET code = ?, name = ?, kind = ?, capacity = ?, base_rate = ?, description = ?, amenities = ?,
            is_active = ?, updated_at = ?
      WHERE id = ?`,
    [
      input.code,
      input.name,
      input.kind,
      input.capacity,
      input.baseRate,
      input.description ?? '',
      JSON.stringify(input.amenities ?? []),
      input.isActive === false ? 0 : 1,
      nowIso(),
      id,
    ],
  );
  // A rate change applies to new bookings only. Existing bookings keep the
  // total they were quoted, because that's the price the guest agreed to.
  return getUnit(db, id, { includeInactive: true });
}

/**
 * Delete a unit, but only if it has never been booked. A unit with booking
 * history is part of past income reports, so deleting it would rewrite
 * history; those are deactivated instead (hidden from guests, kept on record).
 */
export async function deleteUnit(db, id) {
  await getUnit(db, id, { includeInactive: true });
  const { count } = await get(db, 'SELECT COUNT(*) AS count FROM bookings WHERE unit_id = ?', [id]);
  if (count > 0) {
    throw conflict(`This unit has ${count} booking(s) on record, so it can't be deleted. Deactivate it instead to hide it from guests.`);
  }
  await run(db, 'DELETE FROM units WHERE id = ?', [id]);
}
