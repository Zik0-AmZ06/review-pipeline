import { useRef, useState } from 'react';
import { RefreshCw, RotateCcw, Upload } from 'lucide-react';
import type { PipelineAuditStats, RawCsvBundle } from '../data/warehouse';

interface DataQualityViewProps {
  audit: PipelineAuditStats;
  fxRates: Record<string, number>;
  fxSourceLabel: string;
  isFetchingFx: boolean;
  fxError: string | null;
  onFetchLiveFx: () => void;
  onResetFx: () => void;
  isCustomData: boolean;
  onUploadCsv: (table: keyof RawCsvBundle, content: string) => void;
  onInjectSampleAnomaly: () => void;
  onResetData: () => void;
}

const PIPELINE_ISSUES = [
  {
    issue: 'Currency mixing (USD, EUR, GBP, CAD, AUD)',
    severity: 'High',
    evidence: 'Raw revenue summed across 5 currencies without conversion',
    mitigation: 'USD FX normalization via Frankfurter API rates',
  },
  {
    issue: 'Order header vs. line-item total mismatch',
    severity: 'High',
    evidence: 'Orders #1007 ($180 vs $179) and #1018 (€400 vs €90) diverge from item totals',
    mitigation: 'Automated reconciliation audit flags every order header delta',
  },
  {
    issue: 'Price drift across identical products',
    severity: 'Medium',
    evidence: 'Multiple unit prices observed across Wireless Headphones, Running Shoes, and Coffee Maker',
    mitigation: 'dim_product selects highest current price; price spread tracked in audit',
  },
  {
    issue: 'Text columns for dates and numeric amounts',
    severity: 'Medium',
    evidence: 'Raw CSV fields arrive untyped as strings',
    mitigation: 'Staging validator enforces strict numeric, date, and email parsing',
  },
  {
    issue: 'Cancelled and pending orders in raw source',
    severity: 'Low',
    evidence: 'Orders #1004 (cancelled) and #1008 (pending) present in raw orders',
    mitigation: 'Filtered to completed status in fact_order_items',
  },
];

const MODELING_DECISIONS = [
  {
    decision: 'dim_product uses highest observed price (ROW_NUMBER)',
    rationale: 'Simple SCD Type 1 price reference while preserving historical unit_price on facts',
  },
  {
    decision: 'fact_order_items includes only completed orders',
    rationale: 'Reported revenue reflects finalized, non-cancelled transactions',
  },
  {
    decision: 'dim_customer maps country to regional hierarchy',
    rationale: 'Enables geographic slicing across North America, Europe, and APAC',
  },
  {
    decision: 'Quarantine table isolates malformed ingestion records',
    rationale: 'Prevents bad IDs, invalid emails, or non-positive quantities from breaking marts',
  },
];

function severityTextClass(severity: string): string {
  if (severity === 'High') return 'text-red-700 font-semibold';
  if (severity === 'Medium') return 'text-amber-700 font-semibold';
  return 'text-slate-600 font-medium';
}

export function DataQualityView({
  audit,
  fxRates,
  fxSourceLabel,
  isFetchingFx,
  fxError,
  onFetchLiveFx,
  onResetFx,
  isCustomData,
  onUploadCsv,
  onInjectSampleAnomaly,
  onResetData,
}: DataQualityViewProps) {
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const custRef = useRef<HTMLInputElement>(null);
  const ordRef = useRef<HTMLInputElement>(null);
  const itemRef = useRef<HTMLInputElement>(null);

  function handleFileChange(table: keyof RawCsvBundle, file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text.trim().length > 0) {
        onUploadCsv(table, text);
        setUploadNotice(`Loaded ${file.name} into ${table} staging pipeline.`);
      }
    };
    reader.readAsText(file);
  }

  return (
    <div className="space-y-8">
      {/* Live Audit Summary Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Order vs. Item Mismatches</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              audit.discrepancies.length > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {audit.discrepancies.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Header sum {audit.orderHeaderCompletedSum.toFixed(2)} vs. items{' '}
            {audit.factRevenueNominal.toFixed(2)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">FX Normalization Impact</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {audit.fxDeltaUsd >= 0 ? '+' : ''}
            ${audit.fxDeltaUsd.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Normalized ${audit.factRevenueUsd.toFixed(2)} vs. nominal{' '}
            {audit.factRevenueNominal.toFixed(2)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Products with Price Drift</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              audit.priceDrifts.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {audit.priceDrifts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Out of {audit.dimProductsCount} distinct SKUs
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Quarantined Rows</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              audit.quarantinedRows.length > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {audit.quarantinedRows.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {audit.rawCustomers + audit.rawOrders + audit.rawOrderItems} raw CSV rows checked
          </div>
        </div>
      </section>

      {/* Automated Order Header vs Line Item Reconciliation */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Order Header vs. Line-Item Reconciliation
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Flags orders where <code className="font-mono text-xs">orders.total_amount</code> does
              not equal <code className="font-mono text-xs">SUM(order_items.total_price)</code>.
            </p>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {audit.completedOrders} completed · {audit.cancelledOrders} cancelled ·{' '}
            {audit.pendingOrders} pending
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {audit.discrepancies.length === 0 ? (
            <div className="py-6 text-sm text-emerald-700">
              All order headers reconcile exactly with line-item totals.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Order ID</th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Customer</th>
                  <th className="px-4 py-2.5 font-medium">Currency</th>
                  <th className="px-4 py-2.5 text-right font-medium">Header Total</th>
                  <th className="px-4 py-2.5 text-right font-medium">Line Items Sum</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Discrepancy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {audit.discrepancies.map((d) => (
                  <tr key={d.order_id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-mono text-xs font-medium text-slate-900 tabular-nums">
                      #{d.order_id}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums">
                      {d.order_date}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800">{d.customer_name}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{d.currency}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-900 tabular-nums">
                      {d.order_header_amount.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-900 tabular-nums">
                      {d.line_items_sum.toFixed(2)}
                    </td>
                    <td className="py-2.5 pl-4 text-right font-mono font-semibold text-red-700 tabular-nums">
                      {d.delta > 0 ? `+${d.delta.toFixed(2)}` : d.delta.toFixed(2)} {d.currency}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Two-Column: Price Drift & FX Rates */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Price Drift Detection */}
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Automated Price Drift Audit</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Products sold at inconsistent unit prices across raw order line items.
          </p>

          <div className="mt-4 overflow-x-auto">
            {audit.priceDrifts.length === 0 ? (
              <div className="py-6 text-sm text-emerald-700">No unit price drift detected.</div>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Product</th>
                    <th className="px-3 py-2 font-medium">Observed Prices</th>
                    <th className="py-2 pl-3 text-right font-medium">Spread</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audit.priceDrifts.map((drift) => (
                    <tr key={drift.product_id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900">{drift.product_name}</div>
                        <div className="text-xs text-slate-500">{drift.category}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-700 tabular-nums">
                        {drift.observed_prices.map((p) => p.toFixed(2)).join(' / ')}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-xs font-semibold text-amber-700 tabular-nums">
                        +{drift.spread_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* FX Rates & Live Fetch */}
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">FX Conversion Rates (to USD)</h2>
              <p className="mt-0.5 text-sm text-slate-500">{fxSourceLabel}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onFetchLiveFx}
                disabled={isFetchingFx}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isFetchingFx ? 'animate-spin' : ''}`} />
                {isFetchingFx ? 'Fetching...' : 'Fetch Live Rates'}
              </button>
              <button
                type="button"
                onClick={onResetFx}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0 hover:bg-slate-100 hover:text-slate-900"
              >
                Reset
              </button>
            </div>
          </div>

          {fxError && (
            <p className="mt-3 text-xs text-amber-700">
              Live FX fetch unavailable ({fxError}). Continuing with historical baseline rates.
            </p>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Currency</th>
                  <th className="px-4 py-2 text-right font-medium">1 Unit → USD</th>
                  <th className="py-2 pl-4 text-right font-medium">1 USD → Currency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {['USD', 'EUR', 'GBP', 'CAD', 'AUD'].map((ccy) => {
                  const toUsd = fxRates[ccy] ?? 1.0;
                  const fromUsd = toUsd > 0 ? 1 / toUsd : 1.0;
                  return (
                    <tr key={ccy} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-900">
                        {ccy}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-800 tabular-nums">
                        ${toUsd.toFixed(4)}
                      </td>
                      <td className="py-2.5 pl-4 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {fromUsd.toFixed(4)} {ccy}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Ingestion Validator & Quarantine Sandbox */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Staging Ingestion & Quarantine Validator
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Upload replacement CSVs or test malformed records to inspect live quarantine rules.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={custRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFileChange('customers', e.target.files?.[0])}
            />
            <input
              ref={ordRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFileChange('orders', e.target.files?.[0])}
            />
            <input
              ref={itemRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFileChange('orderItems', e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => custRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              customers.csv
            </button>
            <button
              type="button"
              onClick={() => ordRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              orders.csv
            </button>
            <button
              type="button"
              onClick={() => itemRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              order_items.csv
            </button>
            <button
              type="button"
              onClick={() => {
                onInjectSampleAnomaly();
                setUploadNotice('Appended 3 malformed test rows to demonstrate quarantine capture.');
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 hover:bg-slate-100"
            >
              Test Quarantine Rules
            </button>
            {isCustomData && (
              <button
                type="button"
                onClick={() => {
                  onResetData();
                  setUploadNotice(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore Bundled CSVs
              </button>
            )}
          </div>
        </div>

        {uploadNotice && <p className="mt-3 text-xs text-blue-700">{uploadNotice}</p>}

        <div className="mt-4 overflow-x-auto">
          {audit.quarantinedRows.length === 0 ? (
            <div className="rounded-md bg-slate-50 px-4 py-5 text-sm text-slate-600">
              0 quarantined rows — all staged customers, orders, and order items passed validation.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Source Table</th>
                  <th className="px-4 py-2 text-right font-medium">CSV Line</th>
                  <th className="px-4 py-2 font-medium">Error Code</th>
                  <th className="px-4 py-2 font-medium">Validation Detail</th>
                  <th className="py-2 pl-4 font-medium">Record Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {audit.quarantinedRows.map((q, idx) => (
                  <tr key={`${q.table}-${q.rowIndex}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-800">{q.table}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {q.rowIndex}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-red-700">
                      {q.errorCode}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{q.detail}</td>
                    <td className="py-2.5 pl-4 text-xs text-slate-600">{q.rawSummary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Documented Issues & Modeling Decisions */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-900">Documented Pipeline Issues</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Issue</th>
                <th className="px-4 py-2.5 font-medium">Severity</th>
                <th className="px-4 py-2.5 font-medium">Evidence</th>
                <th className="py-2.5 pl-4 font-medium">Mitigation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PIPELINE_ISSUES.map((row) => (
                <tr key={row.issue} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pr-4 font-medium text-slate-900">{row.issue}</td>
                  <td className={`px-4 py-2.5 text-xs ${severityTextClass(row.severity)}`}>
                    {row.severity}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{row.evidence}</td>
                  <td className="py-2.5 pl-4 text-slate-600">{row.mitigation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-900">Warehouse Modeling Decisions</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Decision</th>
                <th className="py-2.5 pl-4 font-medium">Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MODELING_DECISIONS.map((row) => (
                <tr key={row.decision} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pr-4 font-medium text-slate-900">{row.decision}</td>
                  <td className="py-2.5 pl-4 text-slate-600">{row.rationale}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
