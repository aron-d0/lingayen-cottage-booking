import { createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';

// Logs method, path, status and time to the console and logs/access.log.

export function createRequestLogger({ toFile = true, logDir = path.join(process.cwd(), 'logs') } = {}) {
  let stream = null;
  if (toFile) {
    // Runs once at start-up.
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
