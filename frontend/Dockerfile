# The web tier: builds the app and serves it with nginx, which also forwards the API paths to the backend.
# The backend is built to sit behind one reverse proxy on the same origin (no CORS, no cookies); this is it.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/proxy_api.conf /etc/nginx/proxy_api.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Where the backend listens, seen from this container.
ENV BACKEND_UPSTREAM=host.docker.internal:8000
EXPOSE 8080
