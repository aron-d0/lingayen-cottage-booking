import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearHolidayCache, fetchPhHolidays, getHolidayCalendar, HolidayApiError } from '../src/services/holidays.js';
import { beachOutlook, clearWeatherCache, describeWeatherCode, getBeachForecast, toForecastDays } from '../src/services/weather.js';
import { createInvoice, getInvoice, isValidCallbackToken } from '../src/services/xendit.js';

// Every external API call here is replaced with mock.method(globalThis,
// 'fetch', ...), so these tests run offline, give the same answer every
// time, and can simulate failures (timeouts, 500s) on demand.

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => mock.restoreAll());

describe('Nager.Date holidays', () => {
  beforeEach(() => clearHolidayCache());

  test('resolves with just the date and name of each holiday', async () => {
    mock.method(globalThis, 'fetch', async () =>
      jsonResponse([{ date: '2026-12-25', localName: 'Araw ng Pasko', name: 'Christmas Day', countryCode: 'PH' }]),
    );
    assert.deepEqual(await fetchPhHolidays(2026), [{ date: '2026-12-25', name: 'Araw ng Pasko' }]);
  });

  test('caches a year, so the API is called once, not on every quote', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => jsonResponse([{ date: '2026-12-25', localName: 'Christmas' }]));
    await fetchPhHolidays(2026);
    await fetchPhHolidays(2026);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('rejects with HolidayApiError when the API answers 500', async () => {
    mock.method(globalThis, 'fetch', async () => jsonResponse({ error: 'down' }, 500));
    await assert.rejects(fetchPhHolidays(2026), (error) => error instanceof HolidayApiError && /500/.test(error.message));
  });

  test('rejects with a clear message on timeout', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    });
    await assert.rejects(fetchPhHolidays(2026), /timed out/);
  });

  test('after a failure, the API is not called again for a minute (no 5-second wait on every quote)', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await assert.rejects(fetchPhHolidays(2026));
    await assert.rejects(fetchPhHolidays(2026), /not retrying yet/);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('the calendar falls back to fixed-date holidays instead of failing a booking', async () => {
    mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const { holidays, degraded } = await getHolidayCalendar([2026]);
    assert.equal(degraded, true);
    assert.equal(holidays.get('2026-12-25'), 'Christmas Day');
  });
});

describe('Open-Meteo beach forecast', () => {
  beforeEach(() => clearWeatherCache());

  const daily = {
    time: ['2026-12-08', '2026-12-09'],
    weather_code: [1, 95],
    temperature_2m_max: [31.4, 29.6],
    temperature_2m_min: [24.2, 24.9],
    precipitation_probability_max: [10, 90],
    wind_speed_10m_max: [14.2, 45.1],
  };

  test('beachOutlook: storms or strong wind are poor, likely rain is fair, else good', () => {
    assert.equal(beachOutlook({ weatherCode: 95, rainChance: 10, windKph: 5 }), 'poor');
    assert.equal(beachOutlook({ weatherCode: 1, rainChance: 70, windKph: 5 }), 'fair');
    assert.equal(beachOutlook({ weatherCode: 1, rainChance: 10, windKph: 10 }), 'good');
  });

  test('boundary: wind of exactly 40 km/h already counts as poor', () => {
    assert.equal(beachOutlook({ weatherCode: 1, rainChance: 0, windKph: 39 }), 'fair');
    assert.equal(beachOutlook({ weatherCode: 1, rainChance: 0, windKph: 40 }), 'poor');
  });

  test('describeWeatherCode turns WMO codes into words', () => {
    assert.equal(describeWeatherCode(0), 'Clear sky');
    assert.equal(describeWeatherCode(63), 'Rain');
    assert.equal(describeWeatherCode(96), 'Thunderstorm');
  });

  test('toForecastDays turns parallel arrays into one object per day', () => {
    const [first, second] = toForecastDays(daily);
    assert.deepEqual(first, {
      date: '2026-12-08',
      weatherCode: 1,
      summary: 'Partly cloudy',
      tempMax: 31,
      tempMin: 24,
      rainChance: 10,
      windKph: 14,
      outlook: 'good',
    });
    assert.equal(second.outlook, 'poor');
  });

  test('getBeachForecast resolves with the forecast', async () => {
    mock.method(globalThis, 'fetch', async () => jsonResponse({ daily }));
    const forecast = await getBeachForecast();
    assert.equal(forecast.days.length, 2);
    assert.equal(forecast.stale, false);
  });

  test('getBeachForecast rejects with a friendly 503 when the API is down and nothing is cached', async () => {
    mock.method(globalThis, 'fetch', async () => jsonResponse({}, 502));
    await assert.rejects(getBeachForecast(), (error) => error.status === 503 && /unavailable/.test(error.message));
  });

  test('20 simultaneous requests share one API call', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => jsonResponse({ daily }));
    await Promise.all(Array.from({ length: 20 }, () => getBeachForecast()));
    assert.equal(fetchMock.mock.callCount(), 1);
  });
});

describe('Xendit (test mode)', () => {
  beforeEach(() => {
    process.env.XENDIT_SECRET_KEY = 'xnd_development_fake_key_for_tests';
    process.env.XENDIT_CALLBACK_TOKEN = 'fake-callback-token';
  });
  afterEach(() => {
    delete process.env.XENDIT_SECRET_KEY;
    delete process.env.XENDIT_CALLBACK_TOKEN;
  });

  test('createInvoice sends the amount with Basic auth and returns the checkout URL', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () =>
      jsonResponse({ id: 'inv_123', invoice_url: 'https://checkout-staging.xendit.co/web/inv_123', status: 'PENDING' }),
    );
    const invoice = await createInvoice({
      externalId: 'PAY-1',
      amount: 1092,
      description: 'test',
      payerEmail: 'a@example.com',
      successUrl: 'x',
      failureUrl: 'y',
    });

    assert.deepEqual(invoice, { id: 'inv_123', invoiceUrl: 'https://checkout-staging.xendit.co/web/inv_123', status: 'PENDING' });
    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://api.xendit.co/v2/invoices');
    assert.equal(JSON.parse(options.body).amount, 1092);
    assert.equal(options.headers.Authorization, `Basic ${Buffer.from('xnd_development_fake_key_for_tests:').toString('base64')}`);
  });

  test('a rejected request becomes a friendly 502, without leaking Xendit details', async () => {
    mock.method(globalThis, 'fetch', async () => jsonResponse({ error_code: 'API_VALIDATION_ERROR' }, 400));
    mock.method(console, 'error', () => {});
    await assert.rejects(getInvoice('inv_123'), (error) => error.status === 502 && !/API_VALIDATION_ERROR/.test(error.message));
  });

  test('only the configured callback token is accepted', () => {
    assert.equal(isValidCallbackToken('fake-callback-token'), true);
    assert.equal(isValidCallbackToken('guess'), false);
    assert.equal(isValidCallbackToken(undefined), false);
  });

  test('boundary: with no token configured, every webhook is refused', () => {
    delete process.env.XENDIT_CALLBACK_TOKEN;
    assert.equal(isValidCallbackToken(''), false);
  });
});
