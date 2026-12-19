import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Award,
  Calculator,
  Grid3X3,
  TrendingDown,
} from 'lucide-react';
import { getBenchmarks } from '../api/client';
import type { BenchmarkModel, BenchmarksResponse } from '../types/contracts';
import {
  MD_ELECTRICITY_MDL_PER_KWH,
  RO_TOKEN_TAX_MULTIPLIER,
  USD_TO_MDL,
  USERS_PER_LOCAL_NODE,
  calculateMoldovaTco,
  formatMdl,
} from '../utils/tco';

type SortKey =
  | 'size_mb'
  | 'ram_mb'
  | 'ppl_ro'
  | 'kl_div_ro'
  | 'ro_words_per_sec'
  | 'qa_accuracy_pct'
  | 'tool_accuracy_pct';

type SortDir = 'asc' | 'desc';

interface ColumnDef {
  key: SortKey;
  label: string;
  better: 'min' | 'max';
  format: (v: number) => string;
}

const COLUMNS: ColumnDef[] = [
  { key: 'size_mb', label: 'Size MB', better: 'min', format: (v) => v.toFixed(0) },
  { key: 'ram_mb', label: 'RAM MB', better: 'min', format: (v) => v.toFixed(0) },
  { key: 'ppl_ro', label: 'RO PPL', better: 'min', format: (v) => v.toFixed(2) },
  { key: 'kl_div_ro', label: 'RO KL-Div', better: 'min', format: (v) => v.toFixed(3) },
  { key: 'ro_words_per_sec', label: 'RO Words/s', better: 'max', format: (v) => v.toFixed(1) },
  { key: 'qa_accuracy_pct', label: 'QA Acc %', better: 'max', format: (v) => `${v.toFixed(1)}%` },
  { key: 'tool_accuracy_pct', label: 'Tool Acc %', better: 'max', format: (v) => `${v.toFixed(1)}%` },
];

type ChartView = 'pareto_kl' | 'accuracy';

interface ParetoTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: BenchmarkModel;
  }>;
}

function ParetoTooltip({ active, payload }: ParetoTooltipProps) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="rounded-md border border-[#1E293B] bg-[#0B0F17]/95 p-3 font-mono text-[11px] shadow-xl">
      <div className="border-b border-[#1E293B] pb-1 font-semibold text-slate-100">
        {m.name}
      </div>
      <div className="mt-1.5 space-y-0.5 tabular-nums">
        <div className="flex justify-between gap-6">
          <span className="text-slate-400">Size</span>
          <span className="text-slate-200">{m.size_mb.toFixed(1)} MB</span>
        </div>
        <div className="flex justify-between gap-6">
          <span className="text-sky-400">RO KL-Div</span>
          <span className="text-sky-300">{m.kl_div_ro.toFixed(3)}</span>
        </div>
        <div className="flex justify-between gap-6">
          <span className="text-emerald-400">QA / Tool</span>
          <span className="text-emerald-300">
            {m.qa_accuracy_pct.toFixed(1)}% / {m.tool_accuracy_pct.toFixed(1)}%
          </span>
        </div>
        <div className="flex justify-between gap-6">
          <span className="text-slate-400">Speed</span>
          <span className="text-slate-200">{m.ro_words_per_sec.toFixed(1)} w/s</span>
        </div>
      </div>
    </div>
  );
}

export function BenchmarksTab() {
  const [data, setData] = useState<BenchmarksResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('kl_div_ro');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [chartView, setChartView] = useState<ChartView>('pareto_kl');

  // Moldova 3-Year TCO Sliders
  const [users, setUsers] = useState<number>(50);
  const [queriesPerDay, setQueriesPerDay] = useState<number>(25);
  const [hardwareCostMdl, setHardwareCostMdl] = useState<number>(12500);
  const [cloudPriceUsd, setCloudPriceUsd] = useState<number>(8);
  const [includeRoTax, setIncludeRoTax] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await getBenchmarks();
        if (active) setData(res);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load benchmarks.');
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleSort = (col: ColumnDef) => {
    if (sortKey === col.key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setSortDir(col.better === 'min' ? 'asc' : 'desc');
    }
  };

  const sortedModels = useMemo(() => {
    if (!data) return [];
    return [...data.models].sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      return sortDir === 'asc' ? diff : -diff;
    });
  }, [data, sortKey, sortDir]);

  const bestByCol = useMemo(() => {
    const map: Partial<Record<SortKey, number>> = {};
    if (!data || data.models.length === 0) return map;
    for (const col of COLUMNS) {
      const vals = data.models.map((m) => m[col.key]);
      map[col.key] = col.better === 'min' ? Math.min(...vals) : Math.max(...vals);
    }
    return map;
  }, [data]);

  const tco = useMemo(
    () =>
      calculateMoldovaTco({
        users,
        queriesPerDayPerUser: queriesPerDay,
        hardwareCostMdl,
        cloudPriceUsdPer1M: cloudPriceUsd,
        includeRoTokenTax: includeRoTax,
      }),
    [users, queriesPerDay, hardwareCostMdl, cloudPriceUsd, includeRoTax],
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-100">
            Reproducible Benchmarks & Moldova MDL Cost Calculator
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Audited model quality scorecard paired with a 3-year total cost of ownership comparison for Moldovan institutions.
          </p>
        </div>
        {data && (
          <div className="rounded border border-[#1E293B] bg-[#0F1623] px-2.5 py-1 font-mono text-[10px] text-slate-400">
            {data.reference_hardware}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Section 1: Sortable Scientific Scorecard */}
      <section className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Reproducible Scientific Scorecard
            </h2>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            Emerald highlight = best score per column · Click headers to sort
          </span>
        </div>

        <div className="overflow-x-auto rounded-md border border-[#1E293B] bg-[#0B0F17]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#1E293B] bg-[#0F1623]/70 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">Model</th>
                <th className="px-2.5 py-2.5 font-medium">Calibration</th>
                {COLUMNS.map((col) => {
                  const active = sortKey === col.key;
                  return (
                    <th key={col.key} className="px-2.5 py-2.5 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort(col)}
                        className={`inline-flex items-center gap-1 transition-colors hover:text-slate-100 ${
                          active ? 'text-sky-300' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        <span className="text-slate-600">
                          {col.better === 'min' ? '↓' : '↑'}
                        </span>
                        {active ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-sky-400" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-sky-400" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-35" />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]/70 font-mono text-[11px] tabular-nums">
              {sortedModels.map((model) => {
                const isRo = model.calibration !== 'en_baseline';
                return (
                  <tr
                    key={model.id}
                    className={`transition-colors hover:bg-[#0F1623] ${
                      isRo ? 'bg-emerald-500/[0.02]' : ''
                    }`}
                  >
                    <td className="px-3.5 py-2.5 font-sans">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-100">{model.name}</span>
                        <span className="rounded border border-[#1E293B] bg-[#0F1623] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                          {model.quant_type}
                        </span>
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          isRo
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {model.calibration}
                      </span>
                    </td>
                    {COLUMNS.map((col) => {
                      const val = model[col.key];
                      const isBest = bestByCol[col.key] === val;
                      return (
                        <td
                          key={col.key}
                          className={`px-2.5 py-2.5 text-right ${
                            isBest
                              ? 'font-semibold text-emerald-400'
                              : 'text-slate-300'
                          }`}
                        >
                          {col.format(val)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Pareto Scatter/Bar Chart + Cross-Task Specialization Matrix */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Model Size vs. Quality Frontier
            </h2>
            <div className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F17] p-0.5">
              <button
                type="button"
                onClick={() => setChartView('pareto_kl')}
                className={`rounded px-2 py-1 text-[10px] font-medium ${
                  chartView === 'pareto_kl'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Size vs RO KL-Div
              </button>
              <button
                type="button"
                onClick={() => setChartView('accuracy')}
                className={`rounded px-2 py-1 text-[10px] font-medium ${
                  chartView === 'accuracy'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                QA & Tool Accuracy
              </button>
            </div>
          </div>

          <div className="h-[260px] w-full">
            {data ? (
              chartView === 'pareto_kl' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 20, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis
                      type="number"
                      dataKey="size_mb"
                      name="Size"
                      unit=" MB"
                      domain={['dataMin - 100', 'dataMax + 100']}
                      tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      axisLine={{ stroke: '#1E293B' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="number"
                      dataKey="kl_div_ro"
                      name="RO KL-Div"
                      domain={[0, 'dataMax + 0.05']}
                      tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <ZAxis type="number" dataKey="tool_accuracy_pct" range={[100, 320]} />
                    <Tooltip content={<ParetoTooltip />} cursor={{ strokeDasharray: '3 3', stroke: '#334155' }} />
                    <Scatter name="Models" data={data.models}>
                      {data.models.map((entry) => (
                        <Cell
                          key={`dot-${entry.id}`}
                          fill={entry.calibration === 'en_baseline' ? '#64748B' : '#10B981'}
                        />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.models} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                    <XAxis
                      dataKey="quant_type"
                      tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      axisLine={{ stroke: '#1E293B' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                      width={40}
                      unit="%"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B0F17',
                        borderColor: '#1E293B',
                        fontSize: '11px',
                        fontFamily: 'JetBrains Mono',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'JetBrains Mono' }} />
                    <Bar dataKey="qa_accuracy_pct" name="QA Acc %" fill="#38BDF8" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="tool_accuracy_pct" name="Tool Acc %" fill="#10B981" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Loading benchmark charts…
              </div>
            )}
          </div>
          <p className="mt-1 font-mono text-[10px] text-slate-500">
            {chartView === 'pareto_kl'
              ? 'Lower-left is better (smaller footprint + lower Romanian KL-divergence). Green = RO-Quant calibrated · Bubble size = Tool accuracy.'
              : 'RO-Quant calibration delivers dramatic gains in structured tool-calling reliability and Moldovan QA.'}
          </p>
        </section>

        {/* Cross-Task Specialization Matrix */}
        <section className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-4 lg:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <Grid3X3 className="h-4 w-4 text-sky-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Cross-Task Specialization Matrix
            </h2>
          </div>

          <div className="overflow-x-auto rounded-md border border-[#1E293B] bg-[#0B0F17]">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[#1E293B] text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Calibration</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">General PPL↓</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Legal PPL↓</th>
                  <th className="px-3 py-2.5 text-right font-medium">Tool Acc↑</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/70 tabular-nums">
                {data?.cross_task_matrix.map((row) => {
                  const isBestLegal =
                    data.cross_task_matrix.every((x) => row.legal_ppl <= x.legal_ppl);
                  const isBestGeneral =
                    data.cross_task_matrix.every((x) => row.general_ppl <= x.general_ppl);
                  const isBestTool =
                    data.cross_task_matrix.every((x) => row.tool_acc_pct >= x.tool_acc_pct);
                  return (
                    <tr key={row.calibration} className="hover:bg-[#0F1623]">
                      <td className="px-3 py-2.5 text-slate-200">{row.calibration}</td>
                      <td
                        className={`px-2.5 py-2.5 text-right ${
                          isBestGeneral ? 'font-semibold text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        {row.general_ppl.toFixed(1)}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right ${
                          isBestLegal ? 'font-semibold text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        {row.legal_ppl.toFixed(1)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right ${
                          isBestTool ? 'font-semibold text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        {row.tool_acc_pct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Calibrating <span className="font-mono text-slate-300">imatrix</span> directly on Moldovan statutory text (<span className="font-mono text-sky-300">ro_legal</span>) yields the lowest legal perplexity, while <span className="font-mono text-emerald-300">ro_full</span> maximizes end-to-end Word/Excel/JSON tool accuracy across everyday tasks.
          </p>
        </section>
      </div>

      {/* Section 3: Moldova 3-Year TCO Calculator */}
      <section
        data-testid="tco-calculator-section"
        className="rounded-lg border border-emerald-500/25 bg-[#0F1623] p-4"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-emerald-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Interactive Moldova 3-Year TCO Calculator (MDL vs. Foreign Cloud API)
            </h2>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-[11px] text-amber-300">
            <input
              type="checkbox"
              checked={includeRoTax}
              onChange={(e) => setIncludeRoTax(e.target.checked)}
              className="h-3 w-3 accent-amber-400"
            />
            <span>Include +{Math.round((RO_TOKEN_TAX_MULTIPLIER - 1) * 100)}% RO Token Tax</span>
          </label>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Sliders */}
          <div className="space-y-4 rounded-md border border-[#1E293B] bg-[#0B0F17] p-4 lg:col-span-5">
            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <label htmlFor="tco-users" className="text-slate-300">
                  Employees / Students
                </label>
                <span className="font-mono font-semibold tabular-nums text-sky-300">
                  {users} users ({tco.nodesRequired} local PC{tco.nodesRequired > 1 ? 's' : ''})
                </span>
              </div>
              <input
                id="tco-users"
                type="range"
                min={5}
                max={500}
                step={5}
                value={users}
                onChange={(e) => setUsers(Number(e.target.value))}
                className="studio-slider"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600">
                <span>5</span>
                <span>500</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <label htmlFor="tco-qpd" className="text-slate-300">
                  Queries / Day / User
                </label>
                <span className="font-mono font-semibold tabular-nums text-sky-300">
                  {queriesPerDay} queries
                </span>
              </div>
              <input
                id="tco-qpd"
                type="range"
                min={5}
                max={100}
                step={5}
                value={queriesPerDay}
                onChange={(e) => setQueriesPerDay(Number(e.target.value))}
                className="studio-slider"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600">
                <span>5</span>
                <span>100</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <label htmlFor="tco-hw" className="text-slate-300">
                  Local Office PC Hardware Cost
                </label>
                <span className="font-mono font-semibold tabular-nums text-slate-100">
                  {formatMdl(hardwareCostMdl)}
                </span>
              </div>
              <input
                id="tco-hw"
                type="range"
                min={8000}
                max={20000}
                step={500}
                value={hardwareCostMdl}
                onChange={(e) => setHardwareCostMdl(Number(e.target.value))}
                className="studio-slider"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600">
                <span>8,000 MDL</span>
                <span>20,000 MDL</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <label htmlFor="tco-api" className="text-slate-300">
                  Cloud API Price (blended)
                </label>
                <span className="font-mono font-semibold tabular-nums text-amber-300">
                  ${cloudPriceUsd} / 1M tokens
                </span>
              </div>
              <input
                id="tco-api"
                type="range"
                min={3}
                max={15}
                step={1}
                value={cloudPriceUsd}
                onChange={(e) => setCloudPriceUsd(Number(e.target.value))}
                className="studio-slider"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600">
                <span>$3</span>
                <span>$15</span>
              </div>
            </div>

            <p className="border-t border-[#1E293B] pt-2.5 font-mono text-[10px] leading-relaxed text-slate-500">
              Assumptions: 1 USD = {USD_TO_MDL} MDL · Moldova electricity {MD_ELECTRICITY_MDL_PER_KWH} MDL/kWh · 1 local PC per {USERS_PER_LOCAL_NODE} staff · 252 work days/yr · ~{Math.round(tco.tokensPerQuery)} tok/query.
            </p>
          </div>

          {/* KPI Output Cards + 3-Year Bar Comparison */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-[#1E293B] bg-[#0B0F17] p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">
                  3-Yr Cloud Cost
                </div>
                <div
                  data-testid="tco-cloud-cost"
                  className="mt-1 font-mono text-sm font-semibold tabular-nums text-amber-300"
                >
                  {formatMdl(tco.threeYearCloudMdl)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                  {formatMdl(tco.monthlyCloudMdl)}/mo
                </div>
              </div>

              <div className="rounded-md border border-[#1E293B] bg-[#0B0F17] p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">
                  3-Yr Local Cost
                </div>
                <div
                  data-testid="tco-local-cost"
                  className="mt-1 font-mono text-sm font-semibold tabular-nums text-sky-300"
                >
                  {formatMdl(tco.threeYearLocalMdl)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                  HW + {formatMdl(tco.threeYearElectricityMdl)} kWh
                </div>
              </div>

              <div className="rounded-md border border-[#1E293B] bg-[#0B0F17] p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">
                  Break-Even
                </div>
                <div
                  data-testid="tco-breakeven"
                  className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100"
                >
                  {tco.breakEvenMonths !== null
                    ? `${tco.breakEvenMonths.toFixed(1)} mo`
                    : 'N/A'}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  {tco.nodesRequired} office PC{tco.nodesRequired > 1 ? 's' : ''}
                </div>
              </div>

              <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3">
                <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-emerald-400">
                  <TrendingDown className="h-3 w-3" />
                  <span>Total Savings</span>
                </div>
                <div
                  data-testid="tco-savings"
                  className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-300"
                >
                  {formatMdl(tco.threeYearSavingsMdl)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-emerald-400/80 tabular-nums">
                  {tco.savingsPct >= 0 ? `${tco.savingsPct.toFixed(0)}% lower TCO` : 'Cloud cheaper'}
                </div>
              </div>
            </div>

            <div className="h-[195px] rounded-md border border-[#1E293B] bg-[#0B0F17] p-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tco.yearlySeries} margin={{ top: 6, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis
                    dataKey="year"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    axisLine={{ stroke: '#1E293B' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                    width={62}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(value: number) => formatMdl(value)}
                    contentStyle={{
                      backgroundColor: '#0B0F17',
                      borderColor: '#1E293B',
                      fontSize: '11px',
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'JetBrains Mono' }} />
                  <Bar dataKey="cloudMdl" name="Cumulative Cloud API (MDL)" fill="#F59E0B" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="localMdl" name="Cumulative RO-Quant Local (MDL)" fill="#10B981" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
