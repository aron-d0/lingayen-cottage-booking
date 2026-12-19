import path from 'node:path';
import { HttpError } from '../utils/httpError.js';

// 404 for unknown routes, and one error handler that returns { error }.

export function notFound(req, res) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: `No API endpoint ${req.method} ${req.path}.` });
  }
  res.status(404).sendFile(path.join(process.cwd(), 'public', '404.html'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.details ? { fields: err.details } : {}) });
  }

  // Errors raised by express.json() itself, before our code runs.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: "The request body isn't valid JSON." });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request is too large.' });
  }
  // express-rate-limit and similar set .status on their own errors.
  if (err.status === 429) {
    return res.status(429).json({ error: err.message });
  }

  // Unexpected errors: log them, send a generic message.
  console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again; if it keeps happening, contact the resort.' });
}
