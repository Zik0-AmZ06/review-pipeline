import { describe, expect, it } from 'vitest';
import {
  buildWarehouseViewModel,
  DEFAULT_CSV_BUNDLE,
  DEFAULT_FX_TO_USD,
  INITIAL_FILTERS,
  type RawCsvBundle,
} from '../warehouse';
import { buildIncrementalBatch, getProductionScaleBundle } from '../scaleDataset';
import { runWarehouseTests } from '../testsRunner';
import { runWarehouseSql, SQL_PRESETS } from '../sqlEngine';

describe('Warehouse Transformation Engine (Repository CSVs)', () => {
  it('reconciles nominal completed line-item revenue and excludes cancelled/pending orders', () => {
    const model = buildWarehouseViewModel(
      DEFAULT_CSV_BUNDLE,
      INITIAL_FILTERS,
      false,
      DEFAULT_FX_TO_USD
    );

    expect(model.audit.rawCustomers).toBe(20);
    expect(model.audit.rawOrders).toBe(30);
    expect(model.audit.completedOrders).toBe(28);
    expect(model.audit.cancelledOrders).toBe(1);
    expect(model.audit.pendingOrders).toBe(1);
    expect(model.factItems.length).toBe(30);
    expect(model.totalRevenue).toBe(4423.5);
    expect(model.audit.quarantinedRows).toHaveLength(0);
  });

  it('detects order header vs. line-item discrepancies on orders #1007 and #1018', () => {
    const model = buildWarehouseViewModel(
      DEFAULT_CSV_BUNDLE,
      INITIAL_FILTERS,
      true,
      DEFAULT_FX_TO_USD
    );

    const mismatchedIds = model.audit.discrepancies.map((d) => d.order_id).sort((a, b) => a - b);
    expect(mismatchedIds).toEqual([1007, 1018]);

    const order1007 = model.audit.discrepancies.find((d) => d.order_id === 1007)!;
    expect(order1007.delta).toBe(1);

    const order1018 = model.audit.discrepancies.find((d) => d.order_id === 1018)!;
    expect(order1018.delta).toBe(310);
  });

  it('normalizes multi-currency orders to USD accurately using FX rates', () => {
    const customFx = { USD: 1.0, EUR: 1.1, GBP: 1.25, CAD: 0.75, AUD: 0.65 };
    const normalized = buildWarehouseViewModel(
      DEFAULT_CSV_BUNDLE,
      INITIAL_FILTERS,
      true,
      customFx
    );
    const nominal = buildWarehouseViewModel(DEFAULT_CSV_BUNDLE, INITIAL_FILTERS, false, customFx);

    // USD-normalized total should differ from raw nominal sum because EUR/GBP/CAD/AUD are present
    expect(normalized.totalRevenue).not.toBe(nominal.totalRevenue);

    const eurRow = normalized.currencyBreakdown.find((c) => c.currency === 'EUR')!;
    expect(eurRow.usd_revenue).toBeCloseTo(eurRow.nominal_revenue * 1.1, 2);

    const gbpRow = normalized.currencyBreakdown.find((c) => c.currency === 'GBP')!;
    expect(gbpRow.usd_revenue).toBeCloseTo(gbpRow.nominal_revenue * 1.25, 2);
  });

  it('quarantines malformed customer, order, and order-item rows without breaking marts', () => {
    const dirtyBundle: RawCsvBundle = {
      customers: `${DEFAULT_CSV_BUNDLE.customers.trim()}\nbad_id,Alex,Invalid,not-an-email,bad-date,USA`,
      orders: `${DEFAULT_CSV_BUNDLE.orders.trim()}\n9999,1,2024-06-01,completed,-25.00,USD`,
      orderItems: `${DEFAULT_CSV_BUNDLE.orderItems.trim()}\n999,1001,101,Wireless Headphones,Electronics,0,150.00,0.00`,
    };

    const model = buildWarehouseViewModel(dirtyBundle, INITIAL_FILTERS, true, DEFAULT_FX_TO_USD);
    const errorCodes = model.audit.quarantinedRows.map((q) => q.errorCode);

    expect(errorCodes).toContain('INVALID_CUSTOMER_ID');
    expect(errorCodes).toContain('INVALID_EMAIL');
    expect(errorCodes).toContain('INVALID_CREATED_AT');
    expect(errorCodes).toContain('INVALID_AMOUNT');
    expect(errorCodes).toContain('INVALID_QUANTITY');
    // Valid fact items remain intact
    expect(model.factItems.length).toBe(30);
  });

  it('computes 100% M+0 retention for every cohort and identifies price drift', () => {
    const model = buildWarehouseViewModel(
      DEFAULT_CSV_BUNDLE,
      INITIAL_FILTERS,
      true,
      DEFAULT_FX_TO_USD
    );

    const m0Cells = model.retentionCohort.filter((c) => c.month_offset === 0);
    expect(m0Cells.length).toBeGreaterThan(0);
    for (const cell of m0Cells) {
      expect(cell.retention_pct).toBe(100);
    }

    const headphonesDrift = model.audit.priceDrifts.find(
      (d) => d.product_name === 'Wireless Headphones'
    );
    expect(headphonesDrift).toBeDefined();
    expect(headphonesDrift!.min_price).toBe(140);
    expect(headphonesDrift!.max_price).toBe(150);
  });
});

describe('Production Scale Dataset, Incremental Batches & Test Suite', () => {
  it('generates a deterministic 18-month dataset with passing integrity assertions', () => {
    const bundleA = getProductionScaleBundle();
    const bundleB = getProductionScaleBundle();
    expect(bundleA.orders).toBe(bundleB.orders);

    const model = buildWarehouseViewModel(bundleA, INITIAL_FILTERS, true, DEFAULT_FX_TO_USD);
    expect(model.audit.rawOrders).toBeGreaterThan(500);
    expect(model.monthlyRevenue.length).toBe(18);
    expect(model.returning.return_rate_pct).toBeGreaterThan(20);

    const tests = runWarehouseTests(model);
    const hardFailures = tests.filter((t) => t.status === 'fail');
    expect(hardFailures).toHaveLength(0);
  });

  it('appends new completed facts and quarantines bad records during incremental batch runs', () => {
    const baseBundle = getProductionScaleBundle();
    const baseModel = buildWarehouseViewModel(baseBundle, INITIAL_FILTERS, true, DEFAULT_FX_TO_USD);

    const { nextBundle, newOrders, newBadRows } = buildIncrementalBatch(baseBundle, 1);
    const nextModel = buildWarehouseViewModel(nextBundle, INITIAL_FILTERS, true, DEFAULT_FX_TO_USD);

    expect(nextModel.audit.completedOrders).toBe(baseModel.audit.completedOrders + newOrders);
    expect(nextModel.audit.quarantinedRows.length).toBeGreaterThanOrEqual(
      baseModel.audit.quarantinedRows.length + newBadRows
    );
  });
});

describe('Interactive Warehouse SQL Engine', () => {
  const model = buildWarehouseViewModel(
    DEFAULT_CSV_BUNDLE,
    INITIAL_FILTERS,
    true,
    DEFAULT_FX_TO_USD
  );

  it('executes every built-in SQL preset without errors', () => {
    for (const preset of SQL_PRESETS) {
      const res = runWarehouseSql(model, preset.sql);
      expect(res.columns.length).toBeGreaterThan(0);
      expect(res.rowCount).toBeGreaterThan(0);
    }
  });

  it('supports WHERE, GROUP BY, HAVING, ORDER BY, and LIMIT accurately', () => {
    const res = runWarehouseSql(
      model,
      `SELECT
        currency,
        COUNT(DISTINCT order_id) AS orders,
        ROUND(SUM(total_price), 2) AS nominal_total
      FROM fact_order_items
      WHERE currency IN ('USD', 'GBP')
      GROUP BY currency
      HAVING orders >= 4
      ORDER BY nominal_total DESC
      LIMIT 2`
    );

    expect(res.rowCount).toBe(2);
    expect(res.rows[0].currency).toBe('USD');
    expect(res.rows[1].currency).toBe('GBP');
  });

  it('supports JOIN between fact_order_items and dim_customer', () => {
    const res = runWarehouseSql(
      model,
      `SELECT f.order_id, c.email, f.total_price_usd
       FROM fact_order_items f
       JOIN dim_customer c ON f.customer_id = c.customer_id
       WHERE f.order_id = 1001`
    );

    expect(res.rowCount).toBe(1);
    expect(res.rows[0].email).toBe('john.smith@email.com');
  });

  it('rejects non-SELECT statements and unknown tables', () => {
    expect(() => runWarehouseSql(model, 'DROP TABLE fact_order_items')).toThrow(/SELECT/i);
    expect(() => runWarehouseSql(model, 'SELECT * FROM nonexistent_table')).toThrow(/Unknown table/i);
  });
});
