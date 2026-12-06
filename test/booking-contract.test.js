import { after, before } from 'node:test';
import { createClient, DEMO, startTestServer } from '../testing/testServer.js';
import { runBookingContract } from '../testing/bookingContract.js';
import { addDays, todayInManila } from '../src/utils/dates.js';

// The engineered booking feature against the shared contract. The
// identical contract runs against the AI-slop version with
// `npm run test:slop`; see ai-slop/README.md for that comparison.

let server;
let guest;
before(async () => {
  server = await startTestServer();
  guest = createClient(server.baseUrl);
  await guest.login(...DEMO.guest);
});
after(() => server.close());

runBookingContract('engineered system', () => ({
  post: (path, body) => guest.post(path, body),
  unitId: 15, // R-01 Seaview Double 1
  capacity: 2,
  day: (n) => addDays(todayInManila(), n),
}));
