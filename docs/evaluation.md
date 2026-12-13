# Empirical Evaluation & Technical Benchmark Report

> **Scope & Synthetic Data Notice:** All domain records, portfolio exposures, baseline KPIs (`Seed 2026`), and regulatory compliance statuses evaluated in this report are **100% synthetic** and constructed exclusively for reproducible architectural, systems, and algorithmic benchmarking.

This report documents the empirical evaluation of **`strangler-risk-platform`**, an executable Strangler-Fig modernization reference architecture transitioning a 10-product financial-risk monolith from **Eclipse Temurin JRE 17** (in-memory) to **10 independent Eclipse Temurin JRE 21 LTS** Self-Contained Systems (SCS) backed by **10 isolated PostgreSQL 17.12 databases** (`5` On-Premises without TLS, `5` Cloud-Hosting with enforced SSL/TLS).

All metrics, tables, and figures in this document correspond verbatim to the structured benchmark artifact [`analysis/output/benchmark_results.json`](../analysis/output/benchmark_results.json) (generated `2026-12-13T22:01:57+00:00`).

---

## 1. Testbed & Methodology

### 1.1 Hardware & Container Runtime Environment

| Component | Specification / Version | Role in Evaluation |
|---|---|---|
| **Host OS & Orchestrator** | Windows 11 · Docker Desktop (`docker compose --profile services --profile monitoring`) | Runs the full 26-container topology (`project: risk-platform`) |
| **API Gateway & Dashboard** | `nginx:1.27-alpine` ([`frontend/Dockerfile`](../frontend/Dockerfile), [`frontend/nginx.conf`](../frontend/nginx.conf)) | Dynamic Docker DNS resolution (`resolver 127.0.0.11 valid=2s`), `max_fails=1 fail_timeout=5s`, `proxy_connect_timeout 250ms` ([`frontend/nginx-proxy.conf`](../frontend/nginx-proxy.conf)) |
| **As-Is Monolith Runtime** | `eclipse-temurin:17-jre` · Spring Boot `3.5.16` ([`backend/pom.xml`](../backend/pom.xml)) | Single-process modular monolith (`512 MiB` limit, `-XX:MaxRAMPercentage=75`, non-root `uid 10001`), in-memory seed store (`0` DBs) |
| **Target Service Runtimes** | `eclipse-temurin:21-jre` · Spring Boot `3.5.16` ([`backend/Dockerfile`](../backend/Dockerfile)) | 10 independent product containers (`320 MiB` limit each), identical Java 17 bytecode executing on JRE 21 LTS with embedded isolated UI (`/app/ui/`) and 10 s simulation (`Seed 2026`) |
| **Database Tier** | `postgres:17.12-alpine` + `openssl` ([`deploy/db/Dockerfile`](../deploy/db/Dockerfile)) | 10 dedicated databases (`128 MiB` limit each) on 1:1 `internal: true` networks (`db-<slug>`), least-privilege `app` role, Flyway migrations, HikariCP fail-fast (`connectionTimeout = 2,000 ms`) |
| **Observability & Airlock** | Prometheus `v3.5` (5 s scrape on `:8081/actuator/prometheus`), Grafana `12.1`, Traffic Generator, Zero-PII `ki-auditor` | Live telemetry scraping, synthetic load (~5 req/s), and SHA-256 metadata airlock |
| **Determinism Seed** | `Seed 2026` | Shared across `SplitMix64` Monte Carlo sampling, 10-second service simulations (`platform.simulation.seed=2026`), baseline KPIs, and compliance models |

### 1.2 Benchmark & Verification Protocol

1. **Part A — Quantitative Algorithm Suite** ([`scripts/run_benchmarks.py`](../scripts/run_benchmarks.py)): Evaluates the four Python reference engines under [`products/`](../products/README.md) for accuracy, variance reduction, solver convergence, counterfactual closure error, and microsecond execution latency.
2. **Part B — Live 26-Container Systems Suite** ([`scripts/run_benchmarks.py`](../scripts/run_benchmarks.py)): Boots the full stack via Docker Compose, warms up endpoints (`10` requests per workload), executes live Java ↔ Python numerical parity checks through `http://127.0.0.1:5173`, measures single-worker and 8-worker HTTP latency distributions ($P_{50}, P_{95}, P_{99}$), injects container and database faults (`docker compose stop/start`), and records `docker stats --no-stream` memory/CPU telemetry across all 26 containers.

---

## 2. Systems Architecture & Resilience Evaluation

![Systems Overview: Latency, Strangler Failover, and 26-Container Footprint](assets/eval_systems_overview.png)

### 2.1 Cross-Language Java ↔ Python Numerical Parity (`4 / 4` Passed)

All four quantitative engines execute identical mathematical specifications in Java 21 service containers (invoked live via Nginx REST endpoints) and in standalone Python reference models (`products/*`). Every parity check passed within tolerance:

| Quantitative Engine | Live Endpoint | Max Absolute Difference ($\max \|\Delta\|$) | Extra Check | Status |
|---|---|---:|---|---|
| **Basel III Vasicek + Antithetic MC** | `GET /api/default-scoring/risk-capital` | `3.725290298461914e-09` (`3.73e-09`) | EL, UL, RWA, VaR99, ES99.9, VRR, PSI, AUROC | **PASS** |
| **Hybrid AML + Kölner Phonetik** | `GET /api/partner-compliance/screen-advanced` | `0.0` | `phonetic_match = true` | **PASS** |
| **Altman $Z''$ + Counterfactual Solver** | `GET /api/statement-analytics/altman-z` | `0.0` | $Z''$, implied PD, $\Delta E$, $Z''_{\text{after}}$ | **PASS** |
| **KKT Convex Syndicate Optimizer** | `GET /api/syndicate-desk/optimize` | `0.0` | Weighted bps, HHI, savings EUR, KKT residual | **PASS** |

### 2.2 HTTP Latency & Throughput (`http://127.0.0.1:5173` via Nginx Gateway)

| Workload | Path | Requests | Concurrency | HTTP 200 | RPS | Mean (ms) | $P_{50}$ (ms) | $P_{95}$ (ms) | $P_{99}$ (ms) | Max (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Nginx Gateway `/healthz`** | `/healthz` | `250` | `1` | `250/250` | `97.7` | `10.17` | `6.10` | `25.44` | `26.83` | `27.51` |
| **Monolith (JRE 17, In-Memory)** | `/api/platform/info` | `250` | `1` | `250/250` | `60.5` | `16.49` | `12.46` | `31.07` | `33.16` | `34.25` |
| **JRE 21 + Postgres On-Prem (Trade Credit)** | `/api/trade-credit/portfolio` | `200` | `1` | `200/200` | `51.9` | `19.12` | `14.47` | `32.75` | `34.76` | `36.59` |
| **JRE 21 + Postgres Cloud-TLS (Partner Screening)** | `/api/partner-compliance/monitoring` | `200` | `1` | `200/200` | `47.9` | `20.76` | `18.83` | `33.69` | `35.54` | `35.84` |
| **Concurrent JRE 21 + TLS (8 workers)** | `/api/partner-compliance/monitoring` | `240` | `8` | `240/240` | `333.1` | `23.07` | `21.86` | `35.08` | `38.88` | `47.39` |
| **Engine: Vasicek + 10k Antithetic MC** | `/api/default-scoring/risk-capital?scenarios=10000` | `60` | `1` | `60/60` | `34.2` | `29.13` | `28.57` | `41.32` | `44.19` | `44.19` |
| **Engine: Hybrid AML + Kölner Phonetik** | `/api/partner-compliance/screen-advanced?name=Mustermann+Max&country=DE` | `200` | `1` | `200/200` | `56.3` | `17.66` | `13.79` | `32.10` | `36.95` | `45.05` |
| **Engine: Altman $Z''$ + Counterfactual Solver** | `/api/statement-analytics/altman-z?...` | `200` | `1` | `200/200` | `62.6` | `15.92` | `11.13` | `31.10` | `32.28` | `32.99` |
| **Engine: KKT Convex Syndicate Optimizer** | `/api/syndicate-desk/optimize?totalLimit=1000000&riskAversion=50` | `200` | `1` | `200/200` | `54.3` | `18.34` | `14.65` | `33.68` | `39.86` | `43.08` |

Key observations:
- Enforcing PostgreSQL SSL/TLS on `CloudHosting_partner-compliance-db` adds only `1.64 ms` mean latency (`20.76 ms` vs. `19.12 ms` On-Prem without TLS).
- Scaling to `8` concurrent workers on the TLS-backed `partner-compliance` service yields `333.1 req/s` (`6.95×` single-worker throughput) with $P_{95} = 35.08\text{ ms}$ and `0` errors.
- Running the full 10,000-scenario Basel III Vasicek + Crude + Antithetic Gaussian Copula Monte Carlo engine inside the JRE 21 container over HTTP completes in `28.57 ms` ($P_{50}$) / `41.32 ms` ($P_{95}$).

### 2.3 Strangler-Fig Zero-Downtime Failover & Cutback (ADR-0001)

A background polling thread queried `GET /api/partner-compliance/service-info` every `100 ms` while `docker compose stop partner-compliance` and `docker compose --profile services start partner-compliance` executed live without restarting Nginx:

| Strangler Chaos Metric | Measured Value |
|---|---|
| **Polling Interval** | `100 ms` |
| **Total Requests / HTTP 200** | **`142 / 142` (`100.0%` availability, `0` HTTP errors)** |
| **Traffic Distribution (`SERVICE` / `MONOLITH` Backup)** | `29` served by `SERVICE` (JRE 21) · `113` served by `MONOLITH` fallback (JRE 17) |
| **Trace Latency ($P_{50}$ / $P_{95}$ / Max Transition)** | `14.19 ms` / `28.61 ms` / `241.23 ms` |
| **Container Stop Command Timestamp (`stop_cmd_at_s`)** | `1.5 s` (`monolith_takeover_observed_s = 0.01 s`, first `MONOLITH` response at `t = 2.179 s` in `66.79 ms`) |
| **Container Start Command Timestamp (`start_cmd_at_s`)** | `6.27 s` (`cutback_to_java21_service_s = 9.06 s`, first `SERVICE` cutback response at `t = 15.390 s` in `27.15 ms`) |

The single `241.23 ms` maximum latency occurred on the initial request (`t = 0.001 s`, `SERVICE`); the live failover boundary (`t = 2.179 s`, `SERVICE -> MONOLITH`) completed in `66.79 ms`, and the cutback (`t = 15.390 s`, `MONOLITH -> SERVICE`) completed in `27.15 ms` with zero dropped requests.

### 2.4 Database Isolation & HikariCP Blast-Radius Containment (ADR-0006)

| Isolation / Fault-Injection Check | Measured Result |
|---|---|
| **Cross-DB DNS Resolution (`credit-underwriting` $\to$ `db-partner-compliance`)** | Blocked (`cross_db_dns_blocked = true`, non-zero exit) |
| **Database Host Port Exposure (`docker port CloudHosting_partner-compliance-db`)** | `0` published host ports |
| **DB Outage Behavior (`docker compose stop db-partner-compliance`)** | `HTTP 503` fail-fast in `2,029.71 ms` (`connectionTimeout = 2,000 ms`) |
| **Sibling Product Health During DB Outage** | **`9 / 9` sibling services healthy (`200 OK`)** |
| **Zero-Restart DB Recovery (`docker compose --profile services start db-partner-compliance`)** | Recovered automatically to `200 OK` in **`1.81 s`** (`zero_restart_recovered = true`) |

### 2.5 Full 26-Container Runtime Footprint (`docker stats --no-stream`)

The complete 26-container runtime consumes **`2,631.18 MiB` (`2.57 GiB`)** total RAM:

| Container Group | Count | Total RAM (MiB) | Min – Max per Container (MiB) |
|---|---:|---:|---:|
| **Product Services (`product`, JRE 21 LTS + Isolated UI)** | `10` | `2,000.60` | `185.60 – 221.00` |
| **PostgreSQL 17.12 Databases (`database`, 5 On-Prem + 5 Cloud TLS)** | `10` | `318.71` | `13.07 – 35.73` |
| **Modular Monolith (`monolith`, JRE 17)** | `1` | `165.20` | `165.20` |
| **Monitoring & Airlock (`monitoring`: Grafana, Prometheus, KI-Auditor, Traffic)** | `4` | `131.94` | `0.79 – 85.90` |
| **Nginx 1.27 Gateway & Dashboard (`gateway`)** | `1` | `14.73` | `14.73` |
| **Total Stack** | **`26`** | **`2,631.18`** (`2.57 GiB`) | — |

<details>
<summary>Complete 26-Container Telemetry Table (`docker stats --no-stream`)</summary>

| Container Name | Group | Memory (MiB) | Raw Usage / Limit | CPU % |
|---|---|---:|---|---:|
| `CloudHosting_credit-underwriting-db` | `database` | `34.18` | `34.18MiB / 128MiB` | `0.06%` |
| `CloudHosting_default-scoring-db` | `database` | `34.54` | `34.54MiB / 128MiB` | `0.01%` |
| `CloudHosting_partner-compliance-db` | `database` | `13.07` | `13.07MiB / 128MiB` | `1.75%` |
| `CloudHosting_statement-analytics-db` | `database` | `33.75` | `33.75MiB / 128MiB` | `4.25%` |
| `CloudHosting_syndicate-desk-db` | `database` | `35.73` | `35.73MiB / 128MiB` | `0.01%` |
| `OnPremises_integration-hub-db` | `database` | `33.40` | `33.4MiB / 128MiB` | `0.05%` |
| `OnPremises_loan-origination-db` | `database` | `33.32` | `33.32MiB / 128MiB` | `0.06%` |
| `OnPremises_pos-credit-db` | `database` | `34.03` | `34.03MiB / 128MiB` | `3.62%` |
| `OnPremises_surety-bonds-db` | `database` | `33.05` | `33.05MiB / 128MiB` | `3.69%` |
| `OnPremises_trade-credit-db` | `database` | `33.64` | `33.64MiB / 128MiB` | `0.01%` |
| `risk-platform-frontend-1` | `gateway` | `14.73` | `14.73MiB / 128MiB` | `0.33%` |
| `risk-platform-grafana-1` | `monitoring` | `85.90` | `85.9MiB / 256MiB` | `0.45%` |
| `risk-platform-ki-auditor-1` | `monitoring` | `13.93` | `13.93MiB / 128MiB` | `0.01%` |
| `risk-platform-prometheus-1` | `monitoring` | `31.32` | `31.32MiB / 256MiB` | `0.86%` |
| `risk-platform-traffic-1` | `monitoring` | `0.79` | `804KiB / 32MiB` | `1.30%` |
| `risk-platform-backend-1` | `monolith` | `165.20` | `165.2MiB / 512MiB` | `0.16%` |
| `risk-platform-credit-underwriting-1` | `product` | `202.50` | `202.5MiB / 320MiB` | `6.87%` |
| `risk-platform-default-scoring-1` | `product` | `221.00` | `221MiB / 320MiB` | `4.14%` |
| `risk-platform-integration-hub-1` | `product` | `192.10` | `192.1MiB / 320MiB` | `2.63%` |
| `risk-platform-loan-origination-1` | `product` | `186.80` | `186.8MiB / 320MiB` | `1.05%` |
| `risk-platform-partner-compliance-1` | `product` | `185.60` | `185.6MiB / 320MiB` | `9.51%` |
| `risk-platform-pos-credit-1` | `product` | `204.70` | `204.7MiB / 320MiB` | `0.17%` |
| `risk-platform-statement-analytics-1` | `product` | `210.20` | `210.2MiB / 320MiB` | `3.91%` |
| `risk-platform-surety-bonds-1` | `product` | `190.90` | `190.9MiB / 320MiB` | `1.65%` |
| `risk-platform-syndicate-desk-1` | `product` | `209.60` | `209.6MiB / 320MiB` | `0.16%` |
| `risk-platform-trade-credit-1` | `product` | `197.20` | `197.2MiB / 320MiB` | `4.98%` |

</details>

---

## 3. Quantitative Risk & Optimization Engine Evaluations

### 3.1 Adversarial AML/KYC Entity Resolution (`partner-compliance`)

![Adversarial AML/KYC Screening Benchmark](assets/eval_aml_screening.png)

Evaluated over a deterministic $N = 120$ synthetic query corpus (`100` positive sanction/watchlist variants across 5 adversarial strata + `20` clean DACH corporate negatives):

$$S_{\text{hybrid}} = \max\!\big(S_{\text{DL}},\; 0.45\,S_{\text{JW}} + 0.40\,S_{\text{tok}} + 0.15\,S_{\text{phon}}\big)$$

| Scorer | TP | FP | FN | TN | Precision | Recall | $F_1$-Score | FNR | FPR | Mean ($\mu\text{s}$) | $P_{95}$ ($\mu\text{s}$) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Baseline Levenshtein** | `77` | `0` | `23` | `20` | `1.0000` | `0.7700` | `0.8701` | `0.23` (`23.0%`) | `0.00` | `768.15` | `1,182.70` |
| **Hybrid Multi-Metric + Kölner Phonetik** | `97` | `0` | `3` | `20` | `1.0000` | `0.9700` | **`0.9848`** | **`0.03` (`3.0%`)** | `0.00` | `2,919.79` | `4,217.80` |

#### Per-Stratum Detection Breakdown (`20` Queries per Stratum)

| Stratum | Total | Baseline Detected | Hybrid Detected | Interpretation |
|---|---:|---:|---:|---|
| `legal_form` | `20` | `20` | `20` | Legal suffix & punctuation normalization (`GmbH`, `AG & Co. KG`, `SE`, `UG`) |
| `typo` | `20` | `20` | `20` | Single-character omissions and insertions |
| `transposition` | `20` | `20` | `20` | Adjacent character swaps captured by Damerau-Levenshtein |
| `token_permutation` | `20` | `0` | **`20`** | Word-order inversions (`Mustermann Max` $\leftrightarrow$ `Max Mustermann`) missed completely by pure edit distance and resolved 100% by Token-Set Jaccard |
| `phonetic_alias` | `20` | `17` | `17` | German orthographic/phonetic variants (`C`/`K`/`Z`, `Ph`/`F`, `Meyer`/`Maier`) |
| `clean_negative` | `20` | `20` *(TN)* | `20` *(TN)* | Zero false positives across legitimate DACH corporate entities |

---

### 3.2 Basel III IRB Vasicek Capital & Antithetic Copula Monte Carlo (`default-scoring`)

![Basel III Vasicek Capital and Antithetic Monte Carlo Convergence](assets/eval_vasicek_montecarlo.png)

Analytical Basel III IRB (CRR Art. 153) baseline (`Total EAD = 16,000,000.00 €`, `LGD = 0.45`, `M = 2.5 y`, $\alpha = 99.9\%$):
- **Portfolio Expected Loss (`EL`)**: `1,607,215.50 €` (`expected_loss_rate = 0.100451` / `10.0451%`)
- **Vasicek Unexpected Loss (`UL 99.9%`)**: `1,801,406.68 €`
- **Risk-Weighted Assets (`RWA = 12.5 * UL`)**: `22,517,583.56 €`
- **Model Drift & Calibration (`stability`)**: `PSI = 0.549306` (`SIGNIFICANT_SHIFT`) · `Brier Score = 0.10017` · `AUROC = 0.771407` · `KS Statistic = 0.550261`

#### Monte Carlo Convergence Sweep (`SplitMix64`, `Seed 2026`)

| Scenarios ($N$) | Python Time (ms) | Vasicek UL (€) | RWA (€) | Crude EL (€) | Crude SE (€) | Antithetic EL (€) | Antithetic SE (€) | $\text{VRR}$ | $\text{VaR}_{99\%}$ (€) | $\text{VaR}_{99.9\%}$ (€) | $\text{ES}_{99.9\%}$ (€) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `1,000` | `21.70` | `1,801,406.68` | `22,517,583.56` | `1,586,745.00` | `24,699.23` | `1,594,710.00` | `18,850.93` | `1.717` | `3,690,000.00` | `4,635,000.00` | `4,635,000.00` |
| `5,000` | `109.18` | `1,801,406.68` | `22,517,583.56` | `1,601,766.00` | `10,818.98` | `1,590,165.00` | `8,256.48` | `1.717` | `3,690,000.00` | `4,635,000.00` | `4,833,000.00` |
| `10,000` | `216.62` | `1,801,406.68` | `22,517,583.56` | `1,600,645.50` | `7,720.84` | `1,593,499.50` | `5,799.11` | `1.773` | `3,690,000.00` | `4,635,000.00` | `5,022,000.00` |
| `50,000` | `1,976.19` | `1,801,406.68` | `22,517,583.56` | `1,604,630.70` | `3,474.05` | `1,600,939.80` | `2,622.60` | `1.755` | `3,780,000.00` | `4,905,000.00` | `5,168,700.00` |

Antithetic variates reduce estimator variance by `1.717×`–`1.773×` across all sample sizes, cutting standard error from `24,699.23 €` (`1k` Crude) down to `2,622.60 €` (`50k` Antithetic).

---

### 3.3 KKT Syndicate Risk Allocator (`syndicate-desk`) & Altman $Z''$ Counterfactual Solver (`statement-analytics`)

![KKT Convex Syndicate Optimization and Altman Z'' Counterfactual Solvency](assets/eval_kkt_and_altman.png)

#### A. KKT Convex Syndicate Demand Sweep ($\lambda = 50\text{ bps}$)

| Total Limit (€) | Covered (€) | Baseline (bps) | Optimized (bps) | Savings (bps) | Savings (€) | Baseline HHI | Optimized HHI | Baseline Eff. Insurers | Optimized Eff. Insurers | KKT Residual | Solver ($\mu\text{s}$) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `500,000.00` | `500,000.00` | `87.5417` | `86.5000` | `1.0417` | `52.08` | `0.3785` | `0.5000` | `2.642` | `2.000` | `0.0` | `355.5` |
| `1,000,000.00` | `1,000,000.00` | `87.5417` | `86.8125` | `0.7292` | `72.92` | `0.3785` | `0.4453` | `2.642` | `2.246` | `0.0` | `300.0` |
| `2,500,000.00` | `2,500,000.00` | `87.5417` | `87.2500` | `0.2917` | `72.92` | `0.3785` | `0.3950` | `2.642` | `2.532` | `0.0` | `387.7` |
| `5,000,000.00` | `5,000,000.00` | `87.5417` | `87.3958` | `0.1458` | `72.92` | `0.3785` | `0.3850` | `2.642` | `2.597` | `9.31e-10` | `305.4` |
| `10,000,000.00` | `10,000,000.00` | `87.5417` | `87.4688` | `0.0729` | `72.92` | `0.3785` | `0.3813` | `2.642` | `2.622` | `0.0` | `397.4` |
| `13,000,000.00` | `12,500,000.00` | `87.3200` | `87.3200` | `0.0000` | `0.00` | `0.3888` | `0.3888` | `2.572` | `2.572` | `0.0` | `73.9` |

#### B. Altman $Z''$-Score & Exact Closed-Form Counterfactual Equity Injection

| Company | $Z''$-Score | Zone | Implied 1Y PD | ICR | Adjusted $Z''$ | Counterfactual $\Delta E$ (€) | $Z''$ After Injection | Closure Error |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| **Lindenhof Pharma GmbH** | `7.8130` | `SAFE` | `1.0323%` | `11.07` | `7.8130` | `0.00` | `7.813012` | `0.0` |
| **Mittelstand Bau AG** | `5.3303` | `GREY` | `11.1023%` | `2.95` | `5.0803` | `1,062,908.60` | `5.850000` | `8.881784197001252e-16` |
| **Weserland Logistik GmbH** | `4.1544` | `GREY` | `28.8150%` | `1.26` | `3.6544` | `2,902,156.84` | `5.850000` | `0.0` |
| **Falkenried Handels AG** | `2.3826` | `DISTRESS` | `70.4197%` | `-0.53` | `1.3826` | `4,135,546.21` | `5.850000` | `8.881784197001252e-16` |

---

## 4. Modernization & Regulatory Governance Pipeline

![Modernization Baseline and Regulatory Governance](assets/eval_modernization_governance.png)

Architecture governance is tied to executable Python models rather than static slide estimates:
- **As-Is Baseline & Migration Roadmap** ([`analysis/baseline_model.py`](../analysis/baseline_model.py) $\to$ [`docs/migration/Ist-Analyse_Baseline_Tracking.xlsx`](../docs/migration/Ist-Analyse_Baseline_Tracking.xlsx) $\to$ [`analysis/output/baseline_results.json`](../analysis/output/baseline_results.json)): Tracks `30` modules across `10` products and `24` KPIs over `8` calendar weeks (`KW 39–46`, `5,760` measurement points), reporting at `KW 46`: `254` RED (`35.28%`), `322` AMBER (`44.72%`), `144` GREEN (`20.00%`), with `23` legacy and `7` containerized baseline modules.
- **Regulatory Radar (`Legals`)** ([`analysis/compliance_model.py`](../analysis/compliance_model.py) $\to$ [`docs/compliance/Regulatorik_Tracking.xlsx`](../docs/compliance/Regulatorik_Tracking.xlsx) $\to$ [`analysis/output/compliance_results.json`](../analysis/output/compliance_results.json)): Maps `19` regulatory frameworks, `30` work packages, `124` requirements (`121` applicable), `178` evidence items, and `9` audit findings onto the `26` containers and `13` core networks of [`docker-compose.yml`](../docker-compose.yml).

---

## 5. Live Runtime Visual Evidence

Captured directly against the running 26-container stack via [`scripts/capture_showcase_media.mjs`](../scripts/capture_showcase_media.mjs):

| View | Screenshot | Description |
|---|---|---|
| **Executive Cockpit (`/`)** | ![Executive Cockpit](media/01_executive_cockpit.png) | Live gateway status, as-is baseline overview, and migration portfolio telemetry |
| **Strangler Operations (`/betrieb`)** | ![Strangler Operations](media/02_strangler_operations.png) | Live service routing map showing all 10 carved-out product services on Java 21 LTS |
| **Network & Airlock (`/netzwerk`)** | ![Network and Airlock](media/03_network_airlock.png) | Topology of 26 containers, 1:1 isolated DB networks, and `ki-auditor` airlock |
| **Regulatory Radar (`/regulatorik-radar`)** | ![Regulatory Radar](media/04_regulatory_radar.png) | 19-regulation compliance matrix cross-checked against container TLS and network isolation |
| **Default Risk AI Cockpit (`/default-scoring`)** | ![Default Risk AI Cockpit](media/05_default_risk_ai_cockpit.png) | Live Basel III IRB Vasicek, Antithetic Monte Carlo, and PSI drift cockpit |
| **Grafana Observability (`/grafana/`)** | ![Grafana Observability](media/06_grafana_observability.png) | Prometheus 5 s scrape metrics, HTTP P95 latency, and JVM telemetry |

An animated walkthrough of the live failover and UI flow is recorded in [`docs/media/strangler_showcase.gif`](media/strangler_showcase.gif).

---

## 6. Reproducibility Commands

Run the full verification and benchmark suite from the repository root:

```bash
# 1. Boot the full 26-container stack (10 JRE 21 services + 10 PostgreSQL 17 DBs + monitoring)
docker compose --profile services --profile monitoring up -d --build --wait

# 2. Execute the full empirical benchmark suite (Part A quantitative + Part B live systems)
python scripts/run_benchmarks.py

# 3. Regenerate the 5 publication-grade evaluation figures in docs/assets/
python scripts/generate_eval_charts.py

# 4. Capture live high-DPI showcase screenshots into docs/media/
node scripts/capture_showcase_media.mjs

# 5. Java 17 reactor build, unit tests, 35 MockMvc endpoints, and 10 PostgreSQL Testcontainers
backend/mvnw -B verify
# (On Windows PowerShell: backend\mvnw.cmd -B verify)

# 6. Python algorithmic, Excel/JSON parity, Compose isolation, and README asset tests
python -m pytest tests/ -q
```

Additional isolated component checks:

```bash
# Frontend dashboard + 10 isolated SCS product bundles (ADR-0005 gate)
cd frontend && npm ci && npm run build && npm run build:apps && npm run check:apps

# Demo-as-Code video pipeline lint, typecheck, and Vitest suite
cd demo && npm ci && npm run lint && npm run typecheck && npm test
```
