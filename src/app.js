import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { loadUser } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { createRequestLogger } from './middleware/requestLogger.js';
import { sanitizeBody } from './middleware/sanitize.js';
import authRoutes from './routes/auth.routes.js';
import bookingRoutes from './routes/bookings.routes.js';
import infoRoutes from './routes/info.routes.js';
import paymentRoutes from './routes/payments.routes.js';
import reportRoutes from './routes/reports.routes.js';
import unitRoutes from './routes/units.routes.js';
import userRoutes from './routes/users.routes.js';

const ROOT = process.cwd();
const fontDir = (name) => path.join(ROOT, 'node_modules', '@fontsource-variable', name, 'files');

/**
 * Build the Express app. The database is passed in rather than imported,
 * so tests can hand it a fresh in-memory database and the real server a
 * file on disk.
 *
 * Middleware runs top to bottom for every request (the request-response
 * cycle): security headers → logger → body parser → sanitizer →
 * static files → session lookup → route → 404 → error handler.
 */
export function createApp({ db, logRequests = true }) {
  const app = express();

  // Railway (and most hosts) sit behind a proxy. Trusting one hop lets
  // req.ip be the visitor's address, which the login rate limiter needs.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Third-party middleware: helmet sets security headers. The Content
  // Security Policy only allows scripts, styles, fonts and images from
  // this site itself. Every font and script is self-hosted, so if
  // anything ever injected a <script src="https://evil..."> the browser
  // would refuse to run it.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          formAction: ["'self'", 'https://checkout-staging.xendit.co', 'https://checkout.xendit.co'],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          upgradeInsecureRequests: null, // Railway serves HTTPS itself; localhost must keep working over HTTP
        },
      },
    }),
  );

  // Custom middleware: one log line per request.
  if (logRequests) app.use(createRequestLogger({ toFile: process.env.NODE_ENV !== 'test' }));

  // Built-in middleware: parse JSON request bodies (capped, so a giant
  // body can't eat the server's memory).
  app.use(express.json({ limit: '50kb' }));
  app.use(sanitizeBody);

  // Make the database available to every route as req.db.
  app.use((req, res, next) => {
    req.db = db;
    next();
  });

  // Static frontend. `extensions` lets /desk serve desk.html (clean URLs).
  app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'], maxAge: '1h' }));
  app.use('/fonts/archivo', express.static(fontDir('archivo'), { maxAge: '30d', immutable: true }));
  app.use('/fonts/atkinson', express.static(fontDir('atkinson-hyperlegible-next'), { maxAge: '30d', immutable: true }));
  // The architecture page lives in docs/ (as the course requires) and is served from the app too.
  app.get('/architecture', (req, res) => res.sendFile(path.join(ROOT, 'docs', 'architecture.html')));
  app.get(['/architecture.css', '/architecture.js'], (req, res) => res.sendFile(path.join(ROOT, 'docs', req.path.slice(1))));

  // API routes. loadUser runs first so every route knows who is asking.
  app.use('/api', loadUser);
  app.use('/api', infoRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/units', unitRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/users', userRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
