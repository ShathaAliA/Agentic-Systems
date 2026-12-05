// Sets the theme before the page paints, so there is no flash. The app pages are light; the landing page keeps
// the dark look. Kept as a file (not inline) so the page's content-security policy can stay strict.
try {
  if (/^\/(login|app|admin|department|account)(\/|$)/.test(location.pathname)) document.documentElement.dataset.theme = 'light'
} catch (e) { /* the default theme stays */ }
