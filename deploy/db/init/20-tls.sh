#!/bin/sh
# Hosting class (ADR-0006, simulated): cloud-hosting databases accept only encrypted connections
# (DB_TLS=required, self-signed certificate in the volume), on-premises databases also unencrypted ones within the
# isolated pair network. Runs only on the first start with an empty volume.
set -eu
if [ "${DB_TLS:-off}" = "required" ]; then
  openssl req -new -x509 -days 3650 -nodes -subj "/CN=${DB_TLS_CN:-db}" \
    -keyout "$PGDATA/server.key" -out "$PGDATA/server.crt" 2>/dev/null
  chmod 600 "$PGDATA/server.key"
  cat >> "$PGDATA/postgresql.conf" <<'EOF'
ssl = on
ssl_cert_file = 'server.crt'
ssl_key_file = 'server.key'
ssl_min_protocol_version = 'TLSv1.2'
EOF
  cat > "$PGDATA/pg_hba.conf" <<'EOF'
# Cloud hosting (simulated): TLS only over the network
local     all all     trust
hostssl   all all all scram-sha-256
hostnossl all all all reject
EOF
else
  cat > "$PGDATA/pg_hba.conf" <<'EOF'
# On-premises (simulated): data center network, connection within the isolated pair network
local all all     trust
host  all all all scram-sha-256
EOF
fi
