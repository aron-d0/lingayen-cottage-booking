import { Router } from 'express';
import * as payments from '../controllers/paymentsController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/validate.js';

const router = Router();

router.get('/online/status', payments.status);

// Called by Xendit's servers, not by a browser, so no login: the
// x-callback-token header is checked inside instead.
router.post('/xendit/webhook', payments.xenditWebhook);

router.get(
  '/',
  requireRole('staff', 'owner'),
  validate({
    query: {
      status: { type: 'enum', values: ['pending', 'paid', 'failed', 'expired'], label: 'Status' },
      method: { type: 'enum', values: ['cash', 'gcash', 'bank_transfer', 'online'], label: 'Method' },
      from: { type: 'date', label: 'From' },
      to: { type: 'date', label: 'To' },
      limit: { type: 'int', min: 1, max: 200, label: 'Limit' },
      offset: { type: 'int', min: 0, label: 'Offset' },
    },
  }),
  payments.list,
);

router.get('/:id', requireAuth, validate({ params: idParam }), payments.checkoutInfo);
router.post('/:id/sync', requireAuth, validate({ params: idParam }), payments.sync);
router.post(
  '/:id/simulate',
  requireRole('guest'),
  validate({ params: idParam, body: { outcome: { type: 'enum', required: true, values: ['paid', 'failed'], label: 'Outcome' } } }),
  payments.completeSimulated,
);

export default router;
