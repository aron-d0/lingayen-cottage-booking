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
  showError,
  showLoading,
  statusBadge,
  toast,
  todayManila,
  withBusy,
} from '../ui.js';

// Owner pages: reports (occupancy and income), the unit catalog, and
// accounts. Three tabs on one page, each loading its own data.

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
  h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Owner'), h('p', {}, 'How full the resort is, what came in, and who can log in.'))),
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
function initReports() {
  const today = todayManila();
  const from = h('input', { type: 'date', name: 'from', value: `${today.slice(0, 7)}-01` });
  const to = h('input', { type: 'date', name: 'to', value: addDays(addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7) + '-01', -1) });
  const exportLink = h('a', { class: 'btn btn-secondary', download: '' }, 'Export bookings (CSV)');
  const run = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Update');
  const form = h('form', { class: 'toolbar' }, field('From', from), field('To (inclusive)', to), run, exportLink);
  const body = h('div');
  panels.reports.append(form, body);

  async function load() {
    exportLink.href = `/api/reports/bookings.csv${query({ from: from.value, to: to.value })}`;
    showLoading(body, 2);
    try {
      const data = await get(`/api/reports/summary${query({ from: from.value, to: to.value })}`);
      body.removeAttribute('aria-busy');
      const stays = ['confirmed', 'checked_in', 'checked_out'].reduce((sum, status) => sum + (data.bookingsByStatus[status] ?? 0), 0);
      const lost = (data.bookingsByStatus.cancelled ?? 0) + (data.bookingsByStatus.no_show ?? 0) + (data.bookingsByStatus.expired ?? 0);
      const maxIncome = Math.max(1, ...Object.values(data.income.byMethod));

      // Scale the chart to the busiest night so quiet months are still readable; the axis label says so.
      const peak = Math.max(10, ...data.occupancy.byNight.map((night) => night.rate));
      const bars = data.occupancy.byNight.map((night) => {
        const weekday = new Date(`${night.date}T00:00:00Z`).getUTCDay();
        const bar = h('div', {
          class: `bar${weekday === 0 || weekday === 6 ? ' weekend' : ''}`,
          title: `${formatShortDate(night.date)}: ${night.occupied} units (${night.rate}%)`,
        });
        bar.style.height = `${(night.rate / peak) * 100}%`; // set through the DOM, which the Content Security Policy allows
        return bar;
      });

      const hbar = (label, value, max, display) => {
        const fill = h('div', { class: 'fill' });
        fill.style.width = `${(value / max) * 100}%`;
        return h('div', { class: 'hbar' }, h('span', {}, label), h('div', { class: 'track' }, fill), h('span', { class: 'money' }, display));
      };

      body.replaceChildren(
        h(
          'div',
          { class: 'kpis' },
          h(
            'div',
            { class: 'kpi' },
            h('div', { class: 'label' }, 'Occupancy'),
            h('div', { class: 'value' }, `${data.occupancy.rate}%`),
            h('div', { class: 'sub' }, `${data.occupancy.bookedUnitNights} of ${data.occupancy.capacityUnitNights} cottage-days and room-nights`),
          ),
          h(
            'div',
            { class: 'kpi' },
            h('div', { class: 'label' }, 'Income received'),
            h('div', { class: 'value money' }, peso(data.income.total)),
            h('div', { class: 'sub' }, `${data.income.payments} payments`),
          ),
          h(
            'div',
            { class: 'kpi' },
            h('div', { class: 'label' }, 'Stays'),
            h('div', { class: 'value' }, String(stays)),
            h('div', { class: 'sub' }, `${data.bookingsByStatus.pending ?? 0} awaiting down payment`),
          ),
          h(
            'div',
            { class: 'kpi' },
            h('div', { class: 'label' }, 'Cancelled, no-show or expired'),
            h('div', { class: 'value' }, String(lost)),
            h('div', { class: 'sub' }, 'in this period'),
          ),
        ),
        h(
          'div',
          { class: 'split' },
          h(
            'section',
            { class: 'card' },
            h('div', { class: 'card-title' }, h('h2', {}, 'Occupancy by date'), h('small', {}, `busiest date: ${peak}% · darker bars are weekends`)),
            data.occupancy.byNight.length
              ? h('div', { class: 'bar-chart', role: 'img', 'aria-label': `Occupancy per date, averaging ${data.occupancy.rate}%` }, bars)
              : h('p', {}, 'No dates in range.'),
            h(
              'div',
              { class: 'chart-axis' },
              h('span', {}, formatShortDate(data.range.from)),
              h('span', {}, formatShortDate(addDays(data.range.to, -1))),
            ),
          ),
          h(
            'div',
            { class: 'stack' },
            h(
              'section',
              { class: 'card' },
              h('h2', {}, 'Income by method'),
              h(
                'div',
                { class: 'hbars' },
                Object.entries(data.income.byMethod).length
                  ? Object.entries(data.income.byMethod).map(([method, amount]) =>
                      hbar(
                        { cash: 'Cash', gcash: 'GCash (desk)', bank_transfer: 'Bank transfer', online: 'Online' }[method] ?? method,
                        amount,
                        maxIncome,
                        peso(amount),
                      ),
                    )
                  : h('p', { class: 'muted' }, 'No payments in this period.'),
              ),
            ),
            h(
              'section',
              { class: 'card' },
              h('h2', {}, 'Occupancy by type'),
              h(
                'div',
                { class: 'hbars' },
                Object.entries(data.occupancy.byKind).map(([kind, stats]) =>
                  hbar(kind === 'cottage' ? 'Cottages' : 'Rooms', stats.rate, 100, `${stats.rate}%`),
                ),
              ),
            ),
            h(
              'section',
              { class: 'card' },
              h('h2', {}, 'Busiest units'),
              h(
                'ol',
                { class: 'mini-list' },
                data.topUnits.map((unit) =>
                  h(
                    'li',
                    {},
                    h('span', {}, `${unit.code} ${unit.name}`),
                    h('span', {}, `${unit.nights} ${unit.kind === 'cottage' ? 'days' : 'nights'}`),
                  ),
                ),
              ),
            ),
          ),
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
function unitForm(unit) {
  const input = (name, attrs = {}) => h('input', { name, value: unit?.[name] ?? '', ...attrs });
  const kind = h(
    'select',
    { name: 'kind' },
    h('option', { value: 'cottage', selected: unit?.kind === 'cottage' }, 'Cottage (day use)'),
    h('option', { value: 'room', selected: unit?.kind === 'room' }, 'Room (overnight)'),
  );
  const active = h(
    'select',
    { name: 'isActive' },
    h('option', { value: 'true' }, 'Active: guests can book'),
    h('option', { value: 'false', selected: unit && !unit.isActive }, 'Inactive: hidden from guests'),
  );
  return {
    fields: [
      h(
        'div',
        { class: 'form-grid' },
        field('Code', input('code', { maxlength: '12', placeholder: 'C-15' })),
        field('Type', kind, 'Cottages: 8 AM–5 PM, per day. Rooms: per night.'),
      ),
      field('Name', input('name', { maxlength: '60' })),
      h(
        'div',
        { class: 'form-grid' },
        field('Capacity', input('capacity', { type: 'number', min: '1', max: '40' })),
        field('Weekday rate (₱)', input('baseRate', { type: 'number', min: '100', step: '50' }), 'Per day for a cottage, per night for a room'),
      ),
      field('Description', h('textarea', { name: 'description', maxlength: '500' }, unit?.description ?? '')),
      field('Amenities', input('amenities', { value: (unit?.amenities ?? []).join(', ') }), 'Separate with commas'),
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
                ['Code', 'Name', 'Type', 'Capacity'].map((label) => h('th', {}, label)),
                h('th', { class: 'num' }, 'Weekday rate'),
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
                      toast(error.message, { error: true, timeout: 7000 });
                    }
                  });
                });
                return h(
                  'tr',
                  {},
                  h('td', { 'data-label': 'Code' }, unit.code),
                  h('td', { 'data-label': 'Name' }, unit.name),
                  h('td', { 'data-label': 'Type' }, unit.kind),
                  h('td', { 'data-label': 'Capacity' }, String(unit.capacity)),
                  h('td', { class: 'num', 'data-label': 'Weekday rate' }, peso(unit.baseRate)),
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
                      toast(error.message, { error: true });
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
