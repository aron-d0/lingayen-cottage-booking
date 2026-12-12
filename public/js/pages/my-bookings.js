import { get, query } from '../api.js';
import { initPage } from '../layout.js';
import { $, h, nightsLabel, peso, showEmpty, showError, showLoading, stayRange, statusBadge, todayManila } from '../ui.js';

// A guest's bookings: upcoming first, then past stays (the latest few, with a button for the rest).

const PAST_SHOWN = 6;

await initPage({ roles: ['guest'] });
const main = $('main');
const today = todayManila();

const upcoming = h('div', { class: 'results' });
const past = h('div', { class: 'results' });

main.append(
  h(
    'div',
    { class: 'page-head' },
    h('div', {}, h('h1', {}, 'My bookings'), h('p', {}, 'Pay down payments, change dates on unpaid bookings, or cancel.')),
    h('a', { class: 'btn btn-primary', href: '/' }, 'Book another stay'),
  ),
  h('section', { class: 'stack' }, h('h2', {}, 'Upcoming & current'), upcoming),
  h('section', { class: 'stack' }, h('h2', {}, 'Past & cancelled'), past),
);

function card(booking) {
  return h(
    'article',
    { class: 'unit-card' },
    h(
      'div',
      { class: 'top' },
      h('div', {}, h('div', { class: 'code' }, booking.reference), h('h3', {}, booking.unit.name)),
      statusBadge(booking.status, booking.statusLabel),
    ),
    h(
      'div',
      { class: 'facts' },
      h('span', {}, stayRange(booking.checkIn, booking.checkOut, booking.unit.kind)),
      h('span', {}, nightsLabel(booking.nights, booking.unit.kind)),
      h('span', {}, `${booking.guests} guest${booking.guests === 1 ? '' : 's'}`),
    ),
    h(
      'div',
      { class: 'price' },
      h(
        'div',
        {},
        ...(['cancelled', 'no_show', 'expired'].includes(booking.status)
          ? [h('small', {}, 'Total quoted'), h('br'), h('strong', { class: 'money muted' }, peso(booking.totalAmount))]
          : [
              h('small', {}, booking.status === 'pending' ? 'Down payment due' : booking.balance > 0 ? 'Balance' : 'Fully paid'),
              h('br'),
              h(
                'strong',
                { class: `money${booking.status === 'pending' ? ' money-due' : ''}` },
                peso(booking.status === 'pending' ? booking.downPaymentDue : booking.balance),
              ),
            ]),
      ),
      h('a', { class: 'btn btn-secondary btn-sm', href: `/booking${query({ id: booking.id })}` }, 'Open'),
    ),
  );
}

async function load() {
  showLoading(upcoming, 2);
  showLoading(past, 2);
  try {
    const { bookings } = await get('/api/bookings?limit=200');
    const isUpcoming = (booking) => booking.checkOut >= today && ['pending', 'confirmed', 'checked_in'].includes(booking.status);
    const next = bookings.filter(isUpcoming).sort((a, b) => a.checkIn.localeCompare(b.checkIn));
    const done = bookings.filter((booking) => !isUpcoming(booking));

    if (next.length) {
      upcoming.removeAttribute('aria-busy');
      upcoming.replaceChildren(...next.map(card));
    } else {
      showEmpty(
        upcoming,
        'No upcoming stays',
        'Find a cottage for your next beach day.',
        h('a', { class: 'btn btn-primary', href: '/' }, 'Check availability'),
      );
    }
    if (done.length) {
      past.removeAttribute('aria-busy');
      past.replaceChildren(...done.slice(0, PAST_SHOWN).map(card));
      if (done.length > PAST_SHOWN) {
        const more = h('button', { class: 'btn btn-secondary', type: 'button' }, `Show all ${done.length} past bookings`);
        more.addEventListener('click', () => {
          past.replaceChildren(...done.map(card));
          more.remove();
        });
        past.after(more);
      }
    } else {
      showEmpty(past, 'No past stays yet');
    }
  } catch (error) {
    showError(upcoming, error, load);
    past.replaceChildren();
  }
}

load();
