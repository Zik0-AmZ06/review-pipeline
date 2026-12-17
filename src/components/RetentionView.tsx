import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { DimCustomer, WarehouseViewModel } from '../data/warehouse';
import { CohortHeatmap } from './CohortHeatmap';

interface RetentionViewProps {
  model: WarehouseViewModel;
  normalizeFx: boolean;
}

const PAGE_SIZE = 25;

function formatMoney(value: number, normalizeFx: boolean): string {
  const formatted = value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return normalizeFx ? `$${formatted}` : formatted;
}

export function RetentionView({ model, normalizeFx }: RetentionViewProps) {
  const [segment, setSegment] = useState<'all' | 'returning' | 'one_time'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return model.dimCustomers
      .filter((c: DimCustomer) => c.order_count > 0)
      .filter((c) => {
        if (segment === 'returning') return c.order_count > 1;
        if (segment === 'one_time') return c.order_count === 1;
        return true;
      })
      .filter((c) => {
        if (!query) return true;
        return (
          c.full_name.toLowerCase().includes(query) ||
          c.email.toLowerCase().includes(query) ||
          c.country.toLowerCase().includes(query) ||
          c.region.toLowerCase().includes(query)
        );
      });
  }, [model.dimCustomers, segment, search]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleCustomers = useMemo(
    () => filteredCustomers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredCustomers, safePage]
  );

  return (
    <div className="space-y-8">
      {/* Retention KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Customer Return Rate</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {model.returning.return_rate_pct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {model.returning.returning_customers.toLocaleString()} of{' '}
            {model.returning.total_customers.toLocaleString()} active customers
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Returning Customers</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {model.returning.returning_customers.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">2 or more completed orders</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">One-Time Buyers</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {model.returning.one_time_customers.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">Single completed order in scope</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Repeat Revenue Share</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {model.returning.repeat_revenue_share_pct}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Share of total {normalizeFx ? 'USD' : 'nominal'} revenue
          </div>
        </div>
      </section>

      {/* Cohort Retention Matrix */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">Customer Retention Cohort Matrix</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Percentage of each acquisition cohort placing a completed order in subsequent months.
          </p>
        </div>
        <CohortHeatmap data={model.retentionCohort} />
      </section>

      {/* Customer Retention Ledger */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Customer Lifetime Value Ledger</h2>
            <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
              {filteredCustomers.length.toLocaleString()} matching customers · sorted by completed
              spend
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['all', 'All'],
                  ['returning', 'Returning'],
                  ['one_time', 'One-Time'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setSegment(key);
                    setPage(1);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    segment === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search customer or country..."
                className="h-9 w-56 rounded-md border border-slate-200 bg-white pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {visibleCustomers.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No customers match your search or segment filter.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Customer</th>
                  <th className="px-4 py-2.5 font-medium">Location</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 text-right font-medium">Orders</th>
                  <th className="px-4 py-2.5 font-medium">First Order</th>
                  <th className="px-4 py-2.5 font-medium">Latest Order</th>
                  <th className="py-2.5 pl-4 text-right font-medium">
                    Spend ({normalizeFx ? 'USD' : 'Nominal'})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleCustomers.map((customer) => (
                  <tr key={customer.customer_id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4">
                      <div className="font-medium text-slate-900">{customer.full_name}</div>
                      <div className="text-xs text-slate-500">{customer.email}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {customer.country} <span className="text-slate-400">·</span> {customer.region}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium">
                      {customer.order_count > 1 ? (
                        <span className="text-blue-700">Returning</span>
                      ) : (
                        <span className="text-slate-500">One-Time</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-900 tabular-nums">
                      {customer.order_count}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums">
                      {customer.first_order_date ?? '–'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums">
                      {customer.last_order_date ?? '–'}
                    </td>
                    <td className="py-2.5 pl-4 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatMoney(
                        normalizeFx ? customer.total_spent_usd : customer.total_spent_nominal,
                        normalizeFx
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-600">
            <span className="tabular-nums">
              Showing {((safePage - 1) * PAGE_SIZE + 1).toLocaleString()}–
              {Math.min(safePage * PAGE_SIZE, filteredCustomers.length).toLocaleString()} of{' '}
              {filteredCustomers.length.toLocaleString()} customers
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
