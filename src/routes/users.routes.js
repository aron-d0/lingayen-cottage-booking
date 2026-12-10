import { Router } from 'express';
import * as users from '../controllers/usersController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/validate.js';
import { ROLES } from '../services/userService.js';

// Account management is owner-only. Guests sign themselves up through /api/auth/register.
const router = Router();
router.use(requireAuth, requireRole('owner'));

router.get(
  '/',
  validate({
    query: {
      role: { type: 'enum', values: ROLES, label: 'Role' },
      q: { type: 'string', max: 80, label: 'Search' },
      limit: { type: 'int', min: 1, max: 200, label: 'Limit' },
      offset: { type: 'int', min: 0, label: 'Offset' },
    },
  }),
  users.list,
);

router.post(
  '/',
  validate({
    body: {
      name: { type: 'string', required: true, min: 2, max: 80, label: 'Full name' },
      email: { type: 'email', required: true, label: 'Email' },
      phone: { type: 'phone', required: true, label: 'Mobile number' },
      password: { type: 'password', required: true, label: 'Password' },
      role: { type: 'enum', required: true, values: ROLES, label: 'Role' },
    },
  }),
  users.create,
);

router.patch(
  '/:id',
  validate({
    params: idParam,
    // Every field is optional: send only what changes. A blank password keeps the current one.
    body: {
      isActive: { type: 'boolean', label: 'Active' },
      role: { type: 'enum', values: ROLES, label: 'Role' },
      name: { type: 'string', min: 2, max: 80, label: 'Full name' },
      email: { type: 'email', label: 'Email' },
      phone: { type: 'phone', label: 'Mobile number' },
      password: { type: 'password', label: 'New password' },
      passwordConfirm: { type: 'string', max: 128, label: 'Confirm new password' },
    },
  }),
  users.update,
);

export default router;
