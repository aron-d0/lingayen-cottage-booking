import { createUnit, deleteUnit, getUnit, listUnits, updateUnit } from '../services/unitService.js';
import { getBookedRanges } from '../services/availability.js';
import { PHOTO_LIBRARY, photoIds, toPhotoDto } from '../services/photos.js';
import { getQuote, searchStays } from '../services/bookingService.js';
import { addDays, todayInManila } from '../utils/dates.js';
import { badRequest } from '../utils/httpError.js';

const isOwner = (user) => user?.role === 'owner';

export async function list(req, res) {
  const { kind, guests, includeInactive } = req.valid.query;
  const units = await listUnits(req.db, { kind, minGuests: guests, includeInactive: includeInactive && isOwner(req.user) });
  res.json({ units });
}

export function photos(req, res) {
  res.json({ photos: photoIds().map((id) => ({ ...toPhotoDto(id), set: PHOTO_LIBRARY[id].set })) });
}

export async function show(req, res) {
  const unit = await getUnit(req.db, req.valid.params.id, { includeInactive: isOwner(req.user) });
  res.json({ unit });
}

/** Booked ranges for the calendar; defaults to the next 60 days. */
export async function availability(req, res) {
  const from = req.valid.query.from ?? todayInManila();
  const to = req.valid.query.to ?? addDays(from, 60);
  if (to <= from) throw badRequest('"to" must be after "from".');
  if (to > addDays(from, 400)) throw badRequest('Availability can be checked for up to 400 days at a time.');
  const unit = await getUnit(req.db, req.valid.params.id);
  res.json({ unitId: unit.id, from, to, booked: await getBookedRanges(req.db, unit.id, { from, to }) });
}

export async function search(req, res) {
  res.json(await searchStays(req.db, req.valid.query));
}

export async function quote(req, res) {
  res.json({ quote: await getQuote(req.db, req.valid.query) });
}

export async function create(req, res) {
  res.status(201).json({ unit: await createUnit(req.db, req.valid.body) });
}

export async function update(req, res) {
  res.json({ unit: await updateUnit(req.db, req.valid.params.id, req.valid.body) });
}

export async function remove(req, res) {
  await deleteUnit(req.db, req.valid.params.id);
  res.status(204).end();
}
