import { useMemo, useState } from 'react';
import {
  BarChart3,
  Database,
  Download,
  Menu,
  RotateCcw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  buildWarehouseViewModel,
  DEFAULT_CSV_BUNDLE,
  DEFAULT_FX_TO_USD,
  exportRowsToCsv,
  fetchLiveFrankfurterRates,
  INITIAL_FILTERS,
  type RawCsvBundle,
  type WarehouseFilters,
} from './data/warehouse';
import { OverviewView } from './components/OverviewView';
import { RetentionView } from './components/RetentionView';
import { WarehouseExplorerView } from './components/WarehouseExplorerView';
import { DataQualityView } from './components/DataQualityView';

type ActiveView = 'overview' | 'retention' | 'explorer' | 'quality';

const NAV_ITEMS: { id: ActiveView; label: string; breadcrumb: string; icon: typeof BarChart3 }[] = [
  { id: 'overview', label: 'Executive Overview', breadcrumb: 'Executive Overview', icon: BarChart3 },
  { id: 'retention', label: 'Customer Retention', breadcrumb: 'Customer Retention', icon: Users },
  { id: 'explorer', label: 'Warehouse Explorer', breadcrumb: 'Warehouse Explorer', icon: Database },
  { id: 'quality', label: 'Data Quality & Audit', breadcrumb: 'Data Quality & Audit', icon: ShieldCheck },
];

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [csvBundle, setCsvBundle] = useState<RawCsvBundle>(DEFAULT_CSV_BUNDLE);
  const [isCustomData, setIsCustomData] = useState(false);

  const [filters, setFilters] = useState<WarehouseFilters>(INITIAL_FILTERS);
  const [normalizeFx, setNormalizeFx] = useState(true);
  const [fxRates, setFxRates] = useState<Record<string, number>>(DEFAULT_FX_TO_USD);
  const [fxSourceLabel, setFxSourceLabel] = useState('Historical 2023–2024 baseline rates');
  const [isFetchingFx, setIsFetchingFx] = useState(false);
  const [fxError, setFxError] = useState<string | null>(null);

  const model = useMemo(
    () => buildWarehouseViewModel(csvBundle, filters, normalizeFx, fxRates),
    [csvBundle, filters, normalizeFx, fxRates]
  );

  const hasActiveFilters =
    filters.year !== 'ALL' ||
    filters.region !== 'ALL' ||
    filters.category !== 'ALL' ||
    filters.currency !== 'ALL';

  const currentNav = NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[0];

  async function handleFetchLiveFx() {
    setIsFetchingFx(true);
    setFxError(null);
    try {
      const liveRates = await fetchLiveFrankfurterRates();
      setFxRates(liveRates);
      setFxSourceLabel(`Live Frankfurter API rates (updated ${new Date().toLocaleTimeString()})`);
    } catch (err) {
      setFxError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setIsFetchingFx(false);
    }
  }

  function handleResetFx() {
    setFxRates(DEFAULT_FX_TO_USD);
    setFxSourceLabel('Historical 2023–2024 baseline rates');
    setFxError(null);
  }

  function handleUploadCsv(table: keyof RawCsvBundle, content: string) {
    setCsvBundle((prev) => ({ ...prev, [table]: content }));
    setIsCustomData(true);
  }

  function handleInjectSampleAnomaly() {
    setCsvBundle((prev) => ({
      customers: `${prev.customers.trim()}\nbad_id,Alex,Broken,invalid-email,not-a-date,USA`,
      orders: `${prev.orders.trim()}\n1099,99,2024-06-01,completed,-50.00,USD`,
      orderItems: `${prev.orderItems.trim()}\n99,1099,101,Wireless Headphones,Electronics,0,150.00,0.00`,
    }));
    setIsCustomData(true);
  }

  function handleResetData() {
    setCsvBundle(DEFAULT_CSV_BUNDLE);
    setIsCustomData(false);
  }

  function handleResetFilters() {
    setFilters(INITIAL_FILTERS);
  }

  function handleExportActiveFacts() {
    exportRowsToCsv(
      'fact_order_items_filtered.csv',
      model.factItems as unknown as Record<string, unknown>[]
    );
  }

  function selectView(view: ActiveView) {
    setActiveView(view);
    setMobileMenuOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-white text-slate-900">
      {/* Desktop Sidebar (248px fixed) */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-6">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Commerce Warehouse
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Warehouse workspace">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectView(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
          <div className="font-medium text-slate-700">
            {isCustomData ? 'Custom CSV Session' : 'Bundled CSV Warehouse'}
          </div>
          <div className="mt-1 font-mono tabular-nums">
            {model.audit.factOrderItems} facts · {model.audit.dimCustomersCount} customers
          </div>
          {isCustomData && (
            <button
              type="button"
              onClick={handleResetData}
              className="mt-2.5 inline-flex items-center gap-1.5 font-medium text-blue-700 hover:text-blue-900"
            >
              <RotateCcw className="h-3 w-3" />
              Restore bundled data
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 max-w-[80vw] flex-col bg-slate-50 shadow-lg">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
                Commerce Warehouse
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200/60 hover:text-slate-900"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectView(item.id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, 1 Primary Action on Right */}
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="text-slate-400 whitespace-nowrap">Warehouse</span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-display text-base font-semibold text-slate-900">
                {currentNav.breadcrumb}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportActiveFacts}
            disabled={model.factItems.length === 0}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-blue-700 px-4 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </header>

        {/* Global Workspace Filter & FX Toolbar (shown on analytical views) */}
        {activeView !== 'quality' && (
          <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter by year"
                  value={filters.year}
                  onChange={(e) => setFilters((prev) => ({ ...prev, year: e.target.value }))}
                  className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="ALL">All Years</option>
                  {model.availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by region"
                  value={filters.region}
                  onChange={(e) => setFilters((prev) => ({ ...prev, region: e.target.value }))}
                  className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="ALL">All Regions</option>
                  {model.availableRegions.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by product category"
                  value={filters.category}
                  onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value }))}
                  className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="ALL">All Categories</option>
                  {model.availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by currency"
                  value={filters.currency}
                  onChange={(e) => setFilters((prev) => ({ ...prev, currency: e.target.value }))}
                  className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="ALL">All Currencies</option>
                  {model.availableCurrencies.map((ccy) => (
                    <option key={ccy} value={ccy}>
                      {ccy}
                    </option>
                  ))}
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0 hover:bg-blue-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                )}
              </div>

              <div
                className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1"
                role="group"
                aria-label="Currency normalization mode"
              >
                <button
                  type="button"
                  onClick={() => setNormalizeFx(true)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    normalizeFx
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  USD Normalized
                </button>
                <button
                  type="button"
                  onClick={() => setNormalizeFx(false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    !normalizeFx
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nominal Mixed
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeView === 'overview' && (
            <OverviewView
              model={model}
              normalizeFx={normalizeFx}
              onResetFilters={handleResetFilters}
              onNavigate={(target) => setActiveView(target)}
            />
          )}

          {activeView === 'retention' && (
            <RetentionView model={model} normalizeFx={normalizeFx} />
          )}

          {activeView === 'explorer' && (
            <WarehouseExplorerView model={model} normalizeFx={normalizeFx} />
          )}

          {activeView === 'quality' && (
            <DataQualityView
              audit={model.audit}
              fxRates={fxRates}
              fxSourceLabel={fxSourceLabel}
              isFetchingFx={isFetchingFx}
              fxError={fxError}
              onFetchLiveFx={handleFetchLiveFx}
              onResetFx={handleResetFx}
              isCustomData={isCustomData}
              onUploadCsv={handleUploadCsv}
              onInjectSampleAnomaly={handleInjectSampleAnomaly}
              onResetData={handleResetData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
