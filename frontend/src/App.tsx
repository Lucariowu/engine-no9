import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  CheckCircle2,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  SAMPLE_PROMPTS,
  addRagSource,
  buildEstimatedMetricsForFile,
  deleteRagSourceApi,
  downloadQuantizedModel,
  exportAllOutputsAsDocuments,
  exportCardToExcel,
  exportCardToWord,
  fetchBackendSnapshot,
  formatBytes,
  getDemoPreset,
  quantizeAndLoad,
  runComparison,
  sortLevelsByOrder,
} from './api';
import type {
  AppStatus,
  CalibrationConfig,
  ModelComparisonOutput,
  ModelFileInfo,
  QuantLevelId,
  QuantLevelMetrics,
  RagSource,
} from './api';
import { ConfigSidebar } from './components/ConfigSidebar';
import { MetricsStrip } from './components/MetricsStrip';
import { OutputColumn } from './components/OutputColumn';
import { TopBar } from './components/TopBar';

export function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [status, setStatus] = useState<AppStatus>('idle');
  const [statusStage, setStatusStage] = useState('');
  const [backendConnected, setBackendConnected] = useState(false);

  const [modelFile, setModelFile] = useState<ModelFileInfo | null>(null);
  const [hasCustomLocalModel, setHasCustomLocalModel] = useState(false);
  const [calibration, setCalibration] = useState<CalibrationConfig>({ mode: 'default' });
  const [ragEnabled, setRagEnabled] = useState(true);
  const [ragSources, setRagSources] = useState<RagSource[]>([]);
  const [selectedLevels, setSelectedLevels] = useState<QuantLevelId[]>([
    'Q4_K_M',
    'IQ3_XXS_7B',
    'IQ2_M',
  ]);

  const [metrics, setMetrics] = useState<Record<QuantLevelId, QuantLevelMetrics> | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [outputs, setOutputs] = useState<Partial<Record<QuantLevelId, ModelComparisonOutput>>>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingStatus, setGeneratingStatus] = useState('');

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  };

  // Probe the real FastAPI backend on mount so live models are ready immediately.
  useEffect(() => {
    let active = true;
    void fetchBackendSnapshot().then((snapshot) => {
      if (!active || !snapshot.backendConnected) return;
      setBackendConnected(true);
      setMetrics(snapshot.metrics);
      setRagSources(snapshot.ragSources);
      setModelFile({
        name: 'Qwen2.5-7B / 3B Compiled Suite',
        sizeBytes: Math.round(14.2 * 1024 * 1024 * 1024),
        extension: 'gguf',
      });
      setHasCustomLocalModel(false);
      setStatus('ready');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleSelectModelFile = (file: ModelFileInfo | null) => {
    streamAbortRef.current?.abort();
    setIsGenerating(false);
    setGeneratingStatus('');
    setOutputs({});

    if (!file) {
      setModelFile(null);
      setHasCustomLocalModel(false);
      setStatus('idle');
      if (backendConnected) {
        void fetchBackendSnapshot().then((snap) => {
          if (snap.backendConnected) {
            setMetrics(snap.metrics);
            setStatus('ready');
          }
        });
      } else {
        setMetrics(null);
      }
      return;
    }

    setModelFile(file);
    setHasCustomLocalModel(true);
    setMetrics(buildEstimatedMetricsForFile(file));
    setStatus('idle');
    showToast(
      `Selected ${file.name} (${formatBytes(file.sizeBytes)}) — click Quantize & Load to quantize locally.`,
    );
  };

  const handleToggleQuantLevel = (level: QuantLevelId) => {
    setSelectedLevels((prev) => {
      if (prev.includes(level)) {
        if (prev.length <= 2) return prev;
        return sortLevelsByOrder(prev.filter((item) => item !== level));
      }
      if (prev.length >= 3) return prev;
      return sortLevelsByOrder([...prev, level]);
    });
  };

  const handleAddRagFile = async (file: File) => {
    const added = await addRagSource({
      name: file.name,
      sizeBytes: file.size,
      file,
      backendConnected,
    });
    setRagSources((prev) => [...prev, added]);
    setRagEnabled(true);
    showToast(`Added source: ${added.name}`);
  };

  const handleAddRagUrl = async (rawUrl: string) => {
    const cleanLabel = rawUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const added = await addRagSource({
      name: cleanLabel || rawUrl,
      url: normalizedUrl,
      backendConnected,
    });
    setRagSources((prev) => [...prev, added]);
    setRagEnabled(true);
    showToast(`Added link source: ${added.name}`);
  };

  const handleRemoveRagSource = (id: string) => {
    setRagSources((prev) => prev.filter((item) => item.id !== id));
    void deleteRagSourceApi(id, backendConnected);
  };

  const handleQuantizeAndLoad = async () => {
    const activeModel = modelFile ?? {
      name: 'Qwen2.5-7B-Instruct-F16.gguf',
      sizeBytes: Math.round(14.2 * 1024 * 1024 * 1024),
      extension: 'gguf',
    };
    if (!modelFile) {
      setModelFile(activeModel);
    }

    streamAbortRef.current?.abort();
    setIsGenerating(false);
    setGeneratingStatus('');
    setOutputs({});
    setStatus('quantizing');
    setStatusStage('Pregătire mediu...');

    try {
      const nextMetrics = await quantizeAndLoad({
        modelFile: activeModel,
        calibration,
        quantLevels: selectedLevels,
        backendConnected,
        isCustomLocalFile: hasCustomLocalModel,
        onProgress: (stage) => setStatusStage(stage),
      });

      setMetrics(nextMetrics);
      setStatus('ready');
      setStatusStage('');
      showToast(
        backendConnected && hasCustomLocalModel
          ? `Quantized ${selectedLevels.length} model(s) from ${activeModel.name}`
          : backendConnected
            ? `Refreshed ${selectedLevels.length} compiled models from local backend`
            : `Loaded ${selectedLevels.length} quantized variants (demo mode)`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Local quantization failed.';
      setStatus('idle');
      setStatusStage('');
      showToast(`Quantization error: ${message}`);
    }
  };

  const handleLoadDemoPreset = () => {
    streamAbortRef.current?.abort();
    setIsGenerating(false);
    setGeneratingStatus('');

    const preset = getDemoPreset();
    setModelFile(preset.modelFile);
    setHasCustomLocalModel(false);
    setCalibration(preset.calibration);
    setRagEnabled(preset.ragEnabled);
    setRagSources(preset.ragSources);
    setSelectedLevels(preset.selectedLevels);
    setMetrics(preset.metrics);
    setPromptInput(preset.prompt);
    setOutputs(preset.outputs);
    setStatus('ready');
    setStatusStage('');
    showToast('Demo preset loaded — ready to generate documents!');
  };

  const runPrompt = async (text: string) => {
    const prompt = text.trim();
    if (!prompt) return;

    let activeMetrics = metrics;
    if (!activeMetrics) {
      const preset = getDemoPreset();
      const activeModel = modelFile ?? preset.modelFile;
      if (!modelFile) setModelFile(activeModel);
      activeMetrics = preset.metrics;
      setMetrics(activeMetrics);
      setStatus('ready');
    }

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setPromptInput(prompt);
    setIsGenerating(true);
    setGeneratingStatus(
      backendConnected
        ? 'Starting sequential llama.cpp runs...'
        : `Streaming demo responses across ${selectedLevels.join(', ')}...`,
    );

    await runComparison({
      prompt,
      quantLevels: selectedLevels,
      metrics: activeMetrics,
      ragEnabled,
      ragSources,
      backendConnected,
      signal: controller.signal,
      onStatus: (msg) => setGeneratingStatus(msg),
      onUpdate: (nextOutputs) => {
        setOutputs((prev) => ({ ...prev, ...nextOutputs }));
      },
    });

    if (!controller.signal.aborted) {
      setIsGenerating(false);
      setGeneratingStatus('');
    }
  };

  const handlePromptSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runPrompt(promptInput);
  };

  const completedOutputs = selectedLevels
    .map((lvl) => outputs[lvl])
    .filter((item): item is ModelComparisonOutput =>
      Boolean(item && item.content.trim().length > 0 && !item.isStreaming),
    );

  const handleExportDocuments = async (format: 'docx' | 'xlsx') => {
    if (completedOutputs.length === 0) return;
    const files = await exportAllOutputsAsDocuments(format, completedOutputs);
    showToast(
      `Generated ${files.length} ${format === 'docx' ? 'Word (.docx)' : 'Excel (.xlsx)'} document${files.length === 1 ? '' : 's'}`,
    );
  };

  const handleSaveCardWord = async (output: ModelComparisonOutput) => {
    const filename = await exportCardToWord(output);
    showToast(`Saved ${filename}`);
  };

  const handleSaveCardExcel = async (output: ModelComparisonOutput) => {
    const filename = await exportCardToExcel(output);
    showToast(`Exported ${filename}`);
  };

  const handleDownloadModel = (modelId: string) => {
    const filename = downloadQuantizedModel(modelId);
    showToast(`Downloading ${filename}`);
  };

  const outputGridClass =
    selectedLevels.length === 2
      ? 'grid-cols-1 xl:grid-cols-2'
      : 'grid-cols-1 xl:grid-cols-3';

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-slate-900">
      <TopBar
        status={status}
        statusStage={statusStage}
        backendConnected={backendConnected}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onLoadDemo={handleLoadDemoPreset}
        onExportComparison={(format) => void handleExportDocuments(format)}
        canExport={completedOutputs.length > 0}
      />

      <main className="mx-auto flex max-w-[1680px] flex-col gap-5 px-4 py-5 sm:px-6 lg:flex-row lg:items-start">
        <ConfigSidebar
          isOpen={sidebarOpen}
          status={status}
          backendConnected={backendConnected}
          modelFile={modelFile}
          metrics={metrics}
          onSelectModelFile={handleSelectModelFile}
          calibration={calibration}
          onChangeCalibration={setCalibration}
          ragEnabled={ragEnabled}
          onToggleRag={setRagEnabled}
          ragSources={ragSources}
          onAddRagFile={(file) => void handleAddRagFile(file)}
          onAddRagUrl={(url) => void handleAddRagUrl(url)}
          onRemoveRagSource={handleRemoveRagSource}
          selectedLevels={selectedLevels}
          onToggleQuantLevel={handleToggleQuantLevel}
          onQuantizeAndLoad={() => void handleQuantizeAndLoad()}
        />

        {/* Main Workspace: Side-by-Side Comparison */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {/* Header line */}
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Side-by-Side Comparison
              </h2>
              <p className="text-sm text-slate-600">
                {backendConnected
                  ? hasCustomLocalModel
                    ? `Local model selected (${modelFile?.name}). Click Quantize & Load to quantize it on your GPU, then run prompts.`
                    : 'Connected to local FastAPI + llama.cpp backend — submitting a prompt runs your compiled models sequentially.'
                  : 'Compare Romanian fluency, speed, memory footprint, quantization time, and exportable outputs.'}
              </p>
            </div>
            {ragEnabled && ragSources.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                RAG Grounding Active · {ragSources.length} source{ragSources.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          {/* Metrics Strip or Playful Empty State */}
          {metrics ? (
            <MetricsStrip
              selectedLevels={selectedLevels}
              metrics={metrics}
              canDownload={backendConnected}
              onDownloadModel={handleDownloadModel}
            />
          ) : (
            <section className="relative overflow-hidden rounded-3xl bg-white px-6 py-8 ring-1 ring-slate-200/80">
              {/* Subtle playful geometric pastel shapes */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-[#E8F0FE]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 right-24 h-14 w-14 rotate-12 rounded-2xl bg-emerald-100/90"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-10 right-10 h-10 w-10 rounded-full bg-amber-100"
              />

              <div className="relative z-10 flex max-w-xl flex-col gap-3">
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-semibold text-[#174EA6]">
                  <Wand2 className="h-3.5 w-3.5" />
                  Gata pentru cuantizare locală
                </span>
                <h3 className="text-xl font-bold text-slate-900">
                  Încarcă un model sau folosește datele demo instant
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  Alege fișierul modelului și nivelurile de cuantizare din panoul stâng, apoi apasă{' '}
                  <strong className="font-semibold text-slate-900">Quantize & Load</strong> — ori pornește backend-ul FastAPI pentru rulări live pe modelele din <code className="font-mono text-xs">artifacts/</code>.
                </p>
                <div className="mt-1 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleLoadDemoPreset}
                    className="inline-flex items-center gap-2 rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1557B0]"
                  >
                    <Sparkles className="h-4 w-4" />
                    Load Demo Preset
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuantizeAndLoad()}
                    className="inline-flex items-center gap-2 rounded-full bg-[#F1F4F9] px-5 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-[#E2E8F0]"
                  >
                    Quantize & Load
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Shared Prompt Bar + Sample Romanian Prompt Chips */}
          <section className="space-y-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80 sm:p-5">
            <form onSubmit={handlePromptSubmit} className="flex items-center gap-2.5">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Scrie un prompt în română pentru a compara toate nivelurile simultan..."
                aria-label="Shared Romanian prompt"
                className="flex-1 rounded-full bg-[#F1F4F9] px-5 py-3 text-sm text-slate-900 placeholder:text-slate-500 transition focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A73E8]/50 sm:text-[15px]"
              />
              <button
                type="submit"
                disabled={!promptInput.trim() || status === 'quantizing'}
                aria-label="Run comparison prompt"
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#1A73E8] text-white shadow-sm transition hover:bg-[#1557B0] active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-5 w-5" />
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Sample prompts:</span>
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => void runPrompt(sample.prompt)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F4F9] px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-[#E8F0FE] hover:text-[#174EA6] active:scale-95"
                >
                  <span>{sample.label}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    {sample.tag}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Split Output Columns (2 or 3 cards, always ordered highest->most compact) */}
          <section
            aria-label="Model output columns"
            className={`grid gap-4 ${outputGridClass}`}
          >
            {selectedLevels.map((level) => (
              <OutputColumn
                key={level}
                level={level}
                displayLabel={metrics?.[level]?.displayLabel}
                activeModelId={metrics?.[level]?.modelId}
                filePath={metrics?.[level]?.filePath}
                isFreshlyQuantized={metrics?.[level]?.isFreshlyQuantized}
                canDownloadModel={Boolean(backendConnected && metrics?.[level]?.existsOnDisk)}
                output={outputs[level]}
                ragEnabled={ragEnabled}
                onSaveWord={(out) => void handleSaveCardWord(out)}
                onSaveExcel={(out) => void handleSaveCardExcel(out)}
                onDownloadModel={handleDownloadModel}
              />
            ))}
          </section>

          {isGenerating && (
            <p className="text-center text-xs font-medium text-slate-500">
              {generatingStatus ||
                `Running comparison across ${selectedLevels.join(', ')}...`}
            </p>
          )}
        </div>
      </main>

      {/* Subtle Toast Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
