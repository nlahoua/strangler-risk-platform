# Build stage: Node - build TypeScript + Vite (reproducible via package-lock.json)
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Runtime stage: Nginx serves the UI, presentation, downloads and data, and forwards /api
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-headers.conf /etc/nginx/snippets/headers.conf
COPY nginx-proxy.conf /etc/nginx/snippets/proxy.conf
COPY nginx-proxy-hide-headers.conf /etc/nginx/snippets/proxy-hide-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1/healthz || exit 1
