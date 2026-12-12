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

// ---------- How a stay is counted ----------
// Cottages and rooms are booked the same way: a check-in date and a
// check-out date. A stay is charged per day, from the check-in day up to
// (not including) the check-out day, so Dec 12 → Dec 13 is 1 day. The
// double-booking guard, the pricing and every screen use this one rule.
export const KIND_LABELS = Object.freeze({ cottage: 'Cottage', room: 'Room' });

export const daysLabel = (days) => `${days} day${days === 1 ? '' : 's'}`;

/** A stay in words: "Dec 12 → Dec 13". */
export const stayRange = (checkIn, checkOut) => `${formatShortDate(checkIn)} → ${formatShortDate(checkOut)}`;

/** The check-in and check-out inputs; check-out always stays after check-in. */
export function stayInputs({ checkIn, checkOut, today, disabled = false }) {
  const start = h('input', { type: 'date', name: 'checkIn', value: checkIn, min: today, required: true, disabled });
  const end = h('input', { type: 'date', name: 'checkOut', value: checkOut, min: addDays(checkIn || today, 1), required: true, disabled });
  start.addEventListener('change', () => {
    if (!start.value) return;
    end.min = addDays(start.value, 1);
    if (end.value <= start.value) end.value = addDays(start.value, 1);
  });
  return {
    fields: [field('Check-in', start), field('Check-out', end, "The check-out day isn't charged")],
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

/** One message under one field, without moving focus (for live checks while someone is still typing). */
export function markField(form, name, message) {
  const input = form.querySelector(`[name="${name}"]`);
  if (!input) return;
  const id = `${input.id || name}-error`;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', id);
  input.closest('.field')?.append(h('div', { class: 'field-error', id }, message));
}

/** A refusal shown right under the buttons that caused it (replaces the previous one). */
export function showActionError(button, message) {
  const note = h('p', { class: 'form-error action-error', role: 'alert' }, message);
  const cell = button.closest('td');
  if (cell) {
    // In a table row: put it inside the same cell, under the buttons.
    cell.querySelectorAll('.action-error').forEach((node) => node.remove());
    cell.append(note);
    return;
  }
  const row = button.closest('.btn-row') ?? button.parentElement;
  row.parentElement.querySelectorAll(':scope > .action-error').forEach((node) => node.remove());
  row.after(note);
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
