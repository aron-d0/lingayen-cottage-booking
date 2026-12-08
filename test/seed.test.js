import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../testing/testServer.js';
import { all, get } from '../src/db/client.js';
import { DEMO_NAMES, seedDatabase } from '../src/db/seed.js';

// The sample data has to be believable AND obey the system's own rules,
// because it is what every new install starts with. These checks guard the
// seed script the same way the other tests guard the app.

let server;
before(async () => {
  server = await startTestServer();
});
after(() => server.close());

const count = async (sql) => (await get(server.db, sql)).n;

describe('sample data (npm run seed)', () => {
  test('at least 20 accounts for every role', async () => {
    const roles = await all(server.db, 'SELECT role, COUNT(*) AS n FROM users GROUP BY role');
    assert.deepEqual(roles.map((row) => row.role).sort(), ['guest', 'owner', 'staff']);
    for (const row of roles) assert.ok(row.n >= 20, `${row.role}: ${row.n}`);
  });

  test('at least 20 records in every main table', async () => {
    for (const table of ['units', 'bookings', 'payments']) {
      assert.ok((await count(`SELECT COUNT(*) AS n FROM ${table}`)) >= 20, table);
    }
  });

  test('the demo log-ins use placeholder names that no other account shares', async () => {
    const demos = await all(
      server.db,
      "SELECT email, name FROM users WHERE email IN ('owner@baybay.test', 'staff@baybay.test', 'guest@example.com') ORDER BY role",
    );
    assert.deepEqual(
      demos.map((row) => row.name),
      [DEMO_NAMES.guest, DEMO_NAMES.owner, DEMO_NAMES.staff],
    );
    for (const name of Object.values(DEMO_NAMES)) {
      assert.equal(await count(`SELECT COUNT(*) AS n FROM users WHERE name = '${name}'`), 1, name);
    }
  });

  test('every password is stored as a bcrypt hash, never as plain text', async () => {
    assert.equal(await count("SELECT COUNT(*) AS n FROM users WHERE password_hash NOT LIKE '$2%'"), 0);
  });

  test('only reserved test domains are used for emails (no real personal data)', async () => {
    assert.equal(await count("SELECT COUNT(*) AS n FROM users WHERE email NOT LIKE '%@example.com' AND email NOT LIKE '%.test'"), 0);
  });

  test('no two real stays share a unit on the same night', async () => {
    const overlaps = await count(`
      SELECT COUNT(*) AS n FROM bookings a JOIN bookings b
        ON a.unit_id = b.unit_id AND a.id < b.id AND a.check_in < b.check_out AND b.check_in < a.check_out
       WHERE a.status NOT IN ('cancelled', 'expired') AND b.status NOT IN ('cancelled', 'expired')`);
    assert.equal(overlaps, 0);
  });

  test('confirmed or later bookings have their down payment; checked-out stays are fully paid', async () => {
    const paid = "(SELECT COALESCE(SUM(amount), 0) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid')";
    assert.equal(
      await count(
        `SELECT COUNT(*) AS n FROM bookings b WHERE status IN ('confirmed', 'checked_in', 'checked_out', 'no_show') AND ${paid} < down_payment`,
      ),
      0,
    );
    assert.equal(await count(`SELECT COUNT(*) AS n FROM bookings b WHERE status = 'checked_out' AND ${paid} < total_amount`), 0);
  });

  test('no booking has more guests than its unit holds', async () => {
    assert.equal(await count('SELECT COUNT(*) AS n FROM bookings b JOIN units u ON u.id = b.unit_id WHERE b.guests > u.capacity'), 0);
  });

  test('re-seeding resets ids, so units are always 1–22 and saved links keep working', async () => {
    await seedDatabase(server.db, { quiet: true });
    const ids = await get(server.db, 'SELECT MIN(id) AS first, MAX(id) AS last, COUNT(*) AS n FROM units');
    assert.deepEqual({ ...ids }, { first: 1, last: 22, n: 22 });
  });
});
