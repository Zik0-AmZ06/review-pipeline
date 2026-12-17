import { useMemo, useState } from 'react';
import type { CohortRetentionRow } from '../data/warehouse';

interface CohortHeatmapProps {
  data: CohortRetentionRow[];
}

type CohortDisplayMode = 'offset' | 'calendar';

function getBlueScaleColor(pct: number): { bg: string; text: string } {
  if (pct >= 90) return { bg: '#1e3a8a', text: '#ffffff' };
  if (pct >= 70) return { bg: '#1d4ed8', text: '#ffffff' };
  if (pct >= 50) return { bg: '#2563eb', text: '#ffffff' };
  if (pct >= 30) return { bg: '#60a5fa', text: '#0f172a' };
  if (pct > 0) return { bg: '#dbeafe', text: '#0f172a' };
  return { bg: '#f8fafc', text: '#94a3b8' };
}

function formatShortMonth(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function CohortHeatmap({ data }: CohortHeatmapProps) {
  const [mode, setMode] = useState<CohortDisplayMode>('offset');
  const [hovered, setHovered] = useState<CohortRetentionRow | null>(null);

  const { cohortMonths, cohortSizeMap, orderMonths, offsets, calendarLookup, offsetLookup } =
    useMemo(() => {
      const cohorts = Array.from(new Set(data.map((d) => d.cohort_month))).sort();
      const months = Array.from(new Set(data.map((d) => d.order_month))).sort();
      const uniqueOffsets = Array.from(new Set(data.map((d) => d.month_offset))).sort(
        (a, b) => a - b
      );
      const sizeMap = new Map<string, number>();
      const calMap = new Map<string, CohortRetentionRow>();
      const offMap = new Map<string, CohortRetentionRow>();

      for (const row of data) {
        sizeMap.set(row.cohort_month, row.cohort_size);
        calMap.set(`${row.cohort_month}|${row.order_month}`, row);
        offMap.set(`${row.cohort_month}|${row.month_offset}`, row);
      }

      return {
        cohortMonths: cohorts,
        cohortSizeMap: sizeMap,
        orderMonths: months,
        offsets: uniqueOffsets,
        calendarLookup: calMap,
        offsetLookup: offMap,
      };
    }, [data]);

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-5 py-8 text-center text-sm text-slate-600">
        No customer cohort records match the current filters.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
          role="group"
          aria-label="Cohort matrix alignment"
        >
          <button
            type="button"
            onClick={() => setMode('offset')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              mode === 'offset'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Months Since First Order
          </button>
          <button
            type="button"
            onClick={() => setMode('calendar')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              mode === 'calendar'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Calendar Months
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
          <span>0%</span>
          <span className="h-2.5 w-4 rounded-xs bg-[#dbeafe]" />
          <span className="h-2.5 w-4 rounded-xs bg-[#60a5fa]" />
          <span className="h-2.5 w-4 rounded-xs bg-[#2563eb]" />
          <span className="h-2.5 w-4 rounded-xs bg-[#1e3a8a]" />
          <span>100%</span>
        </div>
      </div>

      <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-200">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50">
            <tr>
              <th className="sticky left-0 z-20 border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-left font-medium text-slate-600 whitespace-nowrap">
                Cohort Month
              </th>
              <th className="border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-right font-medium text-slate-600 whitespace-nowrap">
                Size
              </th>
              {mode === 'offset'
                ? offsets.map((offset) => (
                    <th
                      key={offset}
                      className="border-b border-slate-200 px-2.5 py-2.5 text-center font-mono font-medium whitespace-nowrap text-slate-600"
                    >
                      M+{offset}
                    </th>
                  ))
                : orderMonths.map((month) => (
                    <th
                      key={month}
                      className="border-b border-slate-200 px-2.5 py-2.5 text-center font-mono font-medium whitespace-nowrap text-slate-600"
                    >
                      {formatShortMonth(month)}
                    </th>
                  ))}
            </tr>
          </thead>
          <tbody>
            {cohortMonths.map((cohort) => (
              <tr key={cohort} className="border-b border-slate-100 last:border-b-0">
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 font-mono text-xs font-medium whitespace-nowrap text-slate-700 tabular-nums">
                  {formatShortMonth(cohort)}
                </td>
                <td className="border-r border-slate-200 bg-white px-3 py-2 text-right font-mono text-xs text-slate-500 tabular-nums">
                  {cohortSizeMap.get(cohort) ?? 0}
                </td>
                {mode === 'offset'
                  ? offsets.map((offset) => {
                      const cell = offsetLookup.get(`${cohort}|${offset}`);
                      if (!cell) {
                        return (
                          <td
                            key={offset}
                            className="bg-slate-50/40 px-2.5 py-2 text-center text-xs text-slate-300"
                          >
                            –
                          </td>
                        );
                      }
                      const { bg, text } = getBlueScaleColor(cell.retention_pct);
                      return (
                        <td
                          key={offset}
                          onMouseEnter={() => setHovered(cell)}
                          onMouseLeave={() => setHovered(null)}
                          style={{ backgroundColor: bg, color: text }}
                          className="cursor-default px-2.5 py-2 text-center font-mono text-xs font-medium tabular-nums transition-opacity hover:opacity-90"
                        >
                          {cell.retention_pct}%
                        </td>
                      );
                    })
                  : orderMonths.map((orderMonth) => {
                      const cell = calendarLookup.get(`${cohort}|${orderMonth}`);
                      if (!cell) {
                        return (
                          <td
                            key={orderMonth}
                            className="bg-slate-50/40 px-2.5 py-2 text-center text-xs text-slate-300"
                          >
                            –
                          </td>
                        );
                      }
                      const { bg, text } = getBlueScaleColor(cell.retention_pct);
                      return (
                        <td
                          key={orderMonth}
                          onMouseEnter={() => setHovered(cell)}
                          onMouseLeave={() => setHovered(null)}
                          style={{ backgroundColor: bg, color: text }}
                          className="cursor-default px-2.5 py-2 text-center font-mono text-xs font-medium tabular-nums transition-opacity hover:opacity-90"
                        >
                          {cell.retention_pct}%
                        </td>
                      );
                    })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="min-h-5 text-xs text-slate-500">
        {hovered ? (
          <span className="tabular-nums">
            Cohort <strong className="font-mono text-slate-900">{formatShortMonth(hovered.cohort_month)}</strong>{' '}
            · Order Month{' '}
            <strong className="font-mono text-slate-900">{formatShortMonth(hovered.order_month)}</strong> (M+
            {hovered.month_offset}) ·{' '}
            <strong className="font-mono text-slate-900">
              {hovered.active_customers} / {hovered.cohort_size}
            </strong>{' '}
            customers ({hovered.retention_pct}%)
          </span>
        ) : (
          <span>Hover any active cohort cell to inspect customer counts and period offset.</span>
        )}
      </div>
    </div>
  );
}
