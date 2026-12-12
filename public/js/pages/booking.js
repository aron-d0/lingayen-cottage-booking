import { del, get, patch, post, put, query } from '../api.js';
import { initPage } from '../layout.js';
import {
  $,
  confirmDialog,
  field,
  formatDate,
  formatDateTime,
  formDialog,
  h,
  nightsLabel,
  params,
  peso,
  showError,
  showFormErrors,
  showLoading,
  STAY,
  stayRange,
  stayInputs,
  lastDayOfUse,
  statusBadge,
  toast,
  todayManila,
  withBusy,
} from '../ui.js';

// One booking, for every role. What you can do here depends on who you
// are and what state the booking is in, and every button maps to one API
// call whose rules the server enforces again (the buttons are only a convenience).

const user = await initPage({ roles: ['guest', 'staff', 'owner'] });
const main = $('main');
const bookingId = params().get('id');
const isStaff = user.role === 'staff' || user.role === 'owner';
const today = todayManila();

const METHOD_LABELS = { cash: 'Cash', gcash: 'GCash (at desk)', bank_transfer: 'Bank transfer', online: 'Online' };
const ACTION_LABELS = {
  'booking.created': 'Booking made',
  'booking.updated': 'Booking changed',
  'booking.status_changed': 'Status changed',
  'payment.received': 'Payment received',
  'booking.deleted': 'Booking deleted',
};

let paymentStatus = { mode: 'simulated' };

async function handleReturnFromCheckout() {
  const paymentId = params().get('payment');
  if (!paymentId) return;
  try {
    const { payment } = await post(`/api/payments/${encodeURIComponent(paymentId)}/sync`);
    if (payment.status === 'paid') toast(`Payment of ${peso(payment.amount)} received. Thank you!`);
    else if (params().get('failed') || payment.status === 'failed') toast('The payment did not go through. You can try again.', { error: true });
    else toast('Your payment is still being confirmed. This page will show it as soon as it arrives.');
  } catch (error) {
    toast(error.message, { error: true });
  }
  history.replaceState(null, '', `/booking${query({ id: bookingId })}`);
}

function summaryCard(booking) {
  return h(
    'section',
    { class: 'card' },
    h('div', { class: 'card-title' }, h('h2', {}, booking.unit.name), statusBadge(booking.status, booking.statusLabel)),
    h(
      'dl',
      { class: 'facts-list' },
      h('dt', {}, 'Reference'),
      h('dd', {}, booking.reference),
      h('dt', {}, 'Unit'),
      h('dd', {}, `${booking.unit.code} · ${STAY[booking.unit.kind].kindLabel.toLowerCase()}`),
      // A cottage is used from 8 AM to 5 PM on each day; a room's guest sleeps over and leaves by noon.
      ...(booking.unit.kind === 'cottage'
        ? [
            h('dt', {}, booking.nights === 1 ? 'Date' : 'Dates'),
            h(
              'dd',
              {},
              booking.nights === 1 ? formatDate(booking.checkIn) : `${formatDate(booking.checkIn)} to ${formatDate(lastDayOfUse(booking.checkOut))}`,
            ),
            h('dt', {}, 'Hours'),
            h('dd', {}, `${STAY.cottage.hours}${booking.nights === 1 ? '' : ', each day'} · day use only`),
          ]
        : [
            h('dt', {}, 'Check-in'),
            h('dd', {}, `${formatDate(booking.checkIn)}, from 2:00 PM`),
            h('dt', {}, 'Check-out'),
            h('dd', {}, `${formatDate(booking.checkOut)}, by 12:00 noon`),
          ]),
      h('dt', {}, 'Length'),
      h('dd', {}, nightsLabel(booking.nights, booking.unit.kind)),
      h('dt', {}, 'Guests'),
      h('dd', {}, `${booking.guests} of ${booking.unit.capacity}`),
      isStaff ? [h('dt', {}, 'Guest'), h('dd', {}, `${booking.guest.name} · ${booking.guest.phone ?? ''} · ${booking.guest.email}`)] : null,
      booking.notes ? [h('dt', {}, 'Notes'), h('dd', {}, booking.notes)] : null,
      booking.cancelReason ? [h('dt', {}, 'Cancel reason'), h('dd', {}, booking.cancelReason)] : null,
      booking.checkedInAt ? [h('dt', {}, 'Checked in'), h('dd', {}, formatDateTime(booking.checkedInAt))] : null,
      booking.checkedOutAt ? [h('dt', {}, 'Checked out'), h('dd', {}, formatDateTime(booking.checkedOutAt))] : null,
    ),
  );
}

function paymentsCard(payments) {
  const rows = payments.map((payment) =>
    h(
      'tr',
      {},
      h('td', { 'data-label': 'Date' }, formatDateTime(payment.paidAt ?? payment.createdAt)),
      h('td', { 'data-label': 'For' }, payment.kind === 'down_payment' ? 'Down payment' : 'Balance'),
      h(
        'td',
        { 'data-label': 'Method' },
        `${METHOD_LABELS[payment.method]}${payment.channel ? ` · ${payment.channel}` : ''}${payment.provider === 'simulated' ? ' (simulated)' : ''}`,
      ),
      h('td', { 'data-label': 'Reference' }, payment.referenceNo),
      h('td', { 'data-label': 'Status' }, statusBadge(payment.status)),
      h('td', { class: 'num', 'data-label': 'Amount' }, peso(payment.amount)),
    ),
  );
  return h(
    'section',
    { class: 'card' },
    h('div', { class: 'card-title' }, h('h2', {}, 'Payments')),
    payments.length
      ? h(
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
                ['Date', 'For', 'Method', 'Reference', 'Status'].map((label) => h('th', {}, label)),
                h('th', { class: 'num' }, 'Amount'),
              ),
            ),
            h('tbody', {}, rows),
          ),
        )
      : h('p', { class: 'muted' }, 'No payments yet.'),
  );
}

function historyCard(history, kind) {
  const describe = (entry) => {
    const details = entry.details ?? {};
    if (entry.action === 'booking.status_changed')
      return `${details.from?.replace('_', ' ')} → ${details.to?.replace('_', ' ')}${details.reason ? ` (${details.reason})` : ''}`;
    if (entry.action === 'payment.received')
      return `${peso(details.amount)} ${details.kind === 'down_payment' ? 'down payment' : 'balance'} via ${METHOD_LABELS[details.method] ?? details.method}${details.channel ? ` · ${details.channel}` : ''}`;
    if (entry.action === 'booking.updated')
      return `${details.to?.checkIn ? stayRange(details.to.checkIn, details.to.checkOut, kind) : 'Dates unchanged'}, ${details.to?.guests} guest${details.to?.guests === 1 ? '' : 's'}`;
    return '';
  };
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, 'History'),
    h(
      'ol',
      { class: 'timeline' },
      history.map((entry) =>
        h(
          'li',
          {},
          h('time', { datetime: entry.at }, `${formatDateTime(entry.at)} · ${entry.actor}`),
          h('strong', {}, ACTION_LABELS[entry.action] ?? entry.action),
          ' ',
          describe(entry),
        ),
      ),
    ),
  );
}

function moneyCard(booking) {
  if (['cancelled', 'no_show', 'expired'].includes(booking.status)) {
    return h(
      'div',
      { class: 'totals' },
      h('div', {}, h('span', {}, 'Total quoted'), h('span', { class: 'money' }, peso(booking.totalAmount))),
      h('div', {}, h('span', {}, 'Paid'), h('span', { class: 'money' }, peso(booking.amountPaid))),
      h(
        'p',
        { class: 'muted' },
        booking.amountPaid > 0 ? 'Nothing more is due. Refunds of payments made are handled at the front desk.' : 'Nothing is due on this booking.',
      ),
    );
  }
  return h(
    'div',
    { class: 'totals' },
    h('div', {}, h('span', {}, 'Total'), h('span', { class: 'money' }, peso(booking.totalAmount))),
    h('div', {}, h('span', {}, 'Paid'), h('span', { class: 'money' }, peso(booking.amountPaid))),
    booking.status === 'pending'
      ? h('div', { class: 'grand' }, h('span', {}, 'Down payment due'), h('span', { class: 'money money-due' }, peso(booking.downPaymentDue)))
      : null,
    h(
      'div',
      { class: booking.status === 'pending' ? '' : 'grand' },
      h('span', {}, 'Balance'),
      h('span', { class: `money${booking.balance > 0 && booking.status !== 'pending' ? ' money-due' : ''}` }, peso(booking.balance)),
    ),
  );
}

// ---------- Actions ----------

async function act(button, task, successMessage) {
  await withBusy(button, async () => {
    try {
      await task();
      if (successMessage) toast(successMessage);
      await load();
    } catch (error) {
      toast(error.message, { error: true });
    }
  });
}

function payOnlineButton(booking) {
  const amount = booking.status === 'pending' ? booking.downPaymentDue : booking.balance;
  const label = booking.status === 'pending' ? `Pay ${peso(amount)} down payment online` : `Pay ${peso(amount)} balance online`;
  const button = h('button', { class: 'btn btn-primary', type: 'button' }, label);
  button.addEventListener('click', () =>
    withBusy(button, async () => {
      try {
        const { checkoutUrl } = await post(`/api/bookings/${booking.id}/checkout`);
        window.location.href = checkoutUrl;
      } catch (error) {
        toast(error.message, { error: true });
      }
    }),
  );
  return [
    button,
    h(
      'p',
      { class: 'notice notice-test' },
      h('strong', {}, paymentStatus.mode === 'test' ? 'Test mode. ' : 'Simulated mode. '),
      paymentStatus.mode === 'test'
        ? "Online payment uses Xendit's test environment: GCash, Maya, QR Ph or card. No real money moves. Never enter a real card number."
        : 'No payment provider keys are configured, so a stand-in checkout is used. No money moves.',
    ),
  ];
}

function editButton(booking) {
  const unpaid = booking.amountPaid === 0;
  const button = h('button', { class: 'btn btn-secondary', type: 'button' }, unpaid ? 'Change dates or guests' : 'Edit guests or notes');
  button.addEventListener('click', () => {
    const stay = stayInputs(booking.unit.kind, { checkIn: booking.checkIn, checkOut: booking.checkOut, today, disabled: !unpaid });
    const guests = h('input', { type: 'number', name: 'guests', value: String(booking.guests), min: '1', max: String(booking.unit.capacity) });
    const notes = h('textarea', { name: 'notes', maxlength: '500' }, booking.notes);
    formDialog({
      title: 'Change this booking',
      submitLabel: 'Save changes',
      fields: [
        unpaid
          ? null
          : h('p', { class: 'notice notice-info' }, 'Dates are locked after a payment. To move dates, cancel and book again, or ask the front desk.'),
        h('div', { class: 'form-grid' }, ...stay.fields),
        field('Guests', guests, `Up to ${booking.unit.capacity}`),
        field('Notes', notes),
      ],
      onSubmit: async () => {
        const body = { guests: Number(guests.value), notes: notes.value };
        if (unpaid) Object.assign(body, stay.read());
        await put(`/api/bookings/${booking.id}`, body);
        toast('Booking updated.');
        await load();
        return true;
      },
    });
  });
  return button;
}

function statusButton(booking, status, label, { danger = false, confirm, askReason = false } = {}) {
  const button = h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button' }, label);
  button.addEventListener('click', async () => {
    let reason;
    if (confirm) {
      const answer = await confirmDialog({ ...confirm, danger, reasonLabel: askReason ? 'Reason (optional)' : undefined });
      if (!answer) return;
      reason = answer.reason;
    }
    act(button, () => patch(`/api/bookings/${booking.id}/status`, { status, reason }), `Booking ${label.toLowerCase()}: done.`);
  });
  return button;
}

function deleteButton(booking) {
  const button = h('button', { class: 'btn btn-danger', type: 'button' }, 'Delete booking');
  button.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete this booking?',
      message: `${booking.reference} will be removed for good. This can't be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    withBusy(button, async () => {
      try {
        await del(`/api/bookings/${booking.id}`);
        toast('Booking deleted.');
        window.location.href = isStaff ? '/desk' : '/bookings';
      } catch (error) {
        toast(error.message, { error: true });
      }
    });
  });
  return button;
}

function recordPaymentForm(booking) {
  const dueNow = booking.status === 'pending' ? booking.downPaymentDue : booking.balance;
  const amount = h('input', {
    type: 'number',
    name: 'amount',
    value: String(dueNow),
    min: '1',
    max: String(booking.balance),
    inputmode: 'numeric',
    required: true,
  });
  const method = h(
    'select',
    { name: 'method' },
    ['cash', 'gcash', 'bank_transfer'].map((value) => h('option', { value }, METHOD_LABELS[value])),
  );
  const referenceNo = h('input', { name: 'referenceNo', maxlength: '40', placeholder: 'OR / GCash ref no.' });
  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Record payment');
  const form = h(
    'form',
    { novalidate: true },
    h('h3', {}, 'Record a payment received'),
    h('div', { class: 'form-grid' }, field('Amount (₱)', amount), field('Method', method)),
    field('Reference no. (optional)', referenceNo),
    submit,
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    withBusy(submit, async () => {
      try {
        await post(`/api/bookings/${booking.id}/payments`, {
          amount: Number(amount.value),
          method: method.value,
          referenceNo: referenceNo.value || undefined,
        });
        toast(`${peso(Number(amount.value))} recorded.`);
        await load();
      } catch (error) {
        showFormErrors(form, error);
      }
    });
  });
  return form;
}

function actionsCard(booking) {
  const actions = [];
  const notStarted = today < booking.checkIn;

  if (user.role === 'guest') {
    if (booking.status === 'pending' && booking.downPaymentDue > 0) actions.push(...payOnlineButton(booking));
    if (['confirmed', 'checked_in'].includes(booking.status) && booking.balance > 0) actions.push(...payOnlineButton(booking));
    if (booking.status === 'pending') actions.push(editButton(booking));
    if (['pending', 'confirmed'].includes(booking.status) && notStarted) {
      actions.push(
        statusButton(booking, 'cancelled', 'Cancel booking', {
          danger: true,
          askReason: true,
          confirm: {
            title: 'Cancel this booking?',
            message:
              booking.amountPaid > 0
                ? 'Your dates will be released. For refunds of payments already made, the front desk will contact you.'
                : 'Your dates will be released for other guests.',
            confirmLabel: 'Cancel booking',
          },
        }),
      );
    }
    if (['pending', 'cancelled', 'expired'].includes(booking.status) && booking.amountPaid === 0) actions.push(deleteButton(booking));
  } else {
    if (booking.status === 'pending' && booking.downPaymentDue === 0) actions.push(statusButton(booking, 'confirmed', 'Confirm'));
    if (booking.status === 'confirmed') {
      actions.push(statusButton(booking, 'checked_in', 'Check in'));
      if (today >= booking.checkIn)
        actions.push(
          statusButton(booking, 'no_show', 'Mark no-show', {
            danger: true,
            confirm: {
              title: 'Mark as no-show?',
              message: 'Use this when the guest did not arrive. The unit is released.',
              confirmLabel: 'Mark no-show',
            },
          }),
        );
    }
    if (booking.status === 'checked_in') actions.push(statusButton(booking, 'checked_out', 'Check out'));
    if (['pending', 'confirmed', 'checked_in'].includes(booking.status) && booking.balance > 0) actions.push(recordPaymentForm(booking));
    if (['pending', 'confirmed'].includes(booking.status)) {
      actions.push(editButton(booking));
      actions.push(
        statusButton(booking, 'cancelled', 'Cancel booking', {
          danger: true,
          askReason: true,
          confirm: { title: 'Cancel this booking?', message: 'The unit will be released for these dates.', confirmLabel: 'Cancel booking' },
        }),
      );
    }
    if (user.role === 'owner' && booking.amountPaid === 0) actions.push(deleteButton(booking));
  }

  return h(
    'section',
    { class: 'card' },
    h('h2', {}, 'Amounts'),
    moneyCard(booking),
    actions.length
      ? h('div', { class: 'stack' }, h('h2', {}, 'Actions'), h('div', { class: 'actions-list' }, actions))
      : h('p', { class: 'muted' }, 'This booking is closed. Nothing more to do.'),
  );
}

async function load() {
  try {
    const [{ booking, payments, history }, status] = await Promise.all([
      get(`/api/bookings/${encodeURIComponent(bookingId ?? '')}`),
      get('/api/payments/online/status'),
    ]);
    paymentStatus = status;
    document.title = `${booking.reference} · Baybay Lingayen`;
    main.removeAttribute('aria-busy');
    main.replaceChildren(
      h('p', {}, h('a', { href: isStaff ? '/desk' : '/bookings' }, isStaff ? '← Front desk' : '← My bookings')),
      h(
        'div',
        { class: 'page-head' },
        h('div', {}, h('h1', {}, `Booking ${booking.reference}`), h('p', {}, `Made ${formatDateTime(booking.createdAt)}`)),
      ),
      h(
        'div',
        { class: 'split' },
        h('div', { class: 'stack' }, summaryCard(booking), paymentsCard(payments), historyCard(history, booking.unit.kind)),
        actionsCard(booking),
      ),
    );
  } catch (error) {
    showError(main, error, load);
  }
}

showLoading(main, 2);
await handleReturnFromCheckout();
if (params().get('created')) {
  toast('Booking saved! Pay the down payment within 24 hours to confirm it.', { timeout: 7000 });
  history.replaceState(null, '', `/booking${query({ id: bookingId })}`);
}
load();
