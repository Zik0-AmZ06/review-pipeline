import customersCsv from '../../data/customers.csv?raw';
import ordersCsv from '../../data/orders.csv?raw';
import orderItemsCsv from '../../data/order_items.csv?raw';

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD' | string;

export interface RawCsvBundle {
  customers: string;
  orders: string;
  orderItems: string;
}

export const DEFAULT_CSV_BUNDLE: RawCsvBundle = {
  customers: customersCsv,
  orders: ordersCsv,
  orderItems: orderItemsCsv,
};

/**
 * Historical average FX rates to USD (1 unit of currency -> USD)
 * aligned with 2023-2024 Frankfurter API rates for the warehouse dataset.
 */
export const DEFAULT_FX_TO_USD: Record<string, number> = {
  USD: 1.0,
  EUR: 1.085,
  GBP: 1.265,
  CAD: 0.738,
  AUD: 0.662,
};

export interface StgCustomer {
  customer_id: number;
  first_name: string;
  last_name: string;
  email: string;
  created_at: string;
  country: string;
}

export interface StgOrder {
  order_id: number;
  customer_id: number;
  order_date: string;
  status: string;
  total_amount: number;
  currency: string;
}

export interface StgOrderItem {
  order_item_id: number;
  order_id: number;
  product_id: number;
  product_name: string;
  category: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface QuarantinedRow {
  table: 'customers' | 'orders' | 'order_items';
  rowIndex: number;
  errorCode: string;
  detail: string;
  rawSummary: string;
}

export interface DimCustomer extends StgCustomer {
  full_name: string;
  region: string;
  order_count: number;
  total_spent_usd: number;
  total_spent_nominal: number;
  first_order_date: string | null;
  last_order_date: string | null;
}

export interface DimProduct {
  product_id: number;
  product_name: string;
  category: string;
  current_price: number;
  min_price: number;
  max_price: number;
  has_price_drift: boolean;
  units_sold: number;
  total_revenue_usd: number;
  total_revenue_nominal: number;
}

export interface FactOrderItem {
  order_item_id: number;
  order_id: number;
  customer_id: number;
  customer_name: string;
  country: string;
  region: string;
  product_id: number;
  product_name: string;
  category: string;
  order_date: string;
  status: string;
  currency: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  total_price_usd: number;
  fx_rate: number;
  year: number;
  month: number;
  year_month: string;
}

export interface WarehouseFilters {
  year: string; // 'ALL' | '2023' | '2024'
  region: string; // 'ALL' | 'North America' | 'Europe' | 'APAC'
  category: string; // 'ALL' | category
  currency: string; // 'ALL' | currency
}

export const INITIAL_FILTERS: WarehouseFilters = {
  year: 'ALL',
  region: 'ALL',
  category: 'ALL',
  currency: 'ALL',
};

export interface MonthlyRevenueRow {
  year_month: string;
  revenue: number;
  orders: number;
  units: number;
}

export interface TopProductRow {
  product_id: number;
  product_name: string;
  category: string;
  total_revenue: number;
  total_quantity: number;
}

export interface CategoryBreakdownRow {
  category: string;
  revenue: number;
  units: number;
  share_pct: number;
}

export interface RegionBreakdownRow {
  region: string;
  revenue: number;
  orders: number;
  customers: number;
  share_pct: number;
}

export interface CohortRetentionRow {
  cohort_month: string;
  order_month: string;
  month_offset: number;
  active_customers: number;
  cohort_size: number;
  retention_pct: number;
}

export interface ReturningMetrics {
  total_customers: number;
  returning_customers: number;
  one_time_customers: number;
  return_rate_pct: number;
  repeat_revenue_share_pct: number;
}

export interface CurrencyBreakdownRow {
  currency: string;
  orders: number;
  nominal_revenue: number;
  usd_revenue: number;
  display_revenue: number;
  fx_rate: number;
  share_pct: number;
}

export interface OrderDiscrepancy {
  order_id: number;
  customer_name: string;
  order_date: string;
  currency: string;
  status: string;
  order_header_amount: number;
  line_items_sum: number;
  delta: number;
}

export interface PriceDriftRecord {
  product_id: number;
  product_name: string;
  category: string;
  observed_prices: number[];
  min_price: number;
  max_price: number;
  spread_pct: number;
}

export interface PipelineAuditStats {
  rawCustomers: number;
  rawOrders: number;
  rawOrderItems: number;
  completedOrders: number;
  cancelledOrders: number;
  pendingOrders: number;
  factOrderItems: number;
  quarantinedRows: QuarantinedRow[];
  factRevenueNominal: number;
  factRevenueUsd: number;
  orderHeaderCompletedSum: number;
  fxDeltaUsd: number;
  discrepancies: OrderDiscrepancy[];
  priceDrifts: PriceDriftRecord[];
  dimProductsCount: number;
  dimCustomersCount: number;
}

export interface WarehouseViewModel {
  factItems: FactOrderItem[];
  allFactItems: FactOrderItem[];
  dimCustomers: DimCustomer[];
  dimProducts: DimProduct[];
  stgOrders: StgOrder[];
  monthlyRevenue: MonthlyRevenueRow[];
  topProducts: TopProductRow[];
  categoryBreakdown: CategoryBreakdownRow[];
  regionBreakdown: RegionBreakdownRow[];
  retentionCohort: CohortRetentionRow[];
  returning: ReturningMetrics;
  currencyBreakdown: CurrencyBreakdownRow[];
  totalRevenue: number;
  totalOrders: number;
  totalUnits: number;
  avgOrderValue: number;
  availableYears: string[];
  availableRegions: string[];
  availableCategories: string[];
  availableCurrencies: string[];
  audit: PipelineAuditStats;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsv(csvText: string): Record<string, string>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header] = values[idx] ?? '';
    });
    return record;
  });
}

function isDigits(value: string): boolean {
  return /^\d+$/.test((value ?? '').trim());
}

function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test((value ?? '').trim());
}

function mapRegion(country: string): string {
  if (country === 'USA' || country === 'Canada') return 'North America';
  if (country === 'UK' || country === 'Germany' || country === 'France') return 'Europe';
  if (country === 'Australia') return 'APAC';
  return 'Other';
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function monthDiff(startIso: string, endIso: string): number {
  const [sy, sm] = startIso.split('-').map((n) => Number.parseInt(n, 10));
  const [ey, em] = endIso.split('-').map((n) => Number.parseInt(n, 10));
  return (ey - sy) * 12 + (em - sm);
}

export async function fetchLiveFrankfurterRates(): Promise<Record<string, number>> {
  const response = await fetch('https://api.frankfurter.app/latest?from=USD');
  if (!response.ok) {
    throw new Error(`Frankfurter API returned ${response.status}`);
  }
  const json = (await response.json()) as { rates?: Record<string, number> };
  const apiRates = json.rates ?? {};
  const converted: Record<string, number> = { ...DEFAULT_FX_TO_USD, USD: 1.0 };
  for (const [ccy, perUsd] of Object.entries(apiRates)) {
    if (typeof perUsd === 'number' && perUsd > 0) {
      converted[ccy] = Math.round((1 / perUsd) * 10000) / 10000;
    }
  }
  return converted;
}

export function buildWarehouseViewModel(
  bundle: RawCsvBundle,
  filters: WarehouseFilters,
  normalizeFx: boolean,
  fxRates: Record<string, number> = DEFAULT_FX_TO_USD
): WarehouseViewModel {
  const rawCustomers = parseCsv(bundle.customers);
  const rawOrders = parseCsv(bundle.orders);
  const rawOrderItems = parseCsv(bundle.orderItems);

  const quarantinedRows: QuarantinedRow[] = [];

  // 1. Staging: stg_customers
  const stgCustomers: StgCustomer[] = [];
  rawCustomers.forEach((r, idx) => {
    const errs: [string, string][] = [];
    if (!isDigits(r.customer_id)) errs.push(['INVALID_CUSTOMER_ID', `customer_id=${r.customer_id}`]);
    if (!r.email || !r.email.includes('@')) errs.push(['INVALID_EMAIL', `email=${r.email}`]);
    if (!isValidIsoDate(r.created_at)) errs.push(['INVALID_CREATED_AT', `created_at=${r.created_at}`]);

    if (errs.length > 0) {
      for (const [errorCode, detail] of errs) {
        quarantinedRows.push({
          table: 'customers',
          rowIndex: idx + 2,
          errorCode,
          detail,
          rawSummary: `${r.first_name ?? ''} ${r.last_name ?? ''} (${r.email ?? 'missing'})`.trim(),
        });
      }
      return;
    }

    stgCustomers.push({
      customer_id: Number.parseInt(r.customer_id, 10),
      first_name: r.first_name,
      last_name: r.last_name,
      email: r.email.toLowerCase(),
      created_at: r.created_at,
      country: r.country,
    });
  });

  // 2. Staging: stg_orders
  const stgOrders: StgOrder[] = [];
  rawOrders.forEach((r, idx) => {
    const totalAmount = Number.parseFloat(r.total_amount);
    const errs: [string, string][] = [];
    if (!isDigits(r.order_id)) errs.push(['INVALID_ORDER_ID', `order_id=${r.order_id}`]);
    if (!isDigits(r.customer_id)) errs.push(['INVALID_CUSTOMER_ID_FK', `customer_id=${r.customer_id}`]);
    if (!isValidIsoDate(r.order_date)) errs.push(['INVALID_ORDER_DATE', `order_date=${r.order_date}`]);
    if (Number.isNaN(totalAmount) || totalAmount < 0)
      errs.push(['INVALID_AMOUNT', `total_amount=${r.total_amount}`]);

    if (errs.length > 0) {
      for (const [errorCode, detail] of errs) {
        quarantinedRows.push({
          table: 'orders',
          rowIndex: idx + 2,
          errorCode,
          detail,
          rawSummary: `Order #${r.order_id || '?'} · ${r.order_date || '?'} · ${r.currency || '?'}`,
        });
      }
      return;
    }

    stgOrders.push({
      order_id: Number.parseInt(r.order_id, 10),
      customer_id: Number.parseInt(r.customer_id, 10),
      order_date: r.order_date,
      status: r.status.toLowerCase(),
      total_amount: totalAmount,
      currency: r.currency.toUpperCase(),
    });
  });

  // 3. Staging: stg_order_items
  const stgOrderItems: StgOrderItem[] = [];
  rawOrderItems.forEach((r, idx) => {
    const qty = Number.parseInt(r.quantity, 10);
    const unitPrice = Number.parseFloat(r.unit_price);
    const totalPrice = Number.parseFloat(r.total_price);
    const errs: [string, string][] = [];
    if (!isDigits(r.order_item_id)) errs.push(['INVALID_ITEM_ID', `order_item_id=${r.order_item_id}`]);
    if (!isDigits(r.order_id)) errs.push(['INVALID_ORDER_ID_FK', `order_id=${r.order_id}`]);
    if (!isDigits(r.product_id)) errs.push(['INVALID_PRODUCT_ID', `product_id=${r.product_id}`]);
    if (Number.isNaN(qty) || qty <= 0) errs.push(['INVALID_QUANTITY', `quantity=${r.quantity}`]);
    if (Number.isNaN(unitPrice) || Number.isNaN(totalPrice))
      errs.push(['INVALID_PRICE', `unit_price=${r.unit_price}, total_price=${r.total_price}`]);

    if (errs.length > 0) {
      for (const [errorCode, detail] of errs) {
        quarantinedRows.push({
          table: 'order_items',
          rowIndex: idx + 2,
          errorCode,
          detail,
          rawSummary: `Item #${r.order_item_id || '?'} · ${r.product_name || 'Unknown'}`,
        });
      }
      return;
    }

    stgOrderItems.push({
      order_item_id: Number.parseInt(r.order_item_id, 10),
      order_id: Number.parseInt(r.order_id, 10),
      product_id: Number.parseInt(r.product_id, 10),
      product_name: r.product_name,
      category: r.category,
      quantity: qty,
      unit_price: unitPrice,
      total_price: totalPrice,
    });
  });

  const customersById = new Map<number, StgCustomer>(stgCustomers.map((c) => [c.customer_id, c]));
  const ordersById = new Map<number, StgOrder>(stgOrders.map((o) => [o.order_id, o]));

  // 4. Fact: fact_order_items (completed orders only, matching models/marts/fact_order_items.sql)
  const allFactItems: FactOrderItem[] = [];
  for (const item of stgOrderItems) {
    const order = ordersById.get(item.order_id);
    if (!order || order.status !== 'completed') continue;
    const cust = customersById.get(order.customer_id);
    const fxRate = fxRates[order.currency] ?? 1.0;
    const [yearStr, monthStr] = order.order_date.split('-');
    allFactItems.push({
      order_item_id: item.order_item_id,
      order_id: order.order_id,
      customer_id: order.customer_id,
      customer_name: cust ? `${cust.first_name} ${cust.last_name}` : `Customer #${order.customer_id}`,
      country: cust?.country ?? 'Unknown',
      region: cust ? mapRegion(cust.country) : 'Other',
      product_id: item.product_id,
      product_name: item.product_name,
      category: item.category,
      order_date: order.order_date,
      status: order.status,
      currency: order.currency,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total_price: item.total_price,
      total_price_usd: round2(item.total_price * fxRate),
      fx_rate: fxRate,
      year: Number.parseInt(yearStr, 10),
      month: Number.parseInt(monthStr, 10),
      year_month: `${yearStr}-${monthStr}`,
    });
  }

  // Filter options from full fact set
  const availableYears = Array.from(new Set(allFactItems.map((f) => String(f.year)))).sort();
  const availableRegions = Array.from(new Set(allFactItems.map((f) => f.region))).sort();
  const availableCategories = Array.from(new Set(allFactItems.map((f) => f.category))).sort();
  const availableCurrencies = Array.from(new Set(allFactItems.map((f) => f.currency))).sort();

  // Apply active filters
  const factItems = allFactItems.filter((row) => {
    if (filters.year !== 'ALL' && String(row.year) !== filters.year) return false;
    if (filters.region !== 'ALL' && row.region !== filters.region) return false;
    if (filters.category !== 'ALL' && row.category !== filters.category) return false;
    if (filters.currency !== 'ALL' && row.currency !== filters.currency) return false;
    return true;
  });

  const getRev = (row: FactOrderItem) => (normalizeFx ? row.total_price_usd : row.total_price);

  // Dimension: dim_product (price drift + metrics)
  const productPriceHistory = new Map<number, Set<number>>();
  const productMeta = new Map<
    number,
    { product_name: string; category: string; maxPrice: number; minPrice: number }
  >();
  for (const item of stgOrderItems) {
    let prices = productPriceHistory.get(item.product_id);
    if (!prices) {
      prices = new Set<number>();
      productPriceHistory.set(item.product_id, prices);
    }
    prices.add(item.unit_price);

    const existing = productMeta.get(item.product_id);
    if (!existing) {
      productMeta.set(item.product_id, {
        product_name: item.product_name,
        category: item.category,
        maxPrice: item.unit_price,
        minPrice: item.unit_price,
      });
    } else {
      existing.maxPrice = Math.max(existing.maxPrice, item.unit_price);
      existing.minPrice = Math.min(existing.minPrice, item.unit_price);
    }
  }

  const productFactStats = new Map<
    number,
    { units: number; revUsd: number; revNominal: number }
  >();
  for (const row of factItems) {
    const s = productFactStats.get(row.product_id) ?? { units: 0, revUsd: 0, revNominal: 0 };
    s.units += row.quantity;
    s.revUsd = round2(s.revUsd + row.total_price_usd);
    s.revNominal = round2(s.revNominal + row.total_price);
    productFactStats.set(row.product_id, s);
  }

  const dimProducts: DimProduct[] = Array.from(productMeta.entries())
    .map(([product_id, meta]) => {
      const stats = productFactStats.get(product_id) ?? { units: 0, revUsd: 0, revNominal: 0 };
      const prices = productPriceHistory.get(product_id) ?? new Set<number>();
      return {
        product_id,
        product_name: meta.product_name,
        category: meta.category,
        current_price: meta.maxPrice,
        min_price: meta.minPrice,
        max_price: meta.maxPrice,
        has_price_drift: prices.size > 1,
        units_sold: stats.units,
        total_revenue_usd: stats.revUsd,
        total_revenue_nominal: stats.revNominal,
      };
    })
    .sort((a, b) =>
      normalizeFx
        ? b.total_revenue_usd - a.total_revenue_usd
        : b.total_revenue_nominal - a.total_revenue_nominal
    );

  // Dimension: dim_customer (enriched with order stats from filtered fact set)
  const customerFactStats = new Map<
    number,
    { orderIds: Set<number>; revUsd: number; revNominal: number; firstDate: string; lastDate: string }
  >();
  for (const row of factItems) {
    const entry = customerFactStats.get(row.customer_id);
    if (!entry) {
      customerFactStats.set(row.customer_id, {
        orderIds: new Set([row.order_id]),
        revUsd: row.total_price_usd,
        revNominal: row.total_price,
        firstDate: row.order_date,
        lastDate: row.order_date,
      });
    } else {
      entry.orderIds.add(row.order_id);
      entry.revUsd = round2(entry.revUsd + row.total_price_usd);
      entry.revNominal = round2(entry.revNominal + row.total_price);
      if (row.order_date < entry.firstDate) entry.firstDate = row.order_date;
      if (row.order_date > entry.lastDate) entry.lastDate = row.order_date;
    }
  }

  const dimCustomers: DimCustomer[] = stgCustomers
    .map((c) => {
      const stats = customerFactStats.get(c.customer_id);
      return {
        ...c,
        full_name: `${c.first_name} ${c.last_name}`,
        region: mapRegion(c.country),
        order_count: stats?.orderIds.size ?? 0,
        total_spent_usd: stats?.revUsd ?? 0,
        total_spent_nominal: stats?.revNominal ?? 0,
        first_order_date: stats?.firstDate ?? null,
        last_order_date: stats?.lastDate ?? null,
      };
    })
    .sort((a, b) =>
      normalizeFx
        ? b.total_spent_usd - a.total_spent_usd
        : b.total_spent_nominal - a.total_spent_nominal
    );

  // Query 1: Monthly Revenue
  const monthlyMap = new Map<string, { revenue: number; orderIds: Set<number>; units: number }>();
  for (const row of factItems) {
    const current = monthlyMap.get(row.year_month) ?? {
      revenue: 0,
      orderIds: new Set<number>(),
      units: 0,
    };
    current.revenue = round2(current.revenue + getRev(row));
    current.orderIds.add(row.order_id);
    current.units += row.quantity;
    monthlyMap.set(row.year_month, current);
  }
  const monthlyRevenue: MonthlyRevenueRow[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year_month, stats]) => ({
      year_month,
      revenue: stats.revenue,
      orders: stats.orderIds.size,
      units: stats.units,
    }));

  // Totals
  const totalRevenue = round2(factItems.reduce((sum, r) => sum + getRev(r), 0));
  const uniqueOrderIds = new Set(factItems.map((r) => r.order_id));
  const totalOrders = uniqueOrderIds.size;
  const totalUnits = factItems.reduce((sum, r) => sum + r.quantity, 0);
  const avgOrderValue = totalOrders > 0 ? round2(totalRevenue / totalOrders) : 0;

  // Query 2: Top 10 Products
  const prodAgg = new Map<
    number,
    { product_name: string; category: string; total_revenue: number; total_quantity: number }
  >();
  for (const row of factItems) {
    const meta = productMeta.get(row.product_id);
    const current = prodAgg.get(row.product_id) ?? {
      product_name: meta?.product_name ?? row.product_name,
      category: meta?.category ?? row.category,
      total_revenue: 0,
      total_quantity: 0,
    };
    current.total_revenue = round2(current.total_revenue + getRev(row));
    current.total_quantity += row.quantity;
    prodAgg.set(row.product_id, current);
  }
  const topProducts: TopProductRow[] = Array.from(prodAgg.entries())
    .map(([product_id, stats]) => ({ product_id, ...stats }))
    .sort((a, b) => b.total_revenue - a.total_revenue || a.product_name.localeCompare(b.product_name))
    .slice(0, 10);

  // Category Breakdown
  const catAgg = new Map<string, { revenue: number; units: number }>();
  for (const row of factItems) {
    const current = catAgg.get(row.category) ?? { revenue: 0, units: 0 };
    current.revenue = round2(current.revenue + getRev(row));
    current.units += row.quantity;
    catAgg.set(row.category, current);
  }
  const categoryBreakdown: CategoryBreakdownRow[] = Array.from(catAgg.entries())
    .map(([category, stats]) => ({
      category,
      revenue: stats.revenue,
      units: stats.units,
      share_pct: totalRevenue > 0 ? round1((stats.revenue / totalRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // Region Breakdown
  const regAgg = new Map<
    string,
    { revenue: number; orderIds: Set<number>; customerIds: Set<number> }
  >();
  for (const row of factItems) {
    const current = regAgg.get(row.region) ?? {
      revenue: 0,
      orderIds: new Set<number>(),
      customerIds: new Set<number>(),
    };
    current.revenue = round2(current.revenue + getRev(row));
    current.orderIds.add(row.order_id);
    current.customerIds.add(row.customer_id);
    regAgg.set(row.region, current);
  }
  const regionBreakdown: RegionBreakdownRow[] = Array.from(regAgg.entries())
    .map(([region, stats]) => ({
      region,
      revenue: stats.revenue,
      orders: stats.orderIds.size,
      customers: stats.customerIds.size,
      share_pct: totalRevenue > 0 ? round1((stats.revenue / totalRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // Query 3: Retention Cohort (both Calendar + Month Offset)
  const firstOrderMonthByCustomer = new Map<number, string>();
  for (const row of factItems) {
    const orderMonth = `${row.year_month}-01`;
    const prev = firstOrderMonthByCustomer.get(row.customer_id);
    if (!prev || orderMonth < prev) {
      firstOrderMonthByCustomer.set(row.customer_id, orderMonth);
    }
  }

  const cohortSizes = new Map<string, number>();
  for (const cohortMonth of firstOrderMonthByCustomer.values()) {
    cohortSizes.set(cohortMonth, (cohortSizes.get(cohortMonth) ?? 0) + 1);
  }

  const retentionSets = new Map<string, Set<number>>();
  for (const row of factItems) {
    const cohortMonth = firstOrderMonthByCustomer.get(row.customer_id);
    if (!cohortMonth) continue;
    const orderMonth = `${row.year_month}-01`;
    const key = `${cohortMonth}|${orderMonth}`;
    let set = retentionSets.get(key);
    if (!set) {
      set = new Set<number>();
      retentionSets.set(key, set);
    }
    set.add(row.customer_id);
  }

  const retentionCohort: CohortRetentionRow[] = Array.from(retentionSets.entries())
    .map(([key, customers]) => {
      const [cohort_month, order_month] = key.split('|');
      const cohort_size = cohortSizes.get(cohort_month) ?? 1;
      const active_customers = customers.size;
      return {
        cohort_month,
        order_month,
        month_offset: Math.max(0, monthDiff(cohort_month, order_month)),
        active_customers,
        cohort_size,
        retention_pct: round1((active_customers / cohort_size) * 100),
      };
    })
    .sort(
      (a, b) =>
        a.cohort_month.localeCompare(b.cohort_month) || a.order_month.localeCompare(b.order_month)
    );

  // Query 4: Returning Customers
  const ordersByCustomer = new Map<number, Set<number>>();
  const revenueByCustomer = new Map<number, number>();
  for (const row of factItems) {
    let set = ordersByCustomer.get(row.customer_id);
    if (!set) {
      set = new Set<number>();
      ordersByCustomer.set(row.customer_id, set);
    }
    set.add(row.order_id);
    revenueByCustomer.set(
      row.customer_id,
      round2((revenueByCustomer.get(row.customer_id) ?? 0) + getRev(row))
    );
  }
  const total_customers = ordersByCustomer.size;
  let returning_customers = 0;
  let repeatRevenue = 0;
  for (const [custId, orders] of ordersByCustomer.entries()) {
    if (orders.size > 1) {
      returning_customers += 1;
      repeatRevenue = round2(repeatRevenue + (revenueByCustomer.get(custId) ?? 0));
    }
  }
  const one_time_customers = total_customers - returning_customers;
  const return_rate_pct =
    total_customers > 0 ? round1((returning_customers / total_customers) * 100) : 0;
  const repeat_revenue_share_pct =
    totalRevenue > 0 ? round1((repeatRevenue / totalRevenue) * 100) : 0;

  // Query 5: Currency Breakdown
  const currencyAgg = new Map<
    string,
    { orderIds: Set<number>; nominal: number; usd: number }
  >();
  for (const row of factItems) {
    const entry = currencyAgg.get(row.currency) ?? {
      orderIds: new Set<number>(),
      nominal: 0,
      usd: 0,
    };
    entry.orderIds.add(row.order_id);
    entry.nominal = round2(entry.nominal + row.total_price);
    entry.usd = round2(entry.usd + row.total_price_usd);
    currencyAgg.set(row.currency, entry);
  }
  const currencyBreakdown: CurrencyBreakdownRow[] = Array.from(currencyAgg.entries())
    .map(([currency, stats]) => {
      const display_revenue = normalizeFx ? stats.usd : stats.nominal;
      return {
        currency,
        orders: stats.orderIds.size,
        nominal_revenue: stats.nominal,
        usd_revenue: stats.usd,
        display_revenue,
        fx_rate: fxRates[currency] ?? 1.0,
        share_pct: totalRevenue > 0 ? round1((display_revenue / totalRevenue) * 100) : 0,
      };
    })
    .sort((a, b) => b.display_revenue - a.display_revenue);

  // Full Pipeline Audit (Order Header vs Line Items Discrepancy + Price Drift)
  const itemsSumByOrder = new Map<number, number>();
  for (const item of stgOrderItems) {
    itemsSumByOrder.set(
      item.order_id,
      round2((itemsSumByOrder.get(item.order_id) ?? 0) + item.total_price)
    );
  }

  const discrepancies: OrderDiscrepancy[] = [];
  for (const order of stgOrders) {
    const lineSum = itemsSumByOrder.get(order.order_id) ?? 0;
    const delta = round2(order.total_amount - lineSum);
    if (Math.abs(delta) >= 0.01) {
      const cust = customersById.get(order.customer_id);
      discrepancies.push({
        order_id: order.order_id,
        customer_name: cust ? `${cust.first_name} ${cust.last_name}` : `Customer #${order.customer_id}`,
        order_date: order.order_date,
        currency: order.currency,
        status: order.status,
        order_header_amount: order.total_amount,
        line_items_sum: lineSum,
        delta,
      });
    }
  }

  const priceDrifts: PriceDriftRecord[] = [];
  for (const [product_id, priceSet] of productPriceHistory.entries()) {
    if (priceSet.size > 1) {
      const meta = productMeta.get(product_id)!;
      const observed_prices = Array.from(priceSet).sort((a, b) => a - b);
      const min_price = observed_prices[0];
      const max_price = observed_prices[observed_prices.length - 1];
      priceDrifts.push({
        product_id,
        product_name: meta.product_name,
        category: meta.category,
        observed_prices,
        min_price,
        max_price,
        spread_pct: min_price > 0 ? round1(((max_price - min_price) / min_price) * 100) : 0,
      });
    }
  }
  priceDrifts.sort((a, b) => b.spread_pct - a.spread_pct);

  const completedOrders = stgOrders.filter((o) => o.status === 'completed');
  const cancelledOrders = stgOrders.filter((o) => o.status === 'cancelled').length;
  const pendingOrders = stgOrders.filter((o) => o.status === 'pending').length;

  const factRevenueNominal = round2(allFactItems.reduce((s, r) => s + r.total_price, 0));
  const factRevenueUsd = round2(allFactItems.reduce((s, r) => s + r.total_price_usd, 0));
  const orderHeaderCompletedSum = round2(completedOrders.reduce((s, o) => s + o.total_amount, 0));

  return {
    factItems,
    allFactItems,
    dimCustomers,
    dimProducts,
    stgOrders,
    monthlyRevenue,
    topProducts,
    categoryBreakdown,
    regionBreakdown,
    retentionCohort,
    returning: {
      total_customers,
      returning_customers,
      one_time_customers,
      return_rate_pct,
      repeat_revenue_share_pct,
    },
    currencyBreakdown,
    totalRevenue,
    totalOrders,
    totalUnits,
    avgOrderValue,
    availableYears,
    availableRegions,
    availableCategories,
    availableCurrencies,
    audit: {
      rawCustomers: rawCustomers.length,
      rawOrders: rawOrders.length,
      rawOrderItems: rawOrderItems.length,
      completedOrders: completedOrders.length,
      cancelledOrders,
      pendingOrders,
      factOrderItems: allFactItems.length,
      quarantinedRows,
      factRevenueNominal,
      factRevenueUsd,
      orderHeaderCompletedSum,
      fxDeltaUsd: round2(factRevenueUsd - factRevenueNominal),
      discrepancies,
      priceDrifts,
      dimProductsCount: dimProducts.length,
      dimCustomersCount: dimCustomers.length,
    },
  };
}

export function exportRowsToCsv<T extends Record<string, unknown>>(
  filename: string,
  rows: T[]
): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escape(row[h])).join(',')),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
