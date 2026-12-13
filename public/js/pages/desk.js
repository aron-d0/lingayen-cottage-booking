import { get, query } from '../api.js';
import { initPage } from '../layout.js';
import { $, field, formatDate, formatDateTime, h, peso, showEmpty, showError, showLoading, stayRange, statusBadge, todayManila } from '../ui.js';

// Front desk: who checks in, checks out and is staying today, plus a
// searchable list of every booking, newest booking first.

await initPage({ roles: ['staff', 'owner'] });
const main = $('main');
const PAGE_SIZE = 20;
// Cancelled, no-show and expired bookings owe nothing; showing their "balance" in red would mislead.
const isClosed = (booking) => ['cancelled', 'no_show', 'expired'].includes(booking.status);
// Made today (Manila time): marked New so fresh bookings stand out.
const manilaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' });
const isToday = (iso) => Boolean(iso) && manilaDay.format(new Date(iso)) === todayManila();

const board = h('div', { class: 'today-board' });
const tableHost = h('div');
const pager = h('div', { class: 'pager' });

const q = h('input', { type: 'search', name: 'q', placeholder: 'Reference, guest name, email or unit' });
const status = h(
  'select',
  { name: 'status' },
  h('option', { value: '' }, 'Any status'),
  [
    ['pending', 'Awaiting down payment'],
    ['confirmed', 'Confirmed'],
    ['checked_in', 'Checked in'],
    ['checked_out', 'Checked out'],
    ['cancelled', 'Cancelled'],
    ['no_show', 'No-show'],
    ['expired', 'Expired'],
  ].map(([value, label]) => h('option', { value }, label)),
);
const from = h('input', { type: 'date', name: 'from' });
const to = h('input', { type: 'date', name: 'to' });
const filters = h(
  'form',
  { class: 'toolbar', role: 'search' },
  h('div', { class: 'grow' }, field('Search', q)),
  field('Status', status),
  field('Staying from', from),
  field('to', to),
);

const subtitle = h('p');
main.append(
  h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Front desk'), subtitle)),
  board,
  h(
    'section',
    { class: 'card' },
    h('div', { class: 'card-title' }, h('h2', {}, 'All bookings'), h('small', {}, 'Newest booking first')),
    filters,
    tableHost,
    pager,
  ),
);

function miniList(title, bookings, emptyText, amountKey) {
  return h(
    'section',
    { class: 'card' },
    h('div', { class: 'card-title' }, h('h3', {}, title), h('span', { class: 'count-pill' }, String(bookings.length))),
    bookings.length
      ? h(
          'ul',
          { class: 'mini-list' },
          bookings.map((booking) =>
            h(
              'li',
              {},
              h(
                'span',
                {},
                h('a', { href: `/booking?id=${booking.id}` }, `${booking.unit.code} · ${booking.guest.name}`),
                h('br'),
                h('small', {}, `${booking.reference} · ${stayRange(booking.checkIn, booking.checkOut)}`),
              ),
              h('span', { class: 'nowrap' }, amountKey(booking)),
            ),
          ),
        )
      : h('p', { class: 'muted' }, emptyText),
  );
}

async function loadBoard() {
  showLoading(board, 3);
  try {
    const data = await get('/api/reports/today');
    subtitle.textContent = `${formatDate(data.today)} · ${data.inHouse.length} units occupied · ${data.awaitingPayment} bookings awaiting a down payment`;
    board.removeAttribute('aria-busy');
    const due = (booking) =>
      booking.balance > 0 ? h('span', { class: 'money money-due' }, `${peso(booking.balance)} due`) : statusBadge('paid', 'Paid');
    board.replaceChildren(
      // Bookings whose check-in date is today and are not checked in yet: open one and press Check in.
      miniList('Checking in today', data.arrivals, 'No check-ins due today.', (booking) => statusBadge(booking.status, booking.statusLabel)),
      // Guests checked in whose check-out date is today (or already passed).
      miniList('Checking out today', data.departures, 'No check-outs due today.', due),
      miniList('Staying now', data.inHouse, 'No guests checked in.', due),
    );
  } catch (error) {
    showError(board, error, loadBoard);
  }
}

let offset = 0;

async function loadTable() {
  showLoading(tableHost, 1);
  try {
    const filtersQuery = { q: q.value.trim(), status: status.value, from: from.value, to: to.value, sort: 'newest', limit: PAGE_SIZE, offset };
    const { bookings, total } = await get(`/api/bookings${query(filtersQuery)}`);
    if (!bookings.length) {
      showEmpty(tableHost, 'No bookings match', 'Try a different search or clear the filters.');
      pager.replaceChildren();
      return;
    }
    tableHost.removeAttribute('aria-busy');
    tableHost.replaceChildren(
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'responsive' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              ['Booked', 'Reference', 'Unit', 'Guest', 'Stay', 'Status'].map((label) => h('th', {}, label)),
              h('th', { class: 'num' }, 'Total'),
              h('th', { class: 'num' }, 'Balance'),
            ),
          ),
          h(
            'tbody',
            {},
            bookings.map((booking) =>
              h(
                'tr',
                {},
                h(
                  'td',
                  { 'data-label': 'Booked', class: 'nowrap' },
                  formatDateTime(booking.createdAt),
                  isToday(booking.createdAt) ? [' ', h('span', { class: 'badge badge-new' }, 'New')] : [],
                ),
                h('td', { 'data-label': 'Reference' }, h('a', { href: `/booking?id=${booking.id}` }, booking.reference)),
                h('td', { 'data-label': 'Unit' }, `${booking.unit.code} ${booking.unit.name}`),
                h('td', { 'data-label': 'Guest' }, booking.guest.name),
                h('td', { 'data-label': 'Stay', class: 'nowrap' }, stayRange(booking.checkIn, booking.checkOut)),
                h('td', { 'data-label': 'Status' }, statusBadge(booking.status, booking.statusLabel)),
                h('td', { class: 'num', 'data-label': 'Total' }, peso(booking.totalAmount)),
                isClosed(booking)
                  ? h('td', { class: 'num muted', 'data-label': 'Balance' }, '—')
                  : h('td', { class: `num${booking.balance > 0 ? ' money-due' : ''}`, 'data-label': 'Balance' }, peso(booking.balance)),
              ),
            ),
          ),
        ),
      ),
    );
    const prev = h(
      'button',
      { class: 'btn btn-secondary btn-sm', type: 'button', disabled: offset === 0, onclick: () => ((offset -= PAGE_SIZE), loadTable()) },
      '← Newer',
    );
    const next = h(
      'button',
      {
        class: 'btn btn-secondary btn-sm',
        type: 'button',
        disabled: offset + PAGE_SIZE >= total,
        onclick: () => ((offset += PAGE_SIZE), loadTable()),
      },
      'Older →',
    );
    pager.replaceChildren(
      h('span', {}, `${offset + 1}–${Math.min(offset + PAGE_SIZE, total)} of ${total}`),
      h('div', { class: 'btn-row' }, prev, next),
    );
  } catch (error) {
    showError(tableHost, error, loadTable);
  }
}

// Search as you type, but wait for a pause so each keystroke isn't a request.
let typingTimer;
filters.addEventListener('input', () => {
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    offset = 0;
    loadTable();
  }, 300);
});
filters.addEventListener('submit', (event) => event.preventDefault());

loadBoard();
loadTable();
