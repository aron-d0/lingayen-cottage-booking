import { Router } from 'express';
import * as units from '../controllers/unitsController.js';
import { requireRole } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/validate.js';
import { UNIT_KINDS } from '../services/unitService.js';

const router = Router();

const unitBody = {
  code: { type: 'string', required: true, min: 2, max: 12, label: 'Unit code' },
  name: { type: 'string', required: true, min: 3, max: 60, label: 'Name' },
  kind: { type: 'enum', required: true, values: UNIT_KINDS, label: 'Type' },
  capacity: { type: 'int', required: true, min: 1, max: 40, label: 'Capacity' },
  baseRate: { type: 'int', required: true, min: 100, max: 100000, label: 'Base rate' },
  description: { type: 'string', max: 500, label: 'Description' },
  amenities: { type: 'stringList', max: 12, label: 'Amenities' },
  photos: { type: 'stringList', max: 4, label: 'Photos' },
  isActive: { type: 'boolean', label: 'Active' },
};

// Public: anyone can browse units, see availability and get a price quote.
router.get(
  '/',
  validate({
    query: {
      kind: { type: 'enum', values: UNIT_KINDS, label: 'Type' },
      guests: { type: 'int', min: 1, max: 40, label: 'Guests' },
      includeInactive: { type: 'boolean', label: 'Include inactive' },
    },
  }),
  units.list,
);

router.get(
  '/search',
  validate({
    query: {
      checkIn: { type: 'date', required: true, label: 'Check-in' },
      checkOut: { type: 'date', required: true, label: 'Check-out' },
      guests: { type: 'int', required: true, min: 1, max: 40, label: 'Guests' },
      kind: { type: 'enum', values: UNIT_KINDS, label: 'Type' },
    },
  }),
  units.search,
);

router.get(
  '/quote',
  validate({
    query: {
      unitId: { type: 'int', required: true, min: 1, label: 'Unit' },
      checkIn: { type: 'date', required: true, label: 'Check-in' },
      checkOut: { type: 'date', required: true, label: 'Check-out' },
      // No fixed maximum here: the unit's own capacity gives a more useful
      // message ("Nipa Kubo 4 fits up to 6 guests") than a generic limit.
      guests: { type: 'int', required: true, min: 1, label: 'Guests' },
    },
  }),
  units.quote,
);

// The photo library the owner picks a unit's photos from.
router.get('/photos', units.photos);

router.get('/:id', validate({ params: idParam }), units.show);

router.get(
  '/:id/availability',
  validate({
    params: idParam,
    query: { from: { type: 'date', label: 'From' }, to: { type: 'date', label: 'To' } },
  }),
  units.availability,
);

// Owner only: manage the catalog.
router.post('/', requireRole('owner'), validate({ body: unitBody }), units.create);
router.put('/:id', requireRole('owner'), validate({ params: idParam, body: unitBody }), units.update);
router.delete('/:id', requireRole('owner'), validate({ params: idParam }), units.remove);

export default router;
