import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Code2, Copy, Download, Search } from 'lucide-react';
import {
  exportRowsToCsv,
  type WarehouseFilters,
  type WarehouseViewModel,
} from '../data/warehouse';

interface WarehouseExplorerViewProps {
  model: WarehouseViewModel;
  filters: WarehouseFilters;
  normalizeFx: boolean;
}

type TableKey = 'fact_order_items' | 'dim_product' | 'dim_customer' | 'stg_orders';

interface ColumnDef {
  key: string;
  label: string;
  align?: 'left' | 'right';
  mono?: boolean;
  format?: (val: unknown) => string;
}

const MODEL_META: Record<
  TableKey,
  { label: string; layer: string; description: string; columns: ColumnDef[] }
> = {
  fact_order_items: {
    label: 'fact_order_items',
    layer: 'Mart · Fact',
    description:
      'Completed order line items joined with order dates, customer regions, and FX rates.',
    columns: [
      { key: 'order_item_id', label: 'Item ID', align: 'right', mono: true },
      { key: 'order_id', label: 'Order ID', align: 'right', mono: true },
      { key: 'order_date', label: 'Order Date', mono: true },
      { key: 'customer_name', label: 'Customer' },
      { key: 'region', label: 'Region' },
      { key: 'product_name', label: 'Product' },
      { key: 'category', label: 'Category' },
      { key: 'quantity', label: 'Qty', align: 'right', mono: true },
      { key: 'currency', label: 'CCY', mono: true },
      {
        key: 'total_price',
        label: 'Nominal',
        align: 'right',
        mono: true,
        format: (v) => Number(v).toFixed(2),
      },
      {
        key: 'total_price_usd',
        label: 'USD Total',
        align: 'right',
        mono: true,
        format: (v) => `$${Number(v).toFixed(2)}`,
      },
    ],
  },
  dim_product: {
    label: 'dim_product',
    layer: 'Mart · Dimension',
    description: 'Product catalog deduplicated by product_id using highest observed unit price.',
    columns: [
      { key: 'product_id', label: 'Product ID', align: 'right', mono: true },
      { key: 'product_name', label: 'Product Name' },
      { key: 'category', label: 'Category' },
      {
        key: 'current_price',
        label: 'Current Price',
        align: 'right',
        mono: true,
        format: (v) => Number(v).toFixed(2),
      },
      {
        key: 'min_price',
        label: 'Min Observed',
        align: 'right',
        mono: true,
        format: (v) => Number(v).toFixed(2),
      },
      { key: 'units_sold', label: 'Units Sold', align: 'right', mono: true },
      {
        key: 'total_revenue_usd',
        label: 'Revenue (USD)',
        align: 'right',
        mono: true,
        format: (v) => `$${Number(v).toFixed(2)}`,
      },
      {
        key: 'has_price_drift',
        label: 'Price Drift',
        format: (v) => (v ? 'Detected' : 'Stable'),
      },
    ],
  },
  dim_customer: {
    label: 'dim_customer',
    layer: 'Mart · Dimension',
    description: 'Customer dimension with country-to-region mapping and completed order metrics.',
    columns: [
      { key: 'customer_id', label: 'ID', align: 'right', mono: true },
      { key: 'full_name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'country', label: 'Country' },
      { key: 'region', label: 'Region' },
      { key: 'created_at', label: 'Joined', mono: true },
      { key: 'order_count', label: 'Orders', align: 'right', mono: true },
      {
        key: 'total_spent_usd',
        label: 'Spend (USD)',
        align: 'right',
        mono: true,
        format: (v) => `$${Number(v).toFixed(2)}`,
      },
    ],
  },
  stg_orders: {
    label: 'stg_orders',
    layer: 'Staging · View',
    description: 'Type-cast orders table including completed, cancelled, and pending statuses.',
    columns: [
      { key: 'order_id', label: 'Order ID', align: 'right', mono: true },
      { key: 'customer_id', label: 'Customer ID', align: 'right', mono: true },
      { key: 'order_date', label: 'Order Date', mono: true },
      { key: 'status', label: 'Status' },
      { key: 'currency', label: 'Currency', mono: true },
      {
        key: 'total_amount',
        label: 'Header Amount',
        align: 'right',
        mono: true,
        format: (v) => Number(v).toFixed(2),
      },
    ],
  },
};

const PAGE_SIZE = 50;

export function WarehouseExplorerView({ model, filters }: WarehouseExplorerViewProps) {
  const [selectedTable, setSelectedTable] = useState<TableKey>('fact_order_items');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string>('order_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [page, setPage] = useState(1);

  const meta = MODEL_META[selectedTable];

  const rawRows: Record<string, unknown>[] = useMemo(() => {
    if (selectedTable === 'fact_order_items')
      return model.factItems as unknown as Record<string, unknown>[];
    if (selectedTable === 'dim_product')
      return model.dimProducts as unknown as Record<string, unknown>[];
    if (selectedTable === 'dim_customer')
      return model.dimCustomers as unknown as Record<string, unknown>[];
    return model.stgOrders as unknown as Record<string, unknown>[];
  }, [model, selectedTable]);

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = query
      ? rawRows.filter((row) =>
          meta.columns.some((col) =>
            String(row[col.key] ?? '')
              .toLowerCase()
              .includes(query)
          )
        )
      : rawRows;

    const validSortKey = meta.columns.some((c) => c.key === sortKey)
      ? sortKey
      : meta.columns[0].key;

    return [...filtered].sort((a, b) => {
      const av = a[validSortKey];
      const bv = b[validSortKey];
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else if (typeof av === 'boolean' && typeof bv === 'boolean') {
        cmp = Number(av) - Number(bv);
      } else {
        cmp = String(av ?? '').localeCompare(String(bv ?? ''));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rawRows, meta.columns, search, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(
    () => rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [rows, safePage]
  );

  // Dynamically generate exact PostgreSQL SQL corresponding to current table + filters
  const generatedSql = useMemo(() => {
    const cols = meta.columns.map((c) => `    ${c.key}`).join(',\n');
    const clauses: string[] = [];
    if (selectedTable === 'fact_order_items') {
      clauses.push("status = 'completed'");
      if (filters.year !== 'ALL') clauses.push(`year = ${filters.year}`);
      if (filters.region !== 'ALL') clauses.push(`region = '${filters.region}'`);
      if (filters.category !== 'ALL') clauses.push(`category = '${filters.category}'`);
      if (filters.currency !== 'ALL') clauses.push(`currency = '${filters.currency}'`);
    }
    if (search.trim()) {
      clauses.push(`-- client search filter: '%${search.trim().replace(/'/g, "''")}%'`);
    }
    const whereClause = clauses.length > 0 ? `\nWHERE ${clauses.join('\n  AND ')}` : '';
    const validSortKey = meta.columns.some((c) => c.key === sortKey)
      ? sortKey
      : meta.columns[0].key;
    return `SELECT\n${cols}\nFROM analytics.${selectedTable}${whereClause}\nORDER BY ${validSortKey} ${sortDir.toUpperCase()}\nLIMIT ${PAGE_SIZE} OFFSET ${(safePage - 1) * PAGE_SIZE};`;
  }, [meta.columns, selectedTable, filters, search, sortKey, sortDir, safePage]);

  function handleSelectTable(table: TableKey) {
    setSelectedTable(table);
    setSortKey(MODEL_META[table].columns[0].key);
    setSortDir('asc');
    setSearch('');
    setPage(1);
  }

  function handleSort(key: string) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  }

  function handleCopySql() {
    navigator.clipboard?.writeText(generatedSql);
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(Object.keys(MODEL_META) as TableKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectTable(key)}
              className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedTable === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {MODEL_META[key].label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={`Filter ${meta.label}...`}
              className="h-9 w-52 rounded-md border border-slate-200 bg-white pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowSql((prev) => !prev)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              showSql
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            {showSql ? 'Hide SQL' : 'View SQL'}
          </button>

          <button
            type="button"
            onClick={() => exportRowsToCsv(`${selectedTable}.csv`, rows)}
            disabled={rows.length === 0}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      {showSql && (
        <section className="rounded-lg border border-slate-200 bg-slate-950 p-4 text-slate-100">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <span className="font-mono text-xs text-slate-400">
              Equivalent PostgreSQL Query (live filters applied)
            </span>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 whitespace-nowrap hover:bg-slate-800"
            >
              {copiedSql ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedSql ? 'Copied' : 'Copy SQL'}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto font-mono text-xs leading-relaxed text-slate-200">
            <code>{generatedSql}</code>
          </pre>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-mono text-base font-semibold text-slate-900">{meta.label}</h2>
            <p className="mt-0.5 text-sm text-slate-500">{meta.description}</p>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {meta.layer} <span aria-hidden="true">·</span> {rows.length.toLocaleString()} rows
          </div>
        </div>

        <div className="overflow-x-auto">
          {paginatedRows.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-slate-500">
              No records found matching the active search or warehouse filters.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-600">
                <tr>
                  {meta.columns.map((col) => {
                    const isSorted = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                            col.align === 'right' ? 'flex-row-reverse' : ''
                          }`}
                        >
                          <span>{col.label}</span>
                          {isSorted &&
                            (sortDir === 'asc' ? (
                              <ArrowUp className="h-3 w-3 text-blue-700" />
                            ) : (
                              <ArrowDown className="h-3 w-3 text-blue-700" />
                            ))}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {meta.columns.map((col) => {
                      const raw = row[col.key];
                      const display = col.format ? col.format(raw) : String(raw ?? '–');
                      let tone = 'text-slate-700';
                      if (col.key === 'status') {
                        if (display === 'completed') tone = 'text-emerald-700 font-medium';
                        else if (display === 'cancelled') tone = 'text-red-700 font-medium';
                        else tone = 'text-amber-700 font-medium';
                      } else if (col.key === 'has_price_drift') {
                        tone = raw ? 'text-amber-700 font-medium' : 'text-slate-500';
                      }
                      return (
                        <td
                          key={col.key}
                          className={`px-4 py-2.5 whitespace-nowrap ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          } ${col.mono ? 'font-mono text-xs tabular-nums' : ''} ${tone}`}
                        >
                          {display}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
            <span className="tabular-nums">
              Showing {((safePage - 1) * PAGE_SIZE + 1).toLocaleString()}–
              {Math.min(safePage * PAGE_SIZE, rows.length).toLocaleString()} of{' '}
              {rows.length.toLocaleString()} rows
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span className="font-mono tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
