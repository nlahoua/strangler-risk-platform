"""
Generates the network map for the "Netzwerk" page (frontend/public/data/network.json) from the configuration files:

  docker-compose.yml                 containers, groups (label io.riskplatform.group), networks, ports, dependencies, environment
  deploy/docker-compose.direct.yml   overlay for direct access (additional networks and ports, local only)
  frontend/nginx.conf                routes of the gateway (upstream groups, fallback to the monolith)
  deploy/monitoring/prometheus.yml   scrape targets of Prometheus
  deploy/monitoring/grafana/...      data source of Grafana
  deploy/monitoring/traffic.sh       target of the load generator

    python scripts/build_network_map.py

A new container in docker-compose.yml appears on the page automatically after the next run; a test
(tests/test_network_map.py) fails as long as the map has not been regenerated.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend" / "public" / "data" / "network.json"
PROJECT = "risk-platform"
SOURCES = ["docker-compose.yml", "deploy/docker-compose.direct.yml", "frontend/nginx.conf",
           "deploy/monitoring/prometheus.yml", "deploy/monitoring/grafana/provisioning/datasources/prometheus.yml",
           "deploy/monitoring/traffic.sh"]

#: Logical groups in display order (top to bottom). Unknown groups → "other".
GROUPS = [
    {"id": "gateway", "label": "Zugang und Gateway", "text": "Einziger Zugang von außen; liefert das Dashboard aus und leitet jede Anfrage weiter."},
    {"id": "monolith", "label": "Ist: modularer Monolith", "text": "Alle zehn Produkte in einem Prozess; Rückfall für die API, solange ein Produkt-Container fehlt."},
    {"id": "product", "label": "Ziel: Produkt-Container", "text": "Je Produkt ein Container mit REST-API, eigener App und Simulation (ADR-0005)."},
    {"id": "database", "label": "Daten: eine Datenbank je Produkt", "text": "PostgreSQL je Produkt im eigenen Paar-Netz, ohne Port (ADR-0006)."},
    {"id": "monitoring", "label": "Betrieb und Monitoring", "text": "Messwerte, Dashboards und synthetische Last (Profil „monitoring“)."},
    {"id": "other", "label": "Weitere Container", "text": "Container ohne Gruppen-Label in docker-compose.yml."},
]


def load_yaml(rel: str) -> dict:
    p = ROOT / rel
    return yaml.safe_load(p.read_text(encoding="utf-8")) if p.exists() else {}


def as_list(v) -> list:
    if v is None:
        return []
    return list(v) if isinstance(v, list) else list(v.keys())


def env_of(svc: dict) -> dict:
    e = svc.get("environment") or {}
    if isinstance(e, list):
        return dict(x.split("=", 1) for x in e if "=" in x)
    return {k: str(v) for k, v in e.items()}


def product_meta() -> dict:
    out = {}
    for f in (ROOT / "frontend" / "src" / "products" / "meta").glob("*.json"):
        m = json.loads(f.read_text(encoding="utf-8"))
        out[m["slug"]] = m
    return out


def ports_of(svc: dict) -> list[dict]:
    out = []
    for p in svc.get("ports") or []:
        if isinstance(p, dict):
            out.append({"host": f"{p.get('host_ip', '0.0.0.0')}:{p.get('published')}", "container": int(p["target"])})
            continue
        s = str(p).strip('"')
        s = re.sub(r"\$\{[A-Z_]+:-([^}]*)\}", r"\1", s)        # ${VAR:-default} → default
        parts = s.split(":")
        container = int(parts[-1].split("/")[0])
        host = ":".join(parts[:-1]) if len(parts) > 2 else f"0.0.0.0:{parts[0]}"
        out.append({"host": host, "container": container})
    return out


def main() -> None:
    compose = load_yaml("docker-compose.yml")
    overlay = load_yaml("deploy/docker-compose.direct.yml")
    meta = product_meta()
    services = compose["services"]

    # ---------------------------------------------------------------- Container
    containers = []
    for name, svc in services.items():
        labels = svc.get("labels") or {}
        group = labels.get("io.riskplatform.group", "other")
        group = group if any(g["id"] == group for g in GROUPS) else "other"
        product = labels.get("io.riskplatform.product") or (name if name in meta else None)
        title = labels.get("io.riskplatform.title")
        if not title:
            if group == "product" and name in meta:
                title = meta[name]["name"]
            elif group == "database" and product in meta:
                title = f"Datenbank {meta[product]['name']}"
            else:
                title = name
        env = env_of(svc)
        hosting = labels.get("io.riskplatform.hosting") or {"ON_PREMISES": "on-premises", "CLOUD_HOSTING": "cloud-hosting"}.get(env.get("PLATFORM_DB_HOSTING", ""))
        family = None
        if group in ("product", "database") and product in meta:
            family = "Core-Familie" if meta[product]["name"].startswith("Core") else "SaaS, KI und Kooperation"
        containers.append({
            "service": name,
            "name": svc.get("container_name") or f"{PROJECT}-{name}-1",
            "title": title,
            "group": group,
            "family": family,
            "product": product,
            "hosting": hosting,
            "image": svc.get("image") or "(eigener Build)",
            "profiles": svc.get("profiles") or [],
            "networks": as_list(svc.get("networks")) or ["default"],
            "ports": ports_of(svc),
            "memLimit": svc.get("mem_limit"),
            "healthcheck": "healthcheck" in svc or name == "frontend",
        })
    known = {c["service"] for c in containers}

    # ---------------------------------------------------------------- Networks
    net_defs = compose.get("networks") or {}
    purpose = {
        "edge": "Zugang von außen: Nur das Gateway hängt hier und veröffentlicht einen Port.",
        "backend": "Intern, ohne Internetzugang: Gateway, Monolith, Produkt-Container, Monitoring und KI-Auditor.",
        "llm-egress": "Ausgehendes HTTPS-Netz nur für den KI-Auditor (Telemetrie-Airlock zu Online-LLMs wie Claude, Gemini, ChatGPT), ohne veröffentlichten Port.",
    }
    networks = []
    for n, d in net_defs.items():
        d = d or {}
        members = [c["service"] for c in containers if n in c["networks"]]
        text = purpose.get(n)
        if not text and n.startswith("db-"):
            prod = n[3:]
            text = f"Paar-Netz: nur {meta.get(prod, {}).get('name', prod)} und seine Datenbank (1:1, ADR-0006)."
        networks.append({"name": n, "dockerName": f"{PROJECT}_{n}", "internal": bool(d.get("internal")),
                         "kind": "pair" if n.startswith("db-") else n if n in ("edge", "backend") else "other",
                         "purpose": text or ("intern" if d.get("internal") else "mit Internetzugang"),
                         "members": members, "overlay": False})
    for n, d in (overlay.get("networks") or {}).items():
        members = [s for s, v in (overlay.get("services") or {}).items() if n in as_list(v.get("networks"))]
        networks.append({"name": n, "dockerName": f"{PROJECT}_{n}", "internal": bool((d or {}).get("internal")),
                         "kind": "overlay", "purpose": "Nur mit dem Overlay deploy/docker-compose.direct.yml (lokale Vorführung): "
                         "Direktzugriff auf die Apps über eigene Ports; die Produkt-Container haben damit Internetzugang.",
                         "members": members, "overlay": True})

    # ---------------------------------------------------------------- Connections
    links: dict[tuple[str, str, str], dict] = {}

    def link(src, dst, kind, port, protocol, text, fallback=False, tls=None):
        if dst not in known and dst != "host" or src not in known and src != "host":
            return
        key = (src, dst, kind)
        if key in links:
            if text not in links[key]["routes"]:
                links[key]["routes"].append(text)
            links[key]["fallback"] = links[key]["fallback"] and fallback
            return
        links[key] = {"from": src, "to": dst, "kind": kind, "port": port, "protocol": protocol, "routes": [text],
                      "fallback": fallback, "tls": tls}

    # Published ports: access from the host
    for c in containers:
        for p in c["ports"]:
            link("host", c["service"], "access", p["container"], "HTTP", f"Port {p['host']} → {p['container']}")
    # Gateway routes from nginx.conf
    nginx = (ROOT / "frontend" / "nginx.conf").read_text(encoding="utf-8")
    for up, body in re.findall(r"upstream\s+([\w-]+)\s*\{([^}]*)\}", nginx):
        for host, port, rest in re.findall(r"server\s+([\w-]+):(\d+)([^;]*);", body):
            backup = "backup" in rest
            if up.startswith("app-"):
                text = f"/apps/{up[4:]}/ – eigenständige App"
            elif up in meta:
                text = f"/api/{up}/ – REST-API" + (" (Rückfall, solange der Container fehlt)" if backup else "")
            elif up == "monolith":
                text = "/api/… übrige Pfade (z. B. /api/platform/info)"
            elif up == "grafana":
                text = "/grafana/ – Dashboards (nur lesend)"
            elif up == "prometheus":
                text = "/prometheus/api/v1/query – feste Abfragen, nur GET"
            elif up == "ki-auditor":
                text = "/ki-auditor/ – KI-Auditor (Telemetrie-Airlock, nur Metadaten)"
            else:
                text = f"upstream {up}"
            link("frontend", host, "http", int(port), "HTTP", text, fallback=backup)
    # Database connections from the environment of the product containers
    for name, svc in services.items():
        url = env_of(svc).get("SPRING_DATASOURCE_URL", "")
        m = re.match(r"jdbc:postgresql://([\w-]+):(\d+)/(\w+)(?:\?(.*))?", url)
        if m:
            tls = "sslmode=require" in (m.group(4) or "") or "sslmode=verify" in (m.group(4) or "")
            link(name, m.group(1), "sql", int(m.group(2)), "PostgreSQL" + (" über TLS" if tls else ""),
                 f"Datenbank „{m.group(3)}“, Rolle „{env_of(svc).get('SPRING_DATASOURCE_USERNAME', '?')}“", tls=tls)
    # Scrape targets of Prometheus
    prom = load_yaml("deploy/monitoring/prometheus.yml")
    for job in prom.get("scrape_configs", []):
        for sc in job.get("static_configs", []):
            for t in sc.get("targets", []):
                host, port = t.split(":")
                link("prometheus", host, "metrics", int(port), "HTTP", f"{job.get('metrics_path', '/metrics')} alle {prom.get('global', {}).get('scrape_interval', '?')}")
    # Data source of Grafana
    ds = load_yaml("deploy/monitoring/grafana/provisioning/datasources/prometheus.yml")
    for d in ds.get("datasources", []):
        m = re.match(r"https?://([\w-]+):(\d+)", d.get("url", ""))
        if m:
            link("grafana", m.group(1), "datasource", int(m.group(2)), "HTTP", f"Datenquelle „{d.get('name')}“")
    # Target of the load generator
    traffic = (ROOT / "deploy" / "monitoring" / "traffic.sh").read_text(encoding="utf-8")
    m = re.search(r'GATEWAY="\$\{GATEWAY:-https?://([\w-]+)(?::(\d+))?\}"', traffic)
    if m and "traffic" in known:
        link("traffic", m.group(1), "load", int(m.group(2) or 80), "HTTP", "synthetische Anfragen an /api/…, rund 5 je Sekunde")
    # Audit targets of the KI-Auditor (telemetry airlock: reads only metadata endpoints in the network "backend", no DB access)
    if "ki-auditor" in known:
        if "backend" in known:
            link("ki-auditor", "backend", "audit", 8080, "HTTP", "/api/platform/info – nur Laufzeit- und Prozess-Metadaten (Airlock)")
        for prod in sorted(meta):
            if prod in known:
                link("ki-auditor", prod, "audit", 8080, "HTTP", f"/api/{prod}/service-info – nur Prozess-, TLS- und DB-Status (0 Fachdaten)")
        if "prometheus" in known:
            link("ki-auditor", "prometheus", "audit", 9090, "HTTP", "/api/v1/query – nur Messziele (up) und Fehlerraten")
    # Dependencies without a detected connection (e.g. new containers)
    for name, svc in services.items():
        for dep in as_list(svc.get("depends_on")):
            if not any(k[0] == name and k[1] == dep for k in links):
                link(name, dep, "depends", None, "–", "startet nach diesem Container (depends_on)")

    overlay_ports = []
    for s, v in (overlay.get("services") or {}).items():
        for p in ports_of(v):
            overlay_ports.append({"service": s, **p})

    data = {
        "project": PROJECT,
        "sources": SOURCES,
        "groups": GROUPS,
        "containers": containers,
        "networks": networks,
        "links": list(links.values()),
        "overlay": {"file": "deploy/docker-compose.direct.yml", "ports": overlay_ports},
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"geschrieben: {OUT.relative_to(ROOT)} · {len(containers)} Container, {len(networks)} Netze, {len(links)} Verbindungen")


if __name__ == "__main__":
    main()
