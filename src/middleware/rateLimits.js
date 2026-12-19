import rateLimit from 'express-rate-limit';

// Limit failed log-in and sign-up attempts per IP (skipped in tests).

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (req, res) => {
    res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes and try again.' });
  },
});
