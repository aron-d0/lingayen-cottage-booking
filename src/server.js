import { setTimeout as sleep } from 'node:timers/promises';
import { config } from './config.js';
import { createApp } from './app.js';
import { openDatabase, get } from './db/client.js';
import { seedDatabase } from './db/seed.js';

// Opens the database (with retries), seeds it if empty, then listens on PORT.

async function openWithRetry(url, attempts = 5) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await openDatabase(url);
    } catch (error) {
      if (attempt >= attempts) throw error;
      console.warn(`[db] open failed (attempt ${attempt}/${attempts}): ${error.message}. Retrying in 2s...`);
      await sleep(2000);
    }
  }
}

async function main() {
  const db = await openWithRetry(config.databaseUrl);

  // Seed an empty database on first start.
  const { count } = await get(db, 'SELECT COUNT(*) AS count FROM users');
  if (count === 0) {
    console.log('[db] empty database: loading sample data...');
    await seedDatabase(db);
  }

  const app = createApp({ db });
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Baybay is running on ${config.appUrl} (port ${config.port}, ${config.env})`);
  });

  // Let in-flight requests finish when Railway stops the container for a redeploy.
  const shutdown = (signal) => {
    console.log(`${signal} received: shutting down...`);
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('[startup] failed:', error);
  process.exit(1);
});
