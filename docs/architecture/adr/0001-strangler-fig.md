# ADR-0001: Migration per Strangler-Fig statt Big-Bang-Rewrite

**Status:** Vorgeschlagen
**Datum:** 2026-11-14
**Betrifft:** Core-Plattform (alle Module)

## Kontext
Die Core-Plattform wird seit Jahrzehnten gepflegt und ist hochgradig konfigurierbar. Ein
kompletter Neuaufbau (Big-Bang) birgt hohes Risiko: Funktionsumfang, regulatorische
Nachweise (MaRisk/KWG) und Kundenvertrauen wären gefährdet.

## Entscheidung
Migration der Plattform nach dem **Strangler-Fig-Pattern**: neue Funktionalität in neuen,
containerisierten Services; Bestandsfunktionen werden sukzessive ersetzt, bis der alte Kern
ausgedünnt ist.

## Konsequenzen
- **Positiv:** jederzeit auslieferbar, geringes Risiko, kontinuierlicher Nutzen.
- **Negativ:** temporär zwei Systemwelten; höherer Integrationsaufwand (Integration Hub bleibt Bindeglied).
