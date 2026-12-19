import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, DEMO, startTestServer } from '../testing/testServer.js';
import { addDays, todayInManila } from '../src/utils/dates.js';
import { unzip } from '../src/utils/xlsx.js';

// The features added after the panel: the availability calendar, unit
// photos, the "Popular" tag, monthly and annual stats, and the Excel export.

let server;
let guest;
let staff;
let owner;
const today = todayInManila();
const day = (n) => addDays(today, n);
const thisMonth = today.slice(0, 7);

before(async () => {
  server = await startTestServer();
  guest = createClient(server.baseUrl);
  staff = createClient(server.baseUrl);
  owner = createClient(server.baseUrl);
  await guest.login(...DEMO.guest);
  await staff.login(...DEMO.staff);
  await owner.login(...DEMO.owner);
});
after(() => server.close());

describe('GET /api/calendar (public)', () => {
  test('200: every date with free counts, and booked dates without guest details', async () => {
    const result = await createClient(server.baseUrl).get(`/api/calendar?from=${day(0)}&to=${day(6)}`);
    assert.equal(result.status, 200);
    assert.equal(result.body.days.length, 7);
    for (const entry of result.body.days) {
      assert.equal(entry.free.cottage.total, 14);
      assert.equal(entry.free.room.total, 8);
      assert.ok(entry.free.cottage.free <= 14 && entry.free.room.free <= 8);
    }
    assert.deepEqual(Object.keys(result.body.booked[0]).sort(), ['checkIn', 'checkOut', 'unitId']);
    assert.ok(result.body.units.every((unit) => unit.cover?.src.startsWith('/img/units/')));
  });

  test('a new booking takes its unit off that date', async () => {
    const date = day(250);
    const before = (await guest.get(`/api/calendar?from=${date}&to=${date}&kind=room`)).body.days[0].free.room.free;
    const booked = await guest.post('/api/bookings', { unitId: 15, checkIn: date, checkOut: addDays(date, 1), guests: 2 });
    assert.equal(booked.status, 201);
    const after = await guest.get(`/api/calendar?from=${date}&to=${date}&kind=room`);
    assert.equal(after.body.days[0].free.room.free, before - 1);
    assert.ok(after.body.booked.some((range) => range.unitId === 15 && range.checkIn === date));
  });

  test('holidays are marked and priced +30% (fixed-date list while the API is offline)', async () => {
    const year = Number(today.slice(5, 7)) === 12 && Number(today.slice(8, 10)) > 25 ? Number(today.slice(0, 4)) + 1 : Number(today.slice(0, 4));
    const result = await guest.get(`/api/calendar?from=${year}-12-24&to=${year}-12-26&unitId=1`);
    assert.equal(result.status, 200);
    assert.equal(result.body.holidaysDegraded, true);
    assert.equal(result.body.days.find((entry) => entry.date === `${year}-12-25`).holiday, 'Christmas Day');
    assert.equal(result.body.units.length, 1);
    assert.equal(result.body.units[0].holidayRate, Math.round(result.body.units[0].baseRate * 1.3));
  });

  test('past dates are flagged', async () => {
    const result = await guest.get(`/api/calendar?from=${day(-3)}&to=${day(0)}`);
    assert.deepEqual(
      result.body.days.map((entry) => entry.past),
      [true, true, true, false],
    );
  });

  test('400: the end before the start, more than 42 days, or a bad type', async () => {
    const backwards = await guest.get(`/api/calendar?from=${day(5)}&to=${day(1)}`);
    assert.equal(backwards.status, 400);
    assert.ok(backwards.body.fields.to);
    const tooLong = await guest.get(`/api/calendar?from=${day(0)}&to=${day(42)}`);
    assert.equal(tooLong.status, 400);
    assert.match(tooLong.body.fields.to, /42/);
    assert.equal((await guest.get(`/api/calendar?from=${day(0)}&to=${day(1)}&kind=villa`)).status, 400);
    assert.equal((await guest.get(`/api/calendar?to=${day(1)}`)).status, 400);
  });
});

describe('Unit photos', () => {
  test('every seeded unit has three photos, and units of one type have different covers', async () => {
    const { units } = (await guest.get('/api/units')).body;
    assert.ok(units.every((unit) => unit.photos.length === 3));
    assert.ok(units.every((unit) => unit.photos.every((photo) => photo.alt && photo.credit.creator && photo.credit.license)));
    const nipa = units.filter((unit) => unit.name.startsWith('Nipa Kubo')).map((unit) => unit.photos[0].id);
    assert.equal(new Set(nipa).size, nipa.length);
  });

  test('the library lists all 28 photos with their credits', async () => {
    const result = await guest.get('/api/units/photos');
    assert.equal(result.status, 200);
    assert.equal(result.body.photos.length, 28);
    assert.ok(result.body.photos.every((photo) => photo.small.endsWith('-sm.webp') && photo.credit.source.startsWith('https://')));
  });

  test('the photo files are served', async () => {
    const { unit } = (await guest.get('/api/units/1')).body;
    const response = await fetch(`${server.baseUrl}${unit.photos[0].small}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
  });

  test('the owner chooses photos; an edit without photos keeps them', async () => {
    const unit = (await owner.get('/api/units/2')).body.unit;
    const body = {
      code: unit.code,
      name: unit.name,
      kind: unit.kind,
      capacity: unit.capacity,
      baseRate: unit.baseRate,
      description: unit.description,
      amenities: unit.amenities,
    };
    const chosen = await owner.put('/api/units/2', { ...body, photos: ['family-gazebo-2', 'nipa-kubo-1'] });
    assert.equal(chosen.status, 200);
    assert.deepEqual(
      chosen.body.unit.photos.map((photo) => photo.id),
      ['family-gazebo-2', 'nipa-kubo-1'],
    );
    const kept = await owner.put('/api/units/2', body);
    assert.deepEqual(
      kept.body.unit.photos.map((photo) => photo.id),
      ['family-gazebo-2', 'nipa-kubo-1'],
    );
  });

  test('400: an unknown photo, the same photo twice, or more than four, each under Photos', async () => {
    const unit = (await owner.get('/api/units/3')).body.unit;
    const body = { code: unit.code, name: unit.name, kind: unit.kind, capacity: unit.capacity, baseRate: unit.baseRate };
    const unknown = await owner.put('/api/units/3', { ...body, photos: ['../../etc/passwd'] });
    assert.equal(unknown.status, 400);
    assert.ok(unknown.body.fields.photos);
    const twice = await owner.put('/api/units/3', { ...body, photos: ['nipa-kubo-1', 'nipa-kubo-1'] });
    assert.equal(twice.status, 400);
    assert.ok(twice.body.fields.photos);
    const five = await owner.put('/api/units/3', { ...body, photos: ['nipa-kubo-1', 'nipa-kubo-2', 'nipa-kubo-3', 'nipa-kubo-4', 'family-room-1'] });
    assert.equal(five.status, 400);
  });

  test('a new unit without photos has none (the page draws it instead)', async () => {
    const created = await owner.post('/api/units', { code: 'C-90', name: 'Test Hut', kind: 'cottage', capacity: 4, baseRate: 700 });
    assert.equal(created.status, 201);
    assert.deepEqual(created.body.unit.photos, []);
    await owner.delete(`/api/units/${created.body.unit.id}`);
  });
});

describe('Popular tag on search results', () => {
  test('at most three units are popular, and only units that were booked', async () => {
    const result = await guest.get(`/api/units/search?checkIn=${day(300)}&checkOut=${day(301)}&guests=1`);
    assert.equal(result.status, 200);
    const popular = result.body.results.filter((entry) => entry.popular);
    assert.ok(popular.length > 0 && popular.length <= 3);
  });
});

describe('GET /api/reports/stats (owner)', () => {
  test('403 for guests and front-desk staff', async () => {
    assert.equal((await guest.get(`/api/reports/stats?period=month&value=${thisMonth}`)).status, 403);
    assert.equal((await staff.get(`/api/reports/stats?period=month&value=${thisMonth}`)).status, 403);
  });

  test('a month: totals, the change from last month, and every unit ranked by days booked', async () => {
    const result = await owner.get(`/api/reports/stats?period=month&value=${thisMonth}`);
    assert.equal(result.status, 200);
    const { totals, units } = result.body;
    assert.equal(units.length, 22);
    assert.deepEqual(
      units.map((unit) => unit.rank),
      units.map((_, i) => i + 1),
    );
    for (let i = 1; i < units.length; i += 1) assert.ok(units[i - 1].days >= units[i].days);
    assert.equal(
      totals.revenue,
      units.reduce((sum, unit) => sum + unit.revenue, 0),
    );
    assert.equal(totals.byKind.cottage.revenue + totals.byKind.room.revenue, totals.revenue);
    assert.ok(result.body.previous.label);
    assert.equal(result.body.months, undefined);
  });

  test("a month's revenue matches the income report for the same dates", async () => {
    const stats = (await owner.get(`/api/reports/stats?period=month&value=${thisMonth}`)).body;
    const lastDay = addDays(stats.range.to, -1);
    const summary = (await owner.get(`/api/reports/summary?from=${stats.range.from}&to=${lastDay}`)).body;
    assert.equal(stats.totals.revenue, summary.income.total);
    assert.equal(stats.totals.days, summary.occupancy.bookedUnitNights);
  });

  test('a year: twelve months that add up to the year, with the past year in the sample data', async () => {
    const year = today.slice(0, 4);
    const result = await owner.get(`/api/reports/stats?period=year&value=${year}`);
    assert.equal(result.status, 200);
    assert.equal(result.body.months.length, 12);
    const monthly = result.body.months.reduce((sum, month) => sum + month.cottage + month.room, 0);
    assert.equal(monthly, result.body.totals.revenue);
    assert.ok(result.body.months.filter((month) => month.cottage + month.room > 0).length >= 6, 'the seed spreads stays over the year');
  });

  test('nothing to compare with gives null, not a division by zero', async () => {
    const result = await owner.get('/api/reports/stats?period=year&value=2015');
    assert.equal(result.status, 200);
    assert.equal(result.body.totals.revenue, 0);
    assert.equal(result.body.change.revenue, null);
  });

  test('400: a bad period or value', async () => {
    assert.equal((await owner.get('/api/reports/stats?period=week&value=2026')).status, 400);
    const month = await owner.get('/api/reports/stats?period=month&value=2026-13');
    assert.equal(month.status, 400);
    assert.ok(month.body.fields.value);
    assert.equal((await owner.get('/api/reports/stats?period=year&value=twenty')).status, 400);
  });
});

describe('GET /api/reports/bookings.xlsx (owner)', () => {
  const range = `from=${thisMonth}-01&to=${addDays(`${thisMonth}-01`, 27)}`;

  test('403 for front-desk staff', async () => {
    assert.equal((await staff.get(`/api/reports/bookings.xlsx?${range}`)).status, 403);
  });

  test('200: a real Excel file with the three sheets', async () => {
    const result = await owner.getBytes(`/api/reports/bookings.xlsx?${range}`);
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-type'), /spreadsheetml/);
    assert.match(result.headers.get('content-disposition'), /bookings_.*\.xlsx/);
    const files = unzip(result.bytes);
    for (const part of [
      '[Content_Types].xml',
      'xl/workbook.xml',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
      'xl/worksheets/sheet3.xml',
    ]) {
      assert.ok(files[part], `${part} is in the file`);
    }
    const workbook = files['xl/workbook.xml'].toString();
    assert.match(workbook, /name="Bookings"/);
    assert.match(workbook, /name="Per unit"/);
    assert.match(workbook, /fullCalcOnLoad="1"/);
  });

  test('the Bookings sheet: frozen header, filters, formulas, colours by status and a status drop-down', async () => {
    const files = unzip((await owner.getBytes(`/api/reports/bookings.xlsx?${range}`)).bytes);
    const sheet = files['xl/worksheets/sheet1.xml'].toString();
    assert.match(sheet, /<pane ySplit="6" topLeftCell="A7"[^>]*state="frozen"/);
    assert.match(sheet, /<autoFilter ref="A6:M\d+"\/>/);
    assert.match(sheet, /<f>COUNTA\(A7:A\d+\)<\/f>/);
    assert.match(sheet, /<f>H7-G7<\/f>/);
    assert.match(sheet, /<f>SUBTOTAL\(109,K7:K\d+\)<\/f>/);
    assert.match(sheet, /<cfRule type="expression"[^>]*><formula>\$B7=&quot;Confirmed&quot;<\/formula>/);
    assert.match(sheet, /<dataValidation type="list"[^>]*sqref="B7:B\d+"><formula1>"Awaiting down payment,Confirmed/);
    assert.match(files['xl/worksheets/sheet2.xml'].toString(), /<f>COUNTIFS\(Bookings!\$C\$7/);
    assert.match(files['xl/worksheets/sheet2.xml'].toString(), /type="dataBar"/);
  });

  test('the cached totals match the database', async () => {
    const files = unzip((await owner.getBytes(`/api/reports/bookings.xlsx?${range}`)).bytes);
    const sheet = files['xl/worksheets/sheet1.xml'].toString();
    const count = Number(/<c r="B3"[^>]*><f>[^<]+<\/f><v>(\d+)<\/v>/.exec(sheet)[1]);
    const csv = (await owner.get(`/api/reports/bookings.csv?${range}`)).body;
    assert.equal(count, csv.trim().split('\r\n').length - 1); // the CSV's rows, minus its header
  });

  test('a range with no bookings still makes a valid file', async () => {
    const result = await owner.getBytes('/api/reports/bookings.xlsx?from=2015-01-01&to=2015-01-31');
    assert.equal(result.status, 200);
    const sheet = unzip(result.bytes)['xl/worksheets/sheet1.xml'].toString();
    assert.match(sheet, /No bookings overlap this range/);
    assert.doesNotMatch(sheet, /A7:A6/);
  });
});
