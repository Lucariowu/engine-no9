import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Flame,
  Layers,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { getSensitivity, runTokenizerLab } from '../api/client';
import type {
  LayerSensitivityResponse,
  TokenizerLabResultEntry,
} from '../types/contracts';

type MetricMode = 'kurtosis' | 'delta_kl';

const DEFAULT_RO_SENTENCE =
  'Conform articolului 83 din Codul Fiscal al Republicii Moldova, contribuabilii depun declarația cu privire la impozitul pe venit până la 30 aprilie, cu respectarea strictă a normelor legale și a termenelor prevăzute.';
const DEFAULT_EN_SENTENCE =
  'Under Article 83 of the Tax Code of the Republic of Moldova, taxpayers file their annual income tax return by April 30, strictly complying with legal standards and prescribed deadlines.';

interface LayerTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: LayerSensitivityResponse['layers'][number];
  }>;
  metricMode: MetricMode;
}

function LayerTooltip({ active, payload, metricMode }: LayerTooltipProps) {
  if (!active || !payload?.length) return null;
  const entry = payload[0].payload;
  return (
    <div className="rounded-md border border-[#1E293B] bg-[#0B0F17]/95 p-3 font-mono text-[11px] shadow-xl">
      <div className="flex items-center justify-between gap-4 border-b border-[#1E293B] pb-1.5">
        <span className="font-semibold text-slate-100">{entry.tensor_name}</span>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
            entry.protected
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          {entry.protected ? `PROTECTED · ${entry.assigned_type.toUpperCase()}` : entry.assigned_type.toUpperCase()}
        </span>
      </div>
      <div className="mt-2 space-y-1 tabular-nums">
        {metricMode === 'kurtosis' ? (
          <>
            <div className="flex justify-between gap-6">
              <span className="text-slate-400">EN Kurtosis</span>
              <span className="text-slate-200">{entry.en_kurtosis.toFixed(2)}</span>
            </div>
            <div className="flex justify-between gap-6">
              <span className={entry.protected ? 'text-emerald-400' : 'text-sky-400'}>
                RO Kurtosis
              </span>
              <span className={entry.protected ? 'font-semibold text-emerald-300' : 'text-sky-300'}>
                {entry.ro_kurtosis.toFixed(2)}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-between gap-6">
              <span className="text-slate-400">ΔKL English</span>
              <span className="text-slate-200">{entry.delta_kl_en.toFixed(4)}</span>
            </div>
            <div className="flex justify-between gap-6">
              <span className={entry.protected ? 'text-emerald-400' : 'text-sky-400'}>
                ΔKL Romanian
              </span>
              <span className={entry.protected ? 'font-semibold text-emerald-300' : 'text-sky-300'}>
                {entry.delta_kl_ro.toFixed(4)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface TokenTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: TokenizerLabResultEntry;
  }>;
}

function TokenTooltip({ active, payload }: TokenTooltipProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-md border border-[#1E293B] bg-[#0B0F17]/95 p-3 font-mono text-[11px] shadow-xl">
      <div className="border-b border-[#1E293B] pb-1 font-semibold text-slate-100">
        {row.name}
      </div>
      <div className="mt-2 space-y-1 tabular-nums">
        <div className="flex justify-between gap-6">
          <span className="text-sky-400">RO Tokens</span>
          <span className="text-sky-200">{row.ro_tokens}</span>
        </div>
        {row.en_tokens !== null && (
          <div className="flex justify-between gap-6">
            <span className="text-slate-400">EN Tokens</span>
            <span className="text-slate-200">{row.en_tokens}</span>
          </div>
        )}
        <div className="flex justify-between gap-6">
          <span className="text-slate-400">RO Fertility</span>
          <span className="text-slate-200">{row.ro_fertility.toFixed(2)} tok/word</span>
        </div>
        {row.inflation_pct !== null && (
          <div className="flex justify-between gap-6">
            <span className="text-amber-400">RO Inflation</span>
            <span className="text-amber-300">+{row.inflation_pct.toFixed(1)}%</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function LabTab() {
  const [sensitivity, setSensitivity] = useState<LayerSensitivityResponse | null>(null);
  const [metricMode, setMetricMode] = useState<MetricMode>('kurtosis');
  const [sensError, setSensError] = useState<string | null>(null);

  const [textRo, setTextRo] = useState<string>(DEFAULT_RO_SENTENCE);
  const [textEn, setTextEn] = useState<string>(DEFAULT_EN_SENTENCE);
  const [tokenResults, setTokenResults] = useState<TokenizerLabResultEntry[]>([]);
  const [measuring, setMeasuring] = useState<boolean>(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await getSensitivity();
        if (active) setSensitivity(data);
      } catch (err) {
        if (active) {
          setSensError(err instanceof Error ? err.message : 'Failed to load sensitivity profile.');
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const measureTokens = useCallback(async (ro: string, en: string) => {
    if (!ro.trim()) {
      setTokenResults([]);
      return;
    }
    setMeasuring(true);
    setTokenError(null);
    try {
      const res = await runTokenizerLab({
        text_ro: ro.trim(),
        text_en: en.trim() ? en.trim() : null,
      });
      setTokenResults(res.results);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Tokenizer measurement failed.');
    } finally {
      setMeasuring(false);
    }
  }, []);

  // Debounced live update on input edits
  useEffect(() => {
    const timer = setTimeout(() => {
      void measureTokens(textRo, textEn);
    }, 350);
    return () => clearTimeout(timer);
  }, [textRo, textEn, measureTokens]);

  const protectedLayers = useMemo(
    () => sensitivity?.layers.filter((l) => l.protected) ?? [],
    [sensitivity],
  );

  const roKey = metricMode === 'kurtosis' ? 'ro_kurtosis' : 'delta_kl_ro';
  const enKey = metricMode === 'kurtosis' ? 'en_kurtosis' : 'delta_kl_en';

  const avgInflation = useMemo(() => {
    const valid = tokenResults.filter((r) => r.inflation_pct !== null);
    if (!valid.length) return null;
    const sum = valid.reduce((acc, r) => acc + (r.inflation_pct ?? 0), 0);
    return sum / valid.length;
  }, [tokenResults]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-100">
            Layer Sensitivity Heatmap & Live Romanian Token Tax Lab
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Scientific evidence for mixed-precision Romanian quantization and real-time tokenizer inflation measurement.
          </p>
        </div>
      </div>

      {/* Section 1: Layer Sensitivity Chart */}
      <section
        data-testid="sensitivity-section"
        className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-400" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Per-Layer Romanian vs. English Activation Sensitivity
              </h2>
              {sensitivity && (
                <span className="rounded border border-[#1E293B] bg-[#0B0F17] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  {sensitivity.model_name}
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Emerald bars indicate RO-critical layers pinned to Q5_K/Q6_K; slate/cyan bars are aggressively compressed.
            </p>
          </div>

          <div
            role="group"
            aria-label="Sensitivity metric selector"
            className="inline-flex rounded-md border border-[#1E293B] bg-[#0B0F17] p-0.5"
          >
            <button
              type="button"
              onClick={() => setMetricMode('kurtosis')}
              className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                metricMode === 'kurtosis'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Kurtosis (Outliers)
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('delta_kl')}
              className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                metricMode === 'delta_kl'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              ΔKL Divergence
            </button>
          </div>
        </div>

        {sensError && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>{sensError}</span>
          </div>
        )}

        {/* Recharts Grouped Bar Chart */}
        <div className="mt-4 h-[300px] w-full">
          {sensitivity ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sensitivity.layers}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="layer_idx"
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  axisLine={{ stroke: '#1E293B' }}
                  tickLine={false}
                  label={{
                    value: 'Transformer Layer Index',
                    position: 'insideBottom',
                    offset: -2,
                    fill: '#64748B',
                    fontSize: 10,
                  }}
                />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip content={<LayerTooltip metricMode={metricMode} />} cursor={{ fill: 'rgba(56,189,248,0.06)' }} />
                <Legend
                  wrapperStyle={{ fontSize: '11px', fontFamily: 'JetBrains Mono', paddingTop: '6px' }}
                />
                <Bar
                  dataKey={enKey}
                  name={metricMode === 'kurtosis' ? 'EN Kurtosis' : 'ΔKL English'}
                  fill="#475569"
                  radius={[2, 2, 0, 0]}
                />
                <Bar
                  dataKey={roKey}
                  name={metricMode === 'kurtosis' ? 'RO Kurtosis (Protected = Emerald)' : 'ΔKL Romanian (Protected = Emerald)'}
                  fill="#10B981"
                  radius={[2, 2, 0, 0]}
                >
                  {sensitivity.layers.map((layer) => (
                    <Cell
                      key={`cell-${layer.layer_idx}`}
                      fill={layer.protected ? '#10B981' : '#38BDF8'}
                      fillOpacity={layer.protected ? 0.95 : 0.65}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-[#1E293B] text-xs text-slate-500">
              Loading per-layer sensitivity profile…
            </div>
          )}
        </div>

        {/* Compact Heatmap Strip */}
        {sensitivity && (
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-500">
              <span>Protection Map ({protectedLayers.length}/{sensitivity.layers.length} layers pinned)</span>
              <span>Emerald = Q5_K/Q6_K · Slate = Compressed</span>
            </div>
            <div className="grid grid-cols-9 gap-1 sm:grid-cols-12 lg:flex lg:gap-1">
              {sensitivity.layers.map((layer) => (
                <div
                  key={`strip-${layer.layer_idx}`}
                  title={`${layer.tensor_name} → ${layer.assigned_type.toUpperCase()} (RO kurt: ${layer.ro_kurtosis}, ΔKL_ro: ${layer.delta_kl_ro})`}
                  className={`flex h-6 flex-1 items-center justify-center rounded-sm font-mono text-[9px] font-semibold ${
                    layer.protected
                      ? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                      : 'border border-[#1E293B] bg-[#0B0F17] text-slate-500'
                  }`}
                >
                  {layer.layer_idx}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Scientific Summary Callout */}
        <div className="mt-4 flex items-start gap-3 rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] p-3 text-xs">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div className="space-y-1 text-slate-300">
            <p className="font-semibold text-emerald-300">
              Why Standard English Quantization Damages Romanian
            </p>
            <p className="leading-relaxed text-slate-400">
              Romanian diacritics (<span className="font-mono text-slate-200">ă, â, î, ș, ț</span>), clitic pronouns, and Moldovan legal morphology trigger sharp activation outliers and higher <span className="font-mono text-sky-300">ΔKL_ro</span> drift in a concentrated subset of feed-forward layers. Standard English <span className="font-mono">imatrix</span> calibration compresses these layers blindly. RO-Quant pins{' '}
              <span className="font-mono text-emerald-300">
                layers [{protectedLayers.map((l) => l.layer_idx).join(', ')}]
              </span>{' '}
              to <span className="font-mono text-emerald-300">Q5_K/Q6_K</span> while aggressively compressing insensitive layers — preserving legal accuracy in a sub-1.5 GB footprint.
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Interactive Romanian Token Tax Lab */}
      <section
        data-testid="tokenizer-lab-section"
        className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-sky-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Live Romanian Token Tax Lab
            </h2>
          </div>
          {avgInflation !== null && (
            <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-300">
              Avg RO Token Tax: +{avgInflation.toFixed(1)}%
            </span>
          )}
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div>
            <label
              htmlFor="ro-sample-input"
              className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-sky-400"
            >
              Romanian Sentence (live editable)
            </label>
            <textarea
              id="ro-sample-input"
              value={textRo}
              onChange={(e) => setTextRo(e.target.value)}
              rows={3}
              placeholder="Scrieți orice propoziție în limba română..."
              className="w-full resize-none rounded-md border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs leading-relaxed text-slate-100 placeholder-slate-600 outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label
              htmlFor="en-sample-input"
              className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
            >
              Equivalent English Sentence (for % inflation)
            </label>
            <textarea
              id="en-sample-input"
              value={textEn}
              onChange={(e) => setTextEn(e.target.value)}
              rows={3}
              placeholder="Optional English equivalent..."
              className="w-full resize-none rounded-md border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs leading-relaxed text-slate-100 placeholder-slate-600 outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-slate-500">
            Judges can test any Romanian sentence live — diacritics and legal terms directly expose tokenizer fragmentation.
          </span>
          <button
            type="button"
            onClick={() => void measureTokens(textRo, textEn)}
            disabled={measuring || !textRo.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${measuring ? 'animate-spin' : ''}`} />
            <span>{measuring ? 'Measuring…' : 'Measure Token Tax'}</span>
          </button>
        </div>

        {tokenError && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>{tokenError}</span>
          </div>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-12">
          {/* Horizontal Bar Chart */}
          <div className="h-[260px] rounded-md border border-[#1E293B] bg-[#0B0F17] p-3 lg:col-span-7">
            {tokenResults.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={tokenResults}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                    axisLine={{ stroke: '#1E293B' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={145}
                    tick={{ fill: '#CBD5E1', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<TokenTooltip />} cursor={{ fill: 'rgba(56,189,248,0.06)' }} />
                  <Legend wrapperStyle={{ fontSize: '10px', fontFamily: 'JetBrains Mono' }} />
                  <Bar
                    dataKey="en_tokens"
                    name="EN Tokens"
                    fill="#475569"
                    radius={[0, 3, 3, 0]}
                    barSize={10}
                  />
                  <Bar
                    dataKey="ro_tokens"
                    name="RO Tokens"
                    fill="#38BDF8"
                    radius={[0, 3, 3, 0]}
                    barSize={10}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Enter a Romanian sentence to compare open tokenizers.
              </div>
            )}
          </div>

          {/* Exact Metrics Table */}
          <div className="overflow-x-auto rounded-md border border-[#1E293B] bg-[#0B0F17] lg:col-span-5">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[#1E293B] text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Tokenizer</th>
                  <th className="px-2 py-2 text-right font-medium">RO</th>
                  <th className="px-2 py-2 text-right font-medium">EN</th>
                  <th className="px-2 py-2 text-right font-medium">Fert.</th>
                  <th className="px-3 py-2 text-right font-medium">Tax %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/70 tabular-nums">
                {tokenResults.map((row) => (
                  <tr key={row.name} className="hover:bg-[#0F1623]">
                    <td className="px-3 py-2 text-slate-200">{row.name}</td>
                    <td className="px-2 py-2 text-right text-sky-300">{row.ro_tokens}</td>
                    <td className="px-2 py-2 text-right text-slate-400">
                      {row.en_tokens ?? '—'}
                    </td>
                    <td className="px-2 py-2 text-right text-slate-300">
                      {row.ro_fertility.toFixed(2)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        row.inflation_pct === null
                          ? 'text-slate-500'
                          : row.inflation_pct > 55
                            ? 'text-amber-400'
                            : row.inflation_pct > 30
                              ? 'text-sky-300'
                              : 'text-emerald-400'
                      }`}
                    >
                      {row.inflation_pct !== null ? `+${row.inflation_pct.toFixed(1)}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
