import { config } from '../config.js';
import { HttpError } from '../utils/httpError.js';

// A 7-day beach outlook for Lingayen from Open-Meteo
// (https://open-meteo.com), a free forecast API that needs no key.
// Guests see it next to the dates they're booking.
//
// This module is written with a .then() / .catch() / .finally() chain on
// purpose (the rest of the app uses async/await), to show both Promise
// styles side by side:
//   .then()    turns the HTTP response into our own small objects
//   .catch()   serves the last good forecast if the API fails
//   .finally() clears the "request in flight" marker either way

const CACHE_TTL_MS = 30 * 60 * 1000; // forecasts update hourly; 30 minutes is plenty fresh
const TIMEOUT_MS = 5000;

let cached = null; // { fetchedAt, days }
let inFlight = null; // shared Promise, so 20 simultaneous page loads cause 1 API call, not 20
let lastFailureAt = 0; // after a failure, wait a minute before asking the API again
const RETRY_AFTER_FAILURE_MS = 60 * 1000;
const unavailable = () => new HttpError(503, 'The beach forecast is unavailable right now. Bookings still work; try the forecast again later.');

// WMO weather codes, as documented by Open-Meteo, grouped into words a guest understands.
export function describeWeatherCode(code) {
  if (code === 0) return 'Clear sky';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code <= 48) return 'Fog';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain showers';
  if (code <= 86) return 'Snow showers';
  return 'Thunderstorm';
}

/**
 * Is it a good beach day? Thunderstorms or strong wind (rough water) are a
 * no; a high chance of rain is iffy; anything else is good.
 */
export function beachOutlook({ weatherCode, rainChance, windKph }) {
  if (weatherCode >= 95 || windKph >= 40) return 'poor';
  if (rainChance >= 60 || windKph >= 28) return 'fair';
  return 'good';
}

function forecastUrl() {
  const params = new URLSearchParams({
    latitude: String(config.resortLatitude),
    longitude: String(config.resortLongitude),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
    timezone: config.timezone,
    forecast_days: '7',
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

/** Open-Meteo returns parallel arrays (time[], weather_code[], ...); turn them into one object per day. */
export function toForecastDays(daily) {
  return daily.time.map((date, i) => {
    const day = {
      date,
      weatherCode: daily.weather_code[i],
      summary: describeWeatherCode(daily.weather_code[i]),
      tempMax: Math.round(daily.temperature_2m_max[i]),
      tempMin: Math.round(daily.temperature_2m_min[i]),
      rainChance: daily.precipitation_probability_max[i] ?? 0,
      windKph: Math.round(daily.wind_speed_10m_max[i]),
    };
    return { ...day, outlook: beachOutlook(day) };
  });
}

export function getBeachForecast() {
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return Promise.resolve({ days: cached.days, stale: false, fetchedAt: new Date(cached.fetchedAt).toISOString() });
  }
  if (inFlight) return inFlight;
  if (!cached && Date.now() - lastFailureAt < RETRY_AFTER_FAILURE_MS) return Promise.reject(unavailable());

  inFlight = fetch(forecastUrl(), { signal: AbortSignal.timeout(TIMEOUT_MS) })
    .then((response) => {
      if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}`);
      return response.json();
    })
    .then((data) => {
      cached = { fetchedAt: Date.now(), days: toForecastDays(data.daily) };
      return { days: cached.days, stale: false, fetchedAt: new Date(cached.fetchedAt).toISOString() };
    })
    .catch((error) => {
      console.warn(`[weather] ${error.message}`);
      lastFailureAt = Date.now();
      if (cached) {
        // An hour-old forecast is still far more useful than an error.
        return { days: cached.days, stale: true, fetchedAt: new Date(cached.fetchedAt).toISOString() };
      }
      throw unavailable();
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}

/** For tests: forget the cached forecast. */
export const clearWeatherCache = () => {
  cached = null;
  inFlight = null;
  lastFailureAt = 0;
};
