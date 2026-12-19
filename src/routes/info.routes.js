import { Router } from 'express';
import * as info from '../controllers/infoController.js';
import { UNIT_KINDS } from '../services/unitService.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.get('/health', info.health);
router.get('/holidays', validate({ query: { year: { type: 'int', min: 2000, max: 2100, label: 'Year' } } }), info.holidays);
router.get('/weather', info.weather);
// Public: the availability calendar (free cottages and rooms per date, holidays).
router.get(
  '/calendar',
  validate({
    query: {
      from: { type: 'date', required: true, label: 'From' },
      to: { type: 'date', required: true, label: 'To' },
      kind: { type: 'enum', values: UNIT_KINDS, label: 'Type' },
      unitId: { type: 'int', min: 1, label: 'Unit' },
    },
  }),
  info.calendar,
);

export default router;
