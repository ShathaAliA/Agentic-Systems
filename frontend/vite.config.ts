import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The FastAPI backend binds 127.0.0.1:8000 (Backend/docs/authentication.md).
// Proxying keeps the browser on one origin, so no CORS and no cookies are involved.
// BACKEND_URL points the dev server at another local API (for example a sandbox on another port).
const backend = { target: process.env.BACKEND_URL ?? 'http://127.0.0.1:8000', changeOrigin: false }

// `/admin` is both a page of this app and the prefix of the backend's admin API. A browser opening or
// reloading a page asks for HTML, so that request gets the app; API calls ask for data and are proxied.
// Whatever serves the built app in production needs the same rule.
const adminApi = {
  ...backend,
  bypass: (req: { headers: { accept?: string } }) => (req.headers.accept?.includes('text/html') ? '/index.html' : undefined),
}

const proxy = {
  '/auth': backend,
  '/api': backend,
  '/me': backend,
  '/admin': adminApi,
}

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  // `npm run preview` serves the built app the same way, for a quick check without Docker.
  preview: { proxy },
})
