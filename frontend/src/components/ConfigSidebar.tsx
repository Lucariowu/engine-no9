import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  Check,
  CloudDownload,
  Database,
  FileCode2,
  Link2,
  Loader2,
  Play,
  Plus,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  EN_QUANT_LEVELS,
  QUANT_LEVELS,
  RO_QUANT_LEVELS,
  formatBytes,
} from '../api';
import type {
  AppStatus,
  CalibrationConfig,
  ModelFileInfo,
  QuantLevelId,
  QuantLevelMetrics,
  RagSource,
  RagSourceKind,
} from '../api';

interface ConfigSidebarProps {
  isOpen: boolean;
  status: AppStatus;
  modelFile: ModelFileInfo | null;
  metrics: Record<QuantLevelId, QuantLevelMetrics> | null;
  isPullingHf: boolean;
  hfPullStage: string;
  onPullHfModel: (repoId: string) => void;
  onSelectModelFile: (file: ModelFileInfo | null) => void;
  calibration: CalibrationConfig;
  onChangeCalibration: (next: CalibrationConfig) => void;
  ragEnabled: boolean;
  onToggleRag: (enabled: boolean) => void;
  ragSources: RagSource[];
  onAddRagFile: (file: File) => void;
  onAddRagUrl: (url: string) => void;
  onRemoveRagSource: (id: string) => void;
  selectedLevels: QuantLevelId[];
  onToggleQuantLevel: (level: QuantLevelId) => void;
  onQuantizeAndLoad: () => void;
}

const RAG_CHIP_COLORS: Record<RagSourceKind, string> = {
  pdf: 'bg-rose-100/90 text-rose-900',
  docx: 'bg-sky-100/90 text-sky-900',
  xlsx: 'bg-emerald-100/90 text-emerald-900',
  md: 'bg-purple-100/90 text-purple-900',
  txt: 'bg-amber-100/90 text-amber-900',
  url: 'bg-indigo-100/90 text-indigo-900',
};

export function ConfigSidebar({
  isOpen,
  status,
  modelFile,
  metrics,
  isPullingHf,
  hfPullStage,
  onPullHfModel,
  onSelectModelFile,
  calibration,
  onChangeCalibration,
  ragEnabled,
  onToggleRag,
  ragSources,
  onAddRagFile,
  onAddRagUrl,
  onRemoveRagSource,
  selectedLevels,
  onToggleQuantLevel,
  onQuantizeAndLoad,
}: ConfigSidebarProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [modelSourceMode, setModelSourceMode] = useState<'local' | 'hf'>('local');
  const [hfRepoInput, setHfRepoInput] = useState('Qwen/Qwen2.5-0.5B-Instruct');
  const [urlInput, setUrlInput] = useState('');
  const [levelNotice, setLevelNotice] = useState<string | null>(null);

  const modelInputRef = useRef<HTMLInputElement>(null);
  const calInputRef = useRef<HTMLInputElement>(null);
  const ragFileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleModelFile = (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'bin';
    onSelectModelFile({
      name: file.name,
      sizeBytes: file.size || Math.round(6.2 * 1024 * 1024 * 1024),
      extension: ext,
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleModelFile(event.dataTransfer.files?.[0]);
  };

  const handleCalibrationFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    let text: string | undefined;
    try {
      const raw = await file.text();
      text = raw.slice(0, 200_000);
    } catch {
      text = undefined;
    }
    onChangeCalibration({
      mode: 'custom',
      customFileName: file.name,
      customFileSize: file.size,
      customCorpusText: text,
    });
    event.target.value = '';
  };

  const handleRagFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => onAddRagFile(file));
    event.target.value = '';
  };

  const handleUrlSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onAddRagUrl(trimmed);
    setUrlInput('');
  };

  const handleLevelClick = (level: QuantLevelId) => {
    const isSelected = selectedLevels.includes(level);
    if (isSelected && selectedLevels.length <= 2) {
      setLevelNotice('Selectează cel puțin 2 niveluri pentru comparație.');
      return;
    }
    if (!isSelected && selectedLevels.length >= 3) {
      setLevelNotice('Poți compara maximum 3 niveluri simultan.');
      return;
    }
    setLevelNotice(null);
    onToggleQuantLevel(level);
  };

  const isQuantizing = status === 'quantizing';

  return (
    <aside
      aria-label="Configuration sidebar"
      className="flex w-full shrink-0 flex-col gap-5 rounded-3xl bg-[#F1F4F9] p-5 lg:w-[310px]"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
          Configuration
        </h2>
      </div>

      {/* 1. Model File (Local or Hugging Face) */}
      <section className="space-y-2">
        <label className="block text-sm font-semibold text-slate-800">Model File</label>

        <div className="grid grid-cols-2 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200/70">
          <button
            type="button"
            onClick={() => setModelSourceMode('local')}
            className={`rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              modelSourceMode === 'local'
                ? 'bg-[#1A73E8] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Local File
          </button>
          <button
            type="button"
            onClick={() => setModelSourceMode('hf')}
            className={`rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              modelSourceMode === 'hf'
                ? 'bg-[#1A73E8] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Hugging Face
          </button>
        </div>

        <input
          ref={modelInputRef}
          type="file"
          accept=".gguf,.safetensors,.bin"
          onChange={(e) => {
            handleModelFile(e.target.files?.[0]);
            e.target.value = '';
          }}
          className="hidden"
          aria-label="Upload base model file"
        />

        {modelSourceMode === 'hf' && (
          <div className="space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!hfRepoInput.trim() || isPullingHf) return;
                onPullHfModel(hfRepoInput.trim());
              }}
              className="space-y-2"
            >
              <input
                type="text"
                value={hfRepoInput}
                onChange={(e) => setHfRepoInput(e.target.value)}
                placeholder="org/model-name"
                aria-label="Hugging Face repository ID"
                className="w-full rounded-full bg-[#F1F4F9] px-3.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A73E8]/50"
              />
              <div className="flex flex-wrap gap-1">
                {['Qwen/Qwen2.5-0.5B-Instruct', 'Qwen/Qwen2.5-3B-Instruct'].map((repo) => (
                  <button
                    key={repo}
                    type="button"
                    onClick={() => setHfRepoInput(repo)}
                    className="rounded-full bg-[#F1F4F9] px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-[#E8F0FE] hover:text-[#174EA6]"
                  >
                    {repo.split('/')[1]}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={!hfRepoInput.trim() || isPullingHf}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1A73E8] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1557B0] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPullingHf ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span className="truncate">{hfPullStage || 'Pulling...'}</span>
                  </>
                ) : (
                  <>
                    <CloudDownload className="h-3.5 w-3.5" />
                    <span>Pull Model</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {modelFile ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/70">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E8F0FE] text-[#1A73E8]">
                <FileCode2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {modelFile.name}
                </p>
                <p className="tabular-nums text-xs font-medium text-slate-500">
                  {formatBytes(modelFile.sizeBytes)} · .{modelFile.extension.toUpperCase()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectModelFile(null)}
              aria-label="Remove model file"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          modelSourceMode === 'local' && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => modelInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  modelInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-5 text-center transition ${
                isDragging
                  ? 'border-[#1A73E8] bg-[#E8F0FE]/70'
                  : 'border-slate-300 bg-white/80 hover:border-[#1A73E8]/60 hover:bg-white'
              }`}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E8F0FE] text-[#1A73E8]">
                <UploadCloud className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">Drop model or browse</p>
                <p className="text-xs text-slate-500">.gguf, .safetensors, .bin</p>
              </div>
            </div>
          )
        )}
      </section>

      {/* 2. Calibration Dataset */}
      <section className="space-y-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Database className="h-4 w-4 text-[#1A73E8]" />
          <span>Calibration Dataset</span>
        </div>

        <div className="grid grid-cols-2 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200/70">
          <button
            type="button"
            onClick={() => onChangeCalibration({ mode: 'default' })}
            className={`rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              calibration.mode === 'default'
                ? 'bg-[#1A73E8] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Default Romanian
          </button>
          <button
            type="button"
            onClick={() => onChangeCalibration({ ...calibration, mode: 'custom' })}
            className={`rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
              calibration.mode === 'custom'
                ? 'bg-[#1A73E8] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Custom Upload
          </button>
        </div>

        {calibration.mode === 'default' ? (
          <p className="rounded-2xl bg-white/75 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
            Default Romanian Corpus · Wikipedia RO, legis.md și urme de apelare instrumente.
          </p>
        ) : (
          <div>
            <input
              ref={calInputRef}
              type="file"
              accept=".txt,.jsonl,.csv"
              onChange={handleCalibrationFile}
              className="hidden"
              aria-label="Upload custom calibration dataset"
            />
            <button
              type="button"
              onClick={() => calInputRef.current?.click()}
              className="flex w-full items-center justify-between rounded-2xl bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/70 transition hover:bg-[#E8F0FE]/50"
            >
              <span className="truncate">
                {calibration.customFileName
                  ? calibration.customFileName
                  : 'Choose .txt, .jsonl, or .csv'}
              </span>
              <UploadCloud className="ml-2 h-4 w-4 shrink-0 text-[#1A73E8]" />
            </button>
          </div>
        )}
      </section>

      {/* 3. RAG Sources & File Tools */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-slate-800">RAG Sources</span>
          <button
            type="button"
            role="switch"
            aria-checked={ragEnabled}
            aria-label="Enable RAG grounding"
            onClick={() => onToggleRag(!ragEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              ragEnabled ? 'bg-[#1A73E8]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                ragEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <input
          ref={ragFileInputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.md,.docx,.xlsx"
          onChange={handleRagFileChange}
          className="hidden"
          aria-label="Upload RAG source files"
        />

        <button
          type="button"
          onClick={() => ragFileInputRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/70 transition hover:bg-[#E8F0FE] hover:text-[#174EA6]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add document (.pdf, .docx, .xlsx, .md)</span>
        </button>

        <form onSubmit={handleUrlSubmit} className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Add URL (e.g. legis.md)"
              aria-label="RAG source URL"
              className="w-full rounded-full bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 ring-1 ring-slate-200/80 focus:outline-none focus:ring-2 focus:ring-[#1A73E8]/50"
            />
          </div>
          <button
            type="submit"
            aria-label="Add RAG URL"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F0FE] text-[#174EA6] transition hover:bg-[#D2E3FC]"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>

        {ragSources.length > 0 ? (
          <div
            className={`flex flex-wrap gap-1.5 transition-opacity ${
              ragEnabled ? 'opacity-100' : 'opacity-50'
            }`}
          >
            {ragSources.map((src) => (
              <span
                key={src.id}
                className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${RAG_CHIP_COLORS[src.kind]}`}
              >
                <span className="max-w-[180px] truncate">{src.name}</span>
                <button
                  type="button"
                  onClick={() => onRemoveRagSource(src.id)}
                  aria-label={`Remove source ${src.name}`}
                  className="rounded-full p-0.5 hover:bg-black/10"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No sources attached yet. Grounding is {ragEnabled ? 'ready' : 'paused'}.
          </p>
        )}
      </section>

      {/* 4. Quantization Levels to Compare */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-800">
            Quantization Levels
          </span>
          <span className="text-xs font-medium text-slate-500">
            {selectedLevels.length}/3 selected
          </span>
        </div>

        <div className="space-y-2.5">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Romanian-calibrated
            </p>
            <div className="flex flex-wrap gap-2">
              {RO_QUANT_LEVELS.map((id) => {
                const spec = QUANT_LEVELS[id];
                const active = selectedLevels.includes(id);
                const displayLabel = metrics?.[id]?.displayLabel ?? spec.label;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleLevelClick(id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                      active
                        ? spec.chipActive
                        : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-50'
                    }`}
                  >
                    {active ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <span className={`h-2 w-2 rounded-full ${spec.dotColor}`} />
                    )}
                    <span>{displayLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              English baseline (control)
            </p>
            <div className="flex flex-wrap gap-2">
              {EN_QUANT_LEVELS.map((id) => {
                const spec = QUANT_LEVELS[id];
                const active = selectedLevels.includes(id);
                const displayLabel = metrics?.[id]?.displayLabel ?? spec.label;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleLevelClick(id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                      active
                        ? spec.chipActive
                        : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-50'
                    }`}
                  >
                    {active ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <span className={`h-2 w-2 rounded-full ${spec.dotColor}`} />
                    )}
                    <span>{displayLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          {levelNotice ?? 'Alege 2 sau 3 niveluri pentru comparație paralelă.'}
        </p>
      </section>

      {/* 5. Primary CTA */}
      <button
        type="button"
        onClick={onQuantizeAndLoad}
        disabled={isQuantizing}
        className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1A73E8] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1557B0] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-75"
      >
        {isQuantizing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Quantizing...</span>
          </>
        ) : (
          <>
            <Play className="h-4 w-4 fill-current" />
            <span>Quantize & Load</span>
          </>
        )}
      </button>
    </aside>
  );
}
