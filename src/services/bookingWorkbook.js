import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { all } from '../db/client.js';
import { addDays } from '../utils/dates.js';
import { buildWorkbook } from '../utils/xlsx.js';
import { STATUS_LABELS, STAY_STATUSES } from './bookingRules.js';

// The owner's bookings export as a formatted Excel workbook. It follows
// the layout of a well-made school scheduling sheet: a title, a row of
// live counts worked out by formulas, a colour key, a dark header row
// that stays put while you scroll, rows coloured by status, a drop-down
// for the status, and a second sheet that totals the first.
//
// Everything that can be a formula is one (days, balance, every count
// and total), so if the owner corrects a status or an amount in Excel
// the totals and colours follow. The computed results are stored too, so
// file previews that don't recalculate still show the right numbers.

const EXPORT_DIR = path.join(process.cwd(), 'exports');
const FIRST_DATA_ROW = 7; // rows 1–5: title, subtitle, counts, colour key, gap; row 6: header

// Status colours, in the same spirit as the scheduling sheet's legend.
const STATUS_COLOURS = {
  pending: { fill: 'FFFBE4CC', font: 'FFB45E05' },
  confirmed: { fill: 'FFD9E9D3', font: 'FF264E12' },
  checked_in: { fill: 'FFDDEBF6', font: 'FF1F3864' },
  checked_out: { fill: 'FFEFEFEF', font: 'FF595959' },
  cancelled: { fill: 'FFF4CCCC', font: 'FF990000' },
  no_show: { fill: 'FFF4CCCC', font: 'FF990000' },
  expired: { fill: 'FFF3F3F3', font: 'FF999999' },
};
const NOT_OWED = ['cancelled', 'no_show', 'expired']; // a balance on these isn't money the guest still owes
const NAVY = 'FF1F3864';
const PESO = '"₱"#,##0';

const STYLES = {
  title: { font: { bold: true, size: 16, color: NAVY } },
  subtitle: { font: { italic: true, color: 'FF595959' } },
  label: { font: { bold: true } },
  count: { font: { bold: true, color: NAVY }, fill: 'FFF2F2F2', align: { horizontal: 'center' }, border: true },
  countPeso: { font: { bold: true, color: NAVY }, fill: 'FFF2F2F2', numFmt: PESO, align: { horizontal: 'center' }, border: true },
  header: { font: { bold: true, color: 'FFFFFFFF' }, fill: NAVY, align: { vertical: 'center', wrap: true }, border: true },
  text: { border: true },
  number: { border: true, align: { horizontal: 'center' } },
  date: { border: true, numFmt: 'ddd, mmm d, yyyy' },
  peso: { border: true, numFmt: PESO },
  total: { font: { bold: true }, fill: 'FFF2F2F2', border: true },
  totalPeso: { font: { bold: true }, fill: 'FFF2F2F2', numFmt: PESO, border: true },
  percent: { border: true, numFmt: '0.0%' },
  note: { align: { wrap: true, vertical: 'top' } },
  ...Object.fromEntries(
    Object.entries(STATUS_COLOURS).map(([status, colour]) => [
      `legend_${status}`,
      { font: { bold: true, color: colour.font }, fill: colour.fill, align: { horizontal: 'center' }, border: true },
    ]),
  ),
};
const CONDITIONAL = {
  ...Object.fromEntries(
    Object.entries(STATUS_COLOURS).map(([status, colour]) => [`row_${status}`, { fill: colour.fill, font: { color: colour.font } }]),
  ),
  owed: { font: { color: 'FFC00000', bold: true } },
};

/** The bookings that overlap the range, with what each has been paid. Shared by the CSV and Excel exports. */
export function bookingsInRange(db, { from, to }) {
  return all(
    db,
    `SELECT b.reference, b.status, b.check_in, b.check_out, b.nights, b.guests, b.total_amount, b.down_payment,
            u.code AS unit_code, u.name AS unit_name, u.kind AS unit_kind, g.name AS guest_name, g.email AS guest_email,
            COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid'), 0) AS amount_paid
       FROM bookings b JOIN units u ON u.id = b.unit_id JOIN users g ON g.id = b.guest_id
      WHERE b.check_in < ? AND ? < b.check_out
      ORDER BY b.check_in, u.code`,
    [to, from],
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-01" → "Dec 1, 2026". */
const formatShortDate = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;
const unitLabel = (row) => `${row.unit_code} ${row.unit_name}`;
const balanceOf = (row) => (NOT_OWED.includes(row.status) ? 0 : row.total_amount - row.amount_paid);

function bookingsSheet(rows, { from, to, exportedAt }) {
  const last = Math.max(FIRST_DATA_ROW, FIRST_DATA_ROW + rows.length - 1); // never an empty range like A7:A6
  const col = (letter) => `${letter}${FIRST_DATA_ROW}:${letter}${last}`;
  const count = (status) => rows.filter((row) => row.status === status).length;
  const owedLabels = NOT_OWED.map((status) => `B{r}="${STATUS_LABELS[status]}"`).join(',');
  const sum = (pick) => rows.reduce((total, row) => total + pick(row), 0);

  const sheetRows = [];
  sheetRows[0] = { height: 24, cells: [{ value: 'Baybay Lingayen · Bookings', style: 'title' }] };
  sheetRows[1] = [
    {
      value: `Stays overlapping ${formatShortDate(from)} – ${formatShortDate(addDays(to, -1))} · exported ${exportedAt} (Manila time) · ${rows.length} booking${rows.length === 1 ? '' : 's'}`,
      style: 'subtitle',
    },
  ];
  sheetRows[2] = [
    { value: 'Bookings', style: 'label' },
    { formula: `COUNTA(${col('A')})`, value: rows.length, style: 'count' },
    { value: 'Confirmed', style: 'label' },
    { formula: `COUNTIF(${col('B')},"${STATUS_LABELS.confirmed}")`, value: count('confirmed'), style: 'count' },
    { value: 'Awaiting down payment', style: 'label' },
    { formula: `COUNTIF(${col('B')},"${STATUS_LABELS.pending}")`, value: count('pending'), style: 'count' },
    { value: 'Cancelled', style: 'label' },
    { formula: `COUNTIF(${col('B')},"${STATUS_LABELS.cancelled}")`, value: count('cancelled'), style: 'count' },
    { value: 'Paid in', style: 'label' },
    { formula: `SUM(${col('L')})`, value: sum((row) => row.amount_paid), style: 'countPeso' },
    { value: 'Still owed', style: 'label' },
    { formula: `SUM(${col('M')})`, value: sum(balanceOf), style: 'countPeso' },
  ];
  sheetRows[3] = [
    { value: 'Legend:', style: 'label' },
    ...Object.keys(STATUS_COLOURS).map((status) => ({ value: STATUS_LABELS[status], style: `legend_${status}` })),
  ];
  sheetRows[5] = {
    height: 30,
    cells: [
      'Reference',
      'Status',
      'Unit',
      'Type',
      'Guest',
      'Email',
      'Check-in',
      'Check-out',
      'Days',
      'Guests',
      'Total (₱)',
      'Paid (₱)',
      'Balance (₱)',
    ].map((value) => ({
      value,
      style: 'header',
    })),
  };
  rows.forEach((row, i) => {
    const r = FIRST_DATA_ROW + i;
    sheetRows[r - 1] = [
      { value: row.reference, style: 'text' },
      { value: STATUS_LABELS[row.status], style: 'text' },
      { value: unitLabel(row), style: 'text' },
      { value: row.unit_kind === 'cottage' ? 'Cottage' : 'Room', style: 'text' },
      { value: row.guest_name, style: 'text' },
      { value: row.guest_email, style: 'text' },
      { value: row.check_in, date: true, style: 'date' },
      { value: row.check_out, date: true, style: 'date' },
      { formula: `H${r}-G${r}`, value: row.nights, style: 'number' },
      { value: row.guests, style: 'number' },
      { value: row.total_amount, style: 'peso' },
      { value: row.amount_paid, style: 'peso' },
      // A cancelled, no-show or lapsed booking owes nothing more; change the status and this follows.
      { formula: `IF(OR(${owedLabels.replaceAll('{r}', r)}),0,K${r}-L${r})`, value: balanceOf(row), style: 'peso' },
    ];
  });
  if (!rows.length) sheetRows[FIRST_DATA_ROW - 1] = [{ value: 'No bookings overlap this range.', style: 'subtitle' }];

  // Totals under the table. SUBTOTAL skips rows hidden by a filter, so
  // filtering to "Confirmed" or one unit totals just those.
  const totalRow = last + 2;
  sheetRows[totalRow - 1] = [
    { value: 'Shown rows', style: 'total' },
    { formula: `SUBTOTAL(103,${col('A')})`, value: rows.length, style: 'total' },
    ...Array(6).fill({ value: '', style: 'total' }),
    { formula: `SUBTOTAL(109,${col('I')})`, value: sum((row) => row.nights), style: 'total' },
    { formula: `SUBTOTAL(109,${col('J')})`, value: sum((row) => row.guests), style: 'total' },
    { formula: `SUBTOTAL(109,${col('K')})`, value: sum((row) => row.total_amount), style: 'totalPeso' },
    { formula: `SUBTOTAL(109,${col('L')})`, value: sum((row) => row.amount_paid), style: 'totalPeso' },
    { formula: `SUBTOTAL(109,${col('M')})`, value: sum(balanceOf), style: 'totalPeso' },
  ];

  const dataRef = `A${FIRST_DATA_ROW}:M${last}`;
  return {
    name: 'Bookings',
    columns: [18, 22, 24, 11, 22, 30, 17, 17, 8, 13, 12, 12, 13],
    freezeRows: 6,
    autoFilter: `A6:M${last}`,
    merges: ['A1:M1', 'A2:M2'],
    rows: sheetRows,
    conditional: [
      {
        ref: dataRef,
        rules: Object.keys(STATUS_COLOURS).map((status) => ({
          type: 'expression',
          formula: `$B${FIRST_DATA_ROW}="${STATUS_LABELS[status]}"`,
          style: `row_${status}`,
        })),
      },
      { ref: `M${FIRST_DATA_ROW}:M${last}`, rules: [{ type: 'cellIs', operator: 'greaterThan', formula: '0', style: 'owed' }] },
    ],
    validations: rows.length
      ? [
          {
            ref: `B${FIRST_DATA_ROW}:B${last}`,
            list: Object.values(STATUS_LABELS),
            prompt: { title: 'Status', text: 'Pick a status. The row colour and the totals update.' },
          },
        ]
      : [],
  };
}

function perUnitSheet(rows, units) {
  const stayLabels = STAY_STATUSES.map((status) => STATUS_LABELS[status]);
  const last = FIRST_DATA_ROW + Math.max(rows.length, 1) - 1;
  const range = (letter) => `Bookings!$${letter}$${FIRST_DATA_ROW}:$${letter}$${last}`;
  const stats = units.map((unit) => {
    const own = rows.filter((row) => unitLabel(row) === unit.label);
    const stays = own.filter((row) => STAY_STATUSES.includes(row.status));
    return {
      ...unit,
      stays: stays.length,
      days: stays.reduce((total, row) => total + row.nights, 0),
      paid: own.reduce((total, row) => total + row.amount_paid, 0),
    };
  });
  stats.sort((a, b) => b.paid - a.paid || b.days - a.days || a.label.localeCompare(b.label));
  const totalPaid = stats.reduce((total, unit) => total + unit.paid, 0);
  const lastUnitRow = stats.length + 1;

  const sheetRows = [
    {
      height: 30,
      cells: ['Unit', 'Type', 'Stays', 'Days booked', 'Paid in (₱)', 'Share of paid', 'Rank'].map((value) => ({ value, style: 'header' })),
    },
  ];
  stats.forEach((unit, i) => {
    const r = i + 2;
    // A stay is a confirmed, checked-in or checked-out booking; one COUNTIFS per status, added up.
    const byStatus = (fn, extra) =>
      stayLabels.map((label) => `${fn}(${extra ? `${extra},` : ''}${range('C')},$A${r},${range('B')},"${label}")`).join('+');
    sheetRows.push([
      { value: unit.label, style: 'text' },
      { value: unit.kind === 'cottage' ? 'Cottage' : 'Room', style: 'text' },
      { formula: byStatus('COUNTIFS'), value: unit.stays, style: 'number' },
      { formula: byStatus('SUMIFS', range('I')), value: unit.days, style: 'number' },
      { formula: `SUMIFS(${range('L')},${range('C')},$A${r})`, value: unit.paid, style: 'peso' },
      {
        formula: `IF(SUM($E$2:$E$${lastUnitRow})=0,0,E${r}/SUM($E$2:$E$${lastUnitRow}))`,
        value: totalPaid ? unit.paid / totalPaid : 0,
        style: 'percent',
      },
      { formula: `RANK(E${r},$E$2:$E$${lastUnitRow})`, value: stats.filter((other) => other.paid > unit.paid).length + 1, style: 'number' },
    ]);
  });
  sheetRows.push(null, [
    { value: 'All units', style: 'total' },
    { value: '', style: 'total' },
    { formula: `SUM(C2:C${lastUnitRow})`, value: stats.reduce((t, u) => t + u.stays, 0), style: 'total' },
    { formula: `SUM(D2:D${lastUnitRow})`, value: stats.reduce((t, u) => t + u.days, 0), style: 'total' },
    { formula: `SUM(E2:E${lastUnitRow})`, value: totalPaid, style: 'totalPeso' },
    { value: '', style: 'total' },
    { value: '', style: 'total' },
  ]);
  return {
    name: 'Per unit',
    columns: [26, 10, 9, 13, 14, 14, 8],
    freezeRows: 1,
    autoFilter: `A1:G${lastUnitRow}`,
    rows: sheetRows,
    conditional: [{ ref: `E2:E${lastUnitRow}`, rules: [{ type: 'dataBar', color: 'FF0E6B6A' }] }],
  };
}

function readMeSheet({ from, to, exportedAt }) {
  const lines = [
    [{ value: 'Baybay Lingayen · bookings export', style: 'title' }],
    [
      {
        value: `Range: stays overlapping ${formatShortDate(from)} – ${formatShortDate(addDays(to, -1))}. Exported ${exportedAt} (Manila time).`,
        style: 'note',
      },
    ],
    null,
    [{ value: 'Bookings sheet', style: 'label' }],
    [{ value: 'One row per booking. The row colour follows the Status column (see the legend in row 4).', style: 'note' }],
    [{ value: 'Days = Check-out − Check-in. Balance = Total − Paid, or 0 for cancelled, no-show and lapsed bookings.', style: 'note' }],
    [{ value: 'Row 3 counts and totals the whole table. "Shown rows" under the table totals only the rows a filter leaves showing.', style: 'note' }],
    [{ value: 'Change a status with its drop-down: the colour, the balance and every total update by themselves.', style: 'note' }],
    null,
    [{ value: 'Per unit sheet', style: 'label' }],
    [
      {
        value: 'Each cottage and room, ranked by money paid in. Stays and days count confirmed, checked-in and checked-out bookings only.',
        style: 'note',
      },
    ],
    [
      {
        value: 'Every number there is a formula reading the Bookings sheet. The bar in "Paid in" shows at a glance which units earn most.',
        style: 'note',
      },
    ],
    null,
    [{ value: 'The same bookings are also on the Front desk page, and the owner page has monthly and yearly stats.', style: 'note' }],
  ];
  return { name: 'Read Me', columns: [110], rows: lines };
}

/** Build the workbook for a range; returns the file's bytes. */
export async function buildBookingsWorkbook(db, { from, to }, exportedAt) {
  const rows = await bookingsInRange(db, { from, to });
  const unitRows = await all(db, 'SELECT code, name, kind, is_active FROM units ORDER BY code');
  const inRange = new Set(rows.map(unitLabel));
  // Every active unit appears, so a unit with no bookings shows up as a zero rather than vanishing.
  const units = unitRows
    .map((unit) => ({ label: `${unit.code} ${unit.name}`, kind: unit.kind, active: unit.is_active === 1 }))
    .filter((unit) => unit.active || inRange.has(unit.label));
  return buildWorkbook({
    title: 'Baybay Lingayen bookings',
    author: 'Baybay Lingayen',
    styles: STYLES,
    conditionalStyles: CONDITIONAL,
    sheets: [bookingsSheet(rows, { from, to, exportedAt }), perUnitSheet(rows, units), readMeSheet({ from, to, exportedAt })],
  });
}

/** Write exports/bookings_<from>_to_<last day>.xlsx (kept as a record, like the CSV) and return its path. */
export async function exportBookingsXlsx(db, { from, to }, exportedAt) {
  const file = await buildBookingsWorkbook(db, { from, to }, exportedAt);
  await mkdir(EXPORT_DIR, { recursive: true });
  const filePath = path.join(EXPORT_DIR, `bookings_${from}_to_${addDays(to, -1)}.xlsx`);
  await writeFile(filePath, file);
  return { filePath };
}
