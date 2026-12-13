# ADR-0005: Oberfläche und API je Produkt aus einem Container (Self-Contained Systems)

**Status:** Vorgeschlagen
**Datum:** 2026-11-17
**Betrifft:** Alle zehn Produkte, Gateway, Dashboard

## Kontext
Mit ADR-0001 und ADR-0002 läuft jedes Produkt im Zielbild in einem eigenen Container – bisher aber nur das
Backend. Die Oberflächen aller Produkte stecken in einer gemeinsamen Web-Anwendung. Damit bleiben die Produkte an
der Oberfläche gekoppelt: Eine Änderung an einem Produkt erfordert ein gemeinsames Release, und die Verantwortung
eines Produktteams endet an der API. *(Annahme: öffentliche Informationen, keine Kenntnis interner Abläufe.)*

## Entscheidung
Jedes Produkt liefert seine Oberfläche **aus seinem eigenen Container** aus, zusammen mit seiner REST-API
(Self-Contained System):

- Der Spring-Boot-Prozess des Produkts liefert unter `/` die App aus, unter `/api/<produkt>/` die API.
- Das Gateway leitet `/apps/<produkt>/` an den Container – **ohne** Rückfall auf den Monolithen. Läuft der Container
  nicht, zeigt das Dashboard einen Hinweis (HTTP 503).
- Ein Bündel je Produkt: Es enthält nur den Code dieses Produkts und die gemeinsamen Bausteine des Design-Systems.
  Eine Prüfung im Build stellt sicher, dass kein Bündel API-Pfade anderer Produkte enthält.
- Das Dashboard bleibt das Analyse- und Steuerungswerkzeug (Ist-Analyse, Roadmap, Cockpits) und verlinkt die Apps.

## Konsequenzen
- **Positiv:** unabhängige Releases je Produkt; klarer Verantwortungsschnitt bis zur Oberfläche; ein Ausfall betrifft
  nur ein Produkt; die Migration nach dem Strangler-Prinzip wird auch für Nutzer sichtbar.
- **Negativ:** Eine Änderung am gemeinsamen Design-System baut alle zehn Images neu; mehr Abstimmung über gemeinsame
  Bausteine; zehn Oberflächen müssen Sicherheits-Header und Barrierefreiheit einzeln einhalten.

## Alternativen
1. **Zentrale Oberfläche (Ist):** einfach, aber koppelt alle Produkte im Release.
2. **Micro-Frontends zur Laufzeit** (z. B. Module Federation): flexibel, aber zusätzliche Laufzeit-Komplexität und
   Versionskonflikte im Browser.
3. **Eigener UI-Container je Produkt:** doppelte Containerzahl ohne fachlichen Gewinn.

Diskussionsvorschlag auf Basis öffentlich bekannter Informationen.
