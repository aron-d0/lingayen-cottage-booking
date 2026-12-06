import { Router } from 'express';
import * as reports from '../controllers/reportsController.js';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const rangeQuery = validate({ query: { from: { type: 'date', label: 'From' }, to: { type: 'date', label: 'To' } } });

router.get('/today', requireRole('staff', 'owner'), reports.today);
router.get('/summary', requireRole('owner'), rangeQuery, reports.summary);
router.get('/bookings.csv', requireRole('owner'), rangeQuery, reports.exportCsv);

export default router;
