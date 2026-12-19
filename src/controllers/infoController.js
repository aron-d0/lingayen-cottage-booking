import { readFile } from 'node:fs';
import path from 'node:path';
import { getCalendar } from '../services/calendarService.js';
import { fetchPhHolidays, fixedHolidaysFor } from '../services/holidays.js';
import { getBeachForecast } from '../services/weather.js';
import { todayInManila } from '../utils/dates.js';

// Health check, holidays, weather and the availability calendar.

let appVersion = 'unknown';
// Read the version from package.json once at start-up.
readFile(path.join(process.cwd(), 'package.json'), 'utf8', (error, text) => {
  if (error) {
    console.warn(`[health] could not read package.json: ${error.message}`);
    return;
  }
  appVersion = JSON.parse(text).version;
});

export function health(req, res) {
  res.json({ status: 'ok', version: appVersion, today: todayInManila(), uptimeSeconds: Math.round(process.uptime()) });
}

export async function holidays(req, res) {
  const year = req.valid.query.year ?? Number(todayInManila().slice(0, 4));
  try {
    res.json({ year, source: 'Nager.Date', degraded: false, holidays: await fetchPhHolidays(year) });
  } catch (error) {
    res.json({
      year,
      source: 'Built-in fixed-date list',
      degraded: true,
      message: 'Live holiday data is unavailable, so only fixed-date holidays are shown. Movable ones (like Holy Week) may be missing.',
      holidays: fixedHolidaysFor(year),
    });
  }
}

export async function weather(req, res) {
  res.json(await getBeachForecast());
}

export async function calendar(req, res) {
  res.json(await getCalendar(req.db, req.valid.query, todayInManila()));
}
