import { post } from '../api.js';
import { HOME_FOR_ROLE, initPage } from '../layout.js';
import { $, field, h, params, showFormErrors, withBusy } from '../ui.js';

// Log-in and sign-up share this script; the URL decides which form shows.

const isRegister = window.location.pathname.startsWith('/register');
const user = await initPage();
const main = $('main');

/** Only follow ?next= to a page on this site, never to another domain (open-redirect protection). */
function nextUrl(role) {
  const next = params().get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : (HOME_FOR_ROLE[role] ?? '/');
}

if (user) {
  window.location.replace(nextUrl(user.role));
}

const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true });
const password = h('input', {
  type: 'password',
  name: 'password',
  autocomplete: isRegister ? 'new-password' : 'current-password',
  required: true,
  minlength: isRegister ? '8' : false,
});
const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, isRegister ? 'Create account' : 'Log in');
const fields = isRegister
  ? [
      field('Full name', h('input', { name: 'name', autocomplete: 'name', required: true, maxlength: '80' })),
      field('Email', email),
      field(
        'Mobile number',
        h('input', { type: 'tel', name: 'phone', autocomplete: 'tel', inputmode: 'tel', placeholder: '09171234567', required: true }),
        'For the front desk to reach you about your booking.',
      ),
      field('Password', password, 'At least 8 characters, with a letter and a number.'),
    ]
  : [field('Email', email), field('Password', password)];

const switchLink = isRegister
  ? h('p', {}, 'Already have an account? ', h('a', { href: `/login${window.location.search}` }, 'Log in'))
  : h('p', {}, 'New here? ', h('a', { href: `/register${window.location.search}` }, 'Create an account'), ' (it takes a minute).');

const form = h('form', { novalidate: true }, fields, h('div', { class: 'btn-row' }, submit));

main.append(
  h(
    'section',
    { class: 'card auth-card' },
    h('h1', {}, isRegister ? 'Create your account' : 'Welcome back'),
    h(
      'p',
      { class: 'muted' },
      isRegister ? 'Book cottages, pay the down payment online and track your stays.' : 'Log in to book and manage your stays.',
    ),
    form,
    switchLink,
  ),
);
form.querySelector('input').focus();

form.addEventListener('submit', (event) => {
  event.preventDefault();
  withBusy(submit, async () => {
    const data = Object.fromEntries(new FormData(form));
    try {
      const { user: loggedIn } = await post(isRegister ? '/api/auth/register' : '/api/auth/login', data);
      window.location.href = nextUrl(loggedIn.role);
    } catch (error) {
      showFormErrors(form, error);
      password.value = '';
    }
  });
});
