# Enterprise Risk Platform — Cloud-Native Strangler-Fig Transformation

> **Executable reference architecture for zero-downtime monolith-to-microservices modernization in B2B credit risk, surety, balance-sheet analytics, and regulatory compliance — pairing a 26-container Java 17 → 21 LTS Strangler-Fig runtime with four quantitative risk & optimization engines, isolated PostgreSQL 17 TLS networks, a single-source-of-truth KPI/RegTech pipeline, and empirical chaos benchmarks.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Java 17 & 21 LTS](https://img.shields.io/badge/Java-17%20%E2%86%92%2021%20LTS-orange.svg)](#)
[![Spring Boot 3.5](https://img.shields.io/badge/Spring%20Boot-3.5.16-brightgreen.svg)](#)
[![Docker 26 Containers](https://img.shields.io/badge/Docker-26%20Containers%20%7C%202.46%20GiB-2496ED.svg)](#)
[![CI](https://github.com/nlahoua/strangler-risk-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/nlahoua/strangler-risk-platform/actions)

---

## 1. Executive Summary & Architectural Thesis

Modernizing mission-critical financial software requires proving—not merely presenting—that a modular monolith can transition incrementally to isolated, cloud-ready services **without downtime, without big-bang rewrites, and without losing analytical or regulatory governance**.

This repository delivers a **fully runnable, end-to-end reference platform** spanning 10 financial-risk product domains (30 modules, 35 REST endpoints), built from a single Maven reactor into both:

1. **As-Is Modular Monolith (`backend`)**: Runs all 10 domain modules in one process on **Eclipse Temurin JRE 17** with an in-memory seed store (`0` databases).
2. **Target Self-Contained Product Services (`--profile services`)**: Carves out each domain into an independent **Eclipse Temurin JRE 21 LTS** container serving its own isolated React UI bundle (`/apps/<slug>/`), REST API (`/api/<slug>/`), 10-second stationary domain simulation, and dedicated **PostgreSQL 17** database on a 1:1 `internal: true` Docker pair network (`5` On-Premises without TLS, `5` Cloud-Hosting with enforced SSL/TLS).

> **Synthetic Data Notice:** All domain records, portfolio exposures, baseline KPIs (Seed `2026`), and regulatory compliance statuses in this repository are **100% synthetic** and created purely for architectural and algorithmic benchmarking.

---

## 2. System Topology & Strangler-Fig Mechanics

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

### Architecture Decision Records (Implemented & CI-Verified)

| ADR | Decision | Concrete Implementation & Verification |
|---|---|---|
| **ADR-0001** | **Strangler-Fig via Dynamic Gateway Failover** | `frontend/nginx.conf` configures `resolver 127.0.0.11 valid=2s` with `max_fails=1` and `250 ms` `proxy_connect_timeout`. Stopping any product service shifts traffic to the monolith with **0 dropped requests** and **0 gateway restarts**. |
| **ADR-0002** | **Container-First Multi-Stage Build** | Single `backend/Dockerfile` builds the Maven reactor + 10 isolated Vite apps once, emitting non-root (`uid 10001`) slim JRE containers capped at `320 MiB` (`-XX:MaxRAMPercentage=75`). |
| **ADR-0003 / 0006** | **Database-per-Service & 1:1 Pair Networks** | Each product connects over its own `internal: true` network `db-<slug>` with `0` published host ports; `5` Cloud-Hosting DBs enforce `DB_TLS=required` (`sslmode=require`). |
| **ADR-0004** | **Staged Java 17 → 21 LTS Runtime Migration** | Identical Java 17 bytecode runs on JRE 17 in the monolith and JRE 21 LTS in carved-out services, exposed live via `/api/<product>/service-info`. |
| **ADR-0005** | **Self-Contained Systems (SCS) UI Isolation** | `frontend/scripts/check-app-isolation.mjs` enforces at build time that each `/apps/<slug>/` bundle contains zero cross-product API routes and zero dashboard assets. |

---

## 3. Quantitative Risk & Optimization Engines (1:1 Java ↔ Python Parity)

All 10 domain modules maintain **1:1 numerical parity** between Java (`backend/products/*`) and Python reference models (`products/*`), with 4 quantitative engines designed for institutional credit risk and compliance workloads:

### Engine 1: Basel III IRB Vasicek Capital & Antithetic Copula Monte Carlo (`default-scoring`)
- **Endpoint**: `GET /api/default-scoring/risk-capital?confidence=0.999&scenarios=10000&lgd=0.45&maturityYears=2.5`
- **Analytical Basel III IRB (CRR Art. 153)**: Corporate asset correlation $\rho(\text{PD}) = 0.12\,w + 0.24\,(1 - w)$ with $w = \frac{1 - e^{-50\cdot\text{PD}}}{1 - e^{-50}}$, maturity adjustment $b(\text{PD}) = (0.11852 - 0.05478\ln\text{PD})^2$, Cody `erfc` normal CDF $\Phi(x)$ ($< 10^{-15}$ error), Acklam inverse normal $\Phi^{-1}(p)$ ($< 1.15 \times 10^{-9}$ error), Expected Loss ($\text{EL}$), Unexpected Loss ($\text{UL}_{99.9\%}$), and Risk-Weighted Assets ($\text{RWA} = 12.5 \cdot \text{UL}$).
- **Antithetic-Variates Single-Factor Gaussian Copula Monte Carlo**: Shared deterministic `SplitMix64` (`seed=2026`) + Box-Muller sequence paired across $(Z, \varepsilon_i)$ and $(-Z, -\varepsilon_i)$ computing $\text{VaR}_{99\%}$, $\text{VaR}_{99.9\%}$, Expected Shortfall $\text{ES}_{99.9\%}$, and variance-reduction ratio ($\text{VRR}$).
- **Drift & Calibration Monitoring**: Population Stability Index ($\text{PSI}$) across 12-week trajectories plus Brier score, AUROC, and Kolmogorov-Smirnov ($\text{KS}$) statistic.

### Engine 2: Hybrid Multi-Metric & Kölner Phonetik AML/KYC Screening (`partner-compliance`)
- **Endpoint**: `GET /api/partner-compliance/screen-advanced?name=...&country=...`
- Combines German umlaut & legal-form normalization with **Optimal String Alignment (Damerau-Levenshtein)** ($S_{\text{DL}}$), **Jaro-Winkler** ($S_{\text{JW}}, p=0.1$), order-invariant **Token-Set Jaccard** ($S_{\text{tok}}$), and **Kölner Phonetik (Postel 1969)** ($S_{\text{phon}}$):
  $$S_{\text{hybrid}} = \max\!\big(S_{\text{DL}},\; 0.45\,S_{\text{JW}} + 0.40\,S_{\text{tok}} + 0.15\,S_{\text{phon}}\big)$$

### Engine 3: Altman $Z''$-Score & Exact Counterfactual Equity Solver (`statement-analytics`)
- **Endpoint**: `GET /api/statement-analytics/altman-z?equity=...&totalAssets=...&ebit=...&interest=...&currentAssets=...&currentLiab=...`
- Evaluates $Z'' = 3.25 + 6.56 X_1 + 3.26 X_2 + 6.72 X_3 + 1.05 X_4$ (`SAFE > 5.85`, `GREY 4.15–5.85`, `DISTRESS < 4.15`), interest-coverage modifier, implied 1-year logistic PD, and solves in **closed form** the minimum cash equity injection $\Delta E \ge 0$ (holding debt $D = A - E$ constant) required to restore `SAFE` status ($|Z''(E + \Delta E) - 5.85| < 10^{-9}$).

### Engine 4: $O(n \log n)$ KKT Convex Syndicate Risk Allocator (`syndicate-desk`)
- **Endpoint**: `GET /api/syndicate-desk/optimize?totalLimit=...&riskAversion=50`
- Solves the box-constrained convex quadratic program via 80-iteration Karush-Kuhn-Tucker (KKT) dual bisection:
  $$\min_{x} \sum_{i=1}^{n} c_i x_i + \frac{\lambda}{2}\sum_{i=1}^{n}\frac{x_i^2}{K_i} \quad \text{s.t.} \quad \sum_{i=1}^{n} x_i = D_{\text{cov}}, \quad 0 \le x_i \le \min(K_i, 0.50 D)$$
  trading off insurer premium rates $c_i$ (bps) against Herfindahl-Hirschman Index ($\text{HHI}$) concentration risk, converging to KKT residual $< 10^{-9}$ in sub-millisecond time.

---

## 4. Portfolio Domains (10 Modules, 35 REST Endpoints)

| # | Product Slug | Domain Focus | Hosting & DB Isolation | Endpoints (`GET`) |
|---|---|---|---|---|
| 1 | `trade-credit` | B2B debtor credit limits & payment-horizon scoring | On-Premises (`OnPremises_trade-credit-db`, TLS off) | `/credit-limits`, `/portfolio`, `/evaluate` |
| 2 | `pos-credit` | Point-of-sale construction-site limit verification | On-Premises (`OnPremises_pos-credit-db`, TLS off) | `/pos`, `/sites`, `/check` |
| 3 | `loan-origination` | BPMN straight-through loan origination & audit trail | On-Premises (`OnPremises_loan-origination-db`, TLS off) | `/decisions`, `/pipeline`, `/decide` |
| 4 | `credit-underwriting` | Trade credit insurance underwriting & dark-processing | Cloud-Hosting (`CloudHosting_credit-underwriting-db`, TLS) | `/policies`, `/underwriting`, `/underwrite` |
| 5 | `surety-bonds` | Surety facility checks, fee calculation & digital bond issuance | On-Premises (`OnPremises_surety-bonds-db`, TLS off) | `/sureties`, `/portfolio`, `/issue` |
| 6 | `integration-hub` | SAP IDoc `DEBMAS07` canonical mapping & bureau connectors | On-Premises (`OnPremises_integration-hub-db`, TLS off) | `/integrations`, `/topology`, `/transform` |
| 7 | `statement-analytics` | Financial ratios, rating thresholds & **Altman $Z''$ counterfactuals** | Cloud-Hosting (`CloudHosting_statement-analytics-db`, TLS) | `/analyses`, `/portfolio`, `/analyze`, `/altman-z` |
| 8 | `partner-compliance` | LkSG supply-chain monitoring & **hybrid phonetic AML screening** | Cloud-Hosting (`CloudHosting_partner-compliance-db`, TLS) | `/screenings`, `/monitoring`, `/screen`, `/screen-advanced` |
| 9 | `default-scoring` | Calibrated log-odds PD & **Basel III Vasicek / Antithetic MC** | Cloud-Hosting (`CloudHosting_default-scoring-db`, TLS) | `/predictions`, `/portfolio`, `/predict`, `/risk-capital` |
| 10 | `syndicate-desk` | Multi-insurer water-filling & **KKT convex QP allocation** | Cloud-Hosting (`CloudHosting_syndicate-desk-db`, TLS) | `/allocations`, `/portfolio`, `/allocate`, `/optimize` |

Plus platform & observability endpoints: `/api/platform/info`, `/api/<slug>/service-info`, `/api/<slug>/activity`, `/actuator/prometheus` (port `8081` internal), `/ki-auditor/*`, `/grafana/`, `/prometheus/api/v1/query*`.

---

## 5. Empirical Evaluation & Benchmark Results

All metrics below were measured directly by executing the test suites and [`scripts/run_benchmarks.py`](scripts/run_benchmarks.py) against the live 26-container Docker Compose stack on Windows 11 + Docker Desktop (full structured output persisted in [`analysis/output/benchmark_results.json`](analysis/output/benchmark_results.json)).

### 5.1 Automated Verification & Cross-Language Parity Matrix

| Verification Layer | Command | Scope & Outcome |
|---|---|---|
| **Java 17 Reactor + Testcontainers** | `backend\mvnw.cmd -B verify` | **136 / 136 passed** (`0` failed, `0` skipped) — includes all 10 product unit/20,000-tick stationarity suites, `ApiIntegrationTest` (35 endpoints), `RowToComputeTest`, `StaticUiTest`, and `ProductDatabasesTest` (10 real PostgreSQL 17 Testcontainers). |
| **Java 21 LTS Runtime Verification** | `docker run ... maven:3.9-eclipse-temurin-21 mvn -B test` | **134 / 134 passed** (`0` failed) across all 14 reactor modules (excluding Docker-in-Docker `ProductDatabasesTest`). |
| **Python Analytics, RegTech & Algorithms** | `python -m pytest tests/ -q` | **71 passed**, `5 skipped` (the 5 skipped checks are Excel COM cached-formula checks skipped when Microsoft Excel recalculation is not present). |
| **Frontend & 10 Isolated SCS Apps** | `npm run build && npm run build:apps && npm run check:apps` | **10 / 10 isolated** (`Alle 10 Apps sind isoliert`), `tsc -b` + Vite production build clean. |
| **Demo-as-Code Video Pipeline** | `npm run lint && npm run typecheck && npm test` | **15 / 15 Vitest tests passed**, `0` ESLint errors, `0` TypeScript errors. |
| **Java ↔ Python Numerical Parity** | Live Gateway REST API vs. `products/*.py` | **4 / 4 quantitative engines passed**: Vasicek/MC `max |Δ| = 3.73e-9`; Hybrid AML `max |Δ| = 0.0` (`phonetic_match = true`); Altman $Z''$ `max |Δ| = 0.0`; KKT Syndicate `max |Δ| = 0.0`. |

### 5.2 Quantitative Algorithm Evaluations

#### A. Adversarial AML/KYC Entity Resolution ($N = 120$ Synthetic Queries across 6 Strata)

| Model | Precision | Recall | $F_1$-Score | False-Negative Rate | Word-Order Permutations Detected | Mean Latency ($\mu\text{s}$) | $P_{95}$ Latency ($\mu\text{s}$) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Baseline Levenshtein** | `1.0000` | `0.7700` | `0.8701` | `23.0%` (`23/100` missed) | `0 / 20` (`0%`) | `432.11 µs` | `636.40 µs` |
| **Hybrid Multi-Metric + Kölner Phonetik** | `1.0000` | `0.9700` | **`0.9848`** | **`3.0%`** (`3/100` missed) | **`20 / 20` (`100%`)** | `1,660.71 µs` | `2,292.00 µs` |

- Both models achieve `0` false positives (`0/20` clean corporate names flagged) and `20/20` detection on legal-form variations, single-edit typos, and adjacent transpositions; the hybrid scorer raises overall $F_1$ by **+11.47 percentage points** by resolving `20/20` word-order permutations (`Mustermann Max` ↔ `Max Mustermann`) that completely defeat pure edit distance.

#### B. Basel III IRB Vasicek Analytical Capital vs. Antithetic Gaussian Copula Monte Carlo

Analytical portfolio baseline (`Total EAD = 16,000,000 €`, `LGD = 0.45`, `M = 2.5 y`, `α = 99.9%`):
`Portfolio EL = 1,607,215.50 €` (`10.045%` EL rate) · `Vasicek UL = 1,801,406.68 €` · `RWA = 22,517,583.56 €` · `PSI = 0.5493 (SIGNIFICANT_SHIFT)` · `Brier = 0.1002` · `AUROC = 0.7714` · `KS = 0.5503`.

| Scenarios ($N$) | Crude MC EL (€) | Crude MC SE (€) | Antithetic MC EL (€) | Antithetic MC SE (€) | Variance Reduction ($\text{VRR}$) | $\text{VaR}_{99\%}$ (€) | $\text{VaR}_{99.9\%}$ (€) | $\text{ES}_{99.9\%}$ (€) | Python Time (ms) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `1,000` | `1,586,745.00` | `24,699.23` | `1,594,710.00` | `18,850.93` | **`1.717×`** | `3,690,000.00` | `4,635,000.00` | `4,635,000.00` | `13.18` |
| `5,000` | `1,601,766.00` | `10,818.98` | `1,590,165.00` | `8,256.48` | **`1.717×`** | `3,690,000.00` | `4,635,000.00` | `4,833,000.00` | `63.35` |
| `10,000` | `1,600,645.50` | `7,720.84` | `1,593,499.50` | `5,799.11` | **`1.773×`** | `3,690,000.00` | `4,635,000.00` | `5,022,000.00` | `113.13` |
| `50,000` | `1,604,630.70` | `3,474.05` | `1,600,939.80` | `2,622.60` | **`1.755×`** | `3,780,000.00` | `4,905,000.00` | `5,168,700.00` | `621.10` |

*(In the live JVM JRE 21 container via REST API, `10,000`-scenario Vasicek + Crude + Antithetic MC + PSI/AUROC executes in **`23.00 ms` $P_{50}$ / `37.41 ms` $P_{95}$**.)*

#### C. KKT Convex Quadratic Syndicate Optimization vs. Proportional Water-Filling ($\lambda = 50\text{ bps}$)

| Limit Demand (€) | Covered (€) | Water-Fill (bps) | KKT Optimal (bps) | Savings (bps) | Baseline HHI | KKT HHI | KKT Residual | Solver Time ($\mu\text{s}$) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `500,000` | `500,000` | `87.5417` | `86.5000` | **`1.0417`** | `0.3785` | `0.5000` | `0.00e+00` | `113.5` |
| `1,000,000` | `1,000,000` | `87.5417` | `86.8125` | **`0.7292`** | `0.3785` | `0.4453` | `0.00e+00` | `86.3` |
| `2,500,000` | `2,500,000` | `87.5417` | `87.2500` | **`0.2917`** | `0.3785` | `0.3950` | `0.00e+00` | `78.9` |
| `5,000,000` | `5,000,000` | `87.5417` | `87.3958` | **`0.1458`** | `0.3785` | `0.3850` | `9.31e-10` | `75.6` |
| `10,000,000` | `10,000,000` | `87.5417` | `87.4688` | **`0.0729`** | `0.3785` | `0.3813` | `0.00e+00` | `75.4` |
| `13,000,000` | `12,500,000` | `87.3200` | `87.3200` | `0.0000` *(cap-saturated)* | `0.3888` | `0.3888` | `0.00e+00` | `17.9` |

#### D. Altman $Z''$-Score Distress Classification & Closed-Form Counterfactual Capital Injection

| Company | $Z''$-Score | Zone | Implied 1Y PD | ICR | ICR-Adjusted $Z''$ | Counterfactual $\Delta E$ (€) | $Z''$ After Injection | Closure Error $\left|Z''_{\text{after}} - 5.85\right|$ |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| Lindenhof Pharma GmbH | `7.8130` | `SAFE` | `1.03%` | `11.07×` | `7.8130` | `0.00` | `7.8130` | `0.00e+00` |
| Mittelstand Bau AG | `5.3303` | `GREY` | `11.10%` | `2.95×` | `5.0803` | `1,062,908.60` | `5.850000` | `8.88e-16` |
| Weserland Logistik GmbH | `4.1544` | `GREY` | `28.82%` | `1.26×` | `3.6544` | `2,902,156.84` | `5.850000` | `0.00e+00` |
| Falkenried Handels AG | `2.3826` | `DISTRESS` | `70.42%` | `-0.53×` | `1.3826` | `4,135,546.21` | `5.850000` | `8.88e-16` |

---

### 5.3 Live 26-Container Systems, Latency, Failover & Isolation Benchmarks

#### A. HTTP Latency & Throughput (`http://127.0.0.1:5173` through Nginx Gateway)

| Benchmark Workload | Requests | Concurrency | HTTP 200 | Throughput (req/s) | Mean (ms) | $P_{50}$ (ms) | $P_{95}$ (ms) | $P_{99}$ (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Nginx Gateway `/healthz` | `250` | `1` | `250/250` | `85.6` | `11.63` | `14.25` | `25.23` | `27.41` |
| Monolith (JRE 17, In-Memory) | `250` | `1` | `250/250` | `67.2` | `14.84` | `15.22` | `29.94` | `31.17` |
| JRE 21 + Postgres On-Prem (`trade-credit`) | `200` | `1` | `200/200` | `54.2` | `18.36` | `15.55` | `32.21` | `34.56` |
| JRE 21 + Postgres Cloud-TLS (`partner-compliance`) | `200` | `1` | `200/200` | `47.2` | `21.07` | `19.99` | `32.68` | `35.07` |
| **Concurrent JRE 21 + Cloud-TLS (8 workers)** | `240` | `8` | `240/240` | **`382.9`** | `19.91` | `19.18` | `28.71` | `33.36` |
| Engine: Vasicek + 10k Antithetic MC | `60` | `1` | `60/60` | `40.1` | `24.78` | `23.00` | `37.41` | `48.76` |
| Engine: Hybrid AML + Kölner Phonetik | `200` | `1` | `200/200` | `54.1` | `18.40` | `14.88` | `31.93` | `34.89` |
| Engine: Altman $Z''$ + Counterfactual Solver | `200` | `1` | `200/200` | `57.7` | `17.25` | `12.89` | `31.92` | `33.77` |
| Engine: KKT Convex Syndicate Optimizer | `200` | `1` | `200/200` | `52.0` | `19.16` | `17.06` | `32.32` | `33.10` |

#### B. Strangler-Fig Zero-Downtime Failover & 1:1 Database Blast-Radius Containment

| Chaos / Resilience Scenario | Measured Metric | Observed Result |
|---|---|---|
| **Live Service Stop & Cutback** (`100 ms` polling during `docker compose stop/start partner-compliance`) | Total Requests / HTTP 200 | **`139 / 139` (`100.0%` availability, `0` HTTP errors)** |
| Traffic Split (`SERVICE` vs. `MONOLITH` Backup) | Requests Served | `31` (`SERVICE`, JRE 21) + `108` (`MONOLITH` fallback, JRE 17) |
| Failover Transition Latency | $P_{50}$ / $P_{95}$ / Max Peak | `18.84 ms` / `33.32 ms` / `367.01 ms` (within `250 ms` connect timeout + hop) |
| Service Cutback (`start` → `SERVICE` active) | Total Cutback Time | `9.05 s` (container boot + healthcheck + 2s DNS re-resolve) |
| **Cross-DB Network Isolation** (`credit-underwriting` → `db-partner-compliance`) | DNS Resolution / Host Ports | **Blocked (`exit != 0`)** / **`0` published host ports** |
| **DB Outage Blast Radius** (`docker compose stop db-partner-compliance`) | HikariCP Fail-Fast / Sibling Health | `HTTP 503` in `2,035.03 ms` · **`9 / 9` sibling services `200 OK`** |
| **DB Recovery Without App Restart** (`docker compose start db-partner-compliance`) | Zero-Restart Self-Healing | **Recovered to `200 OK` in `1.10 s`** |

#### C. 26-Container Runtime Memory Footprint (`docker stats --no-stream`)

| Container Role | Count | Total RAM (MiB) | Min – Max per Container (MiB) |
|---|---:|---:|---:|
| **Product Services (JRE 21 LTS + Isolated UI)** | `10` | `1,879.30` | `179.00 – 202.50` |
| **PostgreSQL 17.12 Databases (`5` On-Prem + `5` Cloud-TLS)** | `10` | `316.31` | `13.04 – 34.79` |
| **Modular Monolith (JRE 17)** | `1` | `183.30` | `183.30` |
| **Monitoring & Airlock (`Grafana`, `Prometheus`, `KI-Auditor`, `Traffic`)** | `4` | `129.85` | `0.60 – 81.13` |
| **Nginx 1.27 Gateway & Dashboard** | `1` | `14.65` | `14.65` |
| **Full Stack Total** | **`26`** | **`2,523.41 MiB` (`2.46 GiB`)** | Fits comfortably on a 4 GiB host |

---

## 6. Analytics, Presentations, Regulatory Radar & Demo-as-Code

```text
analysis/baseline_model.py ──▶ Ist-Analyse_Baseline_Tracking.xlsx ──▶ baseline_results.json
                                 (30 modules × 24 KPIs × 8 weeks)       ├──▶ presentation/build_deck.js (19 slides)
                                                                        ├──▶ presentation/build_tech_deck.js (15 slides)
                                                                        └──▶ frontend/ (Executive & Tech Cockpit)

analysis/compliance_model.py ─▶ Regulatorik_Tracking.xlsx ────────────▶ compliance.json
                                 (19 regulations · 124 reqs · L01–L09)  └──▶ frontend/ (/regulatorik-radar, /netzwerk)
```

- **Steering & Executive Decks ([`presentation/`](presentation/))**: Automated `pptxgenjs` slide generators producing Management (19 slides) and Technical Architecture (15 slides) decks in PPTX, PDF, and 1080p PNG formats.
- **Regulatory Radar (`Legals`)**: Maps 19 EU/German frameworks (DORA, NIS-2, EU AI Act, ISO/IEC 27001, GDPR/BDSG § 31, GoBD/IFRS 18, etc.) directly onto the 26 containers and 13 core networks of `docker-compose.yml`, cross-checking TLS and network isolation live through the gateway.
- **Demo-as-Code ([`demo/`](demo/README.md))**: Reproducible TypeScript + Playwright CDP screencast + Piper/Gemini TTS + `ffmpeg` EBU R128 pipeline generating narrated 1080p MP4 walkthroughs with automated numerical claim verification against `baseline_results.json`, `compliance.json`, `network.json`, and live containers.

---

## 7. Repository Structure

```text
strangler-risk-platform/
├── analysis/                  # Python baseline, roadmap, budget, compliance models & benchmark JSON
├── apps/hello-world/          # Minimal Spring Boot 3.3 + Docker reference service
├── backend/                   # Maven reactor (Java 17 bytecode -> JRE 17 monolith & JRE 21 services)
│   ├── common/                # Shared platform introspection, Hikari/Flyway DB config, 10s simulation engine
│   ├── monolith/              # Aggregates all 10 product JARs + cross-product & Testcontainers integration tests
│   └── products/              # 10 independent Maven product modules (REST, InMemory/Jdbc stores, Flyway)
├── demo/                      # Demo-as-Code narrated 1080p video pipeline (TS + Playwright + ffmpeg)
├── deploy/                    # PostgreSQL 17 TLS image, Zero-PII KI-Auditor airlock, Prometheus/Grafana, Caddy
├── docs/                      # Architecture ADRs (0001–0006), product catalog, estimation, RegTech KPIs & XLSX
├── frontend/                  # React 18 + TypeScript + Vite dashboard + 10 isolated SCS product apps + Nginx
├── presentation/              # Automated PPTX / PDF / PNG management & technical deck generators
├── products/                  # Standalone Python reference algorithms (1:1 parity with Java services)
├── scripts/                   # Benchmark suite, network topology generator, asset publisher, Windows build chain
└── tests/                     # Pytest suites (algorithms, mockups, Excel/JSON parity, Docker compose isolation)
```

---

## 8. Quickstart & Verification Commands

### Run the Live Stack (Docker Compose)

```bash
git clone https://github.com/nlahoua/strangler-risk-platform.git
cd strangler-risk-platform

# 1. As-is: Modular Monolith (JRE 17) + Gateway/Dashboard
docker compose up -d --build --wait
# → http://localhost:5173

# 2. Target: All 10 Product Microservices (JRE 21 LTS) + 10 Isolated PostgreSQL 17 DBs + Monitoring
docker compose --profile services --profile monitoring up -d --build --wait
# → http://localhost:5173/betrieb     (live Strangler service map)
# → http://localhost:5173/netzwerk    (26 containers, 14 networks incl. overlay)
# → http://localhost:5173/grafana/    (Prometheus & JVM/API metrics)
# → http://localhost:5173/apps/partner-compliance/  (standalone SCS product app)
```

### Reproduce Tests & Benchmarks

```bash
# Java 17 full reactor verify (unit tests, MockMvc 35 endpoints, Testcontainers Postgres 17)
cd backend && ./mvnw -B verify

# Python quantitative algorithms, mockups, Excel/JSON & Compose isolation tests
python -m pytest tests/ -q

# Frontend dashboard + 10 isolated product app bundles
cd frontend && npm ci && npm run build && npm run build:apps && npm run check:apps

# Demo pipeline lint, typecheck & unit tests
cd demo && npm ci && npm run lint && npm run typecheck && npm test

# Full empirical benchmark suite (quantitative + live 26-container failover/latency/isolation)
python scripts/run_benchmarks.py
```

---

## 9. License

MIT — see [LICENSE](LICENSE).
