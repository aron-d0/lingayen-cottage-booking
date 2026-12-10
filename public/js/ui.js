// Small UI helpers shared by every page.
//
// h() builds DOM elements. Text always goes in as text nodes, never as
// HTML, so a guest named "<script>alert(1)</script>" is displayed, not
// run. That's why no page in this app uses innerHTML with data.

export function h(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') element.className = value;
    else if (key === 'dataset') Object.assign(element.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value);
    else if (value === true) element.setAttribute(key, '');
    else element.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const pesoFormat = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
export const peso = (amount) => pesoFormat.format(amount ?? 0);

const dateFormat = new Intl.DateTimeFormat('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDateFormat = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dateTimeFormat = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Manila',
});

/** "2026-12-24" → "Thu, Dec 24, 2026". Parsed as UTC so the day never shifts. */
export const formatDate = (iso) => (iso ? dateFormat.format(new Date(`${iso}T00:00:00Z`)) : '');
export const formatShortDate = (iso) => (iso ? shortDateFormat.format(new Date(`${iso}T00:00:00Z`)) : '');
export const formatDateTime = (iso) => (iso ? dateTimeFormat.format(new Date(iso)) : '');

/** Today in Manila as YYYY-MM-DD, matching the server's idea of "today". */
export const todayManila = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
export function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// ---------- How each kind of unit is used ----------
// Cottages are open-air beach sheds: they are rented for the day (a "day
// tour"), never overnight, and never by the hour. Rooms are for sleeping
// over, the usual hotel night. Both are stored the same way, a block of
// dates from check-in up to (not including) check-out:
//   cottage, Sat 12 only      → 12 → 13, one day of use, 8 AM to 5 PM
//   room, Sat 12 to Sun 13    → 12 → 13, one night, in 2 PM, out 12 noon
// so the double-booking guard and the pricing work the same for both. Only
// the wording and the date inputs differ, and they all come from here.
export const STAY = Object.freeze({
  cottage: Object.freeze({
    use: 'Day use',
    kindLabel: 'Day-use cottage',
    per: 'day',
    hours: '8:00 AM – 5:00 PM',
    rule: 'Day use only, 8:00 AM – 5:00 PM. No overnight stays in cottages.',
  }),
  room: Object.freeze({
    use: 'Overnight',
    kindLabel: 'Overnight room',
    per: 'night',
    hours: 'Check-in 2:00 PM · check-out 12:00 noon',
    rule: 'Overnight: check-in from 2:00 PM, check-out by 12:00 noon the next day.',
  }),
});

export const nightsLabel = (nights, kind) => {
  const unit = STAY[kind]?.per ?? 'night';
  return `${nights} ${unit}${nights === 1 ? '' : 's'}`;
};

/** The last day a cottage is used: the day before the stored check-out date. */
export const lastDayOfUse = (checkOut) => addDays(checkOut, -1);

/**
 * A stay in words. Cottage: "Dec 12, 8:00 AM – 5:00 PM" or "Dec 12 – Dec 13,
 * 8:00 AM – 5:00 PM daily". Room: "Dec 12 → Dec 13". Without a kind (a
 * search across both), just the dates.
 */
export function stayRange(checkIn, checkOut, kind) {
  if (kind === 'cottage') {
    const last = lastDayOfUse(checkOut);
    return last === checkIn
      ? `${formatShortDate(checkIn)}, ${STAY.cottage.hours}`
      : `${formatShortDate(checkIn)} – ${formatShortDate(last)}, ${STAY.cottage.hours} daily`;
  }
  return `${formatShortDate(checkIn)} → ${formatShortDate(checkOut)}`;
}

/**
 * The date inputs for booking one kind of unit.
 *   cottage: "Date" + "Days" (how many days in a row, 1 = just that day)
 *   room:    "Check-in" + "Check-out"
 * read() always returns { checkIn, checkOut } in the stored form, so the
 * API never needs to know which inputs were shown.
 */
export function stayInputs(kind, { checkIn, checkOut, today, disabled = false }) {
  const start = h('input', { type: 'date', name: 'checkIn', value: checkIn, min: today, required: true, disabled });
  if (kind === 'cottage') {
    const length = checkIn && checkOut ? Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86400000) : 1;
    const days = h('input', {
      type: 'number',
      name: 'days',
      value: String(Math.min(14, Math.max(1, length || 1))),
      min: '1',
      max: '14',
      inputmode: 'numeric',
      required: true,
      disabled,
    });
    return {
      fields: [field('Date', start, STAY.cottage.hours), field('Days', days, '1 = that day only')],
      inputs: [start, days],
      read() {
        const count = Math.trunc(Number(days.value));
        return { checkIn: start.value, checkOut: start.value && count >= 1 ? addDays(start.value, count) : start.value };
      },
    };
  }
  const end = h('input', { type: 'date', name: 'checkOut', value: checkOut, min: addDays(checkIn || today, 1), required: true, disabled });
  // Keep check-out after check-in as the guest changes dates.
  start.addEventListener('change', () => {
    if (!start.value) return;
    end.min = addDays(start.value, 1);
    if (end.value <= start.value) end.value = addDays(start.value, 1);
  });
  return {
    fields: [field('Check-in', start, 'from 2:00 PM'), field('Check-out', end, 'by 12:00 noon')],
    inputs: [start, end],
    read: () => ({ checkIn: start.value, checkOut: end.value }),
  };
}

export function statusBadge(status, label) {
  const fallback = status.charAt(0).toUpperCase() + status.slice(1).replace('_', ' ');
  return h('span', { class: `badge badge-${status}` }, label ?? fallback);
}

// ---------- Toasts ----------
let toastHost;
export function toast(message, { error = false, timeout = 4500 } = {}) {
  if (!toastHost) {
    toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const item = h('div', { class: `toast${error ? ' error' : ''}` }, message);
  toastHost.append(item);
  setTimeout(() => item.remove(), timeout);
}

// ---------- Busy buttons ----------
/** Disable a button and show a spinner while `task` runs, so nobody double-submits. */
export async function withBusy(button, task) {
  if (button.getAttribute('aria-busy') === 'true') return undefined;
  button.setAttribute('aria-busy', 'true');
  button.disabled = true;
  try {
    return await task();
  } finally {
    button.removeAttribute('aria-busy');
    button.disabled = false;
  }
}

// ---------- Form errors ----------
export function clearFormErrors(form) {
  $$('.field-error, .form-error', form).forEach((node) => node.remove());
  $$('[aria-invalid]', form).forEach((input) => input.removeAttribute('aria-invalid'));
}

/** Show the API's per-field messages under each input, plus a summary at the top. */
export function showFormErrors(form, error) {
  clearFormErrors(form);
  let firstInvalid = null;
  for (const [name, message] of Object.entries(error.fields ?? {})) {
    // `form` may be a <form> or a part of one (a dialog's body), so look the field up by name.
    const input = form.querySelector(`[name="${name}"]`);
    if (!input) continue;
    input.setAttribute('aria-invalid', 'true');
    const id = `${input.id || name}-error`;
    input.setAttribute('aria-describedby', id);
    input.closest('.field')?.append(h('div', { class: 'field-error', id }, message));
    firstInvalid ??= input;
  }
  form.prepend(h('div', { class: 'form-error', role: 'alert' }, error.message));
  (firstInvalid ?? form.querySelector('input, select, textarea'))?.focus();
}

// ---------- Loading / empty / error states ----------
export function showLoading(container, count = 3) {
  container.replaceChildren(...Array.from({ length: count }, () => h('div', { class: 'skeleton', 'aria-hidden': 'true' })));
  container.setAttribute('aria-busy', 'true');
}

export function showEmpty(container, title, message, action) {
  container.removeAttribute('aria-busy');
  container.replaceChildren(h('div', { class: 'state' }, h('h3', {}, title), message ? h('p', {}, message) : null, action ?? null));
}

export function showError(container, error, retry) {
  container.removeAttribute('aria-busy');
  container.replaceChildren(
    h(
      'div',
      { class: 'state', role: 'alert' },
      h('h3', {}, "That didn't load"),
      h('p', {}, error.message),
      retry ? h('button', { class: 'btn btn-secondary', type: 'button', onclick: retry }, 'Try again') : null,
    ),
  );
}

// ---------- Dialogs ----------
/** A themed confirm dialog (the browser's confirm() can't be styled or read well on phones). Resolves true/false. */
export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, reasonLabel }) {
  return new Promise((resolve) => {
    const reasonInput = reasonLabel ? h('textarea', { id: 'dialog-reason', maxlength: '200' }) : null;
    const dialog = h(
      'dialog',
      { 'aria-labelledby': 'dialog-title' },
      h(
        'form',
        { method: 'dialog' },
        h(
          'div',
          { class: 'dialog-body' },
          h('h2', { id: 'dialog-title' }, title),
          h('p', {}, message),
          reasonInput ? h('div', { class: 'field' }, h('label', { for: 'dialog-reason' }, reasonLabel), reasonInput) : null,
        ),
        h(
          'div',
          { class: 'dialog-actions' },
          h('button', { class: 'btn btn-secondary', value: 'cancel' }, 'Go back'),
          h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, value: 'confirm' }, confirmLabel),
        ),
      ),
    );
    dialog.addEventListener('close', () => {
      const confirmed = dialog.returnValue === 'confirm';
      const reason = reasonInput?.value.trim() || undefined;
      dialog.remove();
      resolve(reasonLabel ? (confirmed ? { reason } : false) : confirmed);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Open a dialog containing a form; `onSubmit(form)` returns true to close. */
export function formDialog({ title, fields, submitLabel, onSubmit }) {
  const form = h('form', { novalidate: true }, h('div', { class: 'dialog-body' }, h('h2', {}, title), fields));
  const dialog = h('dialog', {}, form);
  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, submitLabel);
  form.append(
    h(
      'div',
      { class: 'dialog-actions' },
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => dialog.close() }, 'Cancel'),
      submit,
    ),
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await withBusy(submit, async () => {
      try {
        if (await onSubmit(form)) dialog.close();
      } catch (error) {
        showFormErrors(form.querySelector('.dialog-body'), error);
      }
    });
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** A labelled form field. */
export function field(label, input, hint) {
  const id = input.id || `f-${input.name}`;
  input.id = id;
  const control = input.type === 'password' ? revealable(input) : input;
  return h('div', { class: 'field' }, h('label', { for: id }, label), control, hint ? h('div', { class: 'hint' }, hint) : null);
}

const EYE =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M2 2l20 20"/></svg>';

/**
 * Wrap a password input with an eye button that shows or hides what was
 * typed. It is masked again before the form is sent, so the browser never
 * offers to save it as plain text.
 */
export function revealable(input) {
  const button = h('button', { type: 'button', class: 'reveal', 'aria-controls': input.id });
  const show = (on) => {
    input.type = on ? 'text' : 'password';
    button.innerHTML = on ? EYE_OFF : EYE;
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Hide password' : 'Show password');
    button.title = on ? 'Hide password' : 'Show password';
  };
  show(false);
  button.addEventListener('click', () => {
    show(input.type === 'password');
    input.focus();
  });
  // The form is usually built just after its fields, so wait a tick before looking for it.
  queueMicrotask(() => input.form?.addEventListener('submit', () => show(false)));
  return h('div', { class: 'reveal-wrap' }, input, button);
}

export const params = () => new URLSearchParams(window.location.search);

/**
 * Stop a page's script after an error has already been shown to the user.
 * Awaiting a promise that never settles ends the module quietly, without
 * throwing a second, raw error into the browser console.
 */
export const stopPage = () => new Promise(() => {});
