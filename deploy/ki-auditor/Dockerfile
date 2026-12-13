# KI-Auditor (telemetry airlock): checks software, container state, network and regulation
# without access to the ten isolated database pair networks (ADR-0006) or business customer data.
FROM python:3.12-alpine
WORKDIR /app
COPY auditor.py /app/auditor.py
EXPOSE 8090
USER nobody
CMD ["python3", "/app/auditor.py"]
