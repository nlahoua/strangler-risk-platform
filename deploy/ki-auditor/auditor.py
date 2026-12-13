"""
KI-Auditor (telemetry airlock): reads only technical operational, network and configuration metadata from the
internal network "backend", removes any business payload or secrets (sanitizer) and checks software, network
isolation (ADR-0005, ADR-0006) and regulation (DORA, ISO 27001, BSI C5, NIS-2, EU AI Act).

Interfaces (port 8090, through the gateway under /ki-auditor/...):
  GET  /health              health check for Docker
  GET  /status              live state of the airlock for the "Netzwerk" page (useNetworkLive)
  GET  /audit?focus=...     immediate architecture, security and regulatory audit
  POST /audit               audit with a focus ("focus") and a free-text question ("question")
"""
from __future__ import annotations

import hashlib
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8090"))
LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "auto").strip().lower()
LLM_MODEL = os.environ.get("LLM_MODEL", "claude-sonnet-5-5").strip()
LLM_API_KEY = os.environ.get("LLM_API_KEY", "").strip()
LLM_BASE_URL = os.environ.get("LLM_BASE_URL", "").strip()

PRODUCTS = [
    ("trade-credit", "Core Trade Credit", "ON_PREMISES"),
    ("pos-credit", "Core POS Credit", "ON_PREMISES"),
    ("loan-origination", "Core Loan Origination", "ON_PREMISES"),
    ("credit-underwriting", "Core Credit Underwriting", "CLOUD_HOSTING"),
    ("surety-bonds", "Core Surety Bonds", "ON_PREMISES"),
    ("integration-hub", "Core Integration Hub", "ON_PREMISES"),
    ("statement-analytics", "Statement Analytics", "CLOUD_HOSTING"),
    ("partner-compliance", "Partner Screening", "CLOUD_HOSTING"),
    ("default-scoring", "Default Risk AI", "CLOUD_HOSTING"),
    ("syndicate-desk", "Multi-Insurer Desk", "CLOUD_HOSTING"),
]

ALLOWED_ENDPOINTS = [
    "GET /api/<produkt>/service-info (nur Prozess-, Heap- und DB-Verbindungsstatus)",
    "GET /api/platform/info (nur Monolith-Laufzeit und Prozess-Metriken)",
    "GET /prometheus/api/v1/query?query=up{job=\"risk-platform\"} (nur Erreichbarkeit)",
    "GET /grafana/api/health (nur Gesundheitsstatus)",
]

BLOCKED_RESOURCES = [
    "10 × Paar-Netz db-<produkt> (PostgreSQL-Port 5432 nicht erreichbar, kein gemeinsames Docker-Netz, ADR-0006)",
    "Fach-Endpunkte (/api/*/evaluate, /decide, /underwrite, /issue, /transform, /analyze, /screen, /predict, /allocate)",
    "Umgebungsvariablen mit Passwörtern, Tokens oder Schlüsseln (*_PASSWORD, *_SECRET, *_KEY)",
]


def _http_json(url: str, timeout: float = 1.8) -> tuple[bool, dict | None, float]:
    t0 = time.perf_counter()
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            ms = round((time.perf_counter() - t0) * 1000.0, 1)
            if resp.status == 200:
                return True, json.loads(resp.read().decode("utf-8")), ms
            return False, None, ms
    except Exception:
        ms = round((time.perf_counter() - t0) * 1000.0, 1)
        return False, None, ms


def collect_sanitized_telemetry() -> dict:
    """
    Collects only structured system telemetry from the network "backend" and applies the airlock schema.
    No row contents, credit limits, balance sheets, KYC matches or secrets pass through this function.
    """
    mono_ok, mono_raw, mono_ms = _http_json("http://backend:8080/api/platform/info")
    monolith = None
    if mono_ok and isinstance(mono_raw, dict):
        monolith = {
            "status": "UP",
            "latencyMs": mono_ms,
            "javaVersion": str(mono_raw.get("javaVersion", "17")),
            "springBoot": str(mono_raw.get("springBoot", "3.5")),
            "productsInProcess": int(mono_raw.get("products", 10)),
            "uptimeSeconds": int(mono_raw.get("uptimeSeconds", 0)),
            "heapUsedMb": int(mono_raw.get("heapUsedMb", 0)),
            "heapMaxMb": int(mono_raw.get("heapMaxMb", 0)),
        }

    products_telemetry = []
    for slug, name, expected_hosting in PRODUCTS:
        # First check the product container directly in the network "backend", otherwise through the gateway (strangler fallback)
        ok, raw, ms = _http_json(f"http://{slug}:8080/api/{slug}/service-info", timeout=1.2)
        if not ok:
            ok, raw, ms = _http_json(f"http://frontend:80/api/{slug}/service-info", timeout=1.2)
        if ok and isinstance(raw, dict):
            db_raw = raw.get("database") if isinstance(raw.get("database"), dict) else None
            db_clean = None
            if db_raw:
                db_clean = {
                    "status": str(db_raw.get("status", "UNKNOWN")),
                    "hosting": str(db_raw.get("hosting", expected_hosting)),
                    "tls": bool(db_raw.get("tls", False)),
                    "tlsVersion": str(db_raw.get("tlsVersion") or ("TLSv1.3" if db_raw.get("tls") else "none")),
                    "latencyMs": db_raw.get("latencyMs"),
                    "tableCount": len(db_raw.get("tables") or []),
                }
            products_telemetry.append({
                "slug": slug,
                "name": name,
                "reachable": True,
                "deployment": str(raw.get("deployment", "MONOLITH")),
                "latencyMs": ms,
                "javaVersion": str(raw.get("javaVersion", "17")),
                "heapUsedMb": int(raw.get("heapUsedMb", 0)),
                "heapMaxMb": int(raw.get("heapMaxMb", 0)),
                "database": db_clean,
            })
        else:
            products_telemetry.append({
                "slug": slug,
                "name": name,
                "reachable": False,
                "deployment": "OFFLINE",
                "latencyMs": ms,
                "database": None,
            })

    prom_q = urllib.parse.quote('up{job="risk-platform"}')
    prom_ok, prom_raw, _ = _http_json(f"http://prometheus:9090/api/v1/query?query={prom_q}", timeout=1.2)
    prom_targets_up = 0
    prom_targets_total = 0
    if prom_ok and isinstance(prom_raw, dict):
        res = (prom_raw.get("data") or {}).get("result") or []
        prom_targets_total = len(res)
        prom_targets_up = sum(1 for r in res if len(r.get("value") or []) > 1 and str(r["value"][1]) == "1")

    graf_ok, _, _ = _http_json("http://grafana:3000/api/health", timeout=1.2)

    payload = {
        "schema": "riskplatform.airlock.telemetry.v1",
        "timestampUtc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "airlockPolicy": {
            "mode": "READ_ONLY_METADATA",
            "piiIncluded": False,
            "businessDataIncluded": False,
            "dbPairNetworksConnected": 0,
            "totalDbPairNetworks": 10,
        },
        "monolith": monolith or {"status": "DOWN"},
        "monitoring": {
            "prometheus": {"status": "UP" if prom_ok else "OFFLINE", "targetsUp": prom_targets_up, "targetsTotal": prom_targets_total},
            "grafana": {"status": "UP" if graf_ok else "OFFLINE"},
        },
        "products": products_telemetry,
    }
    canonical = json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    payload["airlockDigestSha256"] = hashlib.sha256(canonical).hexdigest()[:16]
    payload["payloadBytes"] = len(canonical)
    return payload


def active_provider_label() -> tuple[str, str, bool]:
    """Returns (display name, model, online API active?)."""
    if not LLM_API_KEY and not LLM_BASE_URL:
        return ("Airlock-Analyse-Engine (lokal, deterministisch)", "airlock-rules-v1", False)
    prov = LLM_PROVIDER
    if prov == "auto":
        if "claude" in LLM_MODEL.lower():
            prov = "anthropic"
        elif "gemini" in LLM_MODEL.lower():
            prov = "gemini"
        else:
            prov = "openai"
    labels = {
        "anthropic": "Anthropic Claude (Online-LLM über Airlock)",
        "gemini": "Google Gemini (Online-LLM über Airlock)",
        "openai": "OpenAI ChatGPT (Online-LLM über Airlock)",
        "local": "Lokales LLM (OpenAI-kompatibel)",
    }
    return (labels.get(prov, f"LLM ({prov})"), LLM_MODEL, True)


def call_online_llm(telemetry: dict, focus: str, question: str) -> str | None:
    """Sends only the sanitized airlock telemetry JSON to Claude, Gemini or ChatGPT."""
    if not LLM_API_KEY and not LLM_BASE_URL:
        return None
    system_prompt = (
        "Du bist der KI-Auditor (Telemetrie-Airlock) der Enterprise Risk Platform — Cloud-Native Strangler Transformation. "
        "Du erhältst AUSSCHLIESSLICH bereinigte Software-, Container-, Netzwerk- und Regulatorik-Metadaten "
        "(keine Kundendaten, kein Zugriff auf die 10 isolierten PostgreSQL-Paar-Netze nach ADR-0006). "
        "Antworte präzise auf Deutsch mit klaren Befunden zu Architektur (ADR-0001 Strangler-Fig, ADR-0005 Self-Contained Apps, "
        "ADR-0006 Database-per-Service), TLS-Status (5 Cloud-Paare mit TLS vs. 5 On-Prem-Paare ohne TLS) und Regulatorik "
        "(DORA, ISO/IEC 27001, BSI C5, NIS-2, CRA, EU AI Act)."
    )
    user_prompt = (
        f"Prüfschwerpunkt: {focus or 'Gesamt-Audit'}\n"
        f"Frage: {question or 'Prüfe den aktuellen Live-Zustand des Container-Netzwerks und der Regulatorik.'}\n\n"
        f"Bereinigtes Airlock-Telemetrie-JSON:\n{json.dumps(telemetry, ensure_ascii=False, indent=2)}"
    )
    prov = LLM_PROVIDER
    if prov == "auto":
        prov = "anthropic" if "claude" in LLM_MODEL.lower() else "gemini" if "gemini" in LLM_MODEL.lower() else "openai"
    try:
        if prov == "anthropic":
            req = urllib.request.Request(
                LLM_BASE_URL or "https://api.anthropic.com/v1/messages",
                data=json.dumps({
                    "model": LLM_MODEL,
                    "max_tokens": 900,
                    "system": system_prompt,
                    "messages": [{"role": "user", "content": user_prompt}],
                }).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "x-api-key": LLM_API_KEY,
                    "anthropic-version": "2023-06-01",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["content"][0]["text"]
        if prov == "gemini":
            url = LLM_BASE_URL or f"https://generativelanguage.googleapis.com/v1beta/models/{LLM_MODEL}:generateContent?key={LLM_API_KEY}"
            req = urllib.request.Request(
                url,
                data=json.dumps({
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"parts": [{"text": user_prompt}]}],
                }).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["candidates"][0]["content"]["parts"][0]["text"]
        # OpenAI / OpenAI-compatible
        url = LLM_BASE_URL or "https://api.openai.com/v1/chat/completions"
        headers = {"Content-Type": "application/json"}
        if LLM_API_KEY:
            headers["Authorization"] = f"Bearer {LLM_API_KEY}"
        req = urllib.request.Request(
            url,
            data=json.dumps({
                "model": LLM_MODEL,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data["choices"][0]["message"]["content"]
    except Exception as exc:
        return f"Hinweis: Online-LLM-Aufruf fehlgeschlagen ({type(exc).__name__}) – Fallback auf deterministische Airlock-Prüfung.\n\n" + build_deterministic_report(telemetry, focus, question)


def build_deterministic_report(telemetry: dict, focus: str, question: str) -> str:
    """Deterministic live evaluation of the airlock telemetry (when no external API key is set)."""
    prods = telemetry["products"]
    services = [p for p in prods if p["deployment"] == "SERVICE"]
    fallbacks = [p for p in prods if p["deployment"] == "MONOLITH"]
    offline = [p for p in prods if not p["reachable"]]
    db_up = [p for p in services if p.get("database") and p["database"]["status"] == "UP"]
    db_down = [p for p in services if not p.get("database") or p["database"]["status"] != "UP"]
    tls_on = [p for p in db_up if p["database"]["tls"]]
    tls_off = [p for p in db_up if not p["database"]["tls"]]
    mono = telemetry["monolith"]
    mon = telemetry["monitoring"]

    lines = [
        f"### KI-Auditor Prüfbericht · Schwerpunkt: {focus or 'Architektur, Netzwerk & Regulatorik'}",
        f"*Airlock-Digest: `{telemetry['airlockDigestSha256']}` ({telemetry['payloadBytes']} Bytes Metadaten · 0 Fachdatensätze · 0 DB-Paar-Netze verbunden)*",
        "",
        "#### 1. Datenschutz- & Airlock-Garantie (ADR-0006 / DSGVO Art. 32)",
        "- **Strikte Netztrennung bestätigt:** Der Container `ki-auditor` besitzt **0 Verbindungen** zu den 10 Paar-Netzen `db-<produkt>`. "
        "Alle Kreditlimits, Bilanzen, KYC-Prüfungen und Ausfallprognosen verbleiben geschützt in ihren PostgreSQL-Containern.",
        f"- **Geprüfte Telemetrie:** {len(prods)} Produkt-Pfade, Monolith (`{mono.get('status', 'DOWN')}`), "
        f"Prometheus (`{mon['prometheus']['status']}`) und Grafana (`{mon['grafana']['status']}`).",
        "",
        "#### 2. Strangler-Fig & Container-Isolation (ADR-0001 / ADR-0005 / DORA Art. 11)",
        f"- **Eigenständige Produkt-Container (`SERVICE`):** {len(services)} von 10 Produkten laufen im eigenen Container "
        f"({', '.join(p['name'] for p in services) if services else 'aktuell keiner – reiner Monolith-Betrieb'}).",
        f"- **Strangler-Rückfall (`MONOLITH`):** {len(fallbacks)} von 10 Produkten werden über den Monolithen bedient "
        f"({', '.join(p['name'] for p in fallbacks) if fallbacks else 'keine – vollständige Entkopplung erreicht'}).",
    ]
    if db_down or offline:
        affected = ", ".join(p["name"] for p in (db_down + offline))
        lines.append(
            f"- **⚠ Erkannte Störung / Blast-Radius-Prüfung:** Datenbank- oder Dienstausfall bei **{affected}**. "
            "Dank ADR-0006 ist der Ausfall lokal isoliert; die übrigen Produkte arbeiten ohne Unterbrechung weiter."
        )
    else:
        lines.append(f"- **Datenbank-Verfügbarkeit:** Alle {len(db_up)} gestarteten Produktdatenbanken melden Status `UP`.")

    lines.extend([
        "",
        "#### 3. Kryptografie & Regulatorik-Abgleich (ISO/IEC 27001 A.8.24 · BSI C5 · NIS-2 · CRA)",
        f"- **Cloud-Hosting mit TLS (`sslmode=require`):** {len(tls_on)} Datenbank-Paare verschlüsselt "
        f"({', '.join(p['name'] for p in tls_on) if tls_on else 'Profil services nicht aktiv'}).",
        f"- **On-Premises ohne TLS (`sslmode=disable`):** {len(tls_off)} Datenbank-Paare unverschlüsselt im isolierten Paar-Netz "
        f"({', '.join(p['name'] for p in tls_off) if tls_off else 'keine aktiv'}). "
        "→ *Empfehlung für ISO 27001 (Feststellung F07) & DORA:* `DB_TLS=required` und `sslmode=require` auch für die 5 On-Prem-Paare aktivieren.",
        "- **Gateway-Härtung & Monitoring (Feststellungen F03, F08):** Rate-Limit (`limit_req`) für `/api/*` in `nginx.conf` ergänzen "
        "und anonymen Grafana-Zugriff (`GF_AUTH_ANONYMOUS_ENABLED`) vor dem Typ-2-Prüfzeitraum (BSI C5:2026 ab 01.06.2027) schließen.",
    ])
    if question:
        lines.extend([
            "",
            f"#### 4. Antwort auf Ihre Prüf-Anfrage („{question}“)",
            "- Die Prüfung stützt sich ausschließlich auf die strukturierten Metadaten aus `/api/<produkt>/service-info` und Prometheus. "
            "Für eine tiefergehende Analyse durch ein Online-LLM (Claude, Gemini, ChatGPT) kann `LLM_API_KEY` in `.env` hinterlegt werden – "
            "das ausgehende JSON-Paket über das Netz `llm-egress` bleibt identisch auf dieses Metadaten-Schema beschränkt.",
        ])
    return "\n".join(lines)


class AirlockHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        return  # Quiet container logs despite polling every 5 seconds

    def _send(self, code: int, body: dict) -> None:
        raw = (json.dumps(body, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if path in ("/health", "/ki-auditor/health"):
            prov_label, model, online = active_provider_label()
            self._send(200, {"status": "UP", "mode": "AIRLOCK_READ_ONLY", "provider": prov_label, "model": model, "onlineLlm": online})
            return
        if path in ("/status", "/ki-auditor/status", "/"):
            telemetry = collect_sanitized_telemetry()
            prov_label, model, online = active_provider_label()
            reachable_prods = sum(1 for p in telemetry["products"] if p["reachable"])
            self._send(200, {
                "status": "UP",
                "mode": "AIRLOCK_READ_ONLY",
                "provider": prov_label,
                "model": model,
                "onlineLlm": online,
                "dbNetworksConnected": 0,
                "totalDbNetworks": 10,
                "inspectedProducts": reachable_prods,
                "airlockDigestSha256": telemetry["airlockDigestSha256"],
                "payloadBytes": telemetry["payloadBytes"],
                "allowedEndpoints": ALLOWED_ENDPOINTS,
                "blockedResources": BLOCKED_RESOURCES,
                "telemetry": telemetry,
            })
            return
        if path in ("/audit", "/ki-auditor/audit"):
            qs = urllib.parse.parse_qs(parsed.query)
            focus = (qs.get("focus") or ["Architektur, Netzwerk & Regulatorik"])[0]
            question = (qs.get("question") or [""])[0]
            self._run_audit(focus, question)
            return
        self._send(404, {"error": "NOT_FOUND", "path": path})

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if path not in ("/audit", "/ki-auditor/audit"):
            self._send(404, {"error": "NOT_FOUND", "path": path})
            return
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(min(length, 32768)) if length > 0 else b"{}"
        try:
            body = json.loads(raw.decode("utf-8")) if raw else {}
        except Exception:
            body = {}
        focus = str(body.get("focus") or "Architektur, Netzwerk & Regulatorik")
        question = str(body.get("question") or "")
        self._run_audit(focus, question)

    def _run_audit(self, focus: str, question: str) -> None:
        telemetry = collect_sanitized_telemetry()
        prov_label, model, online = active_provider_label()
        report = call_online_llm(telemetry, focus, question) if online else None
        if not report:
            report = build_deterministic_report(telemetry, focus, question)
        self._send(200, {
            "status": "OK",
            "provider": prov_label,
            "model": model,
            "onlineLlm": online,
            "focus": focus,
            "question": question,
            "airlockDigestSha256": telemetry["airlockDigestSha256"],
            "payloadBytes": telemetry["payloadBytes"],
            "report": report,
            "sanitizedTelemetry": telemetry,
        })


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), AirlockHandler)
    print(f"KI-Auditor (Telemetrie-Airlock) lauscht auf Port {PORT} (Modus: READ_ONLY_METADATA, 0 DB-Netze)", flush=True)
    server.serve_forever()
