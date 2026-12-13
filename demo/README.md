# Demo-Video-Pipeline („Demo as Code“)

Automatisierte Erzeugung der beiden kommentierten Demo-Videos für das Projekt **Enterprise Risk Platform — Cloud-Native Strangler Transformation** direkt gegen den laufenden Docker-Stack (`127.0.0.1:5173`):

- **Video T · Technische Leitung** (`demo/out/risk-platform-demo-technik.mp4`, Ziel 55–58 s, hartes Limit `60,0 s`)
- **Video G · Geschäftsführung** (`demo/out/risk-platform-demo-gf.mp4`, Ziel ca. 52 s, hartes Limit `60,0 s`)

## Voraussetzungen

- **Stack:** Alle 26 Container gesund gestartet über `docker compose --profile services --profile monitoring up -d --build --wait`
  - Alle zehn Produkt-Services auf `javaVersion: "21"`, `deployment: "SERVICE"`, DBs `UP`
  - Monolith (`/api/platform/info`) auf `javaVersion: "17"`
- **Werkzeuge:** Node.js `>= 20`, Playwright Chromium (`npx playwright install chromium`), `ffmpeg` / `ffprobe` im `PATH`, Docker CLI
- **Konfiguration (`demo/.env`, gitignored):** siehe `demo/.env.example`:
  - `DEMO_AUTHOR_NAME` (für `--final` Pflicht) und optional `DEMO_AUTHOR_CONTACT` – die Endkarte zeigt „Name“ bzw. „Name · Kontakt“
  - Optional `GEMINI_API_KEY` für `--tts gemini`, oder manuell eingesprochene Clips `demo/voice/<Beat>.wav` für `--tts recorded`

## Ablauf und Befehle

```bash
cd demo
npm install
npm run demo:check                    # DREHBUCH, Wortliste, 21 Zahlen-Checks, Preflight & UI-Proben
npm run demo:tts                      # TTS-Synthese (Piper offline) + Hochrechnung
npm run demo:script                   # Sprechvorlage für demo/voice/<Beat>.wav (Provider recorded)
npm run demo -- --draft --video technik
npm run demo -- --final               # Erzeugt beide Videos mit allen strengen Prüfungen
```

## Modi (`--draft` vs. `--final`)

| Prüfung | `--draft` (Standard) | `--final` |
|---|---|---|
| TTS-Standard | `piper` (`de_DE-thorsten-high`) | konfigurierbar (`piper` / `recorded` / `gemini`) |
| Git-Arbeitsverzeichnis | geändert erlaubt | bricht bei uncommitteten Änderungen ab |
| Autor / Kontakt (`demo/.env`) | optional (ohne Namen keine Autorzeile) | `DEMO_AUTHOR_NAME` Pflicht, `DEMO_AUTHOR_CONTACT` optional |
| Layout- & Tooltip-Kollisionen | Warnung im Log & Report | harter Abbruch |
| T3-200-ms-Ticker (`/api/partner-compliance/service-info`) | protokolliert | jede Antwort `HTTP 200` und `<= 1,0 s`, sonst Abbruch |
| `freezedetect` (`n=0.0008`) | protokolliert | kein Standbild `> 3,0 s` außerhalb Endkarte, sonst Abbruch |

## Architektur

- `DREHBUCH.md` & `aussprache.json` — Verbindliches Skript, Beat-Tabelle, Zahlen-Abgleich, Wortliste & Aussprache-Lexikon
- `config.ts` — `1280×640` CSS bei `deviceScaleFactor 1.5` (`1920×960` nativ ohne Hochskalierung) + `120 px` Navy-Untertitelband (`1920×1080`)
- `src/script/{parse,check}.ts` — Zod-Schema, Beat↔Code-Abgleich, Wortliste (`sofort`, `physisch`, `physikalisch`, `produktiv`, `100 %`, `nach EU AI Act`), 17 Live-/Repo-Zahlenchecks
- `src/tts/{piper,gemini,recorded,pronunciation}.ts` — Austauschbare Sprachsynthese mit Cache und Prosodie-Normalisierung
- `src/live/{compose,preflight,recovery}.ts` — Docker-Compose-Steuerung, Preflight/Postflight (`127.0.0.1`), garantierte Wiederherstellung von `partner-compliance`
- `src/record/{runner,screencast,overlays,layout-check}.ts` — In-Memory-CDP-Screencast (`1920×960`), Navy-Spotlight (55 % Abdunklung + `12 px` Rand + CSS-Zoom), 200-ms-Ticker, Laufzeit-Abfrage von `frontend/nginx.conf`, Beat-Layout-Check
- `src/assemble/{timeline,budget,srt,ass,ffmpeg,report}.ts` — Zeitraffer-Kompression mit Badge, H.264 High (`yuv420p`, TV-Range `bt709`), EBU R128 (`-16 LUFS`, `≤ -1,5 dBTP`), ASS-Untertitel im Band (`Inter`, `40 px`, OFL unter `assets/fonts/`), `freezedetect`, `report.md` & `cue-log.json`

## Bekannte Grenzen

- Die Videos werden nur gegen die lokal auf `127.0.0.1:5173` laufenden Container aufgenommen (nicht im GitHub-Actions-Runner, da dort `demo-pipeline` Lint, Typprüfung und Unit-Tests prüft).
- `piper` (`de_DE-thorsten-high`) dient als reproduzierbarer Offline-Entwurf; für die Endfassung stehen `--tts recorded` (`demo/voice/<Beat>.wav`) oder `--tts gemini` bereit.
