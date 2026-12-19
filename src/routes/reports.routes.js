import { Router } from 'express';
import * as reports from '../controllers/reportsController.js';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const rangeQuery = validate({ query: { from: { type: 'date', label: 'From' }, to: { type: 'date', label: 'To' } } });

router.get('/today', requireRole('staff', 'owner'), reports.today);
router.get('/summary', requireRole('owner'), rangeQuery, reports.summary);
router.get('/bookings.csv', requireRole('owner'), rangeQuery, reports.exportCsv);
router.get('/bookings.xlsx', requireRole('owner'), rangeQuery, reports.exportXlsx);
router.get(
  '/stats',
  requireRole('owner'),
  validate({
    query: {
      period: { type: 'enum', required: true, values: ['month', 'year'], label: 'Period' },
      value: { type: 'string', required: true, max: 7, label: 'Month or year' },
    },
  }),
  reports.stats,
);

export default router;
