# Prozess: Das gesamte Unternehmen mitnehmen

Technologie-Migration scheitert selten an Technik, sondern an **Akzeptanz**. Dieser Prozess
beschreibt, wie die gesamte Organisation (Entwicklung, Betrieb, Fachbereiche, Geschäftsführung)
eingebunden wird.

## 1. Prinzipien
1. **Früh einbeziehen, nicht verordnen.**
2. **Nutzen in Zahlen belegen** (Zeit, Kosten, Risiko).
3. **Piloten statt Grundsatzdebatten.**

## 2. Stakeholder & Rollen

| Stakeholder | Rolle | Einbindung |
|-------------|-------|-----------|
| Geschäftsführung | Entscheidung, Budget | Entscheidungsvorlagen, Roadmap |
| VP Engineering / Head of Platform Architecture | Sparringspartner, Kapazität | Gemeinsame Priorisierung |
| Architektenrunde | Fachliche Entscheidungen | ADRs, Review-Runden |
| Entwicklungsteams | Umsetzung | Piloten, Schulungen, Pair-Programming |
| Betrieb/IT | Betrieb der Container-Infra | Frühzeitig (Build/Deploy) |
| Fachbereiche/Kunden | Anforderungen, Akzeptanz | Demo-Termine, Release-Notes |

## 3. Ablauf (90-Tage-Rhythmus)

### Tage 1–30 · Verstehen
- Architektur, Produktroadmap, Kundenversprechen aufnehmen.
- **Architektenrunde** etablieren: klare Themenliste, Entscheidungsvorlage je Thema,
  Protokoll mit Verantwortlichen (Diskussion und Entscheidung trennen).

### Tage 31–60 · Erster Beitrag (Pilot)
- Einen Schwerpunkt entscheidungsreif aufbereiten (z. B. Docker-Einführung in einem Team).
- **Pilot** mit messbarem Ergebnis (Build-/Deploy-Zeit vorher/nachher).

### Tage 61–90 · Struktur & Roadmap
- Expertenrunden produktiv aufsetzen.
- Roadmap abstimmen und in Meilensteine überführen.

## 4. Widerstand begegnen
- Zuhören, Bedenken in die Bewertung aufnehmen.
- Kleine Pilotprojekte statt Verordnung.
- „Moden von Trends unterscheiden" — Technologie nüchtern bewerten.

## 5. Messgrößen (KPIs)
- Build-/Deploy-Zeit (vorher/nachher).
- Fehlerrate / MTTR.
- Automatisierungsgrad (Dunkelverarbeitungsquote).
- Team-Zufriedenheit (Retrospektive).
