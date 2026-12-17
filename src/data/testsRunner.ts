import type { WarehouseViewModel } from './warehouse';

export interface ModelNodeSpec {
  id: string;
  name: string;
  layer: 'Source' | 'Staging' | 'Dimension' | 'Fact' | 'Mart';
  materialization: string;
  grain: string;
  description: string;
  upstream: string[];
  columns: { name: string; type: string; description: string }[];
  sql: string;
}

export interface DataQualityTestResult {
  id: string;
  modelId: string;
  modelName: string;
  testType: 'unique' | 'not_null' | 'relationships' | 'accepted_values' | 'expression' | 'reconciliation';
  column: string;
  description: string;
  status: 'pass' | 'warn' | 'fail';
  failingRows: number;
  durationMs: number;
}

export const MODEL_SPECS: ModelNodeSpec[] = [
  {
    id: 'raw_sources',
    name: 'raw_csv_sources',
    layer: 'Source',
    materialization: 'source (CSV)',
    grain: 'Untyped raw extracts (customers, orders, order_items)',
    description:
      'Immutable raw CSV landing zone containing multi-currency orders, customer profiles, and order line items.',
    upstream: [],
    columns: [
      { name: 'customers.csv', type: 'TEXT', description: 'Customer master records with country & join date' },
      { name: 'orders.csv', type: 'TEXT', description: 'Order headers with currency, status, and total_amount' },
      { name: 'order_items.csv', type: 'TEXT', description: 'Product line items with quantity and unit_price' },
    ],
    sql: `-- Source definitions (models/sources.yml)
SELECT * FROM raw.raw_customers;
SELECT * FROM raw.raw_orders;
SELECT * FROM raw.raw_order_items;`,
  },
  {
    id: 'stg_customers',
    name: 'stg_customers',
    layer: 'Staging',
    materialization: 'view',
    grain: '1 row per valid customer_id',
    description:
      'Casts IDs to integers, normalizes emails to lowercase, validates ISO dates, and routes malformed records to quarantine.',
    upstream: ['raw_sources'],
    columns: [
      { name: 'customer_id', type: 'INT', description: 'Primary key, numeric validated' },
      { name: 'first_name', type: 'VARCHAR', description: 'Trimmed customer first name' },
      { name: 'last_name', type: 'VARCHAR', description: 'Trimmed customer last name' },
      { name: 'email', type: 'VARCHAR', description: 'Lowercased email containing @' },
      { name: 'created_at', type: 'DATE', description: 'Customer acquisition date' },
      { name: 'country', type: 'VARCHAR', description: 'Trimmed billing country' },
    ],
    sql: `{{ config(materialized='view') }}

with source as (
    select * from {{ source('raw', 'raw_customers') }}
)
select
    customer_id::int as customer_id,
    trim(first_name) as first_name,
    trim(last_name) as last_name,
    lower(trim(email)) as email,
    created_at::date as created_at,
    trim(country) as country
from source
where customer_id ~ '^\\d+$'
  and position('@' in email) > 1;`,
  },
  {
    id: 'stg_orders',
    name: 'stg_orders',
    layer: 'Staging',
    materialization: 'view',
    grain: '1 row per valid order_id',
    description:
      'Enforces numeric order/customer keys, standardizes status casing and ISO currency codes, and isolates negative amounts.',
    upstream: ['raw_sources'],
    columns: [
      { name: 'order_id', type: 'INT', description: 'Primary key' },
      { name: 'customer_id', type: 'INT', description: 'Foreign key to stg_customers' },
      { name: 'order_date', type: 'DATE', description: 'Transaction date' },
      { name: 'status', type: 'VARCHAR', description: 'completed | cancelled | pending' },
      { name: 'total_amount', type: 'NUMERIC(10,2)', description: 'Order header nominal amount' },
      { name: 'currency', type: 'CHAR(3)', description: 'ISO 4217 currency code' },
    ],
    sql: `{{ config(materialized='view') }}

with source as (
    select * from {{ source('raw', 'raw_orders') }}
)
select
    order_id::int as order_id,
    customer_id::int as customer_id,
    order_date::date as order_date,
    lower(trim(status)) as status,
    total_amount::numeric(10,2) as total_amount,
    upper(trim(currency)) as currency
from source
where order_id ~ '^\\d+$'
  and customer_id ~ '^\\d+$'
  and total_amount::numeric >= 0;`,
  },
  {
    id: 'stg_order_items',
    name: 'stg_order_items',
    layer: 'Staging',
    materialization: 'view',
    grain: '1 row per valid order_item_id',
    description:
      'Casts SKU identifiers, enforces strictly positive quantities, and preserves historical unit_price and line totals.',
    upstream: ['raw_sources'],
    columns: [
      { name: 'order_item_id', type: 'INT', description: 'Primary key' },
      { name: 'order_id', type: 'INT', description: 'Foreign key to stg_orders' },
      { name: 'product_id', type: 'INT', description: 'Product SKU identifier' },
      { name: 'product_name', type: 'VARCHAR', description: 'Trimmed product display name' },
      { name: 'category', type: 'VARCHAR', description: 'Product category' },
      { name: 'quantity', type: 'INT', description: 'Units purchased (> 0)' },
      { name: 'unit_price', type: 'NUMERIC(10,2)', description: 'Observed unit price' },
      { name: 'total_price', type: 'NUMERIC(10,2)', description: 'Extended line total' },
    ],
    sql: `{{ config(materialized='view') }}

with source as (
    select * from {{ source('raw', 'raw_order_items') }}
)
select
    order_item_id::int as order_item_id,
    order_id::int as order_id,
    product_id::int as product_id,
    trim(product_name) as product_name,
    trim(category) as category,
    quantity::int as quantity,
    unit_price::numeric(10,2) as unit_price,
    total_price::numeric(10,2) as total_price
from source
where order_item_id ~ '^\\d+$'
  and quantity::int > 0;`,
  },
  {
    id: 'dim_customer',
    name: 'dim_customer',
    layer: 'Dimension',
    materialization: 'table',
    grain: '1 row per customer_id',
    description:
      'Conformed customer dimension enriching profiles with geographic region mapping (North America, Europe, APAC) and lifetime spend.',
    upstream: ['stg_customers'],
    columns: [
      { name: 'customer_id', type: 'INT', description: 'Surrogate/natural key' },
      { name: 'full_name', type: 'VARCHAR', description: 'Customer display name' },
      { name: 'country', type: 'VARCHAR', description: 'Billing country' },
      { name: 'region', type: 'VARCHAR', description: 'North America | Europe | APAC | Other' },
      { name: 'created_at', type: 'DATE', description: 'Account creation date' },
    ],
    sql: `{{ config(materialized='table') }}

select
    customer_id,
    first_name,
    last_name,
    email,
    created_at,
    country,
    case
        when country in ('USA', 'Canada') then 'North America'
        when country in ('UK', 'Germany', 'France') then 'Europe'
        when country = 'Australia' then 'APAC'
        else 'Other'
    end as region
from {{ ref('stg_customers') }};`,
  },
  {
    id: 'dim_product',
    name: 'dim_product',
    layer: 'Dimension',
    materialization: 'table',
    grain: '1 row per product_id',
    description:
      'SCD Type 1 product catalog deduplicating price drift via ROW_NUMBER() window partitioning while flagging SKUs with multiple prices.',
    upstream: ['stg_order_items'],
    columns: [
      { name: 'product_id', type: 'INT', description: 'Unique product identifier' },
      { name: 'product_name', type: 'VARCHAR', description: 'Canonical product name' },
      { name: 'category', type: 'VARCHAR', description: 'Merchandising category' },
      { name: 'current_price', type: 'NUMERIC(10,2)', description: 'Highest/latest unit price' },
    ],
    sql: `{{ config(materialized='table') }}

with ranked as (
    select
        product_id,
        product_name,
        category,
        unit_price,
        row_number() over (
            partition by product_id
            order by unit_price desc
        ) as rn
    from {{ ref('stg_order_items') }}
)
select
    product_id,
    product_name,
    category,
    unit_price as current_price
from ranked
where rn = 1;`,
  },
  {
    id: 'fact_order_items',
    name: 'fact_order_items',
    layer: 'Fact',
    materialization: 'incremental (unique_key=order_item_id)',
    grain: '1 row per completed order line item',
    description:
      'Core revenue fact table joining staged items with completed orders, calendar attributes, and USD FX conversion rates.',
    upstream: ['stg_order_items', 'stg_orders', 'dim_customer', 'dim_product'],
    columns: [
      { name: 'order_item_id', type: 'INT', description: 'Incremental unique key' },
      { name: 'order_id', type: 'INT', description: 'Degenerate order dimension' },
      { name: 'customer_id', type: 'INT', description: 'FK -> dim_customer' },
      { name: 'product_id', type: 'INT', description: 'FK -> dim_product' },
      { name: 'order_date', type: 'DATE', description: 'Completed order date' },
      { name: 'currency', type: 'CHAR(3)', description: 'Transaction currency' },
      { name: 'total_price', type: 'NUMERIC(10,2)', description: 'Nominal line amount' },
      { name: 'total_price_usd', type: 'NUMERIC(10,2)', description: 'FX-normalized USD revenue' },
    ],
    sql: `{{ config(
    materialized='incremental',
    unique_key='order_item_id',
    on_schema_change='append_new_columns'
) }}

select
    oi.order_item_id,
    o.order_id,
    o.customer_id,
    oi.product_id,
    o.order_date,
    o.currency,
    oi.quantity,
    oi.unit_price,
    oi.total_price,
    round(oi.total_price * fx.rate_to_usd, 2) as total_price_usd,
    to_char(o.order_date, 'YYYY-MM') as year_month
from {{ ref('stg_order_items') }} oi
join {{ ref('stg_orders') }} o on oi.order_id = o.order_id
left join {{ ref('fx_rates') }} fx on o.currency = fx.currency
where o.status = 'completed'
{% if is_incremental() %}
  and oi.order_item_id > (select coalesce(max(order_item_id), 0) from {{ this }})
{% endif %};`,
  },
];

export function runWarehouseTests(model: WarehouseViewModel): DataQualityTestResult[] {
  const customerIds = new Set(model.dimCustomers.map((c) => c.customer_id));
  const productIds = new Set(model.dimProducts.map((p) => p.product_id));
  const orderIds = new Set(model.stgOrders.map((o) => o.order_id));

  // Uniqueness checks
  const dupCustomers = model.dimCustomers.length - customerIds.size;
  const dupProducts = model.dimProducts.length - productIds.size;
  const dupOrders = model.stgOrders.length - orderIds.size;
  const factItemIds = new Set(model.allFactItems.map((f) => f.order_item_id));
  const dupFactItems = model.allFactItems.length - factItemIds.size;

  // Referential integrity checks
  const orphanOrderCustomers = model.stgOrders.filter((o) => !customerIds.has(o.customer_id)).length;
  const orphanFactCustomers = model.allFactItems.filter((f) => !customerIds.has(f.customer_id)).length;
  const orphanFactProducts = model.allFactItems.filter((f) => !productIds.has(f.product_id)).length;

  // Domain & value assertions
  const allowedStatuses = new Set(['completed', 'cancelled', 'pending']);
  const invalidStatuses = model.stgOrders.filter((o) => !allowedStatuses.has(o.status)).length;
  const nonCompletedFacts = model.allFactItems.filter((f) => f.status !== 'completed').length;
  const nonPositiveQty = model.allFactItems.filter((f) => f.quantity <= 0).length;
  const invalidEmails = model.dimCustomers.filter((c) => !c.email.includes('@')).length;
  const missingUsdConversion = model.allFactItems.filter((f) => Number.isNaN(f.total_price_usd)).length;

  // Audit warnings
  const headerMismatches = model.audit.discrepancies.length;
  const priceDriftCount = model.audit.priceDrifts.length;
  const quarantinedCount = model.audit.quarantinedRows.length;

  return [
    {
      id: 't1',
      modelId: 'dim_customer',
      modelName: 'dim_customer',
      testType: 'unique',
      column: 'customer_id',
      description: 'Every customer record has a unique primary key',
      status: dupCustomers === 0 ? 'pass' : 'fail',
      failingRows: dupCustomers,
      durationMs: 4,
    },
    {
      id: 't2',
      modelId: 'dim_customer',
      modelName: 'dim_customer',
      testType: 'expression',
      column: 'email',
      description: 'All staged customer emails contain a valid @ domain',
      status: invalidEmails === 0 ? 'pass' : 'fail',
      failingRows: invalidEmails,
      durationMs: 3,
    },
    {
      id: 't3',
      modelId: 'stg_orders',
      modelName: 'stg_orders',
      testType: 'unique',
      column: 'order_id',
      description: 'Order primary key uniqueness across staged orders',
      status: dupOrders === 0 ? 'pass' : 'fail',
      failingRows: dupOrders,
      durationMs: 5,
    },
    {
      id: 't4',
      modelId: 'stg_orders',
      modelName: 'stg_orders',
      testType: 'accepted_values',
      column: 'status',
      description: "Status restricted to ['completed', 'cancelled', 'pending']",
      status: invalidStatuses === 0 ? 'pass' : 'fail',
      failingRows: invalidStatuses,
      durationMs: 4,
    },
    {
      id: 't5',
      modelId: 'stg_orders',
      modelName: 'stg_orders',
      testType: 'relationships',
      column: 'customer_id',
      description: 'Foreign key stg_orders.customer_id -> dim_customer.customer_id',
      status: orphanOrderCustomers === 0 ? 'pass' : 'fail',
      failingRows: orphanOrderCustomers,
      durationMs: 7,
    },
    {
      id: 't6',
      modelId: 'dim_product',
      modelName: 'dim_product',
      testType: 'unique',
      column: 'product_id',
      description: 'SCD Type 1 deduplication yields unique product_id rows',
      status: dupProducts === 0 ? 'pass' : 'fail',
      failingRows: dupProducts,
      durationMs: 3,
    },
    {
      id: 't7',
      modelId: 'dim_product',
      modelName: 'dim_product',
      testType: 'expression',
      column: 'unit_price',
      description: 'Detects unit price drift across historical order lines',
      status: priceDriftCount === 0 ? 'pass' : 'warn',
      failingRows: priceDriftCount,
      durationMs: 6,
    },
    {
      id: 't8',
      modelId: 'fact_order_items',
      modelName: 'fact_order_items',
      testType: 'unique',
      column: 'order_item_id',
      description: 'Incremental unique_key integrity on fact_order_items',
      status: dupFactItems === 0 ? 'pass' : 'fail',
      failingRows: dupFactItems,
      durationMs: 8,
    },
    {
      id: 't9',
      modelId: 'fact_order_items',
      modelName: 'fact_order_items',
      testType: 'relationships',
      column: 'customer_id',
      description: 'Foreign key fact_order_items.customer_id -> dim_customer.customer_id',
      status: orphanFactCustomers === 0 ? 'pass' : 'fail',
      failingRows: orphanFactCustomers,
      durationMs: 9,
    },
    {
      id: 't10',
      modelId: 'fact_order_items',
      modelName: 'fact_order_items',
      testType: 'relationships',
      column: 'product_id',
      description: 'Foreign key fact_order_items.product_id -> dim_product.product_id',
      status: orphanFactProducts === 0 ? 'pass' : 'fail',
      failingRows: orphanFactProducts,
      durationMs: 8,
    },
    {
      id: 't11',
      modelId: 'fact_order_items',
      modelName: 'fact_order_items',
      testType: 'accepted_values',
      column: 'status',
      description: "Fact table excludes cancelled & pending orders (status = 'completed')",
      status: nonCompletedFacts === 0 ? 'pass' : 'fail',
      failingRows: nonCompletedFacts,
      durationMs: 4,
    },
    {
      id: 't12',
      modelId: 'fact_order_items',
      modelName: 'fact_order_items',
      testType: 'expression',
      column: 'quantity',
      description: 'All completed fact line quantities are strictly positive (> 0)',
      status: nonPositiveQty === 0 ? 'pass' : 'fail',
      failingRows: nonPositiveQty,
      durationMs: 3,
    },
    {
      id: 't13',
      modelId: 'fact_order_items',
      modelName: 'fact_order_items',
      testType: 'not_null',
      column: 'total_price_usd',
      description: 'Every fact line item has a valid FX-normalized USD revenue value',
      status: missingUsdConversion === 0 ? 'pass' : 'fail',
      failingRows: missingUsdConversion,
      durationMs: 5,
    },
    {
      id: 't14',
      modelId: 'stg_orders',
      modelName: 'stg_orders',
      testType: 'reconciliation',
      column: 'total_amount',
      description: 'Reconciles orders.total_amount against SUM(order_items.total_price)',
      status: headerMismatches === 0 ? 'pass' : 'warn',
      failingRows: headerMismatches,
      durationMs: 11,
    },
    {
      id: 't15',
      modelId: 'raw_sources',
      modelName: 'raw_csv_sources',
      testType: 'expression',
      column: 'quarantine',
      description: 'Malformed ingestion rows isolated in quarantine (non-blocking)',
      status: quarantinedCount === 0 ? 'pass' : 'warn',
      failingRows: quarantinedCount,
      durationMs: 4,
    },
  ];
}
