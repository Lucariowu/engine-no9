import { type DragEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  FileText,
  Flame,
  KeyRound,
  Lock,
  Play,
  Search,
  ShieldCheck,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import { getCompileJob, runPreflight, startCompile } from '../api/client';
import type {
  CompileJobResponse,
  HFPreflightResponse,
  PresetCorpus,
  QuantTarget,
} from '../types/contracts';

const REPO_CHIPS = [
  'Qwen/Qwen2.5-3B-Instruct',
  'Qwen/Qwen2.5-0.5B-Instruct',
  'Qwen/Qwen2.5-7B-Instruct',
  'OpenLLM-Ro/RoLlama3-8b-Instruct',
  'meta-llama/Llama-3.2-3B-Instruct',
];

const CORPUS_PRESETS: { id: PresetCorpus; label: string; desc: string }[] = [
  { id: 'ro_general', label: 'RO-General', desc: 'Moldovan news, wiki & diacritics' },
  { id: 'ro_legal', label: 'legis.md Legal', desc: 'Fiscal, Labor & Civil codes RM' },
  { id: 'ro_full', label: 'RO-Full + Tools', desc: 'Balanced legal + JSON/.docx calls' },
];

const QUANT_TARGETS: { id: QuantTarget; desc: string }[] = [
  { id: 'IQ2_M', desc: 'Ultra-compact · 2.7 bpw' },
  { id: 'IQ3_XXS', desc: 'Balanced default · 3.06 bpw' },
  { id: 'IQ3_M', desc: 'Higher fidelity · 3.5 bpw' },
  { id: 'Q4_K_M', desc: 'Reference 4-bit · 4.8 bpw' },
];

const TARGET_RAM_GB = 15.0;

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for non-HTTPS / headless environments
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="inline-flex items-center gap-1 rounded border border-[#1E293B] bg-[#0B0F17] px-2 py-1 font-mono text-[10px] text-slate-300 transition-colors hover:border-slate-600 hover:text-slate-100"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-emerald-400" />
          <span className="text-emerald-400">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

export function CompilerTab() {
  // Preflight state
  const [repoId, setRepoId] = useState<string>(REPO_CHIPS[0]);
  const [showToken, setShowToken] = useState<boolean>(false);
  const [hfToken, setHfToken] = useState<string>('');
  const [inspecting, setInspecting] = useState<boolean>(false);
  const [preflight, setPreflight] = useState<HFPreflightResponse | null>(null);
  const [preflightError, setPreflightError] = useState<string | null>(null);

  // Compiler config state
  const [presetCorpus, setPresetCorpus] = useState<PresetCorpus>('ro_full');
  const [customText, setCustomText] = useState<string>('');
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [targetQuant, setTargetQuant] = useState<QuantTarget>('IQ3_XXS');
  const [dynamicMixedPrecision, setDynamicMixedPrecision] = useState<boolean>(true);
  const [enableNgramCache, setEnableNgramCache] = useState<boolean>(true);
  const [dragActive, setDragActive] = useState<boolean>(false);

  // Job runner state
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [job, setJob] = useState<CompileJobResponse | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [modelfileOpen, setModelfileOpen] = useState<boolean>(true);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopPolling();
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [job?.logs.length]);

  const handleInspect = async (overrideRepo?: string) => {
    const target = (overrideRepo ?? repoId).trim();
    if (!target) return;
    setInspecting(true);
    setPreflightError(null);
    try {
      const data = await runPreflight({
        repo_id: target,
        hf_token: hfToken.trim() ? hfToken.trim() : null,
      });
      setPreflight(data);
    } catch (err) {
      setPreflightError(err instanceof Error ? err.message : 'Preflight inspection failed.');
    } finally {
      setInspecting(false);
    }
  };

  const handleFileRead = (file: File) => {
    setCustomFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileRead(file);
  };

  const pollJob = (jobId: string) => {
    stopPolling();
    const fetchOnce = async () => {
      try {
        const next = await getCompileJob(jobId);
        setJob(next);
        if (next.status === 'completed' || next.status === 'failed') {
          stopPolling();
        }
      } catch (err) {
        setCompileError(err instanceof Error ? err.message : 'Failed to poll compilation job.');
        stopPolling();
      }
    };
    void fetchOnce();
    pollTimerRef.current = setInterval(() => {
      void fetchOnce();
    }, 1000);
  };

  const handleCompile = async () => {
    if (!repoId.trim()) return;
    setSubmitting(true);
    setCompileError(null);
    stopPolling();
    try {
      const created = await startCompile({
        repo_id: repoId.trim(),
        preset_corpus: presetCorpus,
        custom_text: customText.trim() ? customText.trim() : null,
        target_quant: targetQuant,
        dynamic_mixed_precision: dynamicMixedPrecision,
        enable_ngram_cache: enableNgramCache,
      });
      pollJob(created.job_id);
    } catch (err) {
      setCompileError(err instanceof Error ? err.message : 'Failed to start compilation job.');
    } finally {
      setSubmitting(false);
    }
  };

  const estSelectedGb = preflight ? preflight.est_quant_gb[targetQuant] : null;
  const ramFitPct = estSelectedGb !== null ? Math.min(100, Math.round(((estSelectedGb + 2.2) / TARGET_RAM_GB) * 100)) : 0;

  const isCompiling = job?.status === 'queued' || job?.status === 'running';
  const recipeCommand = job ? `llama-quantize ${job.recipe_flags.join(' ')}` : '';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-100">
            Hugging Face Preflight & Sovereign Model Compiler
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Inspect licensing, Romanian token tax, and 15 GB laptop fit before compiling mixed-precision GGUF artifacts.
          </p>
        </div>
      </div>

      {/* Section 1: HF Preflight Panel */}
      <section className="rounded-lg border border-[#1E293B] bg-[#0F1623] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            1. Hugging Face Repo Preflight
          </h2>
          <button
            type="button"
            onClick={() => setShowToken((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded border border-[#1E293B] bg-[#0B0F17] px-2.5 py-1 text-[11px] text-slate-400 transition-colors hover:text-slate-200"
          >
            <KeyRound className="h-3 w-3" />
            <span>{showToken ? 'Hide HF_TOKEN' : 'Optional HF_TOKEN'}</span>
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              aria-label="Hugging Face repository ID"
              value={repoId}
              onChange={(e) => setRepoId(e.target.value)}
              placeholder="e.g. Qwen/Qwen2.5-3B-Instruct"
              className="w-full rounded-md border border-[#1E293B] bg-[#0B0F17] py-2 pl-9 pr-3 font-mono text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-sky-400"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleInspect()}
            disabled={inspecting || !repoId.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{inspecting ? 'Inspecting…' : 'Inspect Repo'}</span>
          </button>
        </div>

        {/* 1-click repo chips */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {REPO_CHIPS.map((chip) => {
            const active = repoId === chip;
            return (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setRepoId(chip);
                  void handleInspect(chip);
                }}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors ${
                  active
                    ? 'border-sky-400/50 bg-sky-400/15 text-sky-300'
                    : 'border-[#1E293B] bg-[#0B0F17] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                {chip}
              </button>
            );
          })}
        </div>

        {/* Collapsible HF Token input */}
        {showToken && (
          <div className="mt-3 rounded-md border border-[#1E293B] bg-[#0B0F17] p-3">
            <label
              htmlFor="hf-token-input"
              className="mb-1 block text-[11px] font-medium text-slate-400"
            >
              HF_TOKEN (used only in-memory for gated repos; never persisted)
            </label>
            <input
              id="hf-token-input"
              type="password"
              value={hfToken}
              onChange={(e) => setHfToken(e.target.value)}
              placeholder="hf_••••••••••••••••••••••••"
              className="w-full rounded border border-[#1E293B] bg-[#0F1623] px-3 py-1.5 font-mono text-xs text-slate-200 placeholder-slate-600 outline-none focus:border-amber-400"
            />
          </div>
        )}

        {preflightError && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>{preflightError}</span>
          </div>
        )}

        {/* Sovereignty & Compatibility Card */}
        {preflight && (
          <div
            data-testid="preflight-card"
            className={`mt-4 rounded-lg border p-4 ${
              preflight.sovereignty_tier === 'sovereign'
                ? 'border-emerald-500/30 bg-[#0B0F17]'
                : preflight.sovereignty_tier === 'gated'
                  ? 'border-amber-500/35 bg-amber-500/[0.04]'
                  : 'border-[#1E293B] bg-[#0B0F17]'
            }`}
          >
            {/* Badges Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-slate-100">
                  {preflight.repo_id}
                </span>
                <span
                  data-testid="sovereignty-badge"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    preflight.sovereignty_tier === 'sovereign'
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                      : preflight.sovereignty_tier === 'gated'
                        ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                        : 'border-slate-700 bg-slate-800 text-slate-300'
                  }`}
                >
                  {preflight.sovereignty_tier === 'sovereign' ? (
                    <ShieldCheck className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  {preflight.license} —{' '}
                  {preflight.sovereignty_tier === 'sovereign'
                    ? 'Sovereign'
                    : preflight.sovereignty_tier === 'gated'
                      ? 'Gated'
                      : 'Review'}
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-[#1E293B] bg-[#0F1623] px-2 py-0.5 font-mono text-[11px] text-slate-300">
                  <Cpu className="h-3 w-3 text-sky-400" />
                  {preflight.architecture}
                </span>
                <span className="rounded border border-[#1E293B] bg-[#0F1623] px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                  {preflight.params_b.toFixed(2)}B · F16 {preflight.est_f16_gb.toFixed(2)} GB
                </span>
              </div>

              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                  preflight.fits_local_ram
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-amber-500/15 text-amber-400'
                }`}
              >
                {preflight.fits_local_ram ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Fits 15 GB Laptop
                  </>
                ) : (
                  <>
                    <XCircle className="h-3.5 w-3.5" />
                    Exceeds 15 GB RAM
                  </>
                )}
              </span>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              {/* Hardware Fit Gauge */}
              <div className="rounded-md border border-[#1E293B] bg-[#0F1623] p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="uppercase tracking-wider text-slate-500">Hardware Fit Gauge</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {estSelectedGb !== null ? `~${(estSelectedGb + 2.2).toFixed(1)}` : '—'} / {TARGET_RAM_GB} GB
                  </span>
                </div>
                <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-[#1E293B]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      ramFitPct > 85 ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${ramFitPct}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  Includes {targetQuant} weights ({estSelectedGb?.toFixed(2)} GB) + 2.2 GB KV cache & office tools headroom.
                </p>
              </div>

              {/* Quantized Size Matrix */}
              <div className="rounded-md border border-[#1E293B] bg-[#0F1623] p-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-500">
                  Quantized Size Matrix
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {(Object.entries(preflight.est_quant_gb) as [QuantTarget, number][]).map(
                    ([q, gb]) => {
                      const selected = q === targetQuant;
                      return (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setTargetQuant(q)}
                          className={`rounded border p-2 text-center transition-colors ${
                            selected
                              ? 'border-sky-400/60 bg-sky-400/15'
                              : 'border-[#1E293B] bg-[#0B0F17] hover:border-slate-600'
                          }`}
                        >
                          <div className="font-mono text-[10px] text-slate-400">{q}</div>
                          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-100">
                            {gb.toFixed(2)}
                          </div>
                          <div className="font-mono text-[9px] text-slate-500">GB</div>
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              {/* Romanian Token Tax Meter */}
              <div className="rounded-md border border-[#1E293B] bg-[#0F1623] p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 uppercase tracking-wider text-slate-500">
                    <Flame className="h-3 w-3 text-sky-400" />
                    RO Token Tax
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      preflight.ro_token_tax.rating === 'good'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : preflight.ro_token_tax.rating === 'moderate'
                          ? 'bg-sky-500/15 text-sky-300'
                          : 'bg-amber-500/15 text-amber-400'
                    }`}
                  >
                    {preflight.ro_token_tax.rating}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-xl font-semibold tabular-nums text-sky-300">
                    +{preflight.ro_token_tax.inflation_pct.toFixed(1)}%
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    fertility {preflight.ro_token_tax.fertility_ratio.toFixed(2)} tok/word
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  RO {preflight.ro_token_tax.ro_tokens} tok vs EN {preflight.ro_token_tax.en_tokens} tok ({preflight.ro_token_tax.ro_words} words)
                </p>
              </div>
            </div>

            {preflight.warning && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{preflight.warning}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: Compiler Config & Live Job Runner */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Configuration */}
        <section className="space-y-4 rounded-lg border border-[#1E293B] bg-[#0F1623] p-4 lg:col-span-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            2. Compiler Configuration
          </h2>

          {/* Corpus Preset */}
          <div>
            <span className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Calibration Domain Preset
            </span>
            <div className="grid gap-2">
              {CORPUS_PRESETS.map((preset) => {
                const active = presetCorpus === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setPresetCorpus(preset.id)}
                    className={`flex items-center justify-between rounded-md border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-sky-400/50 bg-sky-400/10 text-slate-100'
                        : 'border-[#1E293B] bg-[#0B0F17] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-medium">{preset.label}</div>
                      <div className="text-[11px] text-slate-500">{preset.desc}</div>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">{preset.id}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Corpus Drop/Paste */}
          <div>
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Optional Custom .txt Corpus
            </span>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`rounded-md border border-dashed p-2.5 transition-colors ${
                dragActive
                  ? 'border-sky-400 bg-sky-400/10'
                  : 'border-[#1E293B] bg-[#0B0F17]'
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Upload className="h-3.5 w-3.5 text-slate-500" />
                  {customFileName ? (
                    <span className="font-mono text-emerald-400">{customFileName}</span>
                  ) : (
                    'Drop .txt file or paste Romanian domain text'
                  )}
                </span>
                <label className="cursor-pointer rounded border border-[#1E293B] bg-[#0F1623] px-2 py-0.5 text-[10px] text-slate-300 hover:text-slate-100">
                  Browse
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileRead(file);
                    }}
                  />
                </label>
              </div>
              <textarea
                aria-label="Custom calibration corpus text"
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                rows={3}
                placeholder="Opțional: inserați extrase din regulamente interne, contracte sau legis.md..."
                className="w-full resize-none rounded border border-[#1E293B] bg-[#0F1623] px-2.5 py-1.5 font-mono text-[11px] text-slate-200 placeholder-slate-600 outline-none focus:border-sky-400"
              />
            </div>
          </div>

          {/* Target Quant */}
          <div>
            <span className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Target Quantization
            </span>
            <div className="grid grid-cols-2 gap-2">
              {QUANT_TARGETS.map((q) => {
                const active = targetQuant === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setTargetQuant(q.id)}
                    className={`rounded-md border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                        : 'border-[#1E293B] bg-[#0B0F17] text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="font-mono text-xs font-semibold">{q.id}</div>
                    <div className="text-[10px] text-slate-500">{q.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optimization Toggles */}
          <div className="space-y-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-[#1E293B] bg-[#0B0F17] p-2.5 text-xs transition-colors hover:border-slate-600">
              <input
                type="checkbox"
                checked={dynamicMixedPrecision}
                onChange={(e) => setDynamicMixedPrecision(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-emerald-500"
              />
              <div>
                <div className="font-medium text-slate-200">
                  Dynamic Mixed-Precision (Protect Top RO Layers)
                </div>
                <div className="text-[11px] text-slate-500">
                  Pins high-ΔKL_ro tensors to Q5_K / Q6_K automatically.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-[#1E293B] bg-[#0B0F17] p-2.5 text-xs transition-colors hover:border-slate-600">
              <input
                type="checkbox"
                checked={enableNgramCache}
                onChange={(e) => setEnableNgramCache(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-sky-400"
              />
              <div>
                <div className="font-medium text-slate-200">Moldovan N-Gram Cache</div>
                <div className="text-[11px] text-slate-500">
                  Pre-indexes frequent legal & administrative phrases for CPU lookup decoding.
                </div>
              </div>
            </label>
          </div>

          <button
            type="button"
            onClick={() => void handleCompile()}
            disabled={submitting || isCompiling || !repoId.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>
              {isCompiling
                ? `Compiling (${job?.progress_pct ?? 0}%)…`
                : 'Compile Sovereign GGUF'}
            </span>
          </button>

          {compileError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
            >
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span>{compileError}</span>
            </div>
          )}
        </section>

        {/* Right: Live Job Runner */}
        <section className="flex flex-col space-y-4 rounded-lg border border-[#1E293B] bg-[#0F1623] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              3. Live Compilation Pipeline
            </h2>
            {job && (
              <span
                data-testid="compile-status-badge"
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  job.status === 'completed'
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : job.status === 'failed'
                      ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                      : 'border-sky-400/35 bg-sky-400/15 text-sky-300'
                }`}
              >
                {job.status} · {job.job_id}
              </span>
            )}
          </div>

          {!job ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-[#1E293B] bg-[#0B0F17]/50 py-16 text-center">
              <Terminal className="h-7 w-7 text-slate-600" />
              <p className="mt-2 text-xs text-slate-400">
                Configure your corpus and target quantization, then click Compile Sovereign GGUF.
              </p>
              <p className="mt-1 text-[11px] text-slate-600">
                Auto-generates --tensor-type mixed-precision flags and an Ollama Modelfile.
              </p>
            </div>
          ) : (
            <>
              {/* Progress Bar */}
              <div className="rounded-md border border-[#1E293B] bg-[#0B0F17] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">{job.stage}</span>
                  <span className="font-mono font-semibold tabular-nums text-sky-300">
                    {job.progress_pct}%
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#1E293B]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      job.status === 'completed'
                        ? 'bg-emerald-400'
                        : job.status === 'failed'
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                    }`}
                    style={{ width: `${job.progress_pct}%` }}
                  />
                </div>
                {job.output_gguf && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-400">
                    <span className="font-mono">{job.output_gguf}</span>
                    {job.output_size_mb !== null && (
                      <span className="font-mono tabular-nums">
                        {job.output_size_mb.toFixed(1)} MB
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Copyable --tensor-type CLI Recipe Box */}
              {job.recipe_flags.length > 0 && (
                <div className="rounded-md border border-[#1E293B] bg-[#070A10]">
                  <div className="flex items-center justify-between border-b border-[#1E293B] px-3 py-1.5">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Auto-Generated Mixed-Precision CLI Recipe
                    </span>
                    <CopyButton text={recipeCommand} label="Copy CLI" />
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-sky-300">
                    {recipeCommand}
                  </pre>
                </div>
              )}

              {/* Live Terminal Log Stream */}
              <div className="rounded-md border border-[#1E293B] bg-[#070A10]">
                <div className="flex items-center gap-1.5 border-b border-[#1E293B] px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  <Terminal className="h-3 w-3 text-emerald-400" />
                  <span>Compiler Output Stream</span>
                </div>
                <div className="max-h-56 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                  {job.logs.map((line, i) => (
                    <div key={`${i}-${line.slice(0, 12)}`} className="whitespace-pre-wrap">
                      {line}
                    </div>
                  ))}
                  <div ref={logEndRef} />
                </div>
              </div>

              {/* Expandable Generated Ollama Modelfile */}
              {job.modelfile && (
                <div className="rounded-md border border-emerald-500/30 bg-[#070A10]">
                  <div className="flex items-center justify-between border-b border-[#1E293B] px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setModelfileOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300"
                    >
                      {modelfileOpen ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <FileText className="h-3.5 w-3.5" />
                      <span>Generated Ollama Modelfile</span>
                    </button>
                    <CopyButton text={job.modelfile} label="Copy Modelfile" />
                  </div>
                  {modelfileOpen && (
                    <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                      {job.modelfile}
                    </pre>
                  )}
                </div>
              )}

              {job.error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{job.error}</span>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
