import { get, post } from './api.js';
import { $, h, toast } from './ui.js';

// Shared page chrome: header with role-aware navigation, footer, theme
// toggle. Every page calls initPage() first; it returns the logged-in user
// (or null) and sends people to log in when a page needs it.

const LOGO = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML =
    '<circle cx="16" cy="13" r="6" fill="#d9603b"/><path d="M2 20c3.5 0 3.5-2.5 7-2.5s3.5 2.5 7 2.5 3.5-2.5 7-2.5 3.5 2.5 7 2.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M2 26c3.5 0 3.5-2.5 7-2.5s3.5 2.5 7 2.5 3.5-2.5 7-2.5 3.5 2.5 7 2.5" fill="none" stroke="#0e6b6a" stroke-width="2.4" stroke-linecap="round"/>';
  return svg;
};

const NAV = {
  anonymous: [
    ['/', 'Book a stay'],
    ['/calendar', 'Calendar'],
    ['/login', 'Log in'],
    ['/register', 'Create account'],
  ],
  guest: [
    ['/', 'Book a stay'],
    ['/calendar', 'Calendar'],
    ['/bookings', 'My bookings'],
  ],
  staff: [
    ['/desk', 'Front desk'],
    ['/calendar', 'Calendar'],
    ['/', 'Book a stay'],
  ],
  owner: [
    ['/desk', 'Front desk'],
    ['/owner', 'Owner'],
    ['/calendar', 'Calendar'],
    ['/', 'Book a stay'],
  ],
};

export const HOME_FOR_ROLE = { guest: '/bookings', staff: '/desk', owner: '/owner' };

function renderHeader(user) {
  const current = window.location.pathname.replace(/\.html$/, '') || '/';
  const links = (NAV[user?.role] ?? NAV.anonymous).map(([href, label]) => h('a', { href, 'aria-current': current === href ? 'page' : false }, label));

  const nav = h('nav', { class: 'nav', id: 'site-nav', 'aria-label': 'Main' }, links);
  if (user) {
    nav.append(
      h('span', { class: 'who' }, `${user.name} · ${user.role}`),
      h(
        'button',
        {
          class: 'btn btn-secondary btn-sm',
          type: 'button',
          onclick: async () => {
            await post('/api/auth/logout').catch(() => {});
            window.location.href = '/';
          },
        },
        'Log out',
      ),
    );
  }

  const menuButton = h(
    'button',
    {
      class: 'btn btn-secondary btn-sm menu-toggle',
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': 'site-nav',
      onclick: () => {
        const open = nav.classList.toggle('open');
        menuButton.setAttribute('aria-expanded', String(open));
      },
    },
    'Menu',
  );

  const header = h(
    'header',
    { class: 'site-header' },
    h('div', { class: 'bar' }, h('a', { class: 'wordmark', href: '/' }, LOGO(), 'Baybay', h('small', {}, 'Lingayen')), menuButton, nav),
  );
  document.body.prepend(h('a', { class: 'skip-link', href: '#main' }, 'Skip to content'), header);
}

function renderFooter() {
  const themeButton = h(
    'button',
    {
      class: 'btn btn-ghost btn-sm',
      type: 'button',
      onclick: () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        localStorage.setItem('baybay-theme', next);
        themeButton.textContent = next === 'dark' ? 'Light mode' : 'Dark mode';
      },
    },
    document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode',
  );
  document.body.append(
    h(
      'footer',
      { class: 'site-footer' },
      h(
        'div',
        { class: 'bar' },
        h('span', {}, 'Baybay · cottages & rooms on Lingayen Beach, Pangasinan'),
        h('a', { href: '/architecture' }, 'System architecture'),
        h('a', { href: '/compare' }, 'AI slop vs. engineered'),
        h('span', {}, 'Payments run in test mode: no real money moves.'),
        themeButton,
      ),
    ),
  );
}

/**
 * @param {object} options
 * @param {string[]} [options.roles] roles allowed on this page; others are redirected
 * @returns {Promise<object|null>} the logged-in user
 */
export async function initPage({ roles } = {}) {
  let user = null;
  try {
    user = (await get('/api/auth/me')).user;
  } catch (error) {
    toast(error.message, { error: true });
  }

  if (roles && !user) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    return new Promise(() => {}); // the page is leaving; never resolve
  }
  if (roles && !roles.includes(user.role)) {
    window.location.href = HOME_FOR_ROLE[user.role] ?? '/';
    return new Promise(() => {});
  }

  renderHeader(user);
  renderFooter();
  $('main')?.setAttribute('id', 'main');
  return user;
}
