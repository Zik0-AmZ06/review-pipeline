# E-Commerce Data Warehouse Dashboard

Interactive web dashboard for the E-Commerce Data Warehouse pipeline, migrated to **React + Vite + TypeScript + Tailwind CSS** running on Node.js (port 3000).

## Features

- **KPI Overview**: Total Revenue, Total Customers, Returning Customers, and Return Rate
- **Monthly Revenue**: Monthly revenue bar chart across completed orders
- **Top 10 Products by Revenue**: Ranked product revenue bar chart with quantity breakdown
- **Customer Retention Cohort**: Interactive cohort retention heatmap
- **Revenue by Currency**: Multi-currency revenue and order breakdown
- **Data Quality Log**: Documented raw data issues, modeling decisions, and live CSV reconciliation

## Data Source

Source CSV files live in `/data/` (`customers.csv`, `orders.csv`, `order_items.csv`) and are transformed in-app using the warehouse staging, dimension (`dim_customer`, `dim_product`), and fact (`fact_order_items` for `completed` orders) logic.

## Scripts

```bash
npm install
npm run dev      # Starts Vite dev server on 0.0.0.0:3000
npm run build    # Type-checks and builds production bundle
npm run lint     # Runs TypeScript type-check
```
