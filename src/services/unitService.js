import { all, get, run, nowIso } from '../db/client.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';
import { isKnownPhoto, photoList } from './photos.js';

// Cottages and rooms ("units"). Both are booked the same way, check-in date
// to check-out date, and charged per day at the unit's base rate. Each has
// up to four photos from the photo library (services/photos.js).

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
    photos: photoList(row.photos), // the first one is the cover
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

/** Photos must come from the photo library; an unknown one is a 400 under the Photos field. */
function checkPhotos(photos = []) {
  const unknown = photos.filter((id) => !isKnownPhoto(id));
  if (unknown.length) throw badRequest('Choose photos from the library.', { photos: `Unknown photo: ${unknown.join(', ')}.` });
  if (new Set(photos).size !== photos.length) throw badRequest('Each photo can be used once.', { photos: 'The same photo is chosen twice.' });
  return JSON.stringify(photos);
}

export async function createUnit(db, input) {
  const photos = checkPhotos(input.photos);
  const clash = await get(db, 'SELECT id FROM units WHERE code = ?', [input.code]);
  if (clash) throw conflict(`Unit code ${input.code} is already used.`, { code: 'Already used by another unit.' });
  const now = nowIso();
  const { lastId } = await run(
    db,
    `INSERT INTO units (code, name, kind, capacity, base_rate, description, amenities, photos, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.code,
      input.name,
      input.kind,
      input.capacity,
      input.baseRate,
      input.description ?? '',
      JSON.stringify(input.amenities ?? []),
      photos,
      input.isActive === false ? 0 : 1,
      now,
      now,
    ],
  );
  return getUnit(db, lastId, { includeInactive: true });
}

export async function updateUnit(db, id, input) {
  const current = await getUnit(db, id, { includeInactive: true });
  // Leaving photos out of an edit keeps the ones the unit has.
  const photos = checkPhotos(input.photos ?? current.photos.map((photo) => photo.id));
  const clash = await get(db, 'SELECT id FROM units WHERE code = ? AND id <> ?', [input.code, id]);
  if (clash) throw conflict(`Unit code ${input.code} is already used.`, { code: 'Already used by another unit.' });
  await run(
    db,
    `UPDATE units SET code = ?, name = ?, kind = ?, capacity = ?, base_rate = ?, description = ?, amenities = ?,
            photos = ?, is_active = ?, updated_at = ?
      WHERE id = ?`,
    [
      input.code,
      input.name,
      input.kind,
      input.capacity,
      input.baseRate,
      input.description ?? '',
      JSON.stringify(input.amenities ?? []),
      photos,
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
