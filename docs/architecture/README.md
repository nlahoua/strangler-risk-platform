# Architektur — Ist-Zustand & Zielbild

## 1. IST-Architektur (heute)

```
┌─────────────────────────────────────────────────────────────┐
│                    Kunden / Fachbereiche                      │
│   Browser (React/Angular/GWT)  ·  ERP (SAP)  ·  Auskunfteien  │
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│                      Core Integration Hub (Integration Layer)             │
│   REST · SOAP · XML/JSON · MQ · SAP-Konnektoren · 45+ Provider│
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│                    Core-Kern (modularer Monolith)              │
│  Trade Credit · POS Credit · Loan Origination · Credit        │
│  Underwriting · Surety Bonds · Multi-Insurer Desk             │
│  (Java 17+/Spring, BPMN-Workflow-Engine)                      │
│  ────────────────────────────────────────────────────────────│
│                    Oracle / MS SQL (revisionssicher)          │
└─────────────────────────────────────────────────────────────┘
                │
        ┌───────┴────────┐
        │  Statement Analytics · Partner Screening  │   (SaaS, bereits containerisiert)
        │  Default Risk AI (KI)     │   (Python/MLOps, hybrid KI)
        └────────────────┘
```

**Charakteristik:**
- Langlebige, hochkonfigurierbare Core-Plattform (Jahrzehnte im Einsatz).
- Monolithischer Kern mit teils modernisierter (React) und teils Legacy-UI (Angular/GWT).
- Statement Analytics/Partner Screening/Default Risk AI bereits auf moderner, containerisierter Basis.

---

## 2. ZIEL-Architektur (Migration)

```
┌──────────────────────────────────────────────────────────────┐
│                    API-Gateway / SSO / Observability          │
└───────────────┬──────────────────────────────────────────────┘
                │
   ┌────────────┼─────────────┬──────────────┐
   ▼            ▼             ▼              ▼
┌──────┐   ┌──────────┐  ┌──────────┐  ┌──────────────┐
│ Core Risk  │   │ Core Risk      │  │ Statement Analytics   │  │ Partner Screening         │
│ Core │   │ Services │  │ (SaaS)   │  │ (SaaS)       │
│(str.)│   │(Fin/Cred/│  └──────────┘  └──────────────┘
└──────┘   │ Surety)  │
   │       └──────────┘
   ▼            │
┌────────────┐   │
│ Core Integration Hub    │◄──┘
│ (evtl.     │
│  Eventbus) │
└────────────┘
   │
   ▼
┌──────────────────────────────────────────────┐
│  Datenhaltung: Oracle/MS SQL (Bestand) →      │
│  Option: PostgreSQL (Container) · KI: Default Risk AI   │
└──────────────────────────────────────────────┘
```

**Zielprinzipien:**
1. **Strangler-Fig:** Core-Kern schrittweise entflechten, statt Big-Bang-Rewrite.
2. **Container-first:** Jedes Modul als Docker-Image, Orchestrierung via Kubernetes.
3. **Schnittstellen stabil halten:** Integration Hub bleibt Single Point of Truth.
4. **Erklärbare KI:** Default Risk AI bleibt hybrid (Regeln + ML), auditierbar (BaFin/EU AI Act).

---

## 3. Architecture Decision Records (ADRs)

| ADR | Entscheidung | Status |
|-----|--------------|--------|
| [ADR-0001](adr/0001-strangler-fig.md) | Migration per Strangler-Fig statt Big-Bang | Vorgeschlagen |
| [ADR-0002](adr/0002-container-first.md) | Container-first (Docker/K8s) | Vorgeschlagen |
| [ADR-0003](adr/0003-db-strategy.md) | DB-Strategie (Oracle→PostgreSQL-Option) | Zur Diskussion |
| [ADR-0004](adr/0004-java-version-migration.md) | Java-Migration (17 → 21 LTS) | Vorgeschlagen |
