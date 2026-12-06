import { get, post, query } from '../api.js';
import { initPage } from '../layout.js';
import { $, h, params, peso, showError, showLoading, toast, withBusy } from '../ui.js';

// Stand-in checkout used only when no Xendit test keys are configured
// (e.g. running locally on a teammate's laptop). It goes through the same
// server code path as a real payment, and says loudly that it is simulated.

await initPage({ roles: ['guest'] });
const main = $('main');
const paymentId = params().get('payment');
showLoading(main, 1);

try {
  const { payment, booking } = await get(`/api/payments/${encodeURIComponent(paymentId ?? '')}`);
  const back = (extra = {}) => `/booking${query({ id: booking.id, payment: payment.id, ...extra })}`;

  const pay = h('button', { class: 'btn btn-primary', type: 'button' }, `Pay ${peso(payment.amount)} with GCash (simulated)`);
  const fail = h('button', { class: 'btn btn-secondary', type: 'button' }, 'Simulate a failed payment');
  const finish = (outcome, button) =>
    withBusy(button, async () => {
      try {
        await post(`/api/payments/${payment.id}/simulate`, { outcome });
        window.location.href = back(outcome === 'failed' ? { failed: 1 } : {});
      } catch (error) {
        toast(error.message, { error: true });
      }
    });
  pay.addEventListener('click', () => finish('paid', pay));
  fail.addEventListener('click', () => finish('failed', fail));

  main.removeAttribute('aria-busy');
  main.replaceChildren(
    h(
      'section',
      { class: 'card auth-card' },
      h(
        'p',
        { class: 'notice notice-test' },
        h('strong', {}, 'SIMULATED CHECKOUT. '),
        'No payment provider is configured on this server, so this page stands in for Xendit. No money moves.',
      ),
      h('h1', {}, peso(payment.amount)),
      h('p', {}, `${payment.kind === 'down_payment' ? 'Down payment' : 'Balance'} for ${booking.unit.name}, booking ${booking.reference}`),
      payment.status === 'pending'
        ? h('div', { class: 'stack' }, pay, fail)
        : h('p', {}, `This payment is already ${payment.status}. `, h('a', { href: back() }, 'Back to the booking')),
    ),
  );
} catch (error) {
  showError(main, error);
}
