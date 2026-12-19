import { get, post, query } from '../api.js';
import { photoCredit, unitArt } from '../art.js';
import { initPage } from '../layout.js';
import {
  $,
  addDays,
  clearFormErrors,
  field,
  formatShortDate,
  h,
  daysLabel,
  markField,
  KIND_LABELS,
  params,
  peso,
  showError,
  showFormErrors,
  showLoading,
  stayInputs,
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
// Cottages and rooms are booked the same way: check-in and check-out dates (see stayInputs in ui.js).
const stay = stayInputs({ checkIn: initialCheckIn, checkOut: params().get('checkOut') ?? addDays(initialCheckIn, 1), today });
const dates = () => stay.read();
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
const calendarHint = h('small', { 'aria-live': 'polite' }, 'Click your check-in day, then your check-out day.');
const bookButton = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Book and pay the down payment');
const form = h('form', { novalidate: true }, [
  h('div', { class: 'form-grid' }, ...stay.fields, field('Guests', guests, `Up to ${unit.capacity}`)),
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
  h('p', {}, h('a', { href: `/${query({ ...dates(), guests: guests.value, kind: unit.kind })}` }, '← Back to search')),
  h(
    'div',
    { class: 'split' },
    h(
      'div',
      { class: 'stack' },
      h(
        'section',
        { class: 'card' },
        gallery(unit),
        h('div', { class: 'code muted' }, `${unit.code} · ${KIND_LABELS[unit.kind]}`),
        h('h1', {}, unit.name),
        h('p', {}, unit.description),
        h('p', { class: 'muted' }, `Up to ${unit.capacity} guests · ${unit.amenities.join(' · ')}`),
        h('p', {}, h('strong', { class: 'money' }, peso(unit.baseRate)), ' per day · Philippine holidays +30%'),
        h('p', { class: 'notice notice-info' }, 'Booked by date: charged per day from check-in up to the check-out day, which is not charged.'),
      ),
      h(
        'section',
        { class: 'card', 'aria-label': 'Availability' },
        h('div', { class: 'card-title' }, h('h2', {}, 'Availability'), calendarHint),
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

// ---------- Photo gallery ----------
/** A large photo with thumbnails under it; arrow keys move between photos. The drawing if there are none. */
function gallery(unit) {
  if (!unit.photos.length) return unitArt(unit.kind);
  let current = 0;
  const main = h('img', { class: 'gallery-main', width: '1200', height: '800', decoding: 'async' });
  const credit = h('div', { class: 'gallery-credit', 'aria-live': 'polite' });
  const thumbs = unit.photos.map((photo, index) =>
    h(
      'button',
      {
        type: 'button',
        class: 'gallery-thumb',
        'aria-label': `Photo ${index + 1} of ${unit.photos.length}: ${photo.alt}`,
        onclick: () => show(index),
      },
      h('img', { src: photo.small, alt: '', width: '540', height: '360', loading: 'lazy' }),
    ),
  );
  function show(index) {
    current = (index + unit.photos.length) % unit.photos.length;
    const photo = unit.photos[current];
    main.src = photo.src;
    main.alt = photo.alt;
    credit.replaceChildren(photoCredit(photo));
    thumbs.forEach((thumb, i) => thumb.setAttribute('aria-pressed', String(i === current)));
  }
  const wrap = h(
    'figure',
    { class: 'gallery', 'aria-label': `Photos of ${unit.name}` },
    main,
    unit.photos.length > 1 ? h('div', { class: 'gallery-thumbs' }, thumbs) : null,
    credit,
  );
  wrap.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      show(current + (event.key === 'ArrowRight' ? 1 : -1));
      thumbs[current]?.focus();
    }
  });
  show(0);
  return wrap;
}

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
    const { checkIn, checkOut } = dates();
    const selected = date >= checkIn && date < checkOut;
    const classes = ['cell', date < today ? 'past' : '', isBooked(date) ? 'booked' : '', selected ? 'selected' : ''].filter(Boolean).join(' ');
    const label = `${formatShortDate(date)}${isBooked(date) ? ' · booked' : ''}`;
    if ((date >= today && !isBooked(date)) || canCheckOutOn(date)) {
      // A free day is a button: the first click picks check-in, the next picks check-out.
      // A booked day can still be the check-out day, since that day isn't used.
      const action = canCheckOutOn(date) ? 'Check out on' : 'Check in on';
      const pick = h('button', { type: 'button', class: classes, title: `${action} ${label}`, 'aria-pressed': String(selected) }, String(day));
      pick.addEventListener('click', () => chooseDate(date));
      cells.push(pick);
    } else {
      cells.push(h('div', { class: classes, title: label }, String(day)));
    }
  }
  return h(
    'div',
    { class: 'month' },
    h('h3', {}, title),
    h('div', { class: 'month-grid', role: 'group', 'aria-label': `${title} availability` }, cells),
  );
}

// After a check-in day is clicked, the next click on a later day sets the check-out day.
let pickingCheckOut = false;

/** Can `date` end the stay that starts at the chosen check-in, with no booked day in between? */
function canCheckOutOn(date) {
  const { checkIn } = dates();
  if (!pickingCheckOut || !checkIn || date <= checkIn) return false;
  for (let day = checkIn; day < date; day = addDays(day, 1)) if (isBooked(day)) return false;
  return true;
}

/** Put a date picked in the calendar into the form, as if the guest had typed it. */
function setInput(input, date) {
  input.value = date;
  input.dispatchEvent(new Event('change')); // keeps check-out after check-in, then re-prices
}

function chooseDate(date) {
  const [start, end] = stay.inputs;
  if (canCheckOutOn(date)) {
    setInput(end, date);
    pickingCheckOut = false;
  } else {
    setInput(start, date);
    pickingCheckOut = true;
  }
  calendarHint.textContent = pickingCheckOut ? 'Now click your check-out day.' : 'Click your check-in day, then your check-out day.';
}

// Opened without dates (not from a search): start on the first free day, not on a booked one.
let pickedFirstFreeDay = Boolean(params().get('checkIn'));
function moveOffBookedDefault() {
  if (pickedFirstFreeDay) return;
  pickedFirstFreeDay = true;
  let date = dates().checkIn;
  for (let tries = 0; tries < 60 && isBooked(date); tries += 1) date = addDays(date, 1);
  if (date !== dates().checkIn && !isBooked(date)) setInput(stay.inputs[0], date);
}

async function loadCalendar() {
  const firstMonth = `${(dates().checkIn || today).slice(0, 7)}-01`;
  const secondMonth = addDays(firstMonth, 32).slice(0, 7) + '-01';
  const end = addDays(secondMonth, 32).slice(0, 7) + '-01';
  try {
    ({ booked: bookedRanges } = await get(`/api/units/${unit.id}/availability${query({ from: firstMonth, to: end })}`));
    calendars.replaceChildren(monthGrid(firstMonth), monthGrid(secondMonth));
    moveOffBookedDefault();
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
    const { quote } = await get(`/api/units/quote${query({ unitId: unit.id, ...dates(), guests: guests.value })}`);
    currentQuote = quote;
    quoteBox.replaceChildren(
      h(
        'ul',
        { class: 'breakdown' },
        // One line per cottage day or room night, each priced on its own date.
        quote.breakdown.map((line) =>
          h(
            'li',
            {},
            h('span', {}, formatShortDate(line.date), line.type !== 'regular' ? h('span', { class: `tag tag-${line.type}` }, line.label) : null),
            h('span', { class: 'money' }, peso(line.rate)),
          ),
        ),
      ),
      h(
        'div',
        { class: 'totals' },
        h('div', { class: 'grand' }, h('span', {}, `Total for ${daysLabel(quote.nights)}`), h('span', { class: 'money' }, peso(quote.total))),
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
    if (!quote.available) markField(form, 'checkIn', 'Already booked on some of these dates.');
  } catch (error) {
    quoteBox.replaceChildren();
    showFormErrors(form, error);
  }
}

function onDatesChanged() {
  history.replaceState(null, '', `/unit${query({ id: unit.id, ...dates(), guests: guests.value })}`);
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(() => {
    loadQuote();
    loadCalendar();
  }, 250);
}
[...stay.inputs, guests].forEach((input) => input.addEventListener('change', onDatesChanged));
[stay.inputs[1], guests].forEach((input) => input.addEventListener('input', onDatesChanged));

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!currentQuote?.available) return;
  withBusy(bookButton, async () => {
    try {
      const { booking } = await post('/api/bookings', {
        unitId: unit.id,
        ...dates(),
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
