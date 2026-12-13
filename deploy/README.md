# Deployment auf einen Live-Server (Docker)

Der Demonstrator läuft in zwei Betriebsformen aus demselben Code:

| Container | Inhalt | Erreichbar |
|-----------|--------|------------|
| `frontend` | Nginx: React-Oberfläche, Dashboards, Präsentation (Folien, PPTX, PDF), Excel-Download; API-Gateway `/api` | öffentlich (`WEB_PORT`) |
| `backend` | Modularer Monolith (Ist): Spring Boot 3.5 (Java 17), REST-API aller zehn Produkte | nur intern |
| `trade-credit` … `syndicate-desk` | Profil `services` (Ziel): je Produkt ein eigener Spring-Boot-Container mit API **und eigener App** (ADR-0005), derselbe Code auf der Java-21-Laufzeit (ADR-0004) | App über `/apps/<produkt>/`, sonst nur intern |
| `OnPremises_…-db`, `CloudHosting_…-db` | Profil `services`: je Produkt eine eigene PostgreSQL-17-Datenbank (ADR-0006) | nur für den eigenen Produkt-Container |

Das Gateway leitet `/api/<produkt>/…` an den Container des Produkts, wenn er läuft, sonst an den Monolithen.
Optional übernimmt ein weiterer Container (`caddy`) HTTPS mit automatischem Let's-Encrypt-Zertifikat.

## Voraussetzungen

- Linux-Server (z. B. Ubuntu 24.04) mit **Docker Engine ≥ 24** und **Docker Compose v2** (`docker compose version`)
- Monolith: 1 vCPU und 1 GB RAM reichen (gemessen ca. 180 MB; Limits: Backend 512 MB, Frontend 128 MB)
- Zielbild mit zehn Produkt-Containern und zehn Datenbanken: 2 vCPU und 4 GB RAM (gemessen am 19.11.2026 nach gut einem
  Tag Laufzeit: 198–228 MB je Produkt-Container, Limit 320 MB; 15–22 MB je Datenbank, Limit 128 MB; alle 26 Container
  einschließlich Monolith, Gateway, Monitoring und KI-Auditor zusammen ca. 2,7 GB)
- Für HTTPS: DNS-Eintrag (A/AAAA) der Domain auf den Server, Ports 80 und 443 offen

## Variante A — schnell (HTTP)

```bash
git clone https://github.com/nlahoua/strangler-risk-platform.git
cd strangler-risk-platform
cp .env.example .env          # WEB_PORT=80 setzen
docker compose up -d --build --wait
curl -fsS http://localhost/healthz      # -> ok
```

## Variante B — empfohlen (HTTPS mit Caddy)

```bash
cp .env.example .env
# in .env:  DOMAIN=demo.ihre-domain.de   WEB_BIND=127.0.0.1   WEB_PORT=8080
docker compose -f docker-compose.yml -f deploy/docker-compose.https.yml up -d --build
```

Caddy holt das Zertifikat beim ersten Aufruf automatisch. Zugang per Passwort: Block `basic_auth`
in [`Caddyfile`](Caddyfile) aktivieren (Hash-Befehl steht dort).

## Betrieb

| Aufgabe | Befehl |
|---------|--------|
| Status / Health | `docker compose ps` |
| Zielbild starten (ein Container je Produkt) | `docker compose --profile services up -d --build --wait` |
| Zurück zum Monolithen | `docker compose --profile services down && docker compose up -d --wait` |
| Monitoring (Prometheus, Grafana unter `/grafana/`, Lastgenerator) | `docker compose --profile monitoring up -d` |
| Logs | `docker compose logs -f --tail=100` |
| Update auf neuen Stand | `git pull && docker compose up -d --build --wait` |
| Stoppen | `docker compose down` |

Alle Container laufen mit `restart: unless-stopped` und starten nach einem Server-Neustart automatisch.

## Inhalte aktualisieren

Präsentation, Excel-Arbeitsmappe und Dashboard-Daten liegen als Dateien in `frontend/public/` und
werden beim Image-Build eingebacken. Neu erzeugen (Windows, mit Excel und PowerPoint):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build_all.ps1
```

Danach committen, auf dem Server `git pull` und `docker compose up -d --build`.

## Produkt-Apps und Datenbanken

- **Apps:** `https://<domain>/apps/<produkt>/` – über das Gateway, damit gelten HTTPS und der optionale Passwortschutz in
  Caddy automatisch. Läuft der Container eines Produkts nicht, antwortet das Gateway mit 503 und einem Hinweis.
- **Direktzugriff** über eigene Ports (Overlay `deploy/docker-compose.direct.yml`, Ports 8101–8110, standardmäßig nur an
  `127.0.0.1`) ist **nur für die lokale Vorführung** gedacht. Achtung: Mit dem Overlay hängen die Produkt-Container
  zusätzlich in einem nicht internen Netz und haben damit Internetzugang. Die Option `enable_ip_masquerade=false` soll
  das verhindern, wirkt unter Docker Desktop (Windows) aber nicht – am 17.11.2026 gemessen; ein internes Netz (auch
  `gateway_mode_ipv4=isolated`) erlaubt keine veröffentlichten Ports. Auf dem Live-Server nicht verwenden.
- **Datenbanken:** je Produkt ein Container im eigenen internen Netz `db-<produkt>`, ohne veröffentlichten Port. Die App
  meldet sich mit der Rolle `app` ohne Administratorrechte an. Passwörter in `.env` setzen (`DB_ADMIN_PASSWORD` und je
  Produkt `<PRODUKT>_DB_PASSWORD`, siehe `.env.example`); die Vorgaben `local-demo-…` sind nur für den lokalen Betrieb.
  Passwörter wirken nur beim ersten Start mit leerem Volume.
- **TLS:** Cloud-Hosting-Datenbanken erzwingen verschlüsselte Verbindungen mit einem selbst signierten Zertifikat, das
  beim ersten Start im Volume entsteht. `sslmode=require` verschlüsselt, prüft das Zertifikat aber nicht.
- **Speicherbedarf** (gemessen am 18.11.2026 über 30 Minuten Simulation, alle zehn Produkte): je Datenbank 8,1–8,6 MB,
  davon rund 7,5 MB Grundbedarf von PostgreSQL. Zuwachs 8–147 kB je Datenbank in 30 Minuten, zusammen 582 kB; fast
  alles im Ereignisprotokoll `activity` (100–440 Zeilen je Stunde). Die Fachtabellen wachsen nicht, weil die Simulation
  ihren Bestand begrenzt (z. B. 56 Anträge, 200 Buchungen). Eine lineare Hochrechnung auf 24 Stunden (8,6–15,6 MB) wäre
  zu hoch: Das Protokoll ist auf 2.000 Zeilen und 24 Stunden begrenzt (`ActivityLog`, geprüft im Test
  `ProductDatabasesTest`) und erreicht die Grenze nach 3–19 Stunden. Danach bleibt jede Datenbank unter 9,5 MB,
  alle zehn zusammen unter 90 MB.
- **Daten und Zurücksetzen:** Die Daten liegen in den Volumes `risk-platform_db-<produkt>-data` und überstehen Neustarts.
  Zurücksetzen auf den Startbestand: `docker compose --profile services down`, dann
  `docker volume rm $(docker volume ls -q --filter name=risk-platform_db-)`, dann wieder starten. Nicht
  `docker compose down -v` verwenden – das löscht mit der HTTPS-Erweiterung auch die Zertifikate von Caddy.

## Monitoring

Das Profil `monitoring` startet Prometheus (sammelt alle 5 s die Actuator-Metriken aller Prozesse), Grafana mit dem
vorinstallierten Dashboard „Risk Platform · Plattform-Betrieb“ und einen synthetischen Lastgenerator. Grafana ist über das
Gateway unter `/grafana/` erreichbar, nur lesend und ohne Anmeldeformular; Prometheus selbst ist nicht öffentlich, das
Gateway reicht nur die Abfrage-API (`/prometheus/api/v1/query` und `query_range`, nur GET) für die Seite Plattform-Betrieb
durch. Auf dem Live-Server in `.env` die öffentliche Adresse setzen: `GRAFANA_ROOT_URL=https://demo.ihre-domain.de/grafana/`.

## Sicherheit und Sichtbarkeit

- Nginx setzt Sicherheits-Header (CSP, `nosniff`, `X-Frame-Options`, `Referrer-Policy`).
- `X-Robots-Tag: noindex` und `<meta name="robots">`: Der Demonstrator arbeitet mit synthetischen
  Modelldaten und soll nicht in Suchmaschinen erscheinen.
- Das Backend ist nicht von außen erreichbar und läuft als Nicht-Root-Benutzer.
