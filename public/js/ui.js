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
export const stayRange = (checkIn, checkOut) => `${formatShortDate(checkIn)} → ${formatShortDate(checkOut)}`;

/** Today in Manila as YYYY-MM-DD, matching the server's idea of "today". */
export const todayManila = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
export function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const nightsLabel = (nights, kind) => {
  const unit = kind === 'cottage' ? 'day' : 'night';
  return `${nights} ${unit}${nights === 1 ? '' : 's'}`;
};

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
    const input = form.elements.namedItem(name);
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
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('div', { class: 'hint' }, hint) : null);
}

export const params = () => new URLSearchParams(window.location.search);

/**
 * Stop a page's script after an error has already been shown to the user.
 * Awaiting a promise that never settles ends the module quietly, without
 * throwing a second, raw error into the browser console.
 */
export const stopPage = () => new Promise(() => {});
