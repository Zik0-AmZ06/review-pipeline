import { useMemo, useState } from 'react';
import { Check, Copy, Play, PlusCircle, ShieldAlert } from 'lucide-react';
import type { WarehouseViewModel } from '../data/warehouse';
import {
  MODEL_SPECS,
  runWarehouseTests,
  type DataQualityTestResult,
  type ModelNodeSpec,
} from '../data/testsRunner';

interface PipelineLineageViewProps {
  model: WarehouseViewModel;
  batchHistory: { batch: number; newOrders: number; newItems: number; quarantined: number }[];
  onRunIncrementalBatch: () => void;
  onNavigateQuality: () => void;
}

const DAG_COLUMNS: { title: string; subtitle: string; ids: string[] }[] = [
  { title: 'Raw Landing', subtitle: 'CSV extracts', ids: ['raw_sources'] },
  {
    title: 'Staging Views',
    subtitle: 'Type casting + quarantine',
    ids: ['stg_customers', 'stg_orders', 'stg_order_items'],
  },
  {
    title: 'Dimensions',
    subtitle: 'Conformed star schema',
    ids: ['dim_customer', 'dim_product'],
  },
  {
    title: 'Fact Table',
    subtitle: 'Incremental grain',
    ids: ['fact_order_items'],
  },
];

export function PipelineLineageView({
  model,
  batchHistory,
  onRunIncrementalBatch,
  onNavigateQuality,
}: PipelineLineageViewProps) {
  const [selectedId, setSelectedId] = useState<string>('fact_order_items');
  const [testFilter, setTestFilter] = useState<'all' | 'selected' | 'issues'>('all');
  const [copiedSql, setCopiedSql] = useState(false);
  const [testRunCount, setTestRunCount] = useState(1);
  const [isRunningTests, setIsRunningTests] = useState(false);

  const selectedModel: ModelNodeSpec = useMemo(
    () => MODEL_SPECS.find((m) => m.id === selectedId) ?? MODEL_SPECS[MODEL_SPECS.length - 1],
    [selectedId]
  );

  const allTests: DataQualityTestResult[] = useMemo(
    () => runWarehouseTests(model),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, testRunCount]
  );

  const passCount = allTests.filter((t) => t.status === 'pass').length;
  const warnCount = allTests.filter((t) => t.status === 'warn').length;
  const failCount = allTests.filter((t) => t.status === 'fail').length;

  const rowCounts: Record<string, number> = {
    raw_sources: model.audit.rawCustomers + model.audit.rawOrders + model.audit.rawOrderItems,
    stg_customers: model.dimCustomers.length,
    stg_orders: model.stgOrders.length,
    stg_order_items: model.audit.rawOrderItems - model.audit.quarantinedRows.filter((q) => q.table === 'order_items').length,
    dim_customer: model.dimCustomers.length,
    dim_product: model.dimProducts.length,
    fact_order_items: model.allFactItems.length,
  };

  // Compute highlighted lineage ancestors & descendants for the selected node
  const relatedNodes = useMemo(() => {
    const related = new Set<string>([selectedId]);
    const addAncestors = (id: string) => {
      const spec = MODEL_SPECS.find((m) => m.id === id);
      if (!spec) return;
      for (const up of spec.upstream) {
        if (!related.has(up)) {
          related.add(up);
          addAncestors(up);
        }
      }
    };
    const addDescendants = (id: string) => {
      for (const spec of MODEL_SPECS) {
        if (spec.upstream.includes(id) && !related.has(spec.id)) {
          related.add(spec.id);
          addDescendants(spec.id);
        }
      }
    };
    addAncestors(selectedId);
    addDescendants(selectedId);
    return related;
  }, [selectedId]);

  const visibleTests = useMemo(() => {
    if (testFilter === 'selected') {
      return allTests.filter((t) => t.modelId === selectedId);
    }
    if (testFilter === 'issues') {
      return allTests.filter((t) => t.status !== 'pass');
    }
    return allTests;
  }, [allTests, testFilter, selectedId]);

  function handleCopySql() {
    navigator.clipboard?.writeText(selectedModel.sql);
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 1800);
  }

  function handleRunTestSuite() {
    setIsRunningTests(true);
    window.setTimeout(() => {
      setTestRunCount((c) => c + 1);
      setIsRunningTests(false);
    }, 180);
  }

  const latestBatch = batchHistory[batchHistory.length - 1] ?? null;

  return (
    <div className="space-y-8">
      {/* Top Pipeline Summary & Actions */}
      <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Star-Schema Transformation Lineage & Test Suite
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Select any model in the DAG to inspect its SQL definition, grain, and live data
            integrity assertions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRunIncrementalBatch}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50"
          >
            <PlusCircle className="h-3.5 w-3.5 text-blue-700" />
            Run Incremental Batch
          </button>
          <button
            type="button"
            onClick={handleRunTestSuite}
            disabled={isRunningTests}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-slate-900 px-4 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {isRunningTests ? 'Running Suite...' : 'Run All 15 Tests'}
          </button>
        </div>
      </section>

      {latestBatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-700">
          <div className="tabular-nums">
            <span className="font-semibold text-slate-900">
              Incremental Batch #{latestBatch.batch} applied:
            </span>{' '}
            +{latestBatch.newOrders} completed orders · +{latestBatch.newItems} new rows merged into{' '}
            <span className="font-mono">fact_order_items</span> · 0 duplicate keys ·{' '}
            <span className="font-semibold text-amber-700">
              {latestBatch.quarantined} malformed row routed to quarantine
            </span>
          </div>
          <button
            type="button"
            onClick={onNavigateQuality}
            className="font-medium text-blue-700 whitespace-nowrap hover:text-blue-900"
          >
            Inspect quarantine →
          </button>
        </div>
      )}

      {/* Interactive DAG Lineage Graph */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">Data Lineage Graph</h3>
          <div className="text-xs text-slate-500">
            Click a model node to trace upstream dependencies and view dbt SQL
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {DAG_COLUMNS.map((col, colIdx) => (
            <div key={col.title} className="flex flex-col gap-3">
              <div className="border-b border-slate-200 pb-2">
                <div className="text-xs font-semibold text-slate-900">
                  0{colIdx + 1}. {col.title}
                </div>
                <div className="text-xs text-slate-500">{col.subtitle}</div>
              </div>

              <div className="flex flex-1 flex-col justify-center gap-3">
                {col.ids.map((id) => {
                  const spec = MODEL_SPECS.find((m) => m.id === id)!;
                  const isSelected = selectedId === id;
                  const isRelated = relatedNodes.has(id);
                  const nodeTests = allTests.filter((t) => t.modelId === id);
                  const hasWarn = nodeTests.some((t) => t.status === 'warn');
                  const hasFail = nodeTests.some((t) => t.status === 'fail');

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedId(id)}
                      className={`group rounded-lg border p-3.5 text-left transition-all ${
                        isSelected
                          ? 'border-blue-700 bg-blue-50/40 ring-1 ring-blue-700'
                          : isRelated
                            ? 'border-slate-300 bg-white hover:border-blue-400'
                            : 'border-slate-200 bg-slate-50/50 opacity-65 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                          {spec.name}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                          {(rowCounts[id] ?? 0).toLocaleString()} rows
                        </span>
                      </div>

                      <div className="mt-1.5 text-xs text-slate-500">
                        {spec.materialization}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                        <span className="text-slate-500">
                          {nodeTests.length} {nodeTests.length === 1 ? 'assertion' : 'assertions'}
                        </span>
                        <span
                          className={
                            hasFail
                              ? 'font-semibold text-red-700'
                              : hasWarn
                                ? 'font-semibold text-amber-700'
                                : 'font-medium text-emerald-700'
                          }
                        >
                          {hasFail ? 'Failed' : hasWarn ? 'Warning' : 'Passed'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Model Inspector: Schema + SQL */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <div>
            <h3 className="font-mono text-base font-semibold text-slate-900">
              {selectedModel.name}
            </h3>
            <div className="mt-1 text-xs text-slate-500">
              {selectedModel.layer} <span aria-hidden="true">·</span> {selectedModel.materialization}{' '}
              <span aria-hidden="true">·</span> Grain: {selectedModel.grain}
            </div>
            <p className="mt-2.5 text-sm text-slate-600">{selectedModel.description}</p>
          </div>

          <div className="mt-5 flex-1 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Column</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="py-2 pl-3 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedModel.columns.map((col) => (
                  <tr key={col.name} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-3 font-mono font-medium text-slate-900">{col.name}</td>
                    <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                      {col.type}
                    </td>
                    <td className="py-2 pl-3 text-slate-600">{col.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="flex flex-col rounded-lg border border-slate-200 bg-slate-950 p-5 text-slate-100 lg:col-span-6">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <div className="font-mono text-xs font-semibold text-slate-100">
                models/{selectedModel.layer === 'Staging' ? 'staging' : 'marts'}/{selectedModel.name}.sql
              </div>
              <div className="mt-0.5 text-xs text-slate-400">PostgreSQL / dbt SQL definition</div>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800"
            >
              {copiedSql ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSql ? 'Copied' : 'Copy SQL'}
            </button>
          </div>
          <pre className="mt-4 flex-1 overflow-auto font-mono text-xs leading-relaxed text-slate-200">
            <code>{selectedModel.sql}</code>
          </pre>
        </section>
      </div>

      {/* Live Automated Test Results Table */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">
              Automated Warehouse Assertions
            </h3>
            <p className="mt-0.5 text-sm text-slate-500 tabular-nums">
              <span className="font-medium text-emerald-700">{passCount} passed</span> ·{' '}
              <span className="font-medium text-amber-700">{warnCount} warnings</span> ·{' '}
              <span className={failCount > 0 ? 'font-medium text-red-700' : 'text-slate-500'}>
                {failCount} failed
              </span>{' '}
              · Run #{testRunCount}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['all', `All (${allTests.length})`],
                ['selected', `${selectedModel.name}`],
                ['issues', `Warnings (${warnCount + failCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTestFilter(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  testFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {visibleTests.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No assertions match this filter.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Model</th>
                  <th className="px-4 py-2.5 font-medium">Assertion</th>
                  <th className="px-4 py-2.5 font-medium">Column</th>
                  <th className="px-4 py-2.5 font-medium">Check</th>
                  <th className="px-4 py-2.5 text-right font-medium">Flagged</th>
                  <th className="py-2.5 pl-4 text-right font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTests.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {t.modelName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {t.testType}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {t.column}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{t.description}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {t.failingRows}
                    </td>
                    <td className="py-2.5 pl-4 text-right text-xs font-semibold whitespace-nowrap">
                      {t.status === 'pass' && <span className="text-emerald-700">PASS</span>}
                      {t.status === 'warn' && (
                        <button
                          type="button"
                          onClick={onNavigateQuality}
                          className="inline-flex items-center gap-1 text-amber-700 hover:underline"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          WARN
                        </button>
                      )}
                      {t.status === 'fail' && <span className="text-red-700">FAIL</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
