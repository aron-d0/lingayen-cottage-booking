// Light/dark toggle for the architecture page. Follows the OS setting
// first, and remembers the choice (shared with the main app's toggle).
const root = document.documentElement;
const button = document.getElementById('theme-toggle');
let stored = null;
try {
  stored = localStorage.getItem('baybay-theme');
} catch {
  // file:// pages in some browsers have no storage; the OS setting still applies
}
root.dataset.theme = stored ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const label = () => (button.textContent = root.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode');
label();
button.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('baybay-theme', root.dataset.theme);
  } catch {
    // ignore
  }
  label();
});

// In the deployed app, ask the server whether Xendit test mode is switched on,
// so the Xendit box shows its real status (Live vs Inactive).
if (location.protocol.startsWith('http')) {
  fetch('/api/payments/online/status')
    .then((response) => (response.ok ? response.json() : null))
    .then((status) => {
      if (status?.mode !== 'test') return;
      const box = document.getElementById('xendit-box');
      box.classList.replace('inactive', 'live');
      box.querySelector('span').textContent =
        'Hosted checkout for GCash, Maya, QR Ph, cards. Webhook verified with x-callback-token, then the invoice is re-checked with Xendit. Live in test mode: no real money moves.';
    })
    .catch(() => {});
}
