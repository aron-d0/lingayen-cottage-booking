import rateLimit from 'express-rate-limit';

// Third-party middleware (express-rate-limit): caps FAILED log-in and
// sign-up attempts per IP address, which stops password guessing by
// script. Successful attempts don't count: a front desk PC (or a panel
// demo) logging in as several accounts in a row must never get locked out.
// Ten failures per 15 minutes is plenty for a human who mistyped.
// Skipped during automated tests, which log in many times in a row.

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
