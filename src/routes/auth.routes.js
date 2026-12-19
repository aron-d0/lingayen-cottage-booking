import { Router } from 'express';
import * as auth from '../controllers/authController.js';
import { authLimiter } from '../middleware/rateLimits.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.post(
  '/register',
  authLimiter,
  validate({
    body: {
      name: { type: 'string', required: true, min: 2, max: 80, label: 'Full name' },
      email: { type: 'email', required: true, label: 'Email' },
      phone: { type: 'phone', required: true, label: 'Mobile number' },
      password: { type: 'password', required: true, label: 'Password' },
    },
  }),
  auth.register,
);

router.post(
  '/login',
  authLimiter,
  validate({
    body: {
      email: { type: 'email', required: true, label: 'Email' },
      password: { type: 'string', required: true, max: 200, label: 'Password' },
    },
  }),
  auth.login,
);

router.post('/logout', auth.logout);
// Returns { user: null } when nobody is logged in.
router.get('/me', auth.me);

export default router;
