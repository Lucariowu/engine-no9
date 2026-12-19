import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Gauge,
  HardDrive,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  deleteSource,
  getModels,
  getSources,
  importSourceText,
  runArena,
  uploadSourceFile,
} from '../api/client';
import type {
  ArenaResult,
  ArenaRunResponse,
  ModelItem,
  SourceItem,
  ToolCall,
} from '../types/contracts';

interface ScenarioPreset {
  id: string;
  label: string;
  tag: string;
  prompt: string;
  enableTools: boolean;
}

const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'legal-doc-gen',
    label: 'Legal Document Gen',
    tag: '.docx + .xlsx',
    prompt:
      'Pe baza articolului 83 din Codul Fiscal RM, generează un fișier Word (.docx) cu o cerere oficială și un Excel (.xlsx) cu termenele și amenzile în MDL.',
    enableTools: true,
  },
  {
    id: 'legal-extract',
    label: 'Structured Legal Extract',
    tag: 'legis.md JSON',
    prompt:
      'Extrage obligațiile, termenele și sancțiunile din acest extras legis.md într-un fișier JSON structurat.',
    enableTools: true,
  },
  {
    id: 'diacritic-less',
    label: 'Diacritic-less Citizen Query',
    tag: 'RO Robustness',
    prompt:
      'explica pe intelesul tuturor care sunt conditiile de concediu anual conform codului muncii al RM',
    enableTools: false,
  },
];

function getToolIcon(name: string) {
  if (name.includes('docx')) return FileText;
  if (name.includes('xlsx')) return FileSpreadsheet;
  return FileCode2;
}

function getFileExtension(filename: string | null): string {
  if (!filename) return 'FILE';
  const parts = filename.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : 'FILE';
}

function ToolCallCard({ tool }: { tool: ToolCall }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = getToolIcon(tool.name);
  const isSuccess = tool.status === 'success';

  return (
    <div
      className={`rounded-md border p-3 transition-colors ${
        isSuccess
          ? 'border-[#1E293B] bg-[#0B0F17]'
          : 'border-amber-500/30 bg-amber-500/5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border ${
              isSuccess
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-xs font-medium text-slate-200">
                {tool.name}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                  isSuccess
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-amber-500/15 text-amber-400'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="h-2.5 w-2.5" />
                ) : (
                  <XCircle className="h-2.5 w-2.5" />
                )}
                {tool.status}
              </span>
            </div>
            {tool.output_file && (
              <p className="truncate font-mono text-[11px] text-slate-500">
                {tool.output_file}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded border border-[#1E293B] bg-[#0F1623] px-2 py-1 text-[11px] text-slate-400 transition-colors hover:text-slate-200"
          >
            {expanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            <span>Args</span>
          </button>

          {tool.download_url && isSuccess && (
            <a
              href={tool.download_url}
              download={tool.output_file ?? undefined}
              className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/25"
            >
              <Download className="h-3 w-3" />
              <span>Download {getFileExtension(tool.output_file)}</span>
            </a>
          )}
        </div>
      </div>

      {expanded && (
        <pre className="mt-2.5 max-h-48 overflow-auto rounded border border-[#1E293B] bg-[#070A10] p-2.5 font-mono text-[11px] leading-relaxed text-slate-300">
          {JSON.stringify(tool.arguments, null, 2)}
        </pre>
      )}
    </div>
  );
}

interface ResultColumnProps {
  label: string;
  variant: 'baseline' | 'sovereign';
  result: ArenaResult | null;
  comparison?: ArenaResult | null;
  loading: boolean;
}

function ResultColumn({ label, variant, result, comparison, loading }: ResultColumnProps) {
  const isSovereign = variant === 'sovereign';
  const speedDeltaPct =
    result &&
    comparison &&
    comparison.ro_words_per_sec > 0 &&
    !result.error &&
    !comparison.error
      ? Math.round(((result.ro_words_per_sec - comparison.ro_words_per_sec) / comparison.ro_words_per_sec) * 100)
      : null;

  const latencyDeltaPct =
    result && comparison && comparison.latency_ms > 0 && !result.error && !comparison.error
      ? Math.round(((comparison.latency_ms - result.latency_ms) / comparison.latency_ms) * 100)
      : null;

  return (
    <section
      data-testid={`arena-column-${variant}`}
      className={`flex flex-col rounded-lg border bg-[#0F1623] ${
        isSovereign ? 'border-emerald-500/35' : 'border-[#1E293B]'
      }`}
    >
      {/* Column Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
              isSovereign
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-slate-800 text-slate-300 border border-[#1E293B]'
            }`}
          >
            {label}
          </span>
          <h3 className="truncate text-sm font-semibold text-slate-100">
            {result ? result.model_name : 'Waiting for run'}
          </h3>
        </div>

        {isSovereign && speedDeltaPct !== null && speedDeltaPct > 0 && (
          <span
            data-testid="speed-delta-badge"
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300"
          >
            <Zap className="h-3 w-3" />
            +{speedDeltaPct}% faster
          </span>
        )}
      </div>

      {/* Live Metric Pills */}
      <div className="grid grid-cols-3 gap-2 border-b border-[#1E293B] bg-[#0B0F17]/60 px-4 py-3">
        <div className="rounded border border-[#1E293B] bg-[#0F1623] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
            <Gauge className="h-3 w-3 text-sky-400" />
            <span>RO Words/s</span>
          </div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-sky-300">
            {loading ? '—' : result ? result.ro_words_per_sec.toFixed(1) : '—'}
          </div>
        </div>

        <div className="rounded border border-[#1E293B] bg-[#0F1623] px-2.5 py-2">
          <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-slate-400" />
              Latency
            </span>
            {isSovereign && latencyDeltaPct !== null && latencyDeltaPct > 0 && (
              <span className="font-mono text-[10px] text-emerald-400">-{latencyDeltaPct}%</span>
            )}
          </div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-100">
            {loading ? '—' : result ? `${result.latency_ms.toLocaleString()} ms` : '—'}
          </div>
        </div>

        <div className="rounded border border-[#1E293B] bg-[#0F1623] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
            <HardDrive className="h-3 w-3 text-emerald-400" />
            <span>RAM</span>
          </div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-100">
            {loading ? '—' : result ? `${Math.round(result.ram_mb)} MB` : '—'}
          </div>
        </div>
      </div>

      {/* Output Body */}
      <div className="flex-1 p-4">
        {loading ? (
          <div className="space-y-2.5 py-4">
            <div className="h-3 w-3/4 animate-pulse rounded bg-slate-800" />
            <div className="h-3 w-full animate-pulse rounded bg-slate-800" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-slate-800" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-slate-800" />
          </div>
        ) : result?.error ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-300">Inference Error</p>
              <p className="mt-1 font-mono text-[11px] text-amber-100/90">{result.error}</p>
            </div>
          </div>
        ) : result ? (
          <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-slate-200">
            {result.text}
          </div>
        ) : (
          <div className="flex h-32 items-center justify-center rounded-md border border-dashed border-[#1E293B] text-xs text-slate-500">
            Select a scenario preset and click Run Comparison
          </div>
        )}
      </div>

      {/* Tool Calls & File Downloads Panel */}
      {!loading && result && result.tool_calls.length > 0 && (
        <div className="border-t border-[#1E293B] bg-[#0B0F17]/40 px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Wrench className="h-3 w-3 text-sky-400" />
              Executed Tool Calls & File Downloads
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {result.tool_calls.filter((t) => t.status === 'success').length}/{result.tool_calls.length} OK
            </span>
          </div>
          <div className="space-y-2">
            {result.tool_calls.map((tool, idx) => (
              <ToolCallCard key={`${tool.name}-${idx}`} tool={tool} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function ArenaTab() {
  const [models, setModels] = useState<ModelItem[]>([]);
  const [modelAId, setModelAId] = useState<string>('');
  const [modelBId, setModelBId] = useState<string>('');
  const [activePresetId, setActivePresetId] = useState<string>(SCENARIO_PRESETS[0].id);
  const [prompt, setPrompt] = useState<string>(SCENARIO_PRESETS[0].prompt);
  const [enableTools, setEnableTools] = useState<boolean>(true);
  const [enableSpeculative, setEnableSpeculative] = useState<boolean>(true);
  const [running, setRunning] = useState<boolean>(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [response, setResponse] = useState<ArenaRunResponse | null>(null);

  // Offline Reference Sources (RAG)
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [useSources, setUseSources] = useState<boolean>(true);
  const [showPasteSource, setShowPasteSource] = useState<boolean>(false);
  const [pasteName, setPasteName] = useState<string>('');
  const [pasteText, setPasteText] = useState<string>('');
  const [sourceBusy, setSourceBusy] = useState<boolean>(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    const loadModels = async () => {
      const data = await getModels();
      if (!active) return;
      setModels(data.models);
      if (data.models.length > 0) {
        const baseline =
          data.models.find((m) => m.calibration === 'en_baseline') ?? data.models[0];
        const roQuant =
          data.models.find((m) => m.calibration === 'ro_full' || m.calibration === 'ro_legal') ??
          data.models[Math.min(1, data.models.length - 1)];
        setModelAId((prev) => prev || baseline.id);
        setModelBId((prev) => prev || roQuant.id);
      }
    };
    const loadSources = async () => {
      const data = await getSources();
      if (!active) return;
      setSources(data.sources);
      setSelectedSourceIds(data.sources.map((s) => s.id));
    };
    void loadModels();
    void loadSources();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleSource = (id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleUploadFile = async (file: File | null) => {
    if (!file) return;
    setSourceBusy(true);
    setSourceError(null);
    try {
      const created = await uploadSourceFile(file);
      setSources((prev) => [
        ...prev.filter((s) => s.builtin),
        created,
        ...prev.filter((s) => !s.builtin && s.id !== created.id),
      ]);
      setSelectedSourceIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      setUseSources(true);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Failed to import file source.');
    } finally {
      setSourceBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImportText = async () => {
    if (!pasteText.trim()) return;
    setSourceBusy(true);
    setSourceError(null);
    try {
      const created = await importSourceText(
        pasteName.trim() || 'nota_importata.txt',
        pasteText.trim(),
      );
      setSources((prev) => [
        ...prev.filter((s) => s.builtin),
        created,
        ...prev.filter((s) => !s.builtin && s.id !== created.id),
      ]);
      setSelectedSourceIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      setPasteName('');
      setPasteText('');
      setShowPasteSource(false);
      setUseSources(true);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Failed to import text source.');
    } finally {
      setSourceBusy(false);
    }
  };

  const handleDeleteSource = async (id: string) => {
    setSourceBusy(true);
    setSourceError(null);
    try {
      await deleteSource(id);
      setSources((prev) => prev.filter((s) => s.id !== id));
      setSelectedSourceIds((prev) => prev.filter((sid) => sid !== id));
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Failed to delete source.');
    } finally {
      setSourceBusy(false);
    }
  };

  const handleSelectPreset = (preset: ScenarioPreset) => {
    setActivePresetId(preset.id);
    setPrompt(preset.prompt);
    setEnableTools(preset.enableTools);
  };

  const handleRun = async () => {
    if (!prompt.trim() || !modelAId || !modelBId) return;
    setRunning(true);
    setRunError(null);
    try {
      const res = await runArena({
        prompt: prompt.trim(),
        model_a_id: modelAId,
        model_b_id: modelBId,
        enable_tools: enableTools,
        enable_speculative: enableSpeculative,
        use_sources: useSources && selectedSourceIds.length > 0,
        source_ids: useSources ? selectedSourceIds : null,
      });
      setResponse(res);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Failed to run arena comparison.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-100">
            Live Side-by-Side Sovereign Action Arena
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Compare English-quantized baselines against RO-Quant compiled models on real Moldovan legal & citizen workflows.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>Zero external API calls · Local artifact streaming</span>
        </div>
      </div>

      {/* Top Control Strip */}
      <div className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-4">
        <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
          {/* Model A */}
          <div className="lg:col-span-3">
            <label
              htmlFor="model-a-select"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400"
            >
              Model A (Baseline)
            </label>
            <select
              id="model-a-select"
              value={modelAId}
              onChange={(e) => setModelAId(e.target.value)}
              className="w-full rounded-md border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 outline-none focus:border-sky-400"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {Math.round(m.size_mb)} MB
                </option>
              ))}
            </select>
          </div>

          {/* Model B */}
          <div className="lg:col-span-3">
            <label
              htmlFor="model-b-select"
              className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-emerald-400"
            >
              Model B (RO-Quant Compiled)
            </label>
            <select
              id="model-b-select"
              value={modelBId}
              onChange={(e) => setModelBId(e.target.value)}
              className="w-full rounded-md border border-emerald-500/35 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {Math.round(m.size_mb)} MB
                </option>
              ))}
            </select>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap items-center gap-3 lg:col-span-4">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs text-slate-300 transition-colors hover:border-slate-600">
              <input
                type="checkbox"
                checked={enableTools}
                onChange={(e) => setEnableTools(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              <span>Offline File-Gen Tools</span>
              <span className="font-mono text-[10px] text-slate-500">.docx/.xlsx/.json</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs text-slate-300 transition-colors hover:border-slate-600">
              <input
                type="checkbox"
                checked={enableSpeculative}
                onChange={(e) => setEnableSpeculative(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-400"
              />
              <span>RO Speculative Speedup</span>
            </label>
          </div>

          {/* Run Button */}
          <div className="lg:col-span-2 lg:flex lg:justify-end">
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={running || !prompt.trim() || !modelAId || !modelBId}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 lg:w-auto"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{running ? 'Running…' : 'Run Comparison'}</span>
            </button>
          </div>
        </div>

        {/* Scenario Presets + Prompt Input */}
        <div className="mt-4 border-t border-[#1E293B] pt-4">
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
              <Sparkles className="h-3 w-3 text-sky-400" />
              Moldovan Scenarios
            </span>
            {SCENARIO_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-sky-400/50 bg-sky-400/15 text-sky-300'
                      : 'border-[#1E293B] bg-[#0B0F17] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  <span>{preset.label}</span>
                  <span className="font-mono text-[10px] opacity-75">{preset.tag}</span>
                </button>
              );
            })}
          </div>

          <textarea
            aria-label="Romanian scenario prompt"
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              setActivePresetId('');
            }}
            rows={2}
            placeholder="Introduceți o cerință în limba română (cu sau fără diacritice)..."
            className="w-full resize-none rounded-md border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder-slate-600 outline-none focus:border-sky-400"
          />
        </div>

        {/* Reference Sources (Offline RAG) */}
        <div className="mt-4 border-t border-[#1E293B] pt-4" data-testid="sources-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={useSources}
                  onChange={(e) => setUseSources(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-500"
                />
                <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
                <span>Reference Sources (Offline RAG)</span>
              </label>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                {selectedSourceIds.length}/{sources.length} active
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.docx,.pdf,.json"
                aria-label="Import source file"
                className="hidden"
                onChange={(e) => void handleUploadFile(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                disabled={sourceBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1E293B] bg-[#0B0F17] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-sky-300 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import File</span>
                <span className="font-mono text-[10px] text-slate-500">.txt/.md/.docx/.pdf</span>
              </button>
              <button
                type="button"
                disabled={sourceBusy}
                onClick={() => setShowPasteSource((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1E293B] bg-[#0B0F17] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-emerald-400/50 hover:text-emerald-300 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Paste Text</span>
              </button>
            </div>
          </div>

          {sourceError && (
            <div
              role="alert"
              className="mt-2.5 flex items-center gap-2 rounded border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{sourceError}</span>
            </div>
          )}

          {showPasteSource && (
            <div className="mt-3 space-y-2 rounded-md border border-[#1E293B] bg-[#0B0F17] p-3">
              <input
                type="text"
                value={pasteName}
                onChange={(e) => setPasteName(e.target.value)}
                placeholder="Numele sursei (ex: Contract_Furnizor.txt, Codul_Fiscal_Art83.txt)"
                className="w-full rounded border border-[#1E293B] bg-[#0F1623] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-400"
              />
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={3}
                placeholder="Lipiți textul oficial, extrasul de lege, factura sau notele de lucru în limba română..."
                className="w-full resize-y rounded border border-[#1E293B] bg-[#0F1623] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteSource(false)}
                  className="rounded border border-[#1E293B] px-2.5 py-1 text-[11px] text-slate-400 hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sourceBusy || !pasteText.trim()}
                  onClick={() => void handleImportText()}
                  className="inline-flex items-center gap-1 rounded bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Source</span>
                </button>
              </div>
            </div>
          )}

          {sources.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {sources.map((src) => {
                const active = selectedSourceIds.includes(src.id);
                return (
                  <div
                    key={src.id}
                    className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                      active && useSources
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-[#1E293B] bg-[#0B0F17] text-slate-400'
                    }`}
                  >
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => handleToggleSource(src.id)}
                        className="h-3 w-3 accent-emerald-500"
                      />
                      <span className="max-w-[180px] truncate font-medium">{src.name}</span>
                      <span className="font-mono text-[10px] opacity-70">
                        {src.chunks}ch
                      </span>
                    </label>
                    {!src.builtin && (
                      <button
                        type="button"
                        aria-label={`Remove source ${src.name}`}
                        onClick={() => void handleDeleteSource(src.id)}
                        className="rounded-full p-0.5 text-slate-500 transition-colors hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Global Run Error */}
      {runError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <span>{runError}</span>
        </div>
      )}

      {/* Split-Screen Execution Cards */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ResultColumn
          label="Model A · Baseline"
          variant="baseline"
          result={response?.model_a ?? null}
          comparison={response?.model_b ?? null}
          loading={running}
        />
        <ResultColumn
          label="Model B · RO-Quant"
          variant="sovereign"
          result={response?.model_b ?? null}
          comparison={response?.model_a ?? null}
          loading={running}
        />
      </div>
    </div>
  );
}
