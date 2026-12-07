# Gestionale Paola frontend: static PWA build served by unprivileged nginx on :8080,
# with /api proxied to the backend (API_UPSTREAM, default app:8080 in the stack network).
#   docker build --platform linux/amd64 -t saas-gestionale-frontend:local frontend

# The build output is plain static files, so the build stage runs on the builder's platform.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_BUILD_REF
ARG VITE_BUILD_SHA
# Real build: mocks off (VITE_API_MOCKS is only set by the development/mock modes).
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
# host:port of the backend; resolved at request time through the Docker DNS.
ENV API_UPSTREAM=app:8080 \
    NGINX_ENVSUBST_FILTER=API_UPSTREAM
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY --chmod=755 nginx/40-deployment-info.sh /docker-entrypoint.d/40-deployment-info.sh
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
