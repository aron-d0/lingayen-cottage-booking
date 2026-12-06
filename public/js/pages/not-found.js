import { initPage } from '../layout.js';
import { $, h } from '../ui.js';

await initPage();
$('main').append(
  h(
    'section',
    { class: 'state' },
    h('h1', {}, 'That page washed away'),
    h('p', {}, "We couldn't find what you were looking for. The link may be old or mistyped."),
    h(
      'div',
      { class: 'btn-row center' },
      h('a', { class: 'btn btn-primary', href: '/' }, 'Find a cottage'),
      h('a', { class: 'btn btn-secondary', href: '/bookings' }, 'My bookings'),
    ),
  ),
);
