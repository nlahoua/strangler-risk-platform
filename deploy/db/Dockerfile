# Database per product (ADR-0006): PostgreSQL 17 with openssl (for TLS with cloud hosting) and init scripts.
# One image for all ten product databases; the hosting class controls DB_TLS (required = encrypted only).
FROM postgres:17.12-alpine
RUN apk add --no-cache openssl
COPY --chmod=0755 init/ /docker-entrypoint-initdb.d/
