// Shared set-up for the API tests (kept outside test/ so `node --test`
// doesn't run it as a test file).
//
// Each test file gets its own server on a random free port (port 0)
// backed by a fresh in-memory database with the sample data loaded, so
// tests never touch the real database and never depend on each other.
//
// The internet is switched off: any fetch() to a host other than the test
// server is rejected, so the holiday and weather services hit their
// failure paths instead of the real APIs. Tests that need a specific API
// answer mock fetch themselves.

process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4'; // the real cost (10) would make seeding 66 users slow
delete process.env.XENDIT_SECRET_KEY;
delete process.env.XENDIT_CALLBACK_TOKEN;

const { createApp } = await import('../src/app.js');
const { openDatabase } = await import('../src/db/client.js');
const { seedDatabase } = await import('../src/db/seed.js');

export const realFetch = globalThis.fetch;

/** Route fetch(): test-server URLs go through, everything else is "offline" unless a handler is given. */
export function installOfflineFetch(externalHandler) {
  globalThis.fetch = (url, options) => {
    const href = String(url);
    if (href.startsWith('http://127.0.0.1')) return realFetch(url, options);
    if (externalHandler) return externalHandler(href, options);
    return Promise.reject(new TypeError(`Network disabled in tests: ${href}`));
  };
}

export async function startTestServer({ seed = true } = {}) {
  installOfflineFetch();
  const db = await openDatabase(':memory:');
  if (seed) await seedDatabase(db, { quiet: true });
  const app = createApp({ db, logRequests: false });
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    db,
    baseUrl,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      db.close();
      globalThis.fetch = realFetch;
    },
  };
}

/**
 * A tiny API client that remembers its session cookie, like a browser.
 * `client.post('/api/bookings', body)` → { status, body, headers }
 */
export function createClient(baseUrl) {
  let cookie = '';
  async function request(method, path, body, extraHeaders = {}) {
    const response = await realFetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...extraHeaders,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await response.text();
    let parsed = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // not JSON (e.g. the CSV export); keep the text
    }
    return { status: response.status, body: parsed, headers: response.headers };
  }
  return {
    get: (path, headers) => request('GET', path, undefined, headers),
    post: (path, body, headers) => request('POST', path, body ?? {}, headers),
    put: (path, body) => request('PUT', path, body),
    patch: (path, body) => request('PATCH', path, body),
    delete: (path) => request('DELETE', path),
    /** A download (the Excel export): the raw bytes, not text. */
    async getBytes(path) {
      const response = await realFetch(`${baseUrl}${path}`, { headers: cookie ? { Cookie: cookie } : {} });
      return { status: response.status, bytes: Buffer.from(await response.arrayBuffer()), headers: response.headers };
    },
    async login(email, password) {
      const result = await request('POST', '/api/auth/login', { email, password });
      if (result.status !== 200) throw new Error(`login failed for ${email}: ${result.status} ${JSON.stringify(result.body)}`);
      return result.body.user;
    },
  };
}

export const DEMO = {
  owner: ['owner@baybay.test', 'owner1234'],
  staff: ['staff@baybay.test', 'staff1234'],
  guest: ['guest@example.com', 'guest1234'],
};
