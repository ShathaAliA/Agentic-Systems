// Sets the theme before the page paints, so there is no flash. Only the landing page honours the saved choice;
// every other page is light. Kept as a file (not inline) so the page's content-security policy can stay strict.
try {
  var app = /^\/(login|app|admin|department|account)(\/|$)/.test(location.pathname)
  if (app || localStorage.getItem('ai-platform.theme') === 'light') document.documentElement.dataset.theme = 'light'
} catch (e) { /* storage blocked: the default theme stays */ }
