import { exportBookingsXlsx } from '../services/bookingWorkbook.js';
import { exportBookingsCsv, getSummary, getToday } from '../services/reportService.js';
import { getStats } from '../services/statsService.js';
import { addDays, todayInManila } from '../utils/dates.js';
import { badRequest } from '../utils/httpError.js';

/** Default report window: the current month, 1st to the 1st of next month. */
function monthWindow(today) {
  const from = `${today.slice(0, 7)}-01`;
  const [year, month] = today.split('-').map(Number);
  const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  return { from, to: nextMonth };
}

function reportRange(query) {
  const defaults = monthWindow(todayInManila());
  const from = query.from ?? defaults.from;
  // The "to" a person picks is the last day they want included; reports
  // work with an exclusive end, like a check-out date, so add one day.
  const to = query.to ? addDays(query.to, 1) : defaults.to;
  if (to <= from) throw badRequest('The end date must be on or after the start date.');
  if (to > addDays(from, 366)) throw badRequest('Reports can cover up to one year at a time.');
  return { from, to };
}

export async function summary(req, res) {
  res.json(await getSummary(req.db, reportRange(req.valid.query)));
}

export async function today(req, res) {
  res.json(await getToday(req.db));
}

export async function stats(req, res) {
  res.json(await getStats(req.db, req.valid.query));
}

/** "Dec 19, 2026, 4:30 PM": when the file was made, in Manila time, for its subtitle. */
const manilaNow = () =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date());

export async function exportXlsx(req, res) {
  const { filePath } = await exportBookingsXlsx(req.db, reportRange(req.valid.query), manilaNow());
  res.download(filePath);
}

export async function exportCsv(req, res) {
  const { filePath } = await exportBookingsCsv(req.db, reportRange(req.valid.query));
  res.download(filePath);
}
