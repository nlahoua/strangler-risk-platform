# Enterprise Risk Platform — Cloud-Native Strangler-Fig Transformation

[![CI](https://github.com/nlahoua/strangler-risk-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/nlahoua/strangler-risk-platform/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Java 17 & 21 LTS](https://img.shields.io/badge/Java-17%20%E2%86%92%2021%20LTS-orange.svg)](#)
[![Spring Boot 3.5](https://img.shields.io/badge/Spring%20Boot-3.5.16-brightgreen.svg)](#)
[![Docker 26 Containers](https://img.shields.io/badge/Docker-26%20Containers%20%7C%202.57%20GiB-2496ED.svg)](#)

**Enterprise Risk Platform** is an executable **26-container Strangler-Fig modernization reference platform** spanning 10 B2B financial-risk domains (30 modules, 35 REST endpoints). It compiles one Maven reactor into both an as-is **Eclipse Temurin JRE 17 Modular Monolith** and **10 Self-Contained JRE 21 LTS Microservices** backed by 1:1 isolated **PostgreSQL 17 TLS** networks—paired with **four quantitative risk/optimization engines** (1:1 Java ↔ Python parity), a single-source-of-truth **KPI & EU RegTech governance pipeline**, and an empirical **100 ms-interval chaos & latency benchmark suite**.

> **Synthetic Data Notice:** All domain records, portfolio exposures, baseline KPIs (Seed `2026`), and regulatory statuses are **100% synthetic** and created exclusively for architectural and quantitative benchmarking.

---

## Showcase Media

![Enterprise Risk Platform Live Walkthrough](docs/media/strangler_showcase.gif)

Live captures taken directly against the running 26-container Docker Compose stack (`http://127.0.0.1:5173`, `1440×900 @ 2x`, light theme via [`scripts/capture_showcase_media.mjs`](scripts/capture_showcase_media.mjs)):

| Executive Cockpit (`/`) | Live Strangler Operations (`/betrieb`) | 26-Container Network & Airlock (`/netzwerk`) |
|---|---|---|
| ![Executive Cockpit](docs/media/01_executive_cockpit.png) | ![Strangler Operations](docs/media/02_strangler_operations.png) | ![Network & Airlock](docs/media/03_network_airlock.png) |

| EU Regulatory Radar (`/regulatorik-radar`) | Default Risk AI Cockpit (`/default-scoring`) | Prometheus + Grafana (`/grafana/`) |
|---|---|---|
| ![Regulatory Radar](docs/media/04_regulatory_radar.png) | ![Default Risk AI Cockpit](docs/media/05_default_risk_ai_cockpit.png) | ![Grafana Observability](docs/media/06_grafana_observability.png) |

---

## Measured Systems vs. Architectural Targets

All numbers below are recorded directly from the running 26-container stack via [`scripts/run_benchmarks.py`](scripts/run_benchmarks.py) and persisted in [`analysis/output/benchmark_results.json`](analysis/output/benchmark_results.json) (full methodology and all 26 per-container measurements in [`docs/evaluation.md`](docs/evaluation.md)).

![Empirical Systems Evaluation](docs/assets/eval_systems_overview.png)

| Metric | Measured Result | Architectural Target & Conditions | Evidence |
|---|---|---|---|
| **Strangler-Fig Live Failover** | **`142 / 142` HTTP 200 (`100.0%`)** · `0` errors | `100 ms` continuous polling across `stop` / `start` (`29` JRE 21 + `113` Monolith fallback; max `241.23 ms`) | [`benchmark_results.json`](analysis/output/benchmark_results.json) |
| **Concurrent Service Throughput** | **`333.1 req/s`** (`P50 21.86 ms`, `P95 35.08 ms`) | 8 concurrent workers → JRE 21 + Cloud-TLS Postgres 17 (`240/240` HTTP 200) | [`docs/evaluation.md`](docs/evaluation.md) |
| **End-to-End API Tail Latency** | **`P99 ≤ 44.19 ms`** across all 9 workloads | `> 4.5×` headroom below `200 ms` KPI P01 SLA (incl. 10k-scenario Monte Carlo) | [`docs/evaluation.md`](docs/evaluation.md) |
| **1:1 DB Isolation & Blast Radius** | **DNS blocked**, `0` host ports, **`9 / 9` siblings `200 OK`** | Stop `db-partner-compliance`: HikariCP fails fast (`503`, `2.03 s`); recovers in **`1.81 s`** without restart | [`benchmark_results.json`](analysis/output/benchmark_results.json) |
| **26-Container RAM Footprint** | **`2,631.18 MiB` (`2.57 GiB`)** total RSS | `10×` JRE 21 (`2,000.6 MiB`) + `10×` PG 17 (`318.7 MiB`) + Monolith (`165.2 MiB`) + Obs/GW (`146.7 MiB`) | [`docs/evaluation.md`](docs/evaluation.md) |
| **Java ↔ Python Numerical Parity** | **`4 / 4` engines `PASS`** (`max |Δ| ≤ 3.73e-9`) | Live gateway REST API vs. standalone Python models across all 4 engines | [`tests/test_algorithms.py`](tests/test_algorithms.py) |
| **Automated CI Verification** | **`7 / 7` GitHub Actions jobs green** | `136/136` Java 17 + Testcontainers, `134/134` Java 21, `71` Pytest, `10/10` SCS apps, `15/15` Demo | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |

---

## Architecture & Decision Records

```mermaid
flowchart LR
    Client["Browser / API Client"] -->|":5173 HTTP"| GW["Nginx 1.27 Gateway & Dashboard<br/>(edge + backend nets)<br/>2s DNS resolve · 250ms connect timeout"]

    subgraph Internal["Internal Docker Network: backend (no internet egress)"]
        GW -->|"/api/&lt;product&gt;/* (primary)"| SVC["10× Product Services (JRE 21 LTS)<br/>REST API + Isolated UI + HikariCP"]
        GW -->|"/api/&lt;product&gt;/* (backup failover)"| MONO["Modular Monolith (JRE 17)<br/>All 10 Modules · In-Memory"]
        GW -->|"/grafana/ &amp; /prometheus/"| OBS["Prometheus v3.5 (5s scrape)<br/>+ Grafana 12.1 + Load Gen"]
        GW -->|"/ki-auditor/"| AIR["Telemetry Airlock<br/>Zero-PII Metadata &amp; SHA-256 Digest"]
    end

    SVC -->|"1:1 pair net (internal: true)<br/>5× On-Prem · 5× Cloud TLS"| DB["10× PostgreSQL 17.12<br/>Least-Privilege Role app · Flyway"]
    AIR -.->|"llm-egress (HTTPS only)"| LLM["Optional External LLM Audit"]
```

| ADR | Decision | Verified Mechanism |
|---|---|---|
| [**ADR-0001**](docs/architecture/adr/0001-strangler-fig.md) | **Strangler-Fig via Dynamic Gateway Failover** | `frontend/nginx.conf` uses `resolver 127.0.0.11 valid=2s` + `250 ms` `proxy_connect_timeout` with `backend` as backup upstream. |
| [**ADR-0002**](docs/architecture/adr/0002-container-first.md) | **Container-First Multi-Stage Build** | Single [`backend/Dockerfile`](backend/Dockerfile) builds Maven + 10 Vite apps once, producing non-root (`uid 10001`) JRE containers. |
| [**ADR-0003 / 0006**](docs/architecture/adr/0006-database-per-service.md) | **Database-per-Service & 1:1 Pair Networks** | 10 `internal: true` `db-<slug>` networks with `0` host ports; 5 Cloud-Hosting DBs enforce `DB_TLS=required` (`sslmode=require`). |
| [**ADR-0004**](docs/architecture/adr/0004-java-version-migration.md) | **Staged Java 17 → 21 LTS Migration** | Identical Java 17 bytecode runs on JRE 17 in the monolith and JRE 21 LTS in carved-out containers (`/api/<slug>/service-info`). |
| [**ADR-0005**](docs/architecture/adr/0005-self-contained-product-apps.md) | **Self-Contained Systems (SCS) UI Isolation** | [`check-app-isolation.mjs`](frontend/scripts/check-app-isolation.mjs) fails the build if any `/apps/<slug>/` bundle leaks another product's API path. |

---

## What Was Hard

- **Zero-Drop Nginx Upstream Failover Without Restarts:** Standard Nginx caches upstream DNS at startup and returns `502` when a container stops. Pairing Docker's `127.0.0.11 valid=2s` resolver with `zone` + `resolve max_fails=1 fail_timeout=5s` and `proxy_connect_timeout 250ms` in [`frontend/nginx.conf`](frontend/nginx.conf) shifts live traffic to the monolith with a `66.79 ms` failover transition (`241.23 ms` max latency across all 142 polls) and cuts back automatically once the service passes healthcheck.
- **Dual-Runtime Packaging (`JRE 17` Monolith vs. `JRE 21` Microservices):** Running the exact same product JARs both database-free in-memory (monolith) and PostgreSQL-backed (services) required disabling `DataSourceAutoConfiguration` / `FlywayAutoConfiguration` in [`PlatformApplication.java`](backend/common/src/main/java/io/riskplatform/PlatformApplication.java) and activating HikariCP + per-product Flyway schemas conditionally via [`DatabaseConfig.java`](backend/common/src/main/java/io/riskplatform/common/db/DatabaseConfig.java).
- **Bit-Identical Cross-Language Monte Carlo (`3.73e-9` Parity):** `java.util.Random` and Python's Mersenne Twister (`random.Random`) diverge at the PRNG stream level. Implementing an explicit 64-bit `SplitMix64` + buffered Box-Muller generator in both [`DefaultScoringService.java`](backend/products/default-scoring/src/main/java/io/riskplatform/products/defaultscoring/DefaultScoringService.java) and [`predict_default.py`](products/default-scoring/predict_default.py) achieved exact scenario-level parity between JVM and Python.
- **Enforcing SCS UI Isolation at Build Time:** Building 10 standalone product apps alongside the central React dashboard can silently leak cross-domain routes or shared JSON bundles. [`build-apps.mjs`](frontend/scripts/build-apps.mjs) and [`check-app-isolation.mjs`](frontend/scripts/check-app-isolation.mjs) verify every emitted `dist-apps/<slug>/` bundle contains strictly its own `/api/<slug>` prefix.
- **Zero-PII Telemetry Airlock Network Segmentation:** [`auditor.py`](deploy/ki-auditor/auditor.py) sits on `backend` + `llm-egress` with **zero** attachment to any `db-<slug>` pair network, digesting solely runtime/Prometheus metadata (`SHA-256` signed) so business or debtor records can never leave the internal boundary.

---

## Quantitative Risk & Optimization Engines

### 1. Hybrid Multi-Metric & Kölner Phonetik AML Screening (`partner-compliance`)
- **Endpoint:** `GET /api/partner-compliance/screen-advanced?name=...&country=...`
- Combines German umlaut/legal-form normalization with **Optimal String Alignment (Damerau-Levenshtein)** ($S_{\text{DL}}$), **Jaro-Winkler** ($S_{\text{JW}}, p=0.1$), order-invariant **Token-Set Jaccard** ($S_{\text{tok}}$), and **Kölner Phonetik (Postel 1969)** ($S_{\text{phon}}$):
  $$S_{\text{hybrid}} = \max\!\big(S_{\text{DL}},\; 0.45\,S_{\text{JW}} + 0.40\,S_{\text{tok}} + 0.15\,S_{\text{phon}}\big)$$

![Adversarial AML Screening Evaluation](docs/assets/eval_aml_screening.png)

- **Key Result ($N = 120$ across 6 adversarial strata):** Raises recall from `0.7700` to **`0.9700`** and $F_1$-score from `0.8701` to **`0.9848`** (cutting false negatives from `23.0%` to **`3.0%`** at `0%` false-positive rate) by resolving **`20 / 20` word-order permutations** (`0 / 20` under Levenshtein baseline).

---

### 2. Basel III IRB Vasicek Capital & Antithetic Copula Monte Carlo (`default-scoring`)
- **Endpoint:** `GET /api/default-scoring/risk-capital?confidence=0.999&scenarios=10000&lgd=0.45&maturityYears=2.5`
- Evaluates analytical CRR Art. 153 asset correlation $\rho(\text{PD})$, maturity adjustment $b(\text{PD})$, Cody `erfc` $\Phi(x)$, Acklam $\Phi^{-1}(p)$, Unexpected Loss ($\text{UL}_{99.9\%}$), and $\text{RWA}$, paired with **Antithetic-Variates Gaussian Copula Monte Carlo** ($\text{VaR}_{99\%}$, $\text{VaR}_{99.9\%}$, $\text{ES}_{99.9\%}$), **PSI** drift, **Brier score**, **AUROC**, and **KS**.

![Basel III Vasicek & Antithetic Monte Carlo Evaluation](docs/assets/eval_vasicek_montecarlo.png)

- **Key Result (`16.0 M€` EAD):** Analytical `EL = 1,607,215.50 €`, `Vasicek UL = 1,801,406.68 €`, `RWA = 22,517,583.56 €`; Antithetic Copula reduces Monte-Carlo variance by **`1.72× – 1.77×`** (cutting standard error from `7,720.84 €` to `5,799.11 €` at `10k` scenarios) and executes in **`28.57 ms` $P_{50}$** on the live JRE 21 container.

---

### 3. KKT Convex Syndicate Allocator & Altman $Z''$ Counterfactual Solver (`syndicate-desk` & `statement-analytics`)
- **KKT Allocator (`GET /api/syndicate-desk/optimize`):** Solves $\min_x \sum_i c_i x_i + \frac{\lambda}{2}\sum_i \frac{x_i^2}{K_i}$ subject to $\sum_i x_i = D_{\text{cov}}$ and $0 \le x_i \le \min(K_i, 0.50 D)$ via 80-iteration dual bisection (`KKT residual <= 9.31e-10`).
- **Altman $Z''$ Solver (`GET /api/statement-analytics/altman-z`):** Evaluates $Z'' = 3.25 + 6.56 X_1 + 3.26 X_2 + 6.72 X_3 + 1.05 X_4$, ICR modifier, implied 1-year logistic PD, and the **exact closed-form cash equity injection** $\Delta E \ge 0$ restoring `SAFE` ($Z'' = 5.85$, closure error `<= 8.88e-16`).

![KKT Convex Optimization & Altman Z'' Evaluation](docs/assets/eval_kkt_and_altman.png)

---

### 4. Modernization Governance & EU Regulatory Radar (`analysis/` & `presentation/`)

```text
analysis/baseline_model.py ──▶ Ist-Analyse_Baseline_Tracking.xlsx ──▶ baseline_results.json
                                 (30 modules × 24 KPIs × 8 weeks)       ├──▶ presentation/build_deck.js (19 slides)
                                                                        ├──▶ presentation/build_tech_deck.js (15 slides)
                                                                        └──▶ frontend/ (Executive & Tech Cockpit)

analysis/compliance_model.py ─▶ Regulatorik_Tracking.xlsx ────────────▶ compliance.json
                                 (19 regulations · 124 reqs · L01–L09)  └──▶ frontend/ (/regulatorik-radar, /netzwerk)
```

![Modernization Target Path & EU Regulatory Radar Evaluation](docs/assets/eval_modernization_governance.png)

- Tracks **30 modules × 24 KPIs × 8 baseline weeks** (`5,760` measurements) against a frozen $\mu \pm 2\sigma$ noise band (`34.4% ± 1.48 pp`) and maps **19 EU/German regulatory frameworks** (`DORA`, `NIS-2`, `EU AI Act`, `ISO/IEC 27001`, `GDPR/BDSG`, `GoBD/IFRS 18`) directly onto all 26 containers, projecting 12-month evidence-expiry drift (`L02: 93.7% → 48.1% → 7.6%`).

---

## Portfolio Domains (10 Services, 35 Endpoints)

| # | Service Slug | Domain Focus | Hosting & DB Isolation | Endpoints (`GET`) |
|---|---|---|---|---|
| 1 | `trade-credit` | B2B debtor credit limits & payment-horizon scoring | On-Premises (`OnPremises_trade-credit-db`, TLS off) | `/credit-limits`, `/portfolio`, `/evaluate` |
| 2 | `pos-credit` | Point-of-sale construction-site limit verification | On-Premises (`OnPremises_pos-credit-db`, TLS off) | `/pos`, `/sites`, `/check` |
| 3 | `loan-origination` | BPMN straight-through loan origination & audit trail | On-Premises (`OnPremises_loan-origination-db`, TLS off) | `/decisions`, `/pipeline`, `/decide` |
| 4 | `credit-underwriting` | Trade credit insurance underwriting & dark-processing | Cloud-Hosting (`CloudHosting_credit-underwriting-db`, TLS) | `/policies`, `/underwriting`, `/underwrite` |
| 5 | `surety-bonds` | Surety facility checks, fee calculation & digital bonds | On-Premises (`OnPremises_surety-bonds-db`, TLS off) | `/sureties`, `/portfolio`, `/issue` |
| 6 | `integration-hub` | SAP IDoc `DEBMAS07` canonical mapping & bureau connectors | On-Premises (`OnPremises_integration-hub-db`, TLS off) | `/integrations`, `/topology`, `/transform` |
| 7 | `statement-analytics` | Financial ratios, rating thresholds & **Altman $Z''$ solver** | Cloud-Hosting (`CloudHosting_statement-analytics-db`, TLS) | `/analyses`, `/portfolio`, `/analyze`, `/altman-z` |
| 8 | `partner-compliance` | LkSG supply-chain monitoring & **hybrid phonetic screening** | Cloud-Hosting (`CloudHosting_partner-compliance-db`, TLS) | `/screenings`, `/monitoring`, `/screen`, `/screen-advanced` |
| 9 | `default-scoring` | Calibrated log-odds PD & **Basel III Vasicek / Antithetic MC** | Cloud-Hosting (`CloudHosting_default-scoring-db`, TLS) | `/predictions`, `/portfolio`, `/predict`, `/risk-capital` |
| 10 | `syndicate-desk` | Multi-insurer water-filling & **KKT convex QP allocation** | Cloud-Hosting (`CloudHosting_syndicate-desk-db`, TLS) | `/allocations`, `/portfolio`, `/allocate`, `/optimize` |

Plus platform & observability endpoints: `/api/platform/info`, `/api/<slug>/service-info`, `/api/<slug>/activity`, `/actuator/prometheus` (`8081` internal), `/ki-auditor/*`, `/grafana/`, `/prometheus/api/v1/query*`.

---

## Quickstart & Reproducibility

### Run the Live 26-Container Stack

```bash
git clone https://github.com/nlahoua/strangler-risk-platform.git
cd strangler-risk-platform

# 1. As-is: Modular Monolith (JRE 17) + Nginx Gateway & Dashboard
docker compose up -d --build --wait
# → http://localhost:5173

# 2. Target: All 10 Product Services (JRE 21 LTS) + 10 Isolated PostgreSQL 17 DBs + Monitoring
docker compose --profile services --profile monitoring up -d --build --wait
# → http://localhost:5173/betrieb     (live Strangler service map)
# → http://localhost:5173/netzwerk    (26 containers, 14 networks incl. overlay)
# → http://localhost:5173/grafana/    (Prometheus & JVM/API metrics)
# → http://localhost:5173/apps/partner-compliance/  (standalone SCS product app)
```

### Run Tests, Benchmarks & Chart Generation

```bash
# Java 17 reactor verify (unit tests, MockMvc 35 endpoints, Testcontainers Postgres 17)
cd backend && ./mvnw -B verify

# Python quantitative algorithms, mockups, Excel/JSON, Compose & README asset integrity
python -m pytest tests/ -q

# Frontend dashboard + 10 isolated product app bundles
cd frontend && npm ci && npm run build && npm run build:apps && npm run check:apps

# Demo-as-Code video pipeline (lint, typecheck & 15 unit tests)
cd demo && npm ci && npm run lint && npm run typecheck && npm test

# Full live benchmark suite + 300-DPI chart regeneration
python scripts/run_benchmarks.py
python scripts/generate_eval_charts.py
```

---

## Known Limitations

- **Synthetic Datasets:** All companies, balances, watchlists, KPIs (`Seed 2026`), and compliance evidences are synthetic reference fixtures rather than live banking feeds.
- **Excel COM Formula Cache Checks on Linux:** Five tests in [`tests/test_baseline.py`](tests/test_baseline.py) and [`tests/test_compliance.py`](tests/test_compliance.py) automatically `skip` unless `analysis/recalc_excel.ps1` has populated cached formula values via Windows Microsoft Excel COM.
- **Single-Host Docker TLS Certificates:** Cloud-Hosting PostgreSQL containers generate self-signed certificates inside [`deploy/db/init/20-tls.sh`](deploy/db/init/20-tls.sh) (`sslmode=require`) to demonstrate transport encryption mechanics locally; production deployments should mount CA-signed certs with `verify-full`.
- **Single-Node Latency Profile:** Measured HTTP latencies (`P99 <= 44.19 ms`) reflect localhost Docker Desktop networking on a single workstation without cross-AZ WAN RTT.

---

## Documentation & License

[`docs/evaluation.md`](docs/evaluation.md) · [`docs/architecture/README.md`](docs/architecture/README.md) · [`docs/products/README.md`](docs/products/README.md) · [`docs/compliance/kennzahlen.md`](docs/compliance/kennzahlen.md) · [`docs/migration/README.md`](docs/migration/README.md) · [`demo/README.md`](demo/README.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md) · [`CHANGELOG.md`](CHANGELOG.md)

Licensed under the [**MIT License**](LICENSE).
