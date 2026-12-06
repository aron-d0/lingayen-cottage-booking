import { get, query } from '../api.js';
import { unitArt } from '../art.js';
import { initPage } from '../layout.js';
import {
  $,
  addDays,
  field,
  formatShortDate,
  h,
  nightsLabel,
  peso,
  showEmpty,
  showError,
  showFormErrors,
  clearFormErrors,
  showLoading,
  stayRange,
  todayManila,
  withBusy,
} from '../ui.js';

// Home: the guest's main screen. Search dates → see which cottages and
// rooms are free and what the stay costs, before signing up for anything.

const user = await initPage();
const main = $('main');
const today = todayManila();

/** Default dates: the coming Saturday, one night: the most common request. */
function nextSaturday() {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return addDays(today, (6 - weekday + 7) % 7 || 7);
}

const url = new URLSearchParams(window.location.search);
const initial = {
  checkIn: url.get('checkIn') ?? nextSaturday(),
  checkOut: url.get('checkOut') ?? addDays(url.get('checkIn') ?? nextSaturday(), 1),
  guests: url.get('guests') ?? '4',
  kind: url.get('kind') ?? '',
};

const checkIn = h('input', { type: 'date', name: 'checkIn', value: initial.checkIn, min: today, required: true });
const checkOut = h('input', { type: 'date', name: 'checkOut', value: initial.checkOut, min: addDays(today, 1), required: true });
const guests = h('input', { type: 'number', name: 'guests', value: initial.guests, min: '1', max: '40', inputmode: 'numeric', required: true });
const kind = h(
  'select',
  { name: 'kind' },
  h('option', { value: '' }, 'Cottages & rooms'),
  h('option', { value: 'cottage', selected: initial.kind === 'cottage' }, 'Day-use cottages'),
  h('option', { value: 'room', selected: initial.kind === 'room' }, 'Overnight rooms'),
);
const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Check availability');
const form = h('form', { class: 'search-panel', novalidate: true, 'aria-label': 'Search for a stay' }, [
  field('Check-in', checkIn),
  field('Check-out', checkOut),
  field('Guests', guests),
  field('Type', kind),
  submit,
]);

// Keep check-out after check-in as the guest changes dates.
checkIn.addEventListener('change', () => {
  checkOut.min = addDays(checkIn.value, 1);
  if (checkOut.value <= checkIn.value) checkOut.value = addDays(checkIn.value, 1);
});

const resultsHeading = h('h2', {}, 'Available on your dates');
const resultsNote = h('div');
const results = h('div', { class: 'results', 'aria-live': 'polite' });
const forecast = h('div', { class: 'forecast', 'aria-live': 'polite' });

main.append(
  h(
    'section',
    { class: 'intro' },
    h(
      'div',
      {},
      h('h1', {}, 'Your cottage on Lingayen Beach, confirmed in minutes'),
      h(
        'p',
        {},
        "See what's free on your dates and the exact price per night, then pay a 30% down payment to lock it in. No more waiting on chat replies, and no double bookings.",
      ),
    ),
    h(
      'p',
      { class: 'rates-note' },
      'Cottages are day-use, priced per day. Rooms are overnight, priced per night. Weekends are +20% and Philippine holidays +30%.',
      user ? null : ' You can browse without an account.',
    ),
  ),
  form,
  h('section', { class: 'stack', 'aria-labelledby': 'results-heading' }, h('div', { class: 'card-title' }, resultsHeading, resultsNote), results),
  h(
    'section',
    { class: 'stack', 'aria-label': 'Beach weather' },
    h('div', { class: 'card-title' }, h('h2', {}, 'Beach outlook this week'), h('small', {}, 'Lingayen Gulf · forecast by Open-Meteo')),
    forecast,
  ),
);
resultsHeading.id = 'results-heading';

function unitCard(entry, stay) {
  const { unit } = entry;
  const link = `/unit${query({ id: unit.id, checkIn: stay.checkIn, checkOut: stay.checkOut, guests: stay.guests })}`;
  return h(
    'article',
    { class: `unit-card${entry.available ? '' : ' unavailable'}` },
    unitArt(unit.kind),
    h(
      'div',
      { class: 'top' },
      h('div', {}, h('div', { class: 'code' }, unit.code), h('h3', {}, unit.name)),
      entry.available ? null : h('span', { class: 'badge badge-cancelled' }, 'Booked'),
    ),
    h(
      'div',
      { class: 'facts' },
      h('span', {}, `Up to ${unit.capacity} guests`),
      h('span', {}, `${peso(unit.baseRate)} / ${unit.kind === 'cottage' ? 'day' : 'night'} on weekdays`),
    ),
    h('div', { class: 'facts' }, unit.amenities.slice(0, 3).join(' · ')),
    h(
      'div',
      { class: 'price' },
      h('div', {}, h('small', {}, `${nightsLabel(entry.nights, unit.kind)} total`), h('br'), h('strong', { class: 'money' }, peso(entry.total))),
      entry.available
        ? h('a', { class: 'btn btn-primary btn-sm', href: link }, 'View & book')
        : h('a', { class: 'btn btn-secondary btn-sm', href: link }, 'See other dates'),
    ),
  );
}

async function search() {
  clearFormErrors(form);
  const stay = { checkIn: checkIn.value, checkOut: checkOut.value, guests: guests.value, kind: kind.value };
  history.replaceState(null, '', `/${query(stay)}`);
  showLoading(results, 6);
  resultsNote.replaceChildren();
  try {
    const data = await get(`/api/units/search${query(stay)}`);
    const free = data.results.filter((entry) => entry.available).length;
    resultsHeading.textContent = `${free} of ${data.results.length} free for ${stayRange(data.checkIn, data.checkOut)}`;

    const notes = [];
    if (data.surchargedNights.length) {
      notes.push(
        data.surchargedNights
          .map((night) => `${formatShortDate(night.date)}: ${night.type === 'holiday' ? night.label : 'weekend'} rate`)
          .join(' · '),
      );
    }
    if (data.holidaysDegraded) notes.push('Live holiday data is unavailable, so only fixed-date holidays are priced in.');
    resultsNote.replaceChildren(...notes.map((text) => h('small', {}, text)));

    if (data.results.length === 0) {
      showEmpty(results, 'Nothing fits that group size', 'Our biggest pavilion takes 20 guests. Try fewer guests, or book two units.');
      return;
    }
    results.removeAttribute('aria-busy');
    results.replaceChildren(...data.results.map((entry) => unitCard(entry, stay)));
  } catch (error) {
    if (error.status === 400) {
      showFormErrors(form, error);
      showEmpty(results, 'Check your dates', error.message);
    } else {
      showError(results, error, search);
    }
  }
}

async function loadForecast() {
  showLoading(forecast, 7);
  try {
    const data = await get('/api/weather');
    forecast.removeAttribute('aria-busy');
    forecast.replaceChildren(
      ...data.days.map((day) =>
        h(
          'div',
          { class: 'day' },
          h('strong', {}, formatShortDate(day.date)),
          h('div', { class: 'temp' }, `${day.tempMax}°`),
          h('div', { class: 'muted' }, day.summary),
          h('div', { class: 'muted' }, `Rain ${day.rainChance}% · Wind ${day.windKph} km/h`),
          h('span', { class: `outlook outlook-${day.outlook}` }, { good: 'Good beach day', fair: 'So-so', poor: 'Stay dry' }[day.outlook]),
        ),
      ),
    );
    if (data.stale) forecast.after(h('small', {}, 'Showing the last forecast we could get; the weather service is not answering right now.'));
  } catch (error) {
    showError(forecast, error, loadForecast);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  withBusy(submit, search);
});

search();
loadForecast();
