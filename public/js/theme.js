// Set the theme before the page paints to avoid a flash.
const saved = localStorage.getItem('baybay-theme');
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.dataset.theme = saved ?? (prefersDark ? 'dark' : 'light');
