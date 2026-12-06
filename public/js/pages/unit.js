import { get, post, query } from '../api.js';
import { unitArt } from '../art.js';
import { initPage } from '../layout.js';
import {
  $,
  addDays,
  clearFormErrors,
  field,
  formatShortDate,
  h,
  nightsLabel,
  params,
  peso,
  showError,
  showFormErrors,
  showLoading,
  stopPage,
  todayManila,
  withBusy,
} from '../ui.js';

// One unit: details, a two-month availability calendar, and a live price
// quote for the chosen dates. Guests book from here.

const user = await initPage();
const main = $('main');
const today = todayManila();
const unitId = params().get('id');

showLoading(main, 2);

let unit;
try {
  ({ unit } = await get(`/api/units/${encodeURIComponent(unitId ?? '')}`));
} catch (error) {
  showError(main, error);
  await stopPage(); // nothing else on this page can work without the unit
}
document.title = `${unit.name} · Baybay Lingayen`;
main.removeAttribute('aria-busy');
main.replaceChildren(); // clear the loading placeholders

const initialCheckIn = params().get('checkIn') ?? addDays(today, 1);
const checkIn = h('input', { type: 'date', name: 'checkIn', value: initialCheckIn, min: today, required: true });
const checkOut = h('input', {
  type: 'date',
  name: 'checkOut',
  value: params().get('checkOut') ?? addDays(initialCheckIn, 1),
  min: addDays(today, 1),
  required: true,
});
const guests = h('input', {
  type: 'number',
  name: 'guests',
  value: params().get('guests') ?? '2',
  min: '1',
  max: String(unit.capacity),
  inputmode: 'numeric',
  required: true,
});
const notes = h('textarea', { name: 'notes', maxlength: '500', placeholder: 'Arrival time, celebrations, anything we should know' });
const quoteBox = h('div', { 'aria-live': 'polite' });
const bookButton = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Book and pay the down payment');
const form = h('form', { novalidate: true }, [
  h('div', { class: 'form-grid' }, field('Check-in', checkIn), field('Check-out', checkOut), field('Guests', guests, `Up to ${unit.capacity}`)),
  field('Notes for the front desk (optional)', notes),
  quoteBox,
]);

if (!user) {
  form.append(
    h(
      'div',
      { class: 'btn-row' },
      h('a', { class: 'btn btn-primary', href: `/login${query({ next: location.pathname + location.search })}` }, 'Log in to book'),
      h('a', { class: 'btn btn-secondary', href: `/register${query({ next: location.pathname + location.search })}` }, 'Create an account'),
    ),
  );
} else if (user.role === 'guest') {
  form.append(h('div', { class: 'btn-row' }, bookButton));
} else {
  form.append(
    h(
      'p',
      { class: 'notice notice-info' },
      'You are logged in as resort staff. Guests make their own bookings here; their bookings appear on the front desk.',
    ),
  );
}

const calendars = h('div', { class: 'calendars' });

main.append(
  h('p', {}, h('a', { href: `/${query({ checkIn: checkIn.value, checkOut: checkOut.value, guests: guests.value })}` }, '← Back to search')),
  h(
    'div',
    { class: 'split' },
    h(
      'div',
      { class: 'stack' },
      h(
        'section',
        { class: 'card' },
        unitArt(unit.kind),
        h('div', { class: 'code muted' }, `${unit.code} · ${unit.kind === 'cottage' ? 'Day-use cottage' : 'Overnight room'}`),
        h('h1', {}, unit.name),
        h('p', {}, unit.description),
        h('p', { class: 'muted' }, `Up to ${unit.capacity} guests · ${unit.amenities.join(' · ')}`),
        h(
          'p',
          {},
          h('strong', { class: 'money' }, peso(unit.baseRate)),
          ` per ${unit.kind === 'cottage' ? 'day' : 'night'} on weekdays · weekends +20% · holidays +30%`,
        ),
      ),
      h(
        'section',
        { class: 'card', 'aria-label': 'Availability' },
        h('div', { class: 'card-title' }, h('h2', {}, 'Availability')),
        calendars,
        h(
          'div',
          { class: 'legend' },
          h('span', { class: 'l-free' }, 'Free'),
          h('span', { class: 'l-booked' }, 'Booked'),
          h('span', { class: 'l-selected' }, 'Your dates'),
        ),
      ),
    ),
    h('section', { class: 'card', 'aria-label': 'Book this unit' }, h('h2', {}, 'Your stay'), form),
  ),
);

// ---------- Availability calendar ----------
let bookedRanges = [];
const isBooked = (date) => bookedRanges.some((range) => range.checkIn <= date && date < range.checkOut);

function monthGrid(firstOfMonth) {
  const start = new Date(`${firstOfMonth}T00:00:00Z`);
  const title = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(start);
  const daysInMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => h('div', { class: 'dow', 'aria-hidden': 'true' }, day));
  for (let i = 0; i < start.getUTCDay(); i += 1) cells.push(h('div', { class: 'cell empty' }));
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = addDays(firstOfMonth, day - 1);
    const selected = date >= checkIn.value && date < checkOut.value;
    const classes = ['cell', date < today ? 'past' : '', isBooked(date) ? 'booked' : '', selected ? 'selected' : ''].filter(Boolean).join(' ');
    cells.push(h('div', { class: classes, title: `${formatShortDate(date)}${isBooked(date) ? ' · booked' : ''}` }, String(day)));
  }
  return h(
    'div',
    { class: 'month' },
    h('h3', {}, title),
    h('div', { class: 'month-grid', role: 'img', 'aria-label': `${title} availability` }, cells),
  );
}

async function loadCalendar() {
  const firstMonth = `${(checkIn.value || today).slice(0, 7)}-01`;
  const secondMonth = addDays(firstMonth, 32).slice(0, 7) + '-01';
  const end = addDays(secondMonth, 32).slice(0, 7) + '-01';
  try {
    ({ booked: bookedRanges } = await get(`/api/units/${unit.id}/availability${query({ from: firstMonth, to: end })}`));
    calendars.replaceChildren(monthGrid(firstMonth), monthGrid(secondMonth));
  } catch (error) {
    showError(calendars, error, loadCalendar);
  }
}

// ---------- Live quote ----------
let currentQuote = null;
let quoteTimer;

async function loadQuote() {
  clearFormErrors(form);
  currentQuote = null;
  bookButton.disabled = true;
  quoteBox.replaceChildren(h('p', { class: 'muted' }, 'Pricing your stay…'));
  try {
    const { quote } = await get(
      `/api/units/quote${query({ unitId: unit.id, checkIn: checkIn.value, checkOut: checkOut.value, guests: guests.value })}`,
    );
    currentQuote = quote;
    quoteBox.replaceChildren(
      h(
        'ul',
        { class: 'breakdown' },
        quote.breakdown.map((night) =>
          h(
            'li',
            {},
            h('span', {}, formatShortDate(night.date), night.type !== 'regular' ? h('span', { class: `tag tag-${night.type}` }, night.label) : null),
            h('span', { class: 'money' }, peso(night.rate)),
          ),
        ),
      ),
      h(
        'div',
        { class: 'totals' },
        h(
          'div',
          { class: 'grand' },
          h('span', {}, `Total for ${nightsLabel(quote.nights, unit.kind)}`),
          h('span', { class: 'money' }, peso(quote.total)),
        ),
        h('div', {}, h('span', {}, 'Down payment to confirm (30%)'), h('span', { class: 'money money-due' }, peso(quote.downPayment))),
        h('div', {}, h('span', { class: 'muted' }, 'Balance, paid at the resort'), h('span', { class: 'money muted' }, peso(quote.balance))),
      ),
      quote.available
        ? h('p', { class: 'notice notice-info' }, 'These dates are free. Unpaid bookings are held for 24 hours.')
        : h(
            'p',
            { class: 'notice notice-warn', role: 'alert' },
            h('strong', {}, 'Already booked. '),
            'Some of these dates are taken. Pick other dates (booked days are crossed out in the calendar).',
          ),
      // replaceChildren() would print a null as the text "null", so only add this note when it applies.
      ...(quote.holidaysDegraded ? [h('small', {}, 'Live holiday data is unavailable; only fixed-date holidays are priced in.')] : []),
    );
    bookButton.disabled = !quote.available;
  } catch (error) {
    quoteBox.replaceChildren();
    showFormErrors(form, error);
  }
}

function onDatesChanged() {
  if (checkIn.value) {
    checkOut.min = addDays(checkIn.value, 1);
    if (checkOut.value <= checkIn.value) checkOut.value = addDays(checkIn.value, 1);
  }
  history.replaceState(null, '', `/unit${query({ id: unit.id, checkIn: checkIn.value, checkOut: checkOut.value, guests: guests.value })}`);
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(() => {
    loadQuote();
    loadCalendar();
  }, 250);
}
[checkIn, checkOut, guests].forEach((input) => input.addEventListener('change', onDatesChanged));
guests.addEventListener('input', onDatesChanged);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!currentQuote?.available) return;
  withBusy(bookButton, async () => {
    try {
      const { booking } = await post('/api/bookings', {
        unitId: unit.id,
        checkIn: checkIn.value,
        checkOut: checkOut.value,
        guests: Number(guests.value),
        notes: notes.value,
      });
      window.location.href = `/booking${query({ id: booking.id, created: 1 })}`;
    } catch (error) {
      showFormErrors(form, error);
      if (error.status === 409) {
        loadCalendar();
        loadQuote();
      }
    }
  });
});

loadQuote();
loadCalendar();
