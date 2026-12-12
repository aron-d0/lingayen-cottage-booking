import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, DEMO, startTestServer } from '../testing/testServer.js';

// The first-visit path, automated: sign up a brand-new user, log in as
// that user, and log in as the sample user of every role.

let server;
before(async () => {
  server = await startTestServer();
});
after(() => server.close());

describe('POST /api/auth/register', () => {
  test('201: creates a guest account and logs it in', async () => {
    const client = createClient(server.baseUrl);
    const result = await client.post('/api/auth/register', {
      name: 'Ria Santos',
      email: 'Ria.Santos@Example.com',
      phone: '0917 555 0101',
      password: 'lingayen2026',
    });
    assert.equal(result.status, 201);
    assert.equal(result.body.user.role, 'guest');
    assert.equal(result.body.user.email, 'ria.santos@example.com'); // normalized
    assert.equal(result.body.user.phone, '09175550101');
    assert.equal(result.body.user.password_hash, undefined); // never sent to the browser
    assert.match(result.headers.get('set-cookie'), /baybay_session=.*HttpOnly/i);

    const me = await client.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.name, 'Ria Santos');
  });

  test('400: lists every invalid field', async () => {
    const result = await createClient(server.baseUrl).post('/api/auth/register', { name: 'A', email: 'nope', phone: '123', password: 'short' });
    assert.equal(result.status, 400);
    assert.ok(result.body.error);
    assert.deepEqual(Object.keys(result.body.fields).sort(), ['email', 'name', 'password', 'phone']);
  });

  test('400: a role sent by the browser is ignored, so nobody can sign up as owner', async () => {
    const client = createClient(server.baseUrl);
    const result = await client.post('/api/auth/register', {
      name: 'Sneaky Person',
      email: 'sneaky@example.com',
      phone: '09175550102',
      password: 'lingayen2026',
      role: 'owner',
    });
    assert.equal(result.status, 201);
    assert.equal(result.body.user.role, 'guest');
  });

  test('409: an email can only be registered once', async () => {
    const result = await createClient(server.baseUrl).post('/api/auth/register', {
      name: 'Duplicate',
      email: DEMO.guest[0],
      phone: '09175550103',
      password: 'lingayen2026',
    });
    assert.equal(result.status, 409);
    assert.match(result.body.fields.email, /Already registered/); // shown under the Email field
  });
});

describe('POST /api/auth/login', () => {
  for (const role of ['owner', 'staff', 'guest']) {
    test(`200: the sample ${role} account can log in`, async () => {
      const user = await createClient(server.baseUrl).login(...DEMO[role]);
      assert.equal(user.role, role);
    });
  }

  test('401: wrong password, with the same message as an unknown email', async () => {
    const wrongPassword = await createClient(server.baseUrl).post('/api/auth/login', { email: DEMO.guest[0], password: 'wrong-password1' });
    const unknownEmail = await createClient(server.baseUrl).post('/api/auth/login', { email: 'nobody@example.com', password: 'wrong-password1' });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.equal(wrongPassword.body.error, unknownEmail.body.error);
  });

  test('400: malformed JSON gets a clean JSON error, not a stack trace', async () => {
    const response = await fetch(`${server.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "The request body isn't valid JSON." });
  });
});

describe('sessions', () => {
  test('401: protected routes need a log-in', async () => {
    const result = await createClient(server.baseUrl).get('/api/bookings');
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'Please log in to continue.');
  });

  test('204: logging out ends the session', async () => {
    const client = createClient(server.baseUrl);
    await client.login(...DEMO.guest);
    assert.equal((await client.post('/api/auth/logout')).status, 204);
    assert.deepEqual((await client.get('/api/auth/me')).body, { user: null });
  });

  test('a deactivated account is logged out immediately and cannot log back in', async () => {
    const owner = createClient(server.baseUrl);
    await owner.login(...DEMO.owner);
    // Any sample staff account other than the demo one.
    const { body } = await owner.get('/api/users?role=staff&limit=2');
    const target = body.users.find((user) => user.email !== DEMO.staff[0]);
    const targetClient = createClient(server.baseUrl);
    await targetClient.login(target.email, 'staff1234');

    const deactivate = await owner.patch(`/api/users/${target.id}`, { isActive: false });
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.body.user.isActive, false);
    assert.deepEqual((await targetClient.get('/api/auth/me')).body, { user: null });
    assert.equal((await createClient(server.baseUrl).post('/api/auth/login', { email: target.email, password: 'staff1234' })).status, 403);
  });

  test('409: owners cannot deactivate themselves', async () => {
    const owner = createClient(server.baseUrl);
    const me = await owner.login(...DEMO.owner);
    assert.equal((await owner.patch(`/api/users/${me.id}`, { isActive: false })).status, 409);
  });
});

describe('owner account management (PATCH /api/users/:id)', () => {
  // Generated sample accounts (never the demo log-ins), picked by position so tests don't collide.
  async function sampleAccount(owner, role, index) {
    const { body } = await owner.get(`/api/users?role=${role}&limit=10`);
    return body.users.filter((user) => !Object.values(DEMO).some(([email]) => email === user.email) && user.isActive)[index];
  }

  test('200: the owner edits name, email and mobile number', async () => {
    const owner = createClient(server.baseUrl);
    await owner.login(...DEMO.owner);
    const target = await sampleAccount(owner, 'guest', 0);
    const result = await owner.patch(`/api/users/${target.id}`, { name: 'Lorna Bautista', email: 'Lorna.B@Example.com', phone: '0917 555 0199' });
    assert.equal(result.status, 200);
    assert.deepEqual(
      [result.body.user.name, result.body.user.email, result.body.user.phone],
      ['Lorna Bautista', 'lorna.b@example.com', '09175550199'],
    );
    assert.equal(result.body.user.role, 'guest'); // untouched fields stay
  });

  test('a new password works at once and logs the person out everywhere', async () => {
    const owner = createClient(server.baseUrl);
    await owner.login(...DEMO.owner);
    const target = await sampleAccount(owner, 'staff', 1);
    const targetClient = createClient(server.baseUrl);
    await targetClient.login(target.email, 'staff1234');

    const result = await owner.patch(`/api/users/${target.id}`, { password: 'newpass2026', passwordConfirm: 'newpass2026' });
    assert.equal(result.status, 200);
    assert.equal(result.body.user.password_hash, undefined);
    assert.deepEqual((await targetClient.get('/api/auth/me')).body, { user: null });
    const login = (password) => createClient(server.baseUrl).post('/api/auth/login', { email: target.email, password });
    assert.equal((await login('staff1234')).status, 401);
    assert.equal((await login('newpass2026')).status, 200);
  });

  test('the owner can change their own password and stays logged in', async () => {
    const owner = createClient(server.baseUrl);
    const me = await owner.login(...DEMO.owner);
    assert.equal((await owner.patch(`/api/users/${me.id}`, { password: 'owner5678', passwordConfirm: 'owner5678' })).status, 200);
    assert.equal((await owner.get('/api/auth/me')).body.user.id, me.id);
    // Put the demo password back for the other tests.
    assert.equal((await owner.patch(`/api/users/${me.id}`, { password: DEMO.owner[1], passwordConfirm: DEMO.owner[1] })).status, 200);
  });

  test('400/409: mismatched, missing, weak or taken values are refused', async () => {
    const owner = createClient(server.baseUrl);
    await owner.login(...DEMO.owner);
    const target = await sampleAccount(owner, 'guest', 2);
    const fields = async (body) => (await owner.patch(`/api/users/${target.id}`, body)).body.fields;
    assert.deepEqual(Object.keys(await fields({ password: 'newpass2026', passwordConfirm: 'different1' })), ['passwordConfirm']);
    assert.deepEqual(Object.keys(await fields({ passwordConfirm: 'newpass2026' })), ['password']);
    assert.deepEqual(Object.keys(await fields({ password: 'short', passwordConfirm: 'short' })), ['password']);
    assert.deepEqual(Object.keys(await fields({ name: 'A', email: 'nope', phone: '123' })).sort(), ['email', 'name', 'phone']);
    const taken = await owner.patch(`/api/users/${target.id}`, { email: DEMO.staff[0] });
    assert.equal(taken.status, 409);
    assert.ok(taken.body.fields.email);
  });

  test('403: only the owner manages accounts', async () => {
    const staff = createClient(server.baseUrl);
    const me = await staff.login(...DEMO.staff);
    assert.equal((await staff.patch(`/api/users/${me.id}`, { name: 'Changed Name' })).status, 403);
  });
});

describe('roles', () => {
  test('403: a guest cannot open owner or staff endpoints', async () => {
    const guest = createClient(server.baseUrl);
    await guest.login(...DEMO.guest);
    assert.equal((await guest.get('/api/users')).status, 403);
    assert.equal((await guest.get('/api/reports/today')).status, 403);
    assert.equal((await guest.post('/api/units', {})).status, 403);
  });

  test('403: staff can use the front desk but not owner reports', async () => {
    const staff = createClient(server.baseUrl);
    await staff.login(...DEMO.staff);
    assert.equal((await staff.get('/api/reports/today')).status, 200);
    assert.equal((await staff.get('/api/reports/summary')).status, 403);
  });

  test('404: an unknown API route answers in JSON', async () => {
    const result = await createClient(server.baseUrl).get('/api/nothing-here');
    assert.equal(result.status, 404);
    assert.match(result.body.error, /No API endpoint/);
  });
});
