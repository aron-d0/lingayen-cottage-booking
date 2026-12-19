import { del, get, patch, post, put, query } from '../api.js';
import { initPage } from '../layout.js';
import {
  $,
  addDays,
  confirmDialog,
  field,
  formatShortDate,
  formDialog,
  h,
  peso,
  showEmpty,
  showActionError,
  showError,
  showLoading,
  statusBadge,
  toast,
  todayManila,
  withBusy,
} from '../ui.js';

// Owner pages: reports (monthly and annual stats, occupancy and income,
// the Excel and CSV exports), the unit catalog, and accounts. Three tabs on one page, each loading its own data.

const me = await initPage({ roles: ['owner'] });
const main = $('main');

const panels = { reports: h('section'), units: h('section'), accounts: h('section') };
const tabButtons = Object.keys(panels).map((name) =>
  h(
    'button',
    { type: 'button', role: 'tab', id: `tab-${name}`, 'aria-controls': `panel-${name}`, onclick: () => showTab(name) },
    { reports: 'Reports', units: 'Cottages & rooms', accounts: 'Accounts' }[name],
  ),
);
Object.entries(panels).forEach(([name, panel]) => {
  panel.id = `panel-${name}`;
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', `tab-${name}`);
});

main.append(
  h(
    'div',
    { class: 'page-head' },
    h(
      'div',
      {},
      h('h1', {}, 'Owner'),
      h(
        'p',
        {},
        'Which units sell best each month and year, what came in, and who can log in. Every booking, newest first, is on the ',
        h('a', { href: '/desk' }, 'Front desk'),
        ' page.',
      ),
    ),
  ),
  h('div', { class: 'tabs', role: 'tablist' }, tabButtons),
  ...Object.values(panels),
);

const loaded = new Set();
function showTab(name) {
  for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== name;
  tabButtons.forEach((button) => button.setAttribute('aria-selected', String(button.id === `tab-${name}`)));
  history.replaceState(null, '', `#${name}`);
  if (!loaded.has(name)) {
    loaded.add(name);
    ({ reports: initReports, units: initUnits, accounts: initAccounts })[name]();
  }
}

// ======================= Reports =======================
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function initReports() {
  const statsHost = h('div');
  const rangeHost = h('div');
  panels.reports.append(statsHost, rangeHost);
  initStats(statsHost);
  initRangeReport(rangeHost);
}

/** "+12.5% vs November 2026", coloured; or a plain note when there's nothing to compare with. */
function changeLine(value, previousLabel, unit = '%') {
  if (value === null) return h('div', { class: 'sub' }, `Nothing to compare with in ${previousLabel}`);
  const sign = value > 0 ? '+' : '';
  return h('div', { class: `sub change ${value > 0 ? 'up' : value < 0 ? 'down' : ''}` }, `${sign}${value}${unit} vs ${previousLabel}`);
}

// ---------- Monthly and annual stats ----------
function initStats(host) {
  const today = todayManila();
  let period = 'month';
  let metric = 'days';
  const monthInput = h('input', { type: 'month', name: 'month', value: today.slice(0, 7), max: `${Number(today.slice(0, 4)) + 1}-12` });
  const thisYear = Number(today.slice(0, 4));
  const yearSelect = h(
    'select',
    { name: 'year' },
    Array.from({ length: 6 }, (_, i) => thisYear + 1 - i).map((year) =>
      h('option', { value: String(year), selected: year === thisYear }, String(year)),
    ),
  );
  const monthField = field('Month', monthInput);
  const yearField = field('Year', yearSelect);
  yearField.hidden = true;
  const periodButtons = ['month', 'year'].map((value) =>
    h(
      'button',
      { type: 'button', 'aria-pressed': String(value === period), onclick: () => setPeriod(value) },
      value === 'month' ? 'Monthly' : 'Annual',
    ),
  );
  const metricButtons = [
    ['days', 'Days booked'],
    ['revenue', 'Revenue'],
  ].map(([value, label]) => h('button', { type: 'button', 'aria-pressed': String(value === metric), onclick: () => setMetric(value) }, label));
  const body = h('div', { 'aria-live': 'polite' });
  host.append(
    h(
      'div',
      { class: 'toolbar stats-toolbar' },
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label' }, 'Stats'),
        h('span', { class: 'segmented', role: 'group', 'aria-label': 'Period' }, periodButtons),
      ),
      monthField,
      yearField,
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label' }, 'Rank units by'),
        h('span', { class: 'segmented', role: 'group', 'aria-label': 'Rank by' }, metricButtons),
      ),
    ),
    body,
  );

  function setPeriod(value) {
    period = value;
    periodButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(['month', 'year'][i] === period)));
    monthField.hidden = period !== 'month';
    yearField.hidden = period !== 'year';
    load();
  }
  function setMetric(value) {
    metric = value;
    metricButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(['days', 'revenue'][i] === metric)));
    if (latest) draw(latest);
  }
  monthInput.addEventListener('change', () => monthInput.value && load());
  yearSelect.addEventListener('change', load);

  let latest = null;
  let token = 0;
  async function load() {
    const mine = ++token;
    showLoading(body, 2);
    try {
      const value = period === 'month' ? monthInput.value : yearSelect.value;
      const data = await get(`/api/reports/stats${query({ period, value })}`);
      if (mine !== token) return;
      latest = data;
      body.removeAttribute('aria-busy');
      draw(data);
    } catch (error) {
      if (mine === token) showError(body, error, load);
    }
  }

  function draw(data) {
    const { totals, change, previous } = data;
    const kpis = h(
      'div',
      { class: 'kpis' },
      h(
        'div',
        { class: 'kpi' },
        h('div', { class: 'label' }, `Revenue · ${data.label}`),
        h('div', { class: 'value money' }, peso(totals.revenue)),
        changeLine(change.revenue, previous.label),
      ),
      h(
        'div',
        { class: 'kpi' },
        h('div', { class: 'label' }, 'Bookings that started'),
        h('div', { class: 'value' }, String(totals.bookings)),
        changeLine(change.bookings, previous.label),
      ),
      h(
        'div',
        { class: 'kpi' },
        h('div', { class: 'label' }, 'Days booked'),
        h('div', { class: 'value' }, String(totals.days)),
        changeLine(change.days, previous.label),
      ),
      h(
        'div',
        { class: 'kpi' },
        h('div', { class: 'label' }, 'Occupancy'),
        h('div', { class: 'value' }, `${totals.occupancy}%`),
        changeLine(change.occupancy, previous.label, ' pts'),
      ),
    );

    // Best sellers: every unit, ranked by the chosen measure, with a bar scaled to the top one.
    const ranked = [...data.units].sort((a, b) => b[metric] - a[metric] || b.days - a.days || a.code.localeCompare(b.code));
    const top = Math.max(1, ...ranked.map((unit) => unit[metric]));
    const rows = ranked.map((unit, index) => {
      const bar = h('span', { class: `rank-bar ${unit.kind}` });
      bar.style.width = `${(unit[metric] / top) * 100}%`; // through the DOM, which the Content Security Policy allows
      return h(
        'li',
        { class: index < 3 && unit[metric] > 0 ? 'top' : '' },
        h('span', { class: 'rank-no' }, String(index + 1)),
        h(
          'span',
          { class: 'rank-name' },
          h('strong', {}, unit.name),
          h('small', {}, `${unit.code} · ${unit.bookings} booking${unit.bookings === 1 ? '' : 's'} · ${unit.occupancy}% occupied`),
        ),
        h('span', { class: 'rank-track', 'aria-hidden': 'true' }, bar),
        h('span', { class: 'rank-value' }, metric === 'revenue' ? peso(unit.revenue) : `${unit.days} day${unit.days === 1 ? '' : 's'}`),
      );
    });
    const ranking = h(
      'section',
      { class: 'card' },
      h(
        'div',
        { class: 'card-title' },
        h('h2', {}, 'Best-selling cottages and rooms'),
        h('small', {}, `${data.label} · by ${metric === 'revenue' ? 'revenue' : 'days booked'}`),
      ),
      h('ol', { class: 'ranking', 'aria-label': `Units ranked by ${metric === 'revenue' ? 'revenue' : 'days booked'}` }, rows),
      h('div', { class: 'legend' }, h('span', { class: 'l-cottage' }, 'Cottage'), h('span', { class: 'l-room' }, 'Room')),
    );

    // Cottages against rooms.
    const kinds = ['cottage', 'room'].map((kind) => {
      const k = totals.byKind[kind];
      const share = totals.revenue ? Math.round((k.revenue / totals.revenue) * 100) : 0;
      return h(
        'div',
        { class: 'kpi' },
        h('div', { class: 'label' }, `${kind === 'cottage' ? 'Cottages' : 'Rooms'} (${k.units})`),
        h('div', { class: 'value money' }, peso(k.revenue)),
        h('div', { class: 'sub' }, `${share}% of revenue · ${k.days} days booked · ${k.occupancy}% occupancy`),
      );
    });
    const split = h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-title' }, h('h2', {}, 'Cottages vs rooms')),
      h('div', { class: 'kpis' }, kinds),
    );

    const parts = [kpis, ranking, split];
    if (data.months) parts.push(monthChart(data));
    body.replaceChildren(...parts);
  }

  load();
}

/** Twelve stacked bars: cottage and room revenue per month. */
function monthChart(data) {
  const peak = Math.max(1, ...data.months.map((month) => month.cottage + month.room));
  const bars = data.months.map((month) => {
    const total = month.cottage + month.room;
    const column = h('div', {
      class: 'month-bar',
      title: `${month.label}: ${peso(total)} (cottages ${peso(month.cottage)}, rooms ${peso(month.room)}) · ${month.days} days booked`,
    });
    const cottage = h('span', { class: 'seg cottage' });
    const room = h('span', { class: 'seg room' });
    cottage.style.height = `${(month.cottage / peak) * 100}%`;
    room.style.height = `${(month.room / peak) * 100}%`;
    column.append(room, cottage);
    return h(
      'div',
      { class: 'month-col' },
      h('span', { class: 'month-total' }, total ? peso(total) : ''),
      column,
      h('span', { class: 'month-label' }, month.label),
    );
  });
  const best = data.months.reduce((a, b) => (b.cottage + b.room > a.cottage + a.room ? b : a));
  return h(
    'section',
    { class: 'card' },
    h(
      'div',
      { class: 'card-title' },
      h('h2', {}, `Revenue by month, ${data.label}`),
      h('small', {}, best.cottage + best.room ? `Best month: ${MONTH_NAMES[Number(best.month.slice(5)) - 1]}` : 'No payments this year yet'),
    ),
    h('div', { class: 'month-chart', role: 'img', 'aria-label': `Revenue per month in ${data.label}; best month ${best.label}` }, bars),
    h('div', { class: 'legend' }, h('span', { class: 'l-cottage' }, 'Cottages'), h('span', { class: 'l-room' }, 'Rooms')),
  );
}

// ---------- Any date range: occupancy by date, and the exports ----------
function initRangeReport(host) {
  const today = todayManila();
  const from = h('input', { type: 'date', name: 'from', value: `${today.slice(0, 7)}-01` });
  const to = h('input', { type: 'date', name: 'to', value: addDays(addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7) + '-01', -1) });
  const excelLink = h('a', { class: 'btn btn-primary', download: '' }, 'Export to Excel');
  const csvLink = h('a', { class: 'btn btn-secondary', download: '' }, 'CSV');
  const run = h('button', { class: 'btn btn-secondary', type: 'submit' }, 'Update');
  const form = h(
    'form',
    { class: 'toolbar' },
    field('From', from),
    field('To (inclusive)', to),
    run,
    h('span', { class: 'grow' }),
    excelLink,
    csvLink,
  );
  const body = h('div');
  host.append(
    h(
      'section',
      { class: 'card' },
      h(
        'div',
        { class: 'card-title' },
        h('h2', {}, 'Any date range'),
        h('small', {}, 'Excel: coloured by status, with live totals and a per-unit sheet. CSV: plain rows for other tools.'),
      ),
      form,
      body,
    ),
  );

  async function load() {
    excelLink.href = `/api/reports/bookings.xlsx${query({ from: from.value, to: to.value })}`;
    csvLink.href = `/api/reports/bookings.csv${query({ from: from.value, to: to.value })}`;
    showLoading(body, 2);
    try {
      const data = await get(`/api/reports/summary${query({ from: from.value, to: to.value })}`);
      body.removeAttribute('aria-busy');
      // Scale the chart to the busiest date so quiet months are still readable; the label says so.
      const peak = Math.max(10, ...data.occupancy.byNight.map((night) => night.rate));
      const bars = data.occupancy.byNight.map((night) => {
        const bar = h('div', { class: 'bar', title: `${formatShortDate(night.date)}: ${night.occupied} units (${night.rate}%)` });
        bar.style.height = `${(night.rate / peak) * 100}%`; // set through the DOM, which the Content Security Policy allows
        return bar;
      });

      // The case asks for an occupancy and income report: these two figures, plus occupancy per date.
      body.replaceChildren(
        h(
          'div',
          { class: 'kpis' },
          h(
            'div',
            { class: 'kpi' },
            h('div', { class: 'label' }, 'Occupancy'),
            h('div', { class: 'value' }, `${data.occupancy.rate}%`),
            h('div', { class: 'sub' }, `${data.occupancy.bookedUnitNights} of ${data.occupancy.capacityUnitNights} days booked across all units`),
          ),
          h(
            'div',
            { class: 'kpi' },
            h('div', { class: 'label' }, 'Income received'),
            h('div', { class: 'value money' }, peso(data.income.total)),
            h('div', { class: 'sub' }, `${data.income.payments} payments`),
          ),
        ),
        h('div', { class: 'card-title' }, h('h3', {}, 'Occupancy by date'), h('small', {}, `scaled to the busiest date: ${peak}%`)),
        data.occupancy.byNight.length
          ? h('div', { class: 'bar-chart', role: 'img', 'aria-label': `Occupancy per date, averaging ${data.occupancy.rate}%` }, bars)
          : h('p', {}, 'No dates in range.'),
        h(
          'div',
          { class: 'chart-axis' },
          h('span', {}, formatShortDate(data.range.from)),
          h('span', {}, formatShortDate(addDays(data.range.to, -1))),
        ),
      );
    } catch (error) {
      showError(body, error, load);
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    withBusy(run, load);
  });
  load();
}

// ======================= Units =======================
// The photo library, loaded once when the first unit form opens.
let photoLibrary = null;
const loadPhotoLibrary = async () => (photoLibrary ??= (await get('/api/units/photos')).photos);

/** Up to 4 photos from the library, in the order clicked; the first is the cover guests see. */
function photoPicker(chosen) {
  const summary = h('div', { class: 'hint', 'aria-live': 'polite' });
  // A hidden input named "photos", so a server error about photos lands under this field.
  const holder = h('input', { type: 'hidden', name: 'photos' });
  const grid = h('div', { class: 'photo-picker' }, h('p', { class: 'muted' }, 'Loading photos…'));
  const describe = () => {
    summary.textContent = chosen.length
      ? `${chosen.length} of 4 chosen. The first one (1) is the cover.`
      : 'No photos: guests see a drawing instead.';
  };
  const draw = () => {
    grid.replaceChildren(
      ...photoLibrary.map((photo) => {
        const position = chosen.indexOf(photo.id);
        const button = h(
          'button',
          {
            type: 'button',
            class: 'photo-option',
            'aria-pressed': String(position >= 0),
            title: photo.alt,
            'aria-label': `${photo.alt}${position >= 0 ? `, photo ${position + 1}` : ''}`,
          },
          h('img', { src: photo.small, alt: '', loading: 'lazy', width: '540', height: '360' }),
          position >= 0 ? h('span', { class: 'photo-order' }, String(position + 1)) : null,
        );
        button.addEventListener('click', () => {
          const at = chosen.indexOf(photo.id);
          if (at >= 0) chosen.splice(at, 1);
          else if (chosen.length < 4) chosen.push(photo.id);
          else return toast('A unit can have up to 4 photos. Remove one first.', { error: true });
          draw();
        });
        return button;
      }),
    );
    describe();
  };
  loadPhotoLibrary()
    .then(draw)
    .catch((error) => grid.replaceChildren(h('p', { class: 'form-error' }, `Couldn't load the photos: ${error.message}`)));
  describe();
  return h('fieldset', { class: 'field photo-field' }, h('legend', { class: 'label' }, 'Photos'), holder, summary, grid);
}

function unitForm(unit) {
  const chosen = (unit?.photos ?? []).map((photo) => photo.id);
  const input = (name, attrs = {}) => h('input', { name, value: unit?.[name] ?? '', ...attrs });
  const kind = h(
    'select',
    { name: 'kind' },
    h('option', { value: 'cottage', selected: unit?.kind === 'cottage' }, 'Cottage'),
    h('option', { value: 'room', selected: unit?.kind === 'room' }, 'Room'),
  );
  const active = h(
    'select',
    { name: 'isActive' },
    h('option', { value: 'true' }, 'Active: guests can book'),
    h('option', { value: 'false', selected: unit && !unit.isActive }, 'Inactive: hidden from guests'),
  );
  return {
    fields: [
      h('div', { class: 'form-grid' }, field('Code', input('code', { maxlength: '12', placeholder: 'C-15' })), field('Type', kind)),
      field('Name', input('name', { maxlength: '60' })),
      h(
        'div',
        { class: 'form-grid' },
        field('Capacity', input('capacity', { type: 'number', min: '1', max: '40' })),
        field('Base rate (₱)', input('baseRate', { type: 'number', min: '100', step: '50' }), 'Charged per day of the stay'),
      ),
      field('Description', h('textarea', { name: 'description', maxlength: '500' }, unit?.description ?? '')),
      field('Amenities', input('amenities', { value: (unit?.amenities ?? []).join(', ') }), 'Separate with commas'),
      photoPicker(chosen),
      field('Status', active),
    ],
    read: (form) => {
      const data = Object.fromEntries(new FormData(form));
      return {
        code: data.code.trim().toUpperCase(),
        name: data.name,
        kind: data.kind,
        capacity: Number(data.capacity),
        baseRate: Number(data.baseRate),
        description: data.description,
        amenities: data.amenities
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        isActive: data.isActive === 'true',
        photos: [...chosen],
      };
    },
  };
}

function initUnits() {
  const host = h('div');
  const add = h('button', { class: 'btn btn-primary', type: 'button' }, 'Add a unit');
  panels.units.append(
    h(
      'div',
      { class: 'toolbar' },
      h('p', { class: 'muted grow' }, "Rate changes apply to new bookings. Units with booking history can't be deleted; set them inactive instead."),
      add,
    ),
    h('section', { class: 'card' }, host),
  );

  const openForm = (unit) => {
    const formParts = unitForm(unit);
    formDialog({
      title: unit ? `Edit ${unit.code}` : 'Add a unit',
      submitLabel: unit ? 'Save' : 'Add unit',
      fields: formParts.fields,
      onSubmit: async (form) => {
        const body = formParts.read(form);
        if (unit) await put(`/api/units/${unit.id}`, body);
        else await post('/api/units', body);
        toast(unit ? 'Unit updated.' : 'Unit added.');
        load();
        return true;
      },
    });
  };
  add.addEventListener('click', () => openForm(null));

  async function load() {
    showLoading(host, 1);
    try {
      const { units } = await get('/api/units?includeInactive=true');
      host.removeAttribute('aria-busy');
      host.replaceChildren(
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
                ['Photo', 'Code', 'Name', 'Type', 'Capacity'].map((label) => h('th', {}, label)),
                h('th', { class: 'num' }, 'Base rate'),
                h('th', {}, 'Status'),
                h('th', {}, h('span', { class: 'visually-hidden' }, 'Actions')),
              ),
            ),
            h(
              'tbody',
              {},
              units.map((unit) => {
                const remove = h('button', { class: 'btn btn-danger btn-sm', type: 'button' }, 'Delete');
                remove.addEventListener('click', async () => {
                  const ok = await confirmDialog({
                    title: `Delete ${unit.code}?`,
                    message: `${unit.name} will be removed from the catalog.`,
                    confirmLabel: 'Delete',
                    danger: true,
                  });
                  if (!ok) return;
                  withBusy(remove, async () => {
                    try {
                      await del(`/api/units/${unit.id}`);
                      toast(`${unit.code} deleted.`);
                      load();
                    } catch (error) {
                      showActionError(remove, error.message); // e.g. has bookings: deactivate instead
                    }
                  });
                });
                return h(
                  'tr',
                  {},
                  h(
                    'td',
                    { 'data-label': 'Photo' },
                    unit.photos[0]
                      ? h('img', { class: 'unit-thumb', src: unit.photos[0].small, alt: unit.photos[0].alt, loading: 'lazy' })
                      : h('span', { class: 'muted' }, 'None'),
                  ),
                  h('td', { 'data-label': 'Code' }, unit.code),
                  h('td', { 'data-label': 'Name' }, unit.name),
                  h('td', { 'data-label': 'Type' }, unit.kind),
                  h('td', { 'data-label': 'Capacity' }, String(unit.capacity)),
                  h('td', { class: 'num', 'data-label': 'Base rate' }, peso(unit.baseRate)),
                  h('td', { 'data-label': 'Status' }, unit.isActive ? statusBadge('checked_in', 'Active') : statusBadge('expired', 'Inactive')),
                  h(
                    'td',
                    { 'data-label': 'Actions' },
                    h(
                      'div',
                      { class: 'btn-row' },
                      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => openForm(unit) }, 'Edit'),
                      remove,
                    ),
                  ),
                );
              }),
            ),
          ),
        ),
      );
    } catch (error) {
      showError(host, error, load);
    }
  }
  load();
}

// ======================= Accounts =======================
function initAccounts() {
  const role = h(
    'select',
    { name: 'role' },
    h('option', { value: '' }, 'All roles'),
    ['owner', 'staff', 'guest'].map((value) => h('option', { value }, value)),
  );
  const q = h('input', { type: 'search', name: 'q', placeholder: 'Name or email' });
  const add = h('button', { class: 'btn btn-primary', type: 'button' }, 'Add staff account');
  const host = h('div');
  const summary = h('small');
  panels.accounts.append(
    h('div', { class: 'toolbar' }, h('div', { class: 'grow' }, field('Search', q)), field('Role', role), add),
    h('section', { class: 'card' }, h('div', { class: 'card-title' }, h('h2', {}, 'Accounts'), summary), host),
  );

  add.addEventListener('click', () =>
    formDialog({
      title: 'Add an account',
      submitLabel: 'Create account',
      fields: [
        field('Full name', h('input', { name: 'name', maxlength: '80' })),
        field('Email', h('input', { name: 'email', type: 'email' })),
        field('Mobile number', h('input', { name: 'phone', type: 'tel', placeholder: '09171234567' })),
        field(
          'Temporary password',
          h('input', { name: 'password', type: 'text', autocomplete: 'off' }),
          'At least 8 characters with a letter and a number. Share it with them privately.',
        ),
        field(
          'Role',
          h(
            'select',
            { name: 'role' },
            h('option', { value: 'staff' }, 'Front desk staff'),
            h('option', { value: 'owner' }, 'Owner'),
            h('option', { value: 'guest' }, 'Guest'),
          ),
        ),
      ],
      onSubmit: async (form) => {
        await post('/api/users', Object.fromEntries(new FormData(form)));
        toast('Account created.');
        load();
        return true;
      },
    }),
  );

  // Edit one account: details, role, and (optional) a new password, typed twice.
  function editAccount(account) {
    const self = account.id === me.id;
    const roleSelect = h(
      'select',
      { name: 'role', disabled: self },
      [
        ['staff', 'Front desk staff'],
        ['owner', 'Owner'],
        ['guest', 'Guest'],
      ].map(([value, label]) => h('option', { value, selected: value === account.role }, label)),
    );
    formDialog({
      title: `Edit ${account.name}`,
      submitLabel: 'Save changes',
      fields: [
        field('Full name', h('input', { name: 'name', maxlength: '80', value: account.name })),
        field('Email', h('input', { name: 'email', type: 'email', value: account.email })),
        field('Mobile number', h('input', { name: 'phone', type: 'tel', placeholder: '09171234567', value: account.phone ?? '' })),
        field('Role', roleSelect, self ? "You can't change your own role." : null),
        h(
          'fieldset',
          { class: 'password-change' },
          h('legend', {}, 'Change password'),
          h('p', { class: 'hint' }, 'Leave both blank to keep the current password. A new one logs this person out of every device.'),
          field(
            'New password',
            h('input', { name: 'password', type: 'password', autocomplete: 'new-password' }),
            'At least 8 characters with a letter and a number.',
          ),
          field('Confirm new password', h('input', { name: 'passwordConfirm', type: 'password', autocomplete: 'new-password' })),
        ),
      ],
      onSubmit: async (form) => {
        const body = Object.fromEntries(new FormData(form));
        if (self) delete body.role;
        const { user } = await patch(`/api/users/${account.id}`, body);
        toast(body.password ? `Saved. ${user.name}'s password was changed.` : 'Account saved.');
        load();
        return true;
      },
    });
  }

  async function load() {
    showLoading(host, 1);
    try {
      const { users, total } = await get(`/api/users${query({ role: role.value, q: q.value.trim(), limit: 200 })}`);
      summary.textContent = `${total} account${total === 1 ? '' : 's'}`;
      if (!users.length) return showEmpty(host, 'No accounts match');
      host.removeAttribute('aria-busy');
      host.replaceChildren(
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
                ['Name', 'Email', 'Mobile', 'Role', 'Status'].map((label) => h('th', {}, label)),
                h('th', {}, h('span', { class: 'visually-hidden' }, 'Actions')),
              ),
            ),
            h(
              'tbody',
              {},
              users.map((account) => {
                const toggle = h(
                  'button',
                  { class: `btn btn-sm ${account.isActive ? 'btn-danger' : 'btn-secondary'}`, type: 'button', disabled: account.id === me.id },
                  account.isActive ? 'Deactivate' : 'Reactivate',
                );
                toggle.addEventListener('click', async () => {
                  if (account.isActive) {
                    const ok = await confirmDialog({
                      title: `Deactivate ${account.name}?`,
                      message: 'They will be logged out right away and cannot log in until reactivated. Their bookings stay on record.',
                      confirmLabel: 'Deactivate',
                      danger: true,
                    });
                    if (!ok) return;
                  }
                  withBusy(toggle, async () => {
                    try {
                      await patch(`/api/users/${account.id}`, { isActive: !account.isActive });
                      toast(account.isActive ? 'Account deactivated.' : 'Account reactivated.');
                      load();
                    } catch (error) {
                      showActionError(toggle, error.message);
                    }
                  });
                });
                const edit = h('button', { class: 'btn btn-sm btn-secondary', type: 'button' }, 'Edit');
                edit.addEventListener('click', () => editAccount(account));
                return h(
                  'tr',
                  {},
                  h('td', { 'data-label': 'Name' }, account.name, account.id === me.id ? ' (you)' : ''),
                  h('td', { 'data-label': 'Email' }, account.email),
                  h('td', { 'data-label': 'Mobile' }, account.phone ?? ''),
                  h('td', { 'data-label': 'Role' }, account.role),
                  h(
                    'td',
                    { 'data-label': 'Status' },
                    account.isActive ? statusBadge('checked_in', 'Active') : statusBadge('cancelled', 'Deactivated'),
                  ),
                  h('td', { 'data-label': 'Actions' }, h('div', { class: 'btn-row' }, edit, toggle)),
                );
              }),
            ),
          ),
        ),
      );
    } catch (error) {
      showError(host, error, load);
    }
  }

  let timer;
  q.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(load, 300);
  });
  role.addEventListener('change', load);
  load();
}

showTab(['reports', 'units', 'accounts'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'reports');
