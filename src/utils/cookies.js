// A tiny cookie reader. The app only ever reads one cookie (the session),
// so a whole package for this would be more code to trust than to write.

export function parseCookies(header = '') {
  return header
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((cookies, part) => {
      const separator = part.indexOf('=');
      if (separator === -1) return cookies;
      const name = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      try {
        cookies[name] = decodeURIComponent(value);
      } catch {
        // A malformed %-sequence from a tampered cookie: ignore that cookie
        // rather than failing the whole request.
      }
      return cookies;
    }, {});
}
