# Web tier: the frontend and the backend on one origin

The backend is built to sit behind **one reverse proxy on the same origin as the web app**: CORS is off by
default, sessions use a bearer token (no cookies), and its API answers carry a strict content-security policy
(`default-src 'none'`). The web tier in this repository is that proxy.

```
browser ── http://localhost:8088 ──▶ nginx (container "web")
                                      ├─ /            the built React app (single-page, falls back to index.html)
                                      ├─ /auth /me /api /admin (data requests) ──▶ backend
                                      └─ /admin (page requests: Accept: text/html) ──▶ the app
```

`/admin` is both a page of the app and the prefix of the admin API. The proxy tells them apart by the
`Accept` header, exactly as the Vite dev server does (`frontend/vite.config.ts`).

## Run it

1. Start the backend as usual (see `Backend/docs`), listening on `127.0.0.1:8000`. For a trial with synthetic
   data, `python sandbox/sandbox.py serve` (see `sandbox/README.md`).
2. From the repository root:

   ```powershell
   docker compose -f compose.web.yml up --build
   ```

3. Open <http://localhost:8088>. `WEB_PORT` changes the port; `BACKEND_UPSTREAM` (default
   `host.docker.internal:8000`) says where the backend is, as seen from the container.

Without Docker, `npm run build` then `npm run preview` in `frontend/` serves the built app with the same
proxy rules on port 4173; `npm run dev` does so on 5173 with hot reload.

## What the proxy enforces

- **Body size.** 1 MiB by default, 22 MiB for document upload and new versions, 6 MiB for revisions: just
  above the backend's own limits, so oversized bodies stop at the proxy first.
- **Headers on the app's pages.** A content-security policy that allows only the app's own scripts, styles
  (inline `style` attributes are allowed, React uses them), fonts and images; no framing; no referrer;
  `nosniff`. The theme is set by `theme-init.js` rather than an inline script so `script-src` stays `'self'`.
- **Caching.** `index.html` is revalidated on every load; hashed files under `/assets/` are cached for a year.
- **Timeouts.** Reads wait up to 180 s, because a question waits for the model.

## Before this faces anything but a laptop

- **TLS.** The proxy listens on plain HTTP. Put TLS in front of it (the backend enforces an HTTPS posture
  outside development; see `Backend/docs/authentication.md`) and set `ALLOWED_HOSTS` on the backend to the real
  host name. The backend trusts `X-Forwarded-*` only from addresses listed in `TRUSTED_PROXY_IPS`.
- **Sign-in.** Today's login is the development password login, and the backend reports
  `production_ready: false` until the approved identity provider replaces it.
- **Rate limits** at the edge are not configured here: the backend states the proxy is the first line for them.
