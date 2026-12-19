import { HttpError } from '../utils/httpError.js';
import { safeEqual } from '../utils/codes.js';

// Xendit test-mode invoices. Without a secret key, payments are simulated.

const API_BASE = 'https://api.xendit.co';
const TIMEOUT_MS = 10000;

export const xenditSecretKey = () => process.env.XENDIT_SECRET_KEY ?? '';
export const xenditCallbackToken = () => process.env.XENDIT_CALLBACK_TOKEN ?? '';
export const isXenditEnabled = () => xenditSecretKey().length > 0;

async function xenditRequest(method, pathname, body) {
  // Xendit uses HTTP Basic auth: the secret key as the username, empty password.
  const auth = Buffer.from(`${xenditSecretKey()}:`).toString('base64');
  let response;
  try {
    response = await fetch(`${API_BASE}${pathname}`, {
      method,
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(502, "The payment provider didn't respond. Please try again in a minute.");
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`[xendit] ${method} ${pathname} → ${response.status} ${detail.slice(0, 300)}`);
    throw new HttpError(502, 'The payment provider rejected the request. Please try again, or pay at the front desk.');
  }
  return response.json();
}

/** Create a hosted-checkout invoice. Amount comes from our database, never from the browser. */
export async function createInvoice({ externalId, amount, description, payerEmail, successUrl, failureUrl }) {
  const invoice = await xenditRequest('POST', '/v2/invoices', {
    external_id: externalId,
    amount,
    currency: 'PHP',
    description,
    payer_email: payerEmail,
    invoice_duration: 60 * 60 * 24, // 24 hours, matching how long an unpaid booking holds its dates
    success_redirect_url: successUrl,
    failure_redirect_url: failureUrl,
  });
  return { id: invoice.id, invoiceUrl: invoice.invoice_url, status: invoice.status };
}

/** Ask Xendit directly what an invoice's status is. Used to confirm webhooks and returns. */
export async function getInvoice(invoiceId) {
  const invoice = await xenditRequest('GET', `/v2/invoices/${encodeURIComponent(invoiceId)}`);
  return {
    id: invoice.id,
    externalId: invoice.external_id,
    status: invoice.status, // PENDING, PAID, SETTLED or EXPIRED
    amount: invoice.amount,
    paidAmount: invoice.paid_amount,
    channel: invoice.payment_channel ?? invoice.payment_method ?? null,
    paidAt: invoice.paid_at ?? null,
  };
}

/** Check Xendit's x-callback-token. */
export function isValidCallbackToken(headerValue) {
  const expected = xenditCallbackToken();
  return expected.length > 0 && safeEqual(headerValue, expected);
}
