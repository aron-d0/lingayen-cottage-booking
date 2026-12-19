// Settings from environment variables.

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = Object.freeze({
  env: process.env.NODE_ENV ?? 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: toInt(process.env.PORT, 3000),

  // SQLite file. On Railway it must be inside the volume.
  databaseUrl: process.env.DATABASE_URL ?? 'file:data/baybay.db',

  // Base URL for payment return links.
  appUrl:
    process.env.APP_URL ??
    (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${toInt(process.env.PORT, 3000)}`),

  bcryptRounds: toInt(process.env.BCRYPT_ROUNDS, 10),
  sessionDays: toInt(process.env.SESSION_DAYS, 7),

  // Lingayen Gulf coordinates for the weather forecast.
  resortLatitude: 16.0218,
  resortLongitude: 120.2316,
  timezone: 'Asia/Manila',
});
