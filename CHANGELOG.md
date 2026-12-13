# Changelog

All notable changes to `strangler-risk-platform` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-13

### Added
- **Strangler-Fig 26-Container Runtime (`docker-compose.yml`)**:
  - `Nginx 1.27` API gateway & dashboard (`frontend`) with dynamic Docker DNS resolution (`resolver 127.0.0.11 valid=2s`), `250 ms` connect timeout, and zero-downtime monolith fallback (`142 / 142` requests served at `100.0%` availability during live container stop/start).
  - As-Is Modular Monolith (`backend`) running all 10 product modules on Eclipse Temurin JRE 17 (`Spring Boot 3.5.16`) with an in-memory seed store.
  - Target Profile (`--profile services`): 10 independent product containers running identical Java 17 bytecode on Eclipse Temurin JRE 21 LTS, each with an embedded isolated React UI (`/apps/<slug>/`), 10-second deterministic simulation (`Seed 2026`), and dedicated `PostgreSQL 17.12-alpine` database on an `internal: true` 1:1 pair network (`5` On-Premises without TLS, `5` Cloud-Hosting with `DB_TLS=required` / `sslmode=require`).
  - Monitoring & Airlock Profile (`--profile monitoring`): `Prometheus v3.5` (5 s scrape on `:8081/actuator/prometheus`), `Grafana 12.1`, synthetic traffic generator (`deploy/monitoring/traffic.sh`), and zero-PII `ki-auditor` airlock (`deploy/ki-auditor/`).
- **10 Financial-Risk Domains & 35 REST Endpoints**:
  - `trade-credit`, `pos-credit`, `loan-origination`, `credit-underwriting`, `surety-bonds`, `integration-hub`, `statement-analytics`, `partner-compliance`, `default-scoring`, and `syndicate-desk`, plus platform, `service-info`, and `activity` introspection endpoints.
- **4 Quantitative Risk & Optimization Engines (1:1 Java ↔ Python Parity)**:
  - Basel III IRB Vasicek Analytical Capital & Antithetic Gaussian Copula Monte Carlo (`default-scoring`, `SplitMix64` Seed `2026`, PSI/Brier/AUROC/KS calibration).
  - Hybrid Multi-Metric & Kölner Phonetik AML/KYC Entity Resolution (`partner-compliance`, `0.9848` $F_1$ on $N = 120$ adversarial queries).
  - Altman $Z''$-Score & Closed-Form Counterfactual Equity Solver (`statement-analytics`, `< 1e-15` closure error).
  - $O(n \log n)$ KKT Convex Syndicate Risk Allocator (`syndicate-desk`, `< 1e-9` KKT residual).
- **Self-Contained Systems (SCS) UI Isolation (ADR-0005)**:
  - Main React 18 + TypeScript + Vite executive cockpit plus 10 independently built product UIs (`dist-apps/<slug>/`) verified by `frontend/scripts/check-app-isolation.mjs`.
- **Single-Source-of-Truth Governance, Analytics & Presentation Pipeline**:
  - Deterministic Python models (`analysis/baseline_model.py`, `analysis/compliance_model.py`) generating recalculated Excel workbooks (`Ist-Analyse_Baseline_Tracking.xlsx`, `Regulatorik_Tracking.xlsx`), JSON feeds, `network.json`, and automated management (19 slides) & technical (15 slides) decks in PPTX/PDF/PNG.
- **Empirical Evaluation, Demo-as-Code & CI/CD**:
  - Live benchmark suite (`scripts/run_benchmarks.py`), chart generator (`scripts/generate_eval_charts.py`), high-DPI showcase media capture (`scripts/capture_showcase_media.mjs`), Demo-as-Code 1080p narrated video pipeline (`demo/`), and GitHub Actions CI matrix (`.github/workflows/ci.yml`).
  - Portfolio evaluation report (`docs/evaluation.md`), contribution guide (`CONTRIBUTING.md`), ADRs `0001`–`0006`, and automated link/asset integrity tests (`tests/test_readme_assets.py`).
