# E-Commerce Data Warehouse & Analytics Engineering Platform

End-to-end **Analytics Engineering & Business Intelligence** showcase demonstrating star-schema dimensional modeling, multi-currency FX normalization, incremental ingestion with quarantine isolation, automated data quality testing, and interactive executive analytics.

## Engineering Highlights

- **Star-Schema Dimensional Modeling (`Raw → Staging → Dimensions → Fact`)**:
  - `stg_customers`, `stg_orders`, `stg_order_items` enforce strict numeric/date/email validation and route malformed records to quarantine without blocking downstream builds.
  - `dim_customer` maps countries into regional hierarchies (`North America`, `Europe`, `APAC`).
  - `dim_product` implements SCD Type 1 price deduplication via `ROW_NUMBER()` while auditing unit price drift across historical order lines.
  - `fact_order_items` models completed order line grain with incremental `unique_key` integrity and USD FX normalization.
- **Interactive Data Lineage DAG & Live Test Suite**:
  - Trace upstream/downstream dependencies across every warehouse model, inspect PostgreSQL/dbt SQL definitions, and execute 15 live schema, uniqueness, referential-integrity, and reconciliation assertions.
  - Run live **Incremental Ingestion Batches** to observe idempotent fact merges alongside automated quarantine capture.
- **Multi-Currency FX Normalization**:
  - Resolves currency-mixing distortion across `USD`, `EUR`, `GBP`, `CAD`, and `AUD`, with instant toggling between USD-normalized and nominal figures plus live Frankfurter API FX rate refresh.
- **Automated Anomaly & Reconciliation Auditing**:
  - Automatically flags order-header vs. line-item discrepancies (`orders.total_amount ≠ SUM(order_items.total_price)`), detects product price drift spreads, and lets reviewers upload custom CSVs to validate quarantine rules.
- **Dual Dataset Modes**:
  - **Production Scale (`1,200+ orders`)**: Deterministic 18-month multi-currency dataset with seasonality and cohort retention decay curves.
  - **Repository CSV (`30 orders`)**: Exact source CSV files in `/data/` (`customers.csv`, `orders.csv`, `order_items.csv`).

## Views Included

| View | Purpose |
| :--- | :--- |
| **Executive Overview** | KPIs with period-over-period growth deltas, monthly/cumulative revenue charts, horizontal Top 10 products, interactive cross-filtering by region/category/currency, and returning customer summary |
| **Pipeline & Lineage** | Interactive 4-layer star-schema DAG, SQL & schema inspector, incremental batch simulator, and 15-assertion live test runner |
| **Customer Retention** | Relative-month (`M+0..M+N`) and calendar cohort retention heatmaps plus searchable customer LTV ledger |
| **Warehouse Explorer** | Paginated, sortable browser for `fact_order_items`, `dim_product`, `dim_customer`, and `stg_orders` with live generated PostgreSQL query preview and CSV export |
| **Data Quality & Audit** | Order reconciliation mismatches, price drift audit, live Frankfurter FX rates, and interactive CSV quarantine sandbox |

## Local Development & CI

```bash
npm install
npm run dev      # Vite dev server on http://0.0.0.0:3000
npm run lint     # TypeScript strict type checking
npm run build    # Production bundle build
```

GitHub Actions (`.github/workflows/ci.yml`) automatically validates the warehouse CSV schemas, runs TypeScript type-checking, and verifies the production Vite build on every push and pull request.
