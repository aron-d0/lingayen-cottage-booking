// Loaded in <head> before the page paints, so a dark-mode visitor never
// sees a flash of the light theme. Choice: localStorage, else the OS setting.
const saved = localStorage.getItem('baybay-theme');
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.dataset.theme = saved ?? (prefersDark ? 'dark' : 'light');
