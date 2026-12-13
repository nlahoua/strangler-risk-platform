# ADR-0006: Eine Datenbank je Produkt-Service (Database per Service)

**Status:** Vorgeschlagen
**Datum:** 2026-11-17
**Betrifft:** Alle zehn Produkte im Zielbild, Betrieb

## Kontext
Mit ADR-0005 liefert jedes Produkt Oberfläche und API aus seinem eigenen Container. Die Daten blieben bisher im
Prozess: im Monolithen wie im Container dieselben festen Demo-Daten. Ein Produkt ist aber erst eigenständig, wenn es
auch seine Daten selbst verantwortet. Eine gemeinsame Datenbank würde die Produkte über das Schema wieder koppeln.
Die Frage nach der Datenbank-Technologie ist in ADR-0003 offen (Oracle/MS SQL beibehalten oder PostgreSQL).
*(Annahme: öffentliche Informationen, keine Kenntnis interner Datenmodelle.)*

## Entscheidung
Jeder Produkt-Service bekommt **genau eine eigene Datenbank** (1:1):

- Im Demonstrator PostgreSQL 17 je Produkt, als eigener Container in einem eigenen internen Netz, das nur der
  Produkt-Container und seine Datenbank teilen. Kein anderer Dienst – auch nicht das Gateway oder der Monolith – kann sie
  erreichen; die Datenbank veröffentlicht keinen Port.
- Die App verbindet sich mit einer eigenen Rolle ohne Administratorrechte. Das Schema verwaltet Flyway, je Produkt mit
  eigenen Migrationen; der Startbestand ist eine versionierte Migration aus derselben Quelle wie die Daten im Monolithen.
- Zwei **simulierte Hosting-Klassen**: fünf Datenbanken „On-Premises“ (Präfix `OnPremises_`: Core Trade Credit,
  Core POS Credit, Core Loan Origination, Core Surety Bonds, Core Integration Hub) und fünf „Cloud-Hosting“ (Präfix `CloudHosting_`: Core Credit Underwriting als
  Pilot, Statement Analytics, Partner Screening, Default Risk AI, Multi-Insurer Desk). Cloud-Hosting-Datenbanken nehmen nur verschlüsselte Verbindungen an (TLS);
  On-Premises-Datenbanken auch unverschlüsselte im isolierten Netz. Im Demonstrator laufen alle lokal in Docker.
- Der Monolith bleibt ohne Datenbank (Ist-Zustand); der Produktcode ist in beiden Betriebsformen gleich, nur die
  Konfiguration wählt den Speicher.
- Fällt die Datenbank eines Produkts aus, antwortet nur dieses Produkt mit HTTP 503; die anderen laufen weiter. Kommt sie
  zurück, arbeitet das Produkt ohne Neustart weiter.
- Eine Simulation im Produkt-Container erzeugt Geschäftsvorfälle mit der Fachlogik des Produkts und schreibt sie nur in
  die eigene Datenbank. Die REST-API bleibt schreibgeschützt.

## Konsequenzen
- **Positiv:** Produkte sind auch in den Daten entkoppelt (Schemaänderungen ohne Abstimmung mit anderen Produkten);
  begrenzter Wirkungsbereich bei Ausfällen; Hosting je Produkt wählbar (Rechenzentrum oder Cloud); klare Verantwortung.
- **Negativ:** keine Joins über Produktgrenzen – produktübergreifende Auswertungen brauchen Ereignisse oder
  Replikation in ein Auswertungssystem; zehn Datenbanken bedeuten mehr Betrieb (Backups, Updates, Überwachung);
  während der Migration halten Monolith und Service getrennte Daten – im Demonstrator zeigt der Monolith den
  Startbestand, der Service den fortgeschriebenen Stand. Die Datenmigration ist der aufwendigste Teil des
  Strangler-Fig-Musters.

## Alternativen
1. **Gemeinsame Datenbank mit einem Schema je Produkt:** weniger Betrieb, aber Kopplung über Rechte, Last und Releases
   der Datenbank.
2. **Ein Datenbankserver mit zehn Datenbanken:** guter Kompromiss für den Betrieb; die Isolation endet am Server
   (gemeinsame Ressourcen, gemeinsamer Ausfall).
3. **Eingebettete Datenbank im Container:** einfach, aber kein getrennter Lebenszyklus von Daten und Anwendung.

Oracle und MS SQL werden im Demonstrator nicht nachgebildet (Lizenz und Größe); die Entscheidung über die
Technologie bleibt Gegenstand von ADR-0003. Diskussionsvorschlag auf Basis öffentlich bekannter Informationen.
