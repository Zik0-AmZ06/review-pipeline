import { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  AreaChart,
  Area,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type { WarehouseFilters, WarehouseViewModel } from '../data/warehouse';

interface OverviewViewProps {
  model: WarehouseViewModel;
  normalizeFx: boolean;
  filters: WarehouseFilters;
  onUpdateFilter: (patch: Partial<WarehouseFilters>) => void;
  onResetFilters: () => void;
  onNavigate: (view: 'pipeline' | 'retention' | 'explorer' | 'quality') => void;
}

const PRODUCT_BLUES = [
  '#1e3a8a',
  '#1d4ed8',
  '#2563eb',
  '#3b82f6',
  '#4f86f7',
  '#60a5fa',
  '#7db5fb',
  '#93c5fd',
  '#a9d1fe',
  '#bfdbfe',
];

const CURRENCY_COLORS: Record<string, string> = {
  USD: '#1d4ed8',
  GBP: '#0f766e',
  EUR: '#4f46e5',
  AUD: '#d97706',
  CAD: '#64748b',
};

const FALLBACK_COLORS = ['#1d4ed8', '#0f766e', '#4f46e5', '#d97706', '#64748b'];

function formatMoney(value: number, normalizeFx: boolean): string {
  const formatted = value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return normalizeFx ? `$${formatted}` : formatted;
}

function formatAxisMoney(value: number, normalizeFx: boolean): string {
  const rounded = value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value);
  return normalizeFx ? `$${rounded}` : rounded;
}

function formatDelta(pct: number): string {
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

export function OverviewView({
  model,
  normalizeFx,
  filters,
  onUpdateFilter,
  onResetFilters,
  onNavigate,
}: OverviewViewProps) {
  const [chartMode, setChartMode] = useState<'monthly' | 'cumulative'>('monthly');
  const [breakdownTab, setBreakdownTab] = useState<'region' | 'category'>('region');

  const cumulativeRevenue = useMemo(() => {
    let running = 0;
    return model.monthlyRevenue.map((row) => {
      running = Math.round((running + row.revenue) * 100) / 100;
      return { ...row, cumulative: running };
    });
  }, [model.monthlyRevenue]);

  // Real period-over-period growth (latest N months vs prior N months)
  const periodGrowth = useMemo(() => {
    const months = model.monthlyRevenue;
    if (months.length < 4) return null;
    const windowSize = months.length >= 6 ? 3 : Math.floor(months.length / 2);
    const recent = months.slice(-windowSize);
    const prior = months.slice(-windowSize * 2, -windowSize);

    const recentRev = recent.reduce((s, m) => s + m.revenue, 0);
    const priorRev = prior.reduce((s, m) => s + m.revenue, 0);
    const recentOrders = recent.reduce((s, m) => s + m.orders, 0);
    const priorOrders = prior.reduce((s, m) => s + m.orders, 0);
    const recentAov = recentOrders > 0 ? recentRev / recentOrders : 0;
    const priorAov = priorOrders > 0 ? priorRev / priorOrders : 0;

    return {
      windowLabel: `vs prior ${windowSize} mo`,
      revPct: priorRev > 0 ? ((recentRev - priorRev) / priorRev) * 100 : null,
      aovPct: priorAov > 0 ? ((recentAov - priorAov) / priorAov) * 100 : null,
    };
  }, [model.monthlyRevenue]);

  if (model.factItems.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-6 py-16 text-center">
        <h2 className="text-lg font-semibold text-slate-900">
          No completed orders match the active filters
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
          Try broadening the selected year, region, product category, or currency filter to view
          warehouse metrics.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-5 inline-flex items-center rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-blue-800"
        >
          Reset Filters
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* 4-Column KPI Row with Real Computed Period Deltas */}
      <section
        aria-label="Key Performance Indicators"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Revenue ({normalizeFx ? 'USD Normalized' : 'Nominal Mixed'})
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatMoney(model.totalRevenue, normalizeFx)}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
            {periodGrowth?.revPct !== null && periodGrowth?.revPct !== undefined && (
              <span
                className={
                  periodGrowth.revPct >= 0
                    ? 'font-mono font-semibold text-emerald-700'
                    : 'font-mono font-semibold text-red-700'
                }
              >
                {formatDelta(periodGrowth.revPct)} {periodGrowth.windowLabel}
              </span>
            )}
            <span>
              {model.totalOrders.toLocaleString()} orders · {model.totalUnits.toLocaleString()} units
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Average Order Value</div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatMoney(model.avgOrderValue, normalizeFx)}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
            {periodGrowth?.aovPct !== null && periodGrowth?.aovPct !== undefined && (
              <span
                className={
                  periodGrowth.aovPct >= 0
                    ? 'font-mono font-semibold text-emerald-700'
                    : 'font-mono font-semibold text-red-700'
                }
              >
                {formatDelta(periodGrowth.aovPct)} {periodGrowth.windowLabel}
              </span>
            )}
            <span>{model.factItems.length.toLocaleString()} line items</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Active Customers</div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {model.returning.total_customers.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {model.returning.returning_customers.toLocaleString()} returning ·{' '}
            {model.returning.one_time_customers.toLocaleString()} one-time
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Customer Return Rate</div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {model.returning.return_rate_pct}%
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {model.returning.repeat_revenue_share_pct}% of revenue from repeat buyers
          </div>
        </div>
      </section>

      {/* Primary Focal Anchor: Monthly / Cumulative Revenue */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {chartMode === 'monthly' ? 'Monthly Revenue' : 'Cumulative Revenue Trajectory'}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {normalizeFx
                ? 'All completed order lines normalized to USD using active FX rates.'
                : 'Unconverted nominal line-item totals summed across original order currencies.'}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setChartMode('monthly')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                chartMode === 'monthly'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setChartMode('cumulative')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                chartMode === 'cumulative'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cumulative
            </button>
          </div>
        </div>

        <div className="mt-5 h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartMode === 'monthly' ? (
              <BarChart
                data={model.monthlyRevenue}
                margin={{ top: 8, right: 16, left: 4, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="year_month"
                  tick={{ fontSize: 12, fill: '#475569' }}
                  angle={-30}
                  textAnchor="end"
                  height={50}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => formatAxisMoney(v, normalizeFx)}
                  tick={{ fontSize: 12, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as {
                      revenue: number;
                      orders: number;
                      units: number;
                    };
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-sm">
                        <div className="font-mono font-semibold text-slate-900">{label}</div>
                        <div className="mt-1.5 space-y-1 font-mono tabular-nums">
                          <div className="text-slate-700">
                            Revenue:{' '}
                            <span className="font-semibold text-slate-900">
                              {formatMoney(item.revenue, normalizeFx)}
                            </span>
                          </div>
                          <div className="text-slate-500">
                            Orders: {item.orders} · Units: {item.units}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="revenue" fill="#1d4ed8" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            ) : (
              <AreaChart
                data={cumulativeRevenue}
                margin={{ top: 8, right: 16, left: 4, bottom: 20 }}
              >
                <defs>
                  <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="year_month"
                  tick={{ fontSize: 12, fill: '#475569' }}
                  angle={-30}
                  textAnchor="end"
                  height={50}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => formatAxisMoney(v, normalizeFx)}
                  tick={{ fontSize: 12, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as {
                      cumulative: number;
                      revenue: number;
                    };
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-sm">
                        <div className="font-mono font-semibold text-slate-900">{label}</div>
                        <div className="mt-1.5 space-y-1 font-mono tabular-nums">
                          <div className="text-slate-700">
                            Cumulative:{' '}
                            <span className="font-semibold text-slate-900">
                              {formatMoney(item.cumulative, normalizeFx)}
                            </span>
                          </div>
                          <div className="text-slate-500">
                            Month: {formatMoney(item.revenue, normalizeFx)}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  fill="url(#revFill)"
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>

      {/* Mid Grid: Top 10 Products (Horizontal Bar) + Interactive Cross-Filter Segment Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Top 10 Products by Revenue</h2>
              <p className="mt-0.5 text-sm text-slate-500">
                Ranked across completed order items ({normalizeFx ? 'USD' : 'nominal'}).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0 hover:text-blue-900"
            >
              Inspect SQL & catalog
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 h-[350px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={model.topProducts}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  tickFormatter={(v: number) => formatAxisMoney(v, normalizeFx)}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="product_name"
                  width={142}
                  tick={{ fontSize: 12, fill: '#1e293b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0].payload as {
                      product_name: string;
                      category: string;
                      total_revenue: number;
                      total_quantity: number;
                    };
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-sm">
                        <div className="font-semibold text-slate-900">{item.product_name}</div>
                        <div className="text-slate-500">{item.category}</div>
                        <div className="mt-1.5 font-mono tabular-nums text-slate-800">
                          {formatMoney(item.total_revenue, normalizeFx)} · {item.total_quantity}{' '}
                          units
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="total_revenue" radius={[0, 4, 4, 0]} barSize={22}>
                  {model.topProducts.map((entry, idx) => (
                    <Cell
                      key={entry.product_id}
                      fill={PRODUCT_BLUES[idx % PRODUCT_BLUES.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Segment Breakdown</h2>
              <p className="mt-0.5 text-sm text-slate-500">Click any row to cross-filter.</p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setBreakdownTab('region')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  breakdownTab === 'region'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Region
              </button>
              <button
                type="button"
                onClick={() => setBreakdownTab('category')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  breakdownTab === 'category'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Category
              </button>
            </div>
          </div>

          <div className="mt-5 flex-1 space-y-2.5">
            {breakdownTab === 'region'
              ? model.regionBreakdown.map((reg) => {
                  const isActive = filters.region === reg.region;
                  return (
                    <button
                      key={reg.region}
                      type="button"
                      onClick={() =>
                        onUpdateFilter({ region: isActive ? 'ALL' : reg.region })
                      }
                      className={`block w-full rounded-md p-2.5 text-left transition-colors ${
                        isActive ? 'bg-blue-50/70 ring-1 ring-blue-200' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="font-medium text-slate-900">{reg.region}</span>
                        <span className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                          {formatMoney(reg.revenue, normalizeFx)} ({reg.share_pct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-700"
                          style={{ width: `${Math.min(100, reg.share_pct)}%` }}
                        />
                      </div>
                      <div className="mt-1 text-xs text-slate-500 tabular-nums">
                        {reg.orders.toLocaleString()} orders · {reg.customers.toLocaleString()}{' '}
                        customers
                      </div>
                    </button>
                  );
                })
              : model.categoryBreakdown.map((cat) => {
                  const isActive = filters.category === cat.category;
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() =>
                        onUpdateFilter({ category: isActive ? 'ALL' : cat.category })
                      }
                      className={`block w-full rounded-md p-2.5 text-left transition-colors ${
                        isActive ? 'bg-blue-50/70 ring-1 ring-blue-200' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="font-medium text-slate-900">{cat.category}</span>
                        <span className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                          {formatMoney(cat.revenue, normalizeFx)} ({cat.share_pct}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-700"
                          style={{ width: `${Math.min(100, cat.share_pct)}%` }}
                        />
                      </div>
                      <div className="mt-1 text-xs text-slate-500 tabular-nums">
                        {cat.units.toLocaleString()} units sold
                      </div>
                    </button>
                  );
                })}
          </div>

          {/* Engineering Quick Links */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs">
            <div className="text-slate-600">
              <span className="font-semibold text-red-700">
                {model.audit.discrepancies.length} header mismatches
              </span>{' '}
              ·{' '}
              <span className="font-semibold text-amber-700">
                {model.audit.priceDrifts.length} price drifts
              </span>
            </div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('pipeline')}
                className="font-medium text-blue-700 whitespace-nowrap hover:text-blue-900"
              >
                Lineage DAG →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('quality')}
                className="font-medium text-blue-700 whitespace-nowrap hover:text-blue-900"
              >
                Audit log →
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Row: Currency Donut + Cross-Filter Table & Retention Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Revenue by Currency</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Click any currency row to filter the warehouse view.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 items-center gap-6 md:grid-cols-12">
            <div className="h-[220px] md:col-span-5">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={model.currencyBreakdown}
                    dataKey="display_revenue"
                    nameKey="currency"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {model.currencyBreakdown.map((entry, idx) => (
                      <Cell
                        key={entry.currency}
                        fill={
                          CURRENCY_COLORS[entry.currency] ??
                          FALLBACK_COLORS[idx % FALLBACK_COLORS.length]
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const item = payload[0].payload as {
                        currency: string;
                        orders: number;
                        display_revenue: number;
                        share_pct: number;
                      };
                      return (
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm">
                          <div className="font-mono font-semibold text-slate-900">
                            {item.currency} ({item.share_pct}%)
                          </div>
                          <div className="mt-1 font-mono tabular-nums text-slate-700">
                            {formatMoney(item.display_revenue, normalizeFx)} · {item.orders} orders
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="overflow-x-auto md:col-span-7">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Currency</th>
                    <th className="px-3 py-2 text-right font-medium">Orders</th>
                    <th className="px-3 py-2 text-right font-medium">Nominal</th>
                    <th className="px-3 py-2 text-right font-medium">USD Equiv.</th>
                    <th className="py-2 pl-3 text-right font-medium">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {model.currencyBreakdown.map((row, idx) => {
                    const isActive = filters.currency === row.currency;
                    return (
                      <tr
                        key={row.currency}
                        onClick={() =>
                          onUpdateFilter({ currency: isActive ? 'ALL' : row.currency })
                        }
                        className={`cursor-pointer transition-colors ${
                          isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900">
                          <span
                            className="mr-2 inline-block h-2.5 w-2.5 rounded-xs align-middle"
                            style={{
                              backgroundColor:
                                CURRENCY_COLORS[row.currency] ??
                                FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
                            }}
                          />
                          {row.currency}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-700 tabular-nums">
                          {row.orders.toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600 tabular-nums">
                          {row.nominal_revenue.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-medium text-slate-900 tabular-nums">
                          $
                          {row.usd_revenue.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="py-2 pl-3 text-right font-mono text-slate-600 tabular-nums">
                          {row.share_pct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">Returning Customers</h2>
              <button
                type="button"
                onClick={() => onNavigate('retention')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0 hover:text-blue-900"
              >
                Cohort matrix
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              Repeat purchase velocity across active warehouse customers.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-6 border-y border-slate-100 py-5">
              <div>
                <div className="text-xs font-medium text-slate-500">Return Rate</div>
                <div className="mt-1 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                  {model.returning.return_rate_pct}%
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">Repeat Revenue</div>
                <div className="mt-1 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                  {model.returning.repeat_revenue_share_pct}%
                </div>
              </div>
            </div>

            <dl className="mt-5 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Total active customers</dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums">
                  {model.returning.total_customers.toLocaleString()}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Returning customers (2+ orders)</dt>
                <dd className="font-mono font-medium text-blue-700 tabular-nums">
                  {model.returning.returning_customers.toLocaleString()}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">One-time customers</dt>
                <dd className="font-mono font-medium text-slate-700 tabular-nums">
                  {model.returning.one_time_customers.toLocaleString()}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
