# Drehbuch: Demo-Videos „Enterprise Risk Platform — Cloud-Native Strangler Transformation“

Zwei kompakte, belegte Demo-Videos – **Video T** für die technische Leitung (Ziel 55–58 s, höchstens 60,0 s) und **Video G** für die Geschäftsführung (Ziel ca. 52 s, höchstens 60,0 s). Dieses Drehbuch ist die verbindliche Quelle: Die Pipeline unter `demo/` liest daraus den Sprechertext, erzeugt die Stimme, steuert den Browser (`1280 × 640` CSS bei Faktor `1,5` → nativ `1920 × 960`) gegen den laufenden Stack und bettet das Bild mit einem `120 px`-Untertitelband in `1920 × 1080` ein.

| | Video T · Technische Leitung | Video G · Geschäftsführung |
|---|---|---|
| **Einstieg & Fokus** | Live-Eingriff im laufenden Betrieb (`docker compose stop partner-compliance`), Gateway-Failover ohne Neustart, 1:1 isolierte Postgres-Datenbanknetze und Nachweis in Grafana | Geschäftlicher Nutzen (`3,5×` häufiger ausliefern, `1 %` statt `19 %` fehlgeschlagene Änderungen), Ziel & Budget (`1,4–2,7 Mio. €`), Wellenplan (Pilot nach 6, Kern nach 14, Breite bis Monat 24), Architektur als Risikokontrolle, Steuerung über den Zielpfad und drei Entscheidungen mit Pilotbudget (`210–320 T€`) |
| **Länge** | Ziel 55–58 s, höchstens 60,0 s | Ziel ca. 52 s, höchstens 60,0 s |
| **Datei** | `demo/out/risk-platform-demo-technik.mp4` | `demo/out/risk-platform-demo-gf.mp4` |

Für beide gilt: `1920 × 1080` (davon `1920 × 960` Browserfläche oben und `1920 × 120` Navy-Untertitelband unten), `30 fps` CFR, H.264 High Profile (`yuv420p`, TV-Range) + AAC (`48 kHz`, `-16 LUFS`, `≤ -1,5 dBTP`), Untertitel im Band (`ASS` mit `Inter`, `40 px`, max. 2 Zeilen à 60 Zeichen) sowie identische `SRT`-Datei; in der Fassung ohne Untertitel zeigt das Band den Kapiteltitel der Szene.

## Grundregeln

1. **Alles im Bild ist echt.** Echte Seiten, echte Container, echte Konfigurationszeile (`frontend/nginx.conf` zur Laufzeit gelesen), echte Befehle mit echter Ausgabe und Exit-Code, echter 200-ms-Anfragen-Ticker.
2. **Harte Zeitgrenzen:** höchstens **60,0 s je Video**, inklusive Titel und Abspann. Die Pipeline darf nur Pausen verkürzen (bis `0,15 s`), Zeitraffer-Reste kürzen (bis `1,0 s`) und das Sprechtempo um höchstens `8 %` anheben; danach bricht sie mit den drei längsten Beats ab. Nie Text kürzen.
3. **Schnitte zwischen Szenen sind erlaubt.** Ladezeiten und das Wiederanlaufen nach `docker compose stop partner-compliance` liegen zwischen Szenen und sind nicht im Bild. Wartezeiten *innerhalb* einer Szene werden gerafft und mit einem Badge markiert (`Zeitraffer ×F · D s`).
4. **Der Sprechertext nennt nur geprüfte Zahlen** (siehe [Zahlen-Abgleich](#zahlen-abgleich)) und vermeidet jede Überbehauptung (geprüft über Wortliste in `check.ts`).
5. **Bewegung & Schärfe:** Der Zeiger bewegt sich während jedes gesprochenen Satzes; Spotlight + Browser-Zoom (`CSS transform`) lenken den Blick auf das jeweilige Belegelement; außerhalb der Endkarte kein Standbild über `3,0 s` (`freezedetect`).
6. **Jede Live-Aktion wird zurückgenommen.** Nach dem Lauf sind wieder alle zehn Produkte im eigenen Container (`deployment = SERVICE`, `healthy`).

## Vorbedingungen

- Stack mit allen Profilen: `docker compose --profile services --profile monitoring up -d --build --wait` → 26 Container, alle Healthchecks grün.
- Alle zehn Produkte melden `deployment = SERVICE` und `javaVersion = "21"`, der Monolith (`GET /api/platform/info`) meldet `javaVersion = "17"`.
- Alle zehn Datenbanken melden `status = UP`; `GET /ki-auditor/status` und `GET /grafana/api/health` antworten mit `200`.
- Basis-URL `http://127.0.0.1:5173`. Autorname (`DEMO_AUTHOR_NAME`, für `--final` Pflicht) und optional Kontakt (`DEMO_AUTHOR_CONTACT`) über `demo/.env` (nicht im Repo).

## Format (maschinenlesbar)

Die Pipeline liest nur die folgenden Strukturen; alles andere ist Erläuterung für Menschen.

- **Video:** Überschrift `## Video T · Zielgruppe` bzw. `## Video G · Zielgruppe`.
- **Szene:** Überschrift `### X1 · Titel`.
- **Metadaten:** Liste direkt unter der Szenenüberschrift: `Seite`, `Dauer` (Richtwert).
- **Beats:** Tabelle `| Beat | Bild und Aktion | Warten auf |`.
- **Sprechertext:** je Beat höchstens eine Zeile `> **X1.n** Text`. Beats ohne Zeile sind stumm.
- **Pausen:** 0,25 s nach jedem gesprochenen Beat; Szenenwechsel ohne zusätzliche Pause.

## Zeitbudget

- **Video T:** ca. 55–58 s (hartes Limit `60,0 s`).
- **Video G:** ca. 50–55 s (hartes Limit `60,0 s`).
- Nachsteuern in der Reihenfolge: (1) Pausen bis `0,15 s`, (2) Zeitraffer-Rest bis `1,0 s`, (3) Sprechtempo bis `+8 %`.

---

## Video T · Technische Leitung

| Szene | Inhalt | Richtwert |
|---|---|---|
| T1 | Einstieg im laufenden Betrieb (`/betrieb`) | 5 s |
| T2 | Derselbe Code (`Java 21`) & echte Gateway-Konfiguration (`frontend/nginx.conf`) | 9 s |
| T3 | Live-Stopp `docker compose stop partner-compliance`, 200-ms-Ticker und Monolith-Übernahme (`Java 17`) | 19 s |
| T4 | Netzschnitt (`26 Container`, `13 Netze`) und echter `docker network inspect`-Beleg | 13 s |
| T5 | Nachweis in Grafana (`viewPanel=9`: „Erreichbarkeit je Prozess“) | 5 s |
| T6 | Reproduzierbarkeit aus einem Repository & Endkarte | 7 s |
| | **Summe** | **ca. 58 s** |

### T1 · Einstieg im laufenden Betrieb

- **Seite:** `/betrieb`
- **Dauer:** ca. 5 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| T1.1 | `/betrieb`, Service-Landkarte mit Gateway-Kasten und Produkt-Karten; Titel-Einblendung oben links 2,5 s. Während des Satzes: Zeiger gleitet über Gateway und Produkt-Karten. | Überschrift vollständig sichtbar |

> **T1.1** Gleich stoppe ich einen Produkt-Container im laufenden Betrieb.

### T2 · Ein Code und Gateway-Routing

- **Seite:** `/betrieb`
- **Dauer:** ca. 9 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| T2.1 | Spotlight auf eine Produkt-Karte, „Java 21“ lesbar. Während des Satzes: Zoom und Zeiger über „Java 21“. | – |
| T2.2 | Spotlight auf den Gateway-Kasten; Code-Einblendung der echten Zeile `upstream partner-compliance …` aus `frontend/nginx.conf` (zur Laufzeit gelesen, eine Direktive je Zeile, `backup` hervorgehoben, Dateiname und Zeilennummer als Label). Während des Satzes: Spotlight erst auf den Gateway-Kasten, dann auf den Code-Block. | Einblendung sichtbar |

> **T2.1** Monolith und zehn Container entstehen aus demselben Code.
> **T2.2** Welcher Prozess antwortet, entscheidet das Gateway je Produkt.

### T3 · Strangler-Fig-Umschaltung live

- **Seite:** `/betrieb`
- **Dauer:** ca. 19 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| T3.1 | Spotlight auf die Partner Screening-Karte; Anfragen-Ticker startet (alle 200 ms `GET /api/partner-compliance/service-info` oben rechts). Während des Satzes: Zeiger über Partner Screening-Karte. | Ticker zeigt „200 · SERVICE“ |
| T3.2 | Stumm: Befehls-Einblendung `docker compose stop partner-compliance`, echt ausgeführt; Wartezeit gerafft mit Badge (ca. 2,5 s). | Monolith-Kasten mit „beantwortet aber nur 1“ sichtbar, Ticker zeigt MONOLITH |
| T3.3 | Während des Satzes wandert das Spotlight mit: Monolith-Kasten, Eintrag Partner Screening (den der Monolith jetzt beantwortet), Zeile mit „Java 17“. | – |
| T3.4 | Spotlight auf den Ticker oben rechts; der Ticker fragt bis zum Ende dieses Satzes weiter ab. Während des Satzes: Zeiger über die letzten 6 Antworten im Ticker. | – |

> **T3.1** Ich stoppe jetzt den Partner Screening-Container.
> **T3.3** Das Gateway leitet Partner Screening ohne Neustart an den Monolithen weiter – derselbe Code, hier auf Java 17.
> **T3.4** Keine Anfrage schlägt fehl – und die CI testet genau diese Umschaltung automatisch.

**Zwischen T3 und T4, nicht im Bild:** `docker compose --profile services start partner-compliance`, warten bis `deployment = SERVICE` und Healthcheck grün.

### T4 · Netzschnitt und Datenbank-Isolation

- **Seite:** `/netzwerk`
- **Dauer:** ca. 13 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| T4.1 | `/netzwerk`; Spotlight wandert mit dem Satz von Kachel zu Kachel: „26 / 26“, „13“ (Netze), „1“ (veröffentlichte Ports). | Kacheln sichtbar |
| T4.2 | Stumm: Befehls-Einblendung `docker network inspect risk-platform_db-partner-compliance --format "{{range .Containers}}{{.Name}} {{end}}"` mit echter Ausgabe (ca. 1,8 s). | Ausgabe enthält genau den Partner Screening-Container und `CloudHosting_partner-compliance-db` |
| T4.3 | Spotlight auf die Ausgabe der Befehls-Einblendung. Während des Satzes: Zeiger entlang der beiden Container-Namen. | – |

> **T4.1** 26 Container, 13 Netze – von außen erreichbar ist nur das Gateway.
> **T4.3** Jede Datenbank teilt ihr Netz nur mit ihrem Produkt – der KI-Auditor hat keinen Weg dorthin.

### T5 · Nachweis in Grafana

- **Seite:** `/grafana/d/plattform-betrieb?kiosk&from=now-5m&to=now&viewPanel=9`
- **Dauer:** ca. 5 s

*Hinweis aus der Panel-Probe:* Panel 5 („Anfragen je Sekunde je Prozess“) verbindet Messpunkte per `spanNulls: true` über 11 überlagerte Linien; Panel 9 (`viewPanel=9`, „Erreichbarkeit je Prozess“, `up{job="risk-platform"}`) zeigt den Partner Screening-Container-Stopp dagegen eindeutig als Lücke („nicht gestartet“) in der `partner-compliance:8081`-Leiste bei durchlaufendem `backend:8081`. Daher nutzt T5.1 `viewPanel=9` mit dem vorgesehenen Lücken-Text.

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| T5.1 | Grafana `/grafana/d/plattform-betrieb?kiosk&from=now-5m&to=now&viewPanel=9`; Spotlight auf Partner Screening und den Monolithen. Während des Satzes: Zeiger über die Lücke in der Partner Screening-Reihe und die Monolith-Reihe (ohne die Info-Icons zu berühren). | PromQL bestätigt die Umschaltung im Fenster |

> **T5.1** Grafana zeigt dasselbe als Lücke bei Partner Screening.

### T6 · Reproduzierbarkeit und Abspann

- **Seite:** Endkarte
- **Dauer:** ca. 7 s (inkl. 1,5 s Standzeit nach dem Satz)

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| T6.1 | Endkarte mit Startbefehl und Video-Befehl sowie dem Namen (optional „Name · Kontakt“) aus `.env`, ohne Repo-URL und ohne Mauszeiger, 1,5 s Standzeit nach dem Satz. | Karte gerendert |

> **T6.1** Alles entsteht aus einem Repository – auch dieses Video. Jede genannte Zahl ist geprüft.

---

## Video G · Geschäftsführung

Rote Linie: Was bringt die Transformation, was kostet sie, wie läuft das Projekt, warum ist es beherrschbar – und was ist jetzt zu entscheiden? Jede Projekt- und Geschäftszahl wird mit dem Architekturbaustein verbunden, der sie ermöglicht.

| Szene | Inhalt | Richtwert |
|---|---|---|
| G1 | Geschäftlicher Nutzen: Lieferfähigkeit Legacy vs. Container (`3,5×` häufiger, `1 %` statt `19 %` fehlgeschlagene Änderungen) | 9 s |
| G2 | Ziel, Budget und Wellenplan (`1,4–2,7 Mio. €`; Pilot nach 6, Kern nach 14, Breite bis Monat 24) | 14 s |
| G3 | Architektur als Risikokontrolle: Produkt für Produkt, jederzeit zurück – im Demonstrator erprobt | 7 s |
| G4 | Steuerung über den Zielpfad, drei Entscheidungen mit Pilotbudget (`210–320 T€`) und Endkarte | 22 s |
| | **Summe** | **ca. 52 s** |

### G1 · Geschäftlicher Nutzen

- **Seite:** `/ist-analyse#lieferfaehigkeit`
- **Dauer:** ca. 9 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| G1.1 | `/ist-analyse`, Karte „Lieferfähigkeit“ (`#lieferfaehigkeit`); Titel-Einblendung unten links über der Seitenleiste 2,5 s. Während des Satzes: Spotlight und Zoom auf das Panel „Deployment-Frequenz“, Zeiger über die Balken Legacy und Container. | Kartentitel „Container-Betrieb liefert 3,5× häufiger aus“ und Panel „Deployment-Frequenz“ sichtbar |
| G1.2 | Spotlight wechselt auf das Panel „Change Failure Rate“. Während des Satzes: Zeiger über die Balken „Legacy“ (19 %) und „Container“ (1 %). | Panel „Change Failure Rate“ sichtbar |

> **G1.1** Container-Produkte liefern 3,5-mal so oft aus wie der Legacy-Bestand.
> **G1.2** Und nur ein Prozent ihrer Änderungen schlägt fehl – statt 19 Prozent.

### G2 · Ziel, Budget und Wellenplan

- **Seite:** `/roadmap`
- **Dauer:** ca. 14 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| G2.1 | `/roadmap` von oben. Während des Satzes: Spotlight auf die Seitenüberschrift (das Ziel), dann auf die Kachelreihe „Eckdaten“ (24 Monate, Personentage, interne Kosten), dann auf die Kachel „≈ 1,4–2,7 Mio. €“. | Kachelreihe „Eckdaten“ mit „1,4–2,7 Mio. €“ geladen |
| G2.2 | Weich zum Gantt-Diagramm (Titel „Pilot produktiv nach sechs Monaten, kritischer Kern migriert nach 14 …“). Während des Satzes: Spotlight auf den Gantt, dann Welle für Welle mit dem Satz (Welle 1 mit „Pilot produktiv“, Welle 2 mit „Kritischer Kern migriert“, Welle 3). | Gantt mit drei Wellen sichtbar |

> **G2.1** Ziel: dieses Niveau im ganzen Bestand – Gesamtrahmen 1,4 bis 2,7 Millionen Euro.
> **G2.2** Der Plan hat drei Wellen: Pilot in Betrieb nach sechs Monaten, kritischer Kern nach 14, die Breite bis Monat 24.

### G3 · Architektur als Risikokontrolle

- **Seite:** `/betrieb`
- **Dauer:** ca. 7 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| G3.1 | `/betrieb`, Service-Landkarte. Während des Satzes wandert das Spotlight mit: Landkarte, Produkt-Karten („Eigener Container“), Gateway-Kasten („… an den Produkt-Container oder an den Monolithen“), Live-Anzeige „10/10 Produkte“ oben rechts. | 10 × „Eigener Container“, Live-Anzeige „10/10“ |

> **G3.1** Möglich macht das die Architektur: Jedes Produkt wechselt einzeln und kann jederzeit zurück – im Demonstrator erprobt.

### G4 · Steuerung und Entscheidung

- **Seite:** `/roadmap` (Zielpfad, `#entscheidungen`) → Endkarte
- **Dauer:** ca. 22 s

| Beat | Bild und Aktion | Warten auf |
|---|---|---|
| G4.1 | `/roadmap`, Karte „Zielpfad“. Während des Satzes: Spotlight auf den Kartentitel („von 35 % … unter 1 %“), dann auf die Planlinie, dann auf die Statuszeile „Stand KW …“ (wöchentliche Messung). | Zielpfad-Diagramm sichtbar |
| G4.2 | Weich zum Abschnitt „Entscheidungsbedarf“ (`#entscheidungen`). Während des Satzes: Spotlight auf die Überschrift, dann auf die drei Karten. | Abschnitt mit drei Entscheidungskarten sichtbar |
| G4.3 | Spotlight auf Karte 1 „Baseline verbindlich machen“, dann auf ihren Text. | – |
| G4.4 | Spotlight auf Karte 2 „Leitprinzipien beschließen“, dann auf ihren Text (ADR-0001, -0002, -0004). | – |
| G4.5 | Spotlight auf Karte 3 „Pilot-Welle freigeben“, dann auf ihren Text mit dem Budgetrahmen „ca. 210–320 T€“. | – |
| G4.6 | Endkarte für die Geschäftsführung: „Ergebnis nach 90 Tagen“ (zur Laufzeit aus `frontend/src/data/roadmap.ts`), Hinweis auf Präsentation und Excel-Arbeitsmappe, `<Name> · <Kontakt>`; stumm 2,0 s. | Karte gerendert |

> **G4.1** Der Zielpfad senkt die roten Kennzahlen von 35 auf unter ein Prozent – wöchentlich gemessen.
> **G4.2** Für den Start im ersten Quartal 2027 braucht es drei Entscheidungen.
> **G4.3** Erstens: die Baseline verbindlich machen.
> **G4.4** Zweitens: die Leitprinzipien der Architektur beschließen.
> **G4.5** Drittens: den Pilot freigeben – mit 210 bis 320 Tausend Euro.

---

## Zahlen-Abgleich

Die Prüfstufe der Pipeline (`npm run demo:check`) rechnet jeden Wert aus der Quelle neu und bricht ab, wenn er nicht mehr zum Sprechertext passt. Formatierung wie im Dashboard (`frontend/src/format.ts`).

| Beat | Im Sprechertext | Quelle | Berechnung | Erwartet |
|---|---|---|---|---|
| G1.1 | 3,5-mal | `frontend/public/data/baseline_results.json` | `ratio(plattform_vergleich[T03])` | 3,5 |
| G1.2 | ein Prozent | `baseline_results.json` | `plattform_vergleich[T05].container` | 1 |
| G1.2 | 19 Prozent | `baseline_results.json` | `plattform_vergleich[T05].legacy` | 19 |
| G2.1 | 1,4 bis 2,7 Millionen Euro | `baseline_results.json` | `mio(budget.summen.gesamt)` | 1,4–2,7 Mio. € |
| G2.2 | drei Wellen | `baseline_results.json` | `roadmap.wellen.length` | 3 |
| G2.2 | nach sechs Monaten | `baseline_results.json` | `roadmap.wellen[0].bis` | 6 |
| G2.2 | nach 14 | `baseline_results.json` | `roadmap.wellen[1].bis` | 14 |
| G2.2 | Monat 24 | `baseline_results.json` | `roadmap.monate` | 24 |
| G3.1 | jederzeit zurück | `.github/workflows/ci.yml` | `enthält docker compose stop partner-compliance und MONOLITH` | vorhanden |
| T2.1 | zehn Container | `live: GET /api/<produkt>/service-info` | `Anzahl deployment = SERVICE und javaVersion = 21` | 10 · Java 21 |
| T3.3 | Java 17 | `live: GET /api/platform/info` | `javaVersion` | 17 |
| T3.4 | die CI testet genau diese Umschaltung | `.github/workflows/ci.yml` | `enthält docker compose stop partner-compliance und MONOLITH` | vorhanden |
| T4.1 | 26 Container, 13 Netze, nur das Gateway | `frontend/public/data/network.json` | `containers.length, networks ohne overlay, veröffentlichte Ports` | 26 · 13 · 1 |
| T4.3 | Jede Datenbank teilt ihr Netz nur mit ihrem Produkt – der KI-Auditor hat keinen Weg dorthin | `network.json` | `10 Paar-Netze mit je 2 Mitgliedern, ki-auditor in 0` | 10 · 2 · 0 |
| G4.1 | von 35 | `baseline_results.json` | `pct(roadmap.zielpfad.plan[0])` | 35 % |
| G4.1 | unter ein Prozent | `baseline_results.json` | `pctLt1(roadmap.zielpfad.plan[letzte])` | < 1 % |
| G4.2 | drei Entscheidungen, ersten Quartal 2027 | `frontend/src/data/roadmap.ts` | `ENTSCHEIDUNG_TITEL` | enthält „Drei Entscheidungen“ und „ersten Quartal 2027“ |
| G4.3 | Baseline verbindlich machen | `frontend/src/data/roadmap.ts` | `entscheidungen[0].titel` | Baseline verbindlich machen |
| G4.4 | Leitprinzipien der Architektur beschließen | `roadmap.ts` | `entscheidungen[1].titel` | Leitprinzipien beschließen |
| G4.5 | den Pilot freigeben | `roadmap.ts` | `entscheidungen[2].titel` | Pilot-Welle freigeben |
| G4.5 | 210 bis 320 Tausend Euro | `baseline_results.json` | `tsd(budget.summen.pilot)` | 210–320 T€ |

## Aussprache

Ersetzungen nur für die Stimme; Untertitel behalten die Schreibweise des Drehbuchs (`demo/aussprache.json`).

| Geschrieben | Gesprochen | Hinweis |
|---|---|---|
| Java | Dschawa | für Java 17 / Java 21 |
| Legacy-Betrieb | Läggessi-Betrieb | |
| Legacy | Läggessi | |
| Baseline | Bäjslain | |
| DORA | Dora | |
| AI Act | Ei Ai Äkt | |
| Gateway | Gäjtwej | |
| Repository | Repositori | |
| CI | Zeh I | |
| Container | Kontäjner | |
| Containern | Kontäjnern | |
| Grafana | Grafaana | |
| Partner Screening | Partner Screening | |

## Gestaltung

- **Canvas:** `1920 × 960` Browser-Darstellung oben (`1280 × 640` CSS @ `deviceScaleFactor 1,5`), darunter ein festes `1920 × 120`-Navy-Untertitelband.
- **Spotlight & Browser-Zoom:** Zielbereich hell hervorgehoben (`12 px` Rand), Rest um `55 %` Navy abgedunkelt; Zoom `1,2–1,6×` ausschließlich im Browser per `CSS transform` (600 ms), verankert an der linken Kante des Inhaltsbereichs und so begrenzt, dass das Ziel rechts sichtbar bleibt – nichts rutscht unter die Seitenleiste. Bei langen Sätzen wandert das Spotlight mit dem Satz von Beleg zu Beleg.
- **Titel-Einblendung:** erste `2,5 s`, unten links über der Seitenleiste (`bottom: 14px, left: 14px`), überdeckt weder das Logo noch eine Überschrift oder ein Spotlight-Ziel.
- **Code- & Befehls-Einblendungen:** dunkel, Monospace, zeigen ausschließlich zur Laufzeit gelesene Zeilen (`frontend/nginx.conf`) oder echt ausgeführte Befehle mit echter Ausgabe und Exit-Code (Tippen ≤ `1,0 s`).
- **Mauszeiger:** eingeblendet, bewegt sich während jedes Satzes weich (`~400 ms`), meidet Grafik-Info-Icons; auf den Endkarten kein Zeiger.
- **Ton:** Stimme (`piper` für `--draft`, `recorded` aus `demo/voice/<Beat>.wav` oder `gemini`), normiert auf `−16 LUFS`, True Peak `≤ −1,5 dBTP`.
- **Untertitel:** `ASS` (Schriftart `Inter`, `40 px`, weiß, ohne Kontur und Schatten, max. 2 Zeilen à 60 Zeichen, `1,2–6,0 s`), identisch in `.srt`; in `*-ohne-untertitel.mp4` Kapiteltitel der Szene im Band.
