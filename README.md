![CI/CD](https://github.com/Zik0-AmZ06/review-pipeline/actions/workflows/ci.yml/badge.svg)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

# E-Commerce Data Warehouse & Analytics Platform

End-to-end analytics engineering showcase: **Raw CSVs -> Staging & Quarantine -> Star Schema (Dims/Fact) -> Interactive BI & Data Quality Suite**

![Architecture](docs/architecture.png)

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Launch the interactive warehouse dashboard (http://localhost:3000)
npm run dev

# 3. Run strict TypeScript check, Vitest unit tests & production build
npm run lint
npm test
npm run build
```

## Architecture

```mermaid
graph LR
    A[Raw CSV Extracts] --> B[Staging Views + Quarantine]
    B --> C[Star Schema: dim_customer / dim_product / fact_order_items]
    C --> D[15 Live Data Quality Tests + FX Normalization]
    D --> E[Executive BI, Cohort Retention & Lineage DAG]
```

## What It Answers

| Question | Source Model & Logic |
| :--- | :--- |
| **Monthly & cumulative revenue?** | `fact_order_items` grouped by `year_month` with period-over-period growth deltas |
| **Top 10 products by revenue?** | `fact_order_items` joined with `dim_product` grouped by `product_name` |
| **Returning customers & cohorts?** | `customer_id` with `COUNT(DISTINCT order_id) > 1` + relative (`M+0..M+N`) & calendar cohort heatmaps |
| **Multi-currency distortion?** | `currency` breakdown with toggleable USD FX normalization (live Frankfurter API + historical baseline) |
| **Missing or mismatched payments?** | Automated reconciliation comparing `orders.total_amount` vs `SUM(order_items.total_price)` |

## Interactive Features

- **Dual Dataset Modes**: Switch with one click in the sidebar between **Production Scale (`1,200+ orders`, 18-month seasonality & cohort decay)** and the exact **Repository CSV Sample (`30 orders`)** in `/data/`.
- **Interactive Pipeline & Lineage DAG**: Click any model node (`raw_csv_sources` → `stg_*` → `dim_*` → `fact_order_items`) to trace upstream/downstream dependencies, inspect PostgreSQL/dbt SQL definitions, and run incremental ingestion batches live.
- **Interactive SQL Workbench & Table Explorer**: Click regions, categories, or currencies on the overview to cross-filter every metric, browse paginated warehouse tables, or write and run live `SELECT` SQL queries (`JOIN`, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY`) with one-click presets and CSV export.
- **Live Quarantine Sandbox**: Upload custom CSVs or inject malformed test rows to watch staging validation isolate bad records without breaking downstream marts.

## Data Quality & Testing

All data quality checks run live inside **Pipeline & Lineage** and **Data Quality & Audit**:

- **Currency mixing (`USD`, `EUR`, `GBP`, `CAD`, `AUD`)** → FX normalization to USD with live Frankfurter API refresh
- **Order header vs. line-item mismatches** → Automatically flagged with exact order IDs and deltas
- **Price drift (same product, different unit prices)** → `dim_product` applies SCD Type 1 (`ROW_NUMBER()`) while auditing price spread %
- **Malformed ingestion rows** → Isolated in quarantine (`INVALID_CUSTOMER_ID`, `INVALID_EMAIL`, `INVALID_QUANTITY`, `INVALID_AMOUNT`)
- **15 automated warehouse assertions** → `unique`, `not_null`, `relationships`, `accepted_values`, `expression`, and `reconciliation`

```bash
# Automated CI checks (.github/workflows/ci.yml)
# 1. Validates data/customers.csv, data/orders.csv, data/order_items.csv schemas
# 2. Runs npm run lint (tsc --noEmit)
# 3. Runs npm test (Vitest unit suite covering FX, quarantine, reconciliation, cohorts & SQL engine)
# 4. Verifies production build (npm run build)
```

## Project Structure

```text
├── data/                          # Source warehouse CSVs (customers, orders, order_items)
├── docs/                          # Architecture diagrams (PNG / SVG)
├── src/
│   ├── data/
│   │   ├── warehouse.ts           # Staging, dimensions, fact model, FX & reconciliation engine
│   │   ├── scaleDataset.ts        # Deterministic 1,200-order dataset & incremental batch loader
│   │   ├── sqlEngine.ts           # Read-only SQL SELECT query engine (JOIN, GROUP BY, HAVING)
│   │   ├── testsRunner.ts         # dbt SQL model catalog & 15-assertion test suite
│   │   └── __tests__/             # Vitest unit tests for warehouse math, quarantine & SQL engine
│   ├── components/
│   │   ├── OverviewView.tsx       # KPIs, growth deltas, monthly/cumulative charts & cross-filtering
│   │   ├── PipelineLineageView.tsx # Interactive star-schema DAG, SQL inspector & test runner
│   │   ├── RetentionView.tsx      # Cohort retention matrix & customer LTV ledger
│   │   ├── CohortHeatmap.tsx      # Relative (M+0..M+N) & calendar cohort heatmap
│   │   ├── WarehouseExplorerView.tsx # Sortable/paginated table browser + live SQL preview & CSV export
│   │   └── DataQualityView.tsx    # Anomaly reconciliation, price drift, live FX & CSV quarantine sandbox
│   └── App.tsx                    # Workspace shell, global dimension filters & dataset switcher
└── .github/workflows/ci.yml       # GitHub Actions CI/CD (CSV schema checks, typecheck, Vite build)
```

## Tech Stack

| Layer | Tool |
| :--- | :--- |
| **Frontend & UI** | React 19, TypeScript, Tailwind CSS v4, Lucide Icons |
| **Visualizations** | Recharts (Bar, Area, Horizontal Bar, Donut) + Custom Cohort Heatmap |
| **Warehouse Engine** | Star-Schema Transformations (`stg_*`, `dim_*`, `fact_*`), SQL Query Engine & Live Assertion Runner |
| **FX Rates** | Frankfurter API (free, no API key required) with historical fallback |
| **Testing & CI/CD** | Vitest Unit Suite, Vite 6, GitHub Actions (CSV validation, `tsc --noEmit`, `npm test`, build) |

## Engineering Roadmap

| Stage | Focus | Status |
| :--- | :--- | :---: |
| **1. Data Modeling** | Star schema (`dim_customer`, `dim_product`, `fact_order_items`), grain & reconciliation | `[x]` |
| **2. Ingestion & Quarantine** | Strict type validation, idempotent incremental batches, quarantine isolation | `[x]` |
| **3. Multi-Currency FX** | Historical & live Frankfurter API FX normalization to USD | `[x]` |
| **4. Testing & Lineage** | Interactive DAG lineage, dbt SQL inspector, 15 automated assertions | `[x]` |
| **5. Executive Analytics** | Cross-filtered KPIs, period growth deltas, cohort retention heatmaps, CSV export | `[x]` |
| **6. CI/CD Automation** | GitHub Actions CSV schema validation, TypeScript lint & Vite build | `[x]` |
| **7. Cloud Warehouse Sync** | Optional PostgreSQL / Cloud SQL live backend connector | `[ ]` |
