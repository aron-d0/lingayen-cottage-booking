// Philippine public holidays from Nager.Date (https://date.nager.at), a
// free API that needs no key. Holidays decide the +30% holiday rate, so
// this service is built to never take booking down with it:
//
//   1. Results are cached per year for 12 hours. The holiday list for a
//      year almost never changes, and caching keeps us far inside the free
//      API's fair-use limits.
//   2. Every call has a 5-second timeout (AbortSignal.timeout).
//   3. If the API is down and nothing is cached, pricing falls back to the
//      fixed-date holidays below, and the response says so, rather than
//      failing the booking.
//
// Note: Nager.Date has announced its v3 endpoints end on 31 January 2027.

const API_BASE = 'https://date.nager.at/api/v3/PublicHolidays';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 5000;

// Regular holidays that fall on the same date every year. Movable ones
// (Holy Week, National Heroes Day, Eid) can only come from the API.
const FIXED_PH_HOLIDAYS = [
  ['01-01', "New Year's Day"],
  ['04-09', 'Araw ng Kagitingan'],
  ['05-01', 'Labor Day'],
  ['06-12', 'Independence Day'],
  ['08-21', 'Ninoy Aquino Day'],
  ['11-01', "All Saints' Day"],
  ['11-30', 'Bonifacio Day'],
  ['12-08', 'Feast of the Immaculate Conception'],
  ['12-25', 'Christmas Day'],
  ['12-30', 'Rizal Day'],
  ['12-31', "New Year's Eve"],
];

const RETRY_AFTER_FAILURE_MS = 60 * 1000;

const cache = new Map(); // year → { fetchedAt, holidays: [{ date, name }] }
// year → when the API last failed. While the API is down, every quote
// would otherwise wait the full 5-second timeout; instead we skip straight
// to the fallback for a minute, then try the API again.
const recentFailures = new Map();

export class HolidayApiError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HolidayApiError';
  }
}

/** Fetch one year's holidays. Resolves with [{ date, name }] or rejects with HolidayApiError. */
export async function fetchPhHolidays(year) {
  const cached = cache.get(year);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.holidays;
  }

  const failedAt = recentFailures.get(year);
  if (failedAt && Date.now() - failedAt < RETRY_AFTER_FAILURE_MS) {
    throw new HolidayApiError('Holiday API failed moments ago; not retrying yet.');
  }

  let response;
  try {
    response = await fetch(`${API_BASE}/${year}/PH`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    recentFailures.set(year, Date.now());
    const reason = error.name === 'TimeoutError' ? 'timed out' : 'could not be reached';
    throw new HolidayApiError(`Holiday API ${reason}.`);
  }
  if (!response.ok) {
    recentFailures.set(year, Date.now());
    throw new HolidayApiError(`Holiday API returned ${response.status}.`);
  }
  recentFailures.delete(year);

  const data = await response.json();
  const holidays = data.map((holiday) => ({ date: holiday.date, name: holiday.localName || holiday.name }));
  cache.set(year, { fetchedAt: Date.now(), holidays });
  return holidays;
}

export const fixedHolidaysFor = (year) => FIXED_PH_HOLIDAYS.map(([monthDay, name]) => ({ date: `${year}-${monthDay}`, name }));

/**
 * Holidays for every year a stay touches, as a Map(date → name) ready for
 * pricing. Never rejects: on API failure it returns the fixed-date list
 * with `degraded: true` so the page can explain why a movable holiday
 * might not be marked.
 */
export async function getHolidayCalendar(years) {
  const holidays = new Map();
  let degraded = false;

  for (const year of new Set(years)) {
    let list;
    try {
      list = await fetchPhHolidays(year);
    } catch (error) {
      console.warn(`[holidays] ${error.message} Using fixed-date holidays for ${year}.`);
      degraded = true;
      list = fixedHolidaysFor(year);
    }
    for (const { date, name } of list) holidays.set(date, name);
  }

  return { holidays, degraded };
}

/** Years covered by a stay, e.g. Dec 30 → Jan 2 needs both years. */
export const yearsOfStay = (checkIn, checkOut) => [Number(checkIn.slice(0, 4)), Number(checkOut.slice(0, 4))];

/** For tests: forget everything cached. */
export const clearHolidayCache = () => {
  cache.clear();
  recentFailures.clear();
};
