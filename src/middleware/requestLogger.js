import { createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';

// Custom request logger: one line per request with method, path, status
// and how long it took, e.g.
//   2026-12-07T01:02:03.456Z POST /api/bookings 201 38ms user=12
//
// Lines go to the console (Railway shows these in its log viewer) and to
// logs/access.log. The file is written through a stream, which queues
// writes and flushes them in the background, so logging never makes a
// request wait for the disk.

export function createRequestLogger({ toFile = true, logDir = path.join(process.cwd(), 'logs') } = {}) {
  let stream = null;
  if (toFile) {
    // Runs once at start-up, before the server accepts requests, so the
    // synchronous mkdir can't hold up anyone's request.
    mkdirSync(logDir, { recursive: true });
    stream = createWriteStream(path.join(logDir, 'access.log'), { flags: 'a' });
  }

  return function requestLogger(req, res, next) {
    const started = process.hrtime.bigint();
    // 'finish' fires after the response is sent: an event-listener callback.
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const line = `${new Date().toISOString()} ${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(0)}ms${
        req.user ? ` user=${req.user.id}` : ''
      }`;
      console.log(line);
      stream?.write(`${line}\n`);
    });
    next();
  };
}
