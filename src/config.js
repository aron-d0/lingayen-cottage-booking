// Settings the app reads from the environment, with safe defaults for
// local development. Nothing secret has a default: an empty Xendit key
// simply switches online payment to simulated mode instead of crashing.

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = Object.freeze({
  env: process.env.NODE_ENV ?? 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: toInt(process.env.PORT, 3000),

  // A local SQLite file by default. On Railway this points inside the
  // mounted volume (e.g. /data/baybay.db); anywhere else on the container
  // disk would be wiped on every redeploy.
  databaseUrl: process.env.DATABASE_URL ?? 'file:data/baybay.db',

  // Base URL used to build payment return links. Railway sets
  // RAILWAY_PUBLIC_DOMAIN automatically, so production needs no extra setup.
  appUrl:
    process.env.APP_URL ??
    (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${toInt(process.env.PORT, 3000)}`),

  bcryptRounds: toInt(process.env.BCRYPT_ROUNDS, 10),
  sessionDays: toInt(process.env.SESSION_DAYS, 7),

  // Xendit keys are read in services/xendit.js at call time, not here, so
  // tests can switch between test mode and simulated mode.

  // Lingayen Gulf beachfront, used for the beach weather outlook.
  resortLatitude: 16.0218,
  resortLongitude: 120.2316,
  timezone: 'Asia/Manila',
});
