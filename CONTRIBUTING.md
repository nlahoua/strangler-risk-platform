# Contributing to `strangler-risk-platform`

Thank you for contributing to `strangler-risk-platform`. Because this repository serves as an **executable reference architecture** rather than a static diagram collection, every change must preserve the architectural invariants, cross-language parity guarantees, UI bundle isolation rules, and single-source-of-truth artifact chains documented below.

---

## 1. Architectural Invariants (ADR-0001 through ADR-0006)

All changes to runtime topology, gateway routing, Java services, or databases must uphold the six Architecture Decision Records under [`docs/architecture/adr/`](docs/architecture/adr/0001-strangler-fig.md):

| ADR | Invariant | Enforced By |
|---|---|---|
| [**ADR-0001**](docs/architecture/adr/0001-strangler-fig.md) | **Strangler-Fig Gateway Failover** — `/api/<product>/*` routes primarily to `<product>:8080` and falls back seamlessly to `backend:8080` (`backup`). | [`frontend/nginx.conf`](frontend/nginx.conf) (`resolver 127.0.0.11 valid=2s`, `max_fails=1 fail_timeout=5s`) and [`frontend/nginx-proxy.conf`](frontend/nginx-proxy.conf) (`proxy_connect_timeout 250ms`). Never hardcode static container IPs or remove the monolith fallback route. |
| [**ADR-0002**](docs/architecture/adr/0002-container-first.md) | **Container-First Multi-Stage Build** — One [`backend/Dockerfile`](backend/Dockerfile) builds both `monolith` and `service` targets as non-root (`uid 10001`) slim JRE containers. | Resource caps in [`docker-compose.yml`](docker-compose.yml) (`320m` per service, `-XX:MaxRAMPercentage=75`). Do not introduce root container processes or per-product Dockerfiles that fork the common runtime setup. |
| [**ADR-0003**](docs/architecture/adr/0003-db-strategy.md) & [**ADR-0006**](docs/architecture/adr/0006-database-per-service.md) | **Database-per-Service & 1:1 Pair Networks** — Each carved-out product owns exactly one PostgreSQL 17.12 container on an `internal: true` network `db-<slug>` with `0` published host ports. | [`deploy/db/Dockerfile`](deploy/db/Dockerfile), [`DatabaseConfig.java`](backend/common/src/main/java/io/riskplatform/common/db/DatabaseConfig.java), and [`tests/test_compose_databases.py`](tests/test_compose_databases.py). The `5` Cloud-Hosting DBs must enforce `DB_TLS=required` (`sslmode=require`); the monolith (`backend`) and `frontend` must never join any `db-*` network; HikariCP must fail fast (`connectionTimeout = 2,000 ms`, `initializationFailTimeout = -1`) and recover without container restarts. |
| [**ADR-0004**](docs/architecture/adr/0004-java-version-migration.md) | **Staged Java 17 → 21 LTS Runtime Migration** — Source compiles once for Java 17 bytecode (`<java.version>17</java.version>` in [`backend/pom.xml`](backend/pom.xml)); the monolith executes on `eclipse-temurin:17-jre` while product services execute on `eclipse-temurin:21-jre`. | CI matrix (`java: ['17', '21']` in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)) and `/api/<product>/service-info` runtime assertions. Do not introduce JDK-21-only language/API features until the monolith baseline itself is retired. |
| [**ADR-0005**](docs/architecture/adr/0005-self-contained-product-apps.md) | **Self-Contained Systems (SCS) UI Isolation** — Each product container serves its own React UI at `/` (proxied at `/apps/<slug>/` without monolith fallback; `503` when stopped). | [`frontend/scripts/build-apps.mjs`](frontend/scripts/build-apps.mjs) and [`frontend/scripts/check-app-isolation.mjs`](frontend/scripts/check-app-isolation.mjs). Every product bundle must remain strictly self-contained. |

---

## 2. 1:1 Java ↔ Python Numerical Parity Rule

All 10 product modules maintain paired implementations between the production Java modules ([`backend/products/`](backend/products/pom.xml)) and the standalone Python reference models ([`products/`](products/README.md)), particularly the four quantitative engines:

1. **`default-scoring`**: Basel III IRB Vasicek capital, Cody `erfc`, Acklam inverse normal, `SplitMix64` (`Seed 2026`) Antithetic Gaussian Copula Monte Carlo, PSI, Brier, AUROC, and KS.
2. **`partner-compliance`**: Normalization, Optimal String Alignment (Damerau-Levenshtein), Jaro-Winkler, Token-Set Jaccard, and Kölner Phonetik (Postel 1969).
3. **`statement-analytics`**: Altman $Z''$-score, ICR modifier, logistic implied PD, and closed-form counterfactual equity injection solver.
4. **`syndicate-desk`**: $O(n \log n)$ KKT dual bisection convex quadratic risk allocator and HHI computation.

**Mandatory Contributor Rule:**
- Whenever you modify a domain formula, threshold, RNG sequence, or parameter default in Java, update its Python counterpart (and vice versa) in the same pull request.
- Verify parity locally via [`tests/test_algorithms.py`](tests/test_algorithms.py) and against the live containers via `bench_java_python_parity()` in [`scripts/run_benchmarks.py`](scripts/run_benchmarks.py).

---

## 3. SCS UI Bundle Isolation Gate (`npm run check:apps`)

Under **ADR-0005**, each product app built into `frontend/dist-apps/<slug>/` and embedded at `/app/ui/` inside the product container must satisfy three checks enforced by [`frontend/scripts/check-app-isolation.mjs`](frontend/scripts/check-app-isolation.mjs):

1. It contains its own API prefix `/api/<slug>`.
2. It contains **zero** API references to any sibling product (`/api/<other-slug>`).
3. It contains **zero** dashboard-only artifacts (`baseline_results.json`, `compliance.json`, `/slides/`, `/slides-tech/`, `/downloads/`).

Always run the full isolation gate from `frontend/` after any frontend or shared component edit:

```bash
cd frontend
npm ci
npm run build
npm run build:apps
npm run check:apps
```

---

## 4. Single-Source-of-Truth Excel / JSON / Deck Pipeline

Numbers shown in the web cockpit, management deck, technical architecture deck, and documentation must never be edited by hand in downstream files. They flow strictly from Python models through recalculated workbooks to published JSON and slide artifacts:

```text
analysis/baseline_model.py   ─▶ docs/migration/Ist-Analyse_Baseline_Tracking.xlsx ─▶ analysis/analyze_baseline.py   ─▶ analysis/output/baseline_results.json
analysis/compliance_model.py ─▶ docs/compliance/Regulatorik_Tracking.xlsx        ─▶ analysis/analyze_compliance.py ─▶ analysis/output/compliance_results.json
                                                                                                                    └─▶ presentation/build_deck.js & build_tech_deck.js
                                                                                                                    └─▶ scripts/publish_assets.py ─▶ frontend/public/
docker-compose.yml + deploy/* + frontend/nginx.conf ──────────────────────────────▶ scripts/build_network_map.py ───▶ frontend/public/data/network.json
```

- On Windows (with Excel & PowerPoint installed), regenerate the full chain using [`scripts/build_all.ps1`](scripts/build_all.ps1).
- Whenever [`docker-compose.yml`](docker-compose.yml), [`deploy/docker-compose.direct.yml`](deploy/docker-compose.direct.yml), [`frontend/nginx.conf`](frontend/nginx.conf), or monitoring configs change, re-run `python scripts/build_network_map.py` — [`tests/test_network_map.py`](tests/test_network_map.py) fails if `network.json` is stale.
- Consistency across workbooks, Python models, and published JSON is gated by [`tests/test_baseline.py`](tests/test_baseline.py) and [`tests/test_compliance.py`](tests/test_compliance.py).

---

## 5. Local Verification Checklist

Before opening a pull request (using [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md), or [`.github/ISSUE_TEMPLATE/adr.md`](.github/ISSUE_TEMPLATE/adr.md) for architectural changes):

1. **Java 17 & 21 Reactor + Testcontainers**:
   ```bash
   # Linux / macOS
   cd backend && ./mvnw -B verify
   # Windows PowerShell
   backend\mvnw.cmd -B verify
   ```
2. **Python Analytics, RegTech, Parity & Asset Integrity**:
   ```bash
   python -m pytest tests/ -q
   ```
3. **Frontend Dashboard & SCS App Isolation**:
   ```bash
   cd frontend && npm run build && npm run build:apps && npm run check:apps
   ```
4. **Demo-as-Code Pipeline (if modifying `demo/` or published JSON schemas)**:
   ```bash
   cd demo && npm run lint && npm run typecheck && npm test
   ```
5. **Live Stack & Benchmarks (when changing routing, Dockerfiles, databases, or quantitative engines)**:
   ```bash
   python scripts/run_benchmarks.py
   python scripts/generate_eval_charts.py
   ```
6. **Documentation & Synthetic-Data Hygiene**:
   - Confirm all relative Markdown links and asset references resolve cleanly (`tests/test_readme_assets.py`).
   - Ensure all test data and examples remain 100% synthetic (`Seed 2026`).
