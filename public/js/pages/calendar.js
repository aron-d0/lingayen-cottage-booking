import { get, query } from '../api.js';
import { unitCover } from '../art.js';
import { initPage } from '../layout.js';
import { $, addDays, field, formatDate, h, KIND_LABELS, params, peso, showError, showLoading, todayManila } from '../ui.js';

// The availability calendar: every date with its holiday and how many
// cottages and rooms are still free (month view), or each unit's free and
// booked days side by side (week view). Click a day to see what's free
// and book it. All the counting is done on the server (calendarService.js);
// this page only draws it.

await initPage();
const main = $('main');
const today = todayManila();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- State, kept in the address bar so a link opens the same view ----------
const url = params();
const state = {
  view: url.get('view') === 'week' ? 'week' : 'month',
  date: /^\d{4}-\d{2}-\d{2}$/.test(url.get('date') ?? '') ? url.get('date') : today,
  kind: ['cottage', 'room'].includes(url.get('kind')) ? url.get('kind') : '',
  unitId: /^\d+$/.test(url.get('unitId') ?? '') ? url.get('unitId') : '',
  picked: null,
};

const weekday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const firstOfMonth = (iso) => `${iso.slice(0, 7)}-01`;
function addMonths(iso, n) {
  const date = new Date(`${firstOfMonth(iso)}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + n);
  return date.toISOString().slice(0, 10);
}
/** The days shown: six full weeks around the month, or Sunday to Saturday. */
function range() {
  if (state.view === 'week') {
    const from = addDays(state.date, -weekday(state.date));
    return { from, to: addDays(from, 6) };
  }
  const first = firstOfMonth(state.date);
  const from = addDays(first, -weekday(first));
  return { from, to: addDays(from, 41) };
}
function title() {
  if (state.view === 'month') return `${MONTHS[Number(state.date.slice(5, 7)) - 1]} ${state.date.slice(0, 4)}`;
  const { from, to } = range();
  const [a, b] = [from, to].map((iso) => ({ m: MONTHS[Number(iso.slice(5, 7)) - 1], d: Number(iso.slice(8, 10)), y: iso.slice(0, 4) }));
  return a.m === b.m ? `${a.m} ${a.d} – ${b.d}, ${b.y}` : `${a.m} ${a.d} – ${b.m} ${b.d}, ${b.y}`;
}
function remember() {
  const next = { view: state.view, date: state.date, kind: state.kind || undefined, unitId: state.unitId || undefined };
  history.replaceState(null, '', `/calendar${query(next)}`);
}

// ---------- Page ----------
const heading = h('h2', { class: 'cal-title', 'aria-live': 'polite' });
const viewButtons = ['month', 'week'].map((view) =>
  h('button', { type: 'button', 'aria-pressed': String(state.view === view), onclick: () => setView(view) }, view === 'month' ? 'Month' : 'Week'),
);
const kindSelect = h(
  'select',
  { name: 'kind' },
  h('option', { value: '' }, 'Cottages and rooms'),
  h('option', { value: 'cottage', selected: state.kind === 'cottage' }, 'Cottages'),
  h('option', { value: 'room', selected: state.kind === 'room' }, 'Rooms'),
);
const unitSelect = h('select', { name: 'unitId' }, h('option', { value: '' }, 'Every unit'));
const grid = h('div', { class: 'cal-grid-host', 'aria-live': 'polite' });
const dayPanel = h('section', { class: 'card cal-day', 'aria-live': 'polite', hidden: true });
const note = h(
  'p',
  { class: 'notice notice-warn', hidden: true },
  'Live holiday data is unavailable right now, so only fixed-date holidays are marked.',
);

main.append(
  h(
    'div',
    { class: 'page-head' },
    h(
      'div',
      {},
      h('h1', {}, 'Availability calendar'),
      h(
        'p',
        {},
        'Which cottages and rooms are still free on each date. Philippine public holidays are marked; they cost 30% more. Click a day to book it.',
      ),
    ),
  ),
  h(
    'div',
    { class: 'cal-toolbar' },
    h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onclick: () => go(today) }, 'Today'),
    h(
      'span',
      { class: 'cal-step' },
      h('button', { type: 'button', class: 'cal-arrow', 'aria-label': 'Previous', onclick: () => step(-1) }, '‹'),
      h('button', { type: 'button', class: 'cal-arrow', 'aria-label': 'Next', onclick: () => step(1) }, '›'),
    ),
    heading,
    h('div', { class: 'cal-filters' }, field('Show', kindSelect), field('Unit', unitSelect)),
    h('span', { class: 'cal-views', role: 'group', 'aria-label': 'View' }, viewButtons),
  ),
  note,
  grid,
  h(
    'div',
    { class: 'legend cal-legend' },
    h('span', { class: 'l-free' }, 'Free'),
    h('span', { class: 'l-booked' }, 'Booked'),
    h('span', { class: 'l-holiday' }, 'Holiday (+30%)'),
  ),
  dayPanel,
);

function setView(view) {
  state.view = view;
  load();
}
function go(date) {
  state.date = date;
  load();
}
function step(direction) {
  state.date = state.view === 'week' ? addDays(state.date, 7 * direction) : addMonths(state.date, direction);
  load();
}
kindSelect.addEventListener('change', () => {
  state.kind = kindSelect.value;
  state.unitId = '';
  load();
});
unitSelect.addEventListener('change', () => {
  state.unitId = unitSelect.value;
  load();
});
document.addEventListener('keydown', (event) => {
  if (event.target.closest('input, select, textarea')) return;
  if (event.key === 'ArrowLeft') step(-1);
  if (event.key === 'ArrowRight') step(1);
});

// ---------- Loading ----------
let data = null;
let token = 0;
let unitChoices = [];
async function load() {
  const mine = ++token; // an older, slower answer must not replace a newer one
  remember();
  heading.textContent = title();
  viewButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.textContent.toLowerCase() === state.view)));
  if (!data) showLoading(grid, 1);
  grid.setAttribute('aria-busy', 'true');
  try {
    const result = await get(`/api/calendar${query({ ...range(), kind: state.kind || undefined, unitId: state.unitId || undefined })}`);
    if (mine !== token) return;
    data = result;
    note.hidden = !data.holidaysDegraded;
    await fillUnits();
    grid.removeAttribute('aria-busy');
    grid.replaceChildren(state.view === 'month' ? monthView() : weekView());
    if (state.picked && state.picked >= data.from && state.picked <= data.to) showDay(state.picked);
    else dayPanel.hidden = true;
  } catch (error) {
    if (mine === token) showError(grid, error, load);
  }
}

/** The unit filter lists every unit of the chosen type (loaded once per type). */
let unitsFor = null;
async function fillUnits() {
  if (unitsFor !== state.kind) {
    unitsFor = state.kind;
    unitChoices = (await get(`/api/units${query({ kind: state.kind || undefined })}`)).units;
  }
  unitSelect.replaceChildren(
    h('option', { value: '' }, 'Every unit'),
    ...unitChoices.map((unit) => h('option', { value: String(unit.id), selected: String(unit.id) === state.unitId }, `${unit.code} ${unit.name}`)),
  );
}

const isBooked = (unitId, date) => data.booked.some((range) => range.unitId === unitId && range.checkIn <= date && date < range.checkOut);
const freeOn = (day) => (state.kind ? day.free[state.kind].free : day.free.cottage.free + day.free.room.free);
const totalOn = (day) => (state.kind ? day.free[state.kind].total : day.free.cottage.total + day.free.room.total);

// ---------- Month view ----------
function monthView() {
  const month = state.date.slice(0, 7);
  const single = state.unitId ? data.units[0] : null;
  const cells = data.days.map((day) => {
    const outside = day.date.slice(0, 7) !== month;
    const free = freeOn(day);
    const total = totalOn(day);
    const lines = [];
    if (day.holiday) lines.push(h('span', { class: 'cal-chip holiday', title: `${day.holiday}: holiday rate` }, day.holiday));
    if (!day.past && total) {
      if (single) {
        const booked = isBooked(single.id, day.date);
        lines.push(
          h(
            'span',
            { class: `cal-chip ${booked ? 'booked' : 'free'}` },
            booked ? 'Booked' : `Free · ${peso(day.holiday ? single.holidayRate : single.baseRate)}`,
          ),
        );
      } else if (free === 0) {
        lines.push(h('span', { class: 'cal-chip booked' }, 'Fully booked'));
      } else {
        for (const kind of state.kind ? [state.kind] : ['cottage', 'room']) {
          const count = day.free[kind];
          lines.push(h('span', { class: `cal-count${count.free ? '' : ' none'}` }, `${KIND_LABELS[kind]}s ${count.free}/${count.total}`));
        }
        const meter = h('span', { class: 'cal-meter', 'aria-hidden': 'true' }, h('span'));
        meter.firstChild.style.width = `${Math.round((free / total) * 100)}%`; // through the DOM, which the Content Security Policy allows
        lines.push(meter);
      }
    }
    const label = `${formatDate(day.date)}${day.holiday ? `, ${day.holiday}` : ''}${day.past ? ', past' : `, ${free} of ${total} free`}`;
    const cell = h(
      'button',
      {
        type: 'button',
        class: [
          'cal-cell',
          outside ? 'outside' : '',
          day.past ? 'past' : '',
          day.date === data.today ? 'today' : '',
          day.date === state.picked ? 'picked' : '',
          day.holiday ? 'holiday' : '',
          !day.past && total && free === 0 ? 'full' : '',
        ]
          .filter(Boolean)
          .join(' '),
        'aria-label': label,
        'aria-pressed': String(day.date === state.picked),
        dataset: { date: day.date },
        disabled: day.past,
        onclick: () => pick(day.date),
      },
      h('span', { class: 'num' }, String(Number(day.date.slice(8, 10)))),
      lines,
    );
    return cell;
  });
  return h(
    'div',
    { class: 'cal-month' },
    h(
      'div',
      { class: 'cal-dow' },
      DOW.map((name) => h('span', {}, name)),
    ),
    h('div', { class: 'cal-cells' }, cells),
  );
}

// ---------- Week view: one row per unit, one column per day ----------
function weekView() {
  if (!data.units.length) return h('p', { class: 'state' }, 'No units match this filter.');
  const head = h(
    'tr',
    {},
    h('th', { scope: 'col' }, 'Unit'),
    data.days.map((day) =>
      h(
        'th',
        { scope: 'col', class: `${day.date === data.today ? 'today' : ''}${day.holiday ? ' holiday' : ''}` },
        h('span', { class: 'dow' }, DOW[weekday(day.date)]),
        h('span', { class: 'num' }, String(Number(day.date.slice(8, 10)))),
        day.holiday ? h('span', { class: 'cal-chip holiday' }, day.holiday) : null,
      ),
    ),
  );
  const rows = data.units.map((unit) =>
    h(
      'tr',
      {},
      h(
        'th',
        { scope: 'row' },
        h('a', { href: `/unit${query({ id: unit.id })}` }, `${unit.code} ${unit.name}`),
        h('small', {}, `${KIND_LABELS[unit.kind]} · up to ${unit.capacity}`),
      ),
      data.days.map((day) => {
        if (day.past) return h('td', { class: 'past' }, h('span', { class: 'visually-hidden' }, 'Past'));
        if (isBooked(unit.id, day.date)) return h('td', { class: 'booked' }, 'Booked');
        const price = day.holiday ? unit.holidayRate : unit.baseRate;
        return h(
          'td',
          { class: 'free' },
          h(
            'a',
            {
              href: `/unit${query({ id: unit.id, checkIn: day.date, checkOut: addDays(day.date, 1) })}`,
              'aria-label': `Book ${unit.name} on ${formatDate(day.date)}, ${peso(price)}`,
            },
            peso(price),
          ),
        );
      }),
    ),
  );
  return h('div', { class: 'table-wrap cal-week' }, h('table', {}, h('thead', {}, head), h('tbody', {}, rows)));
}

// ---------- One day: what's free, at that day's price ----------
function pick(date) {
  state.picked = date;
  grid.querySelectorAll('.cal-cell').forEach((cell) => {
    const on = cell.dataset.date === date;
    cell.classList.toggle('picked', on);
    cell.setAttribute('aria-pressed', String(on));
  });
  showDay(date);
  dayPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function showDay(date) {
  const day = data.days.find((entry) => entry.date === date);
  if (!day) return;
  const free = data.units.filter((unit) => !isBooked(unit.id, date));
  const booked = data.units.filter((unit) => isBooked(unit.id, date));
  dayPanel.hidden = false;
  dayPanel.replaceChildren(
    h(
      'div',
      { class: 'card-title' },
      h('h2', {}, formatDate(date)),
      h('small', {}, day.holiday ? `${day.holiday}: holiday rate (+30%)` : `${free.length} of ${data.units.length} free`),
    ),
    free.length
      ? h(
          'div',
          { class: 'cal-free-list' },
          free.map((unit) =>
            h(
              'a',
              { class: 'cal-unit', href: `/unit${query({ id: unit.id, checkIn: date, checkOut: addDays(date, 1) })}` },
              unitCover(unit),
              h(
                'span',
                { class: 'cal-unit-text' },
                h('strong', {}, unit.name),
                h('small', {}, `${unit.code} · ${KIND_LABELS[unit.kind]} · up to ${unit.capacity}`),
                h('span', { class: 'money' }, `${peso(day.holiday ? unit.holidayRate : unit.baseRate)} that day`),
              ),
            ),
          ),
        )
      : h('p', { class: 'state' }, 'Everything is booked on this day. Try the day before or after.'),
    booked.length ? h('p', { class: 'muted cal-booked-list' }, `Booked: ${booked.map((unit) => unit.code).join(', ')}`) : null,
  );
}

load();
