import { after, before } from 'node:test';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { runBookingContract } from '../testing/bookingContract.js';
import { addDays, todayInManila } from '../src/utils/dates.js';

// Runs the SAME booking contract as test/booking-contract.test.js, but
// against the unreviewed AI version in this folder. Run it with:
//
//   npm run test:slop
//
// It is expected to FAIL most tests; that is the point of the comparison.
// It is named .spec.js (not .test.js) so the normal `npm test` never picks it up.

const port = 4100 + Math.floor(Math.random() * 800);
let child;

before(async () => {
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(import.meta.dirname),
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  // Wait until the slop server answers.
  for (let i = 0; i < 50; i += 1) {
    try {
      await fetch(`http://127.0.0.1:${port}/api/cottages`);
      return;
    } catch {
      await sleep(100);
    }
  }
  throw new Error('The AI-slop server did not start.');
});

after(() => child?.kill());

async function post(urlPath, body) {
  const response = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

runBookingContract('AI slop (unreviewed one-shot version)', () => ({
  post,
  unitId: 1, // "Deluxe Beach Cottage", capacity 6 in the slop data
  capacity: 6,
  day: (n) => addDays(todayInManila(), n),
}));
