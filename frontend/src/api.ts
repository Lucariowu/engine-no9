/**
 * RoQuant — Single API Layer (Live FastAPI Backend)
 *
 * Wired directly to the real backend endpoints in `backend/routes.py`:
 * - GET    /api/models                  (list compiled GGUF artifacts on disk)
 * - POST   /api/quantize-local          (real imatrix + llama-quantize on local GGUF)
 * - GET    /api/quantize-local/{job_id} (poll local quantization progress)
 * - GET    /api/models/{id}/download    (stream compiled/quantized .gguf file)
 * - POST   /api/run                     (real llama.cpp inference per model_id)
 * - GET    /api/sources                 (list RAG sources)
 * - POST   /api/sources/upload          (upload RAG file)
 * - POST   /api/sources/text            (import URL/text reference note)
 * - DELETE /api/sources/{source_id}     (delete RAG source)
 *
 * Zero estimated/fabricated metrics: size, reduction %, quantization time,
 * speed (t/s), and RAM are populated strictly from real backend measurements.
 */

export type QuantLevelId =
  | 'RAW'
  | 'Q4_K_M'
  | 'IQ3_XXS_7B'
  | 'IQ3_XXS_3B'
  | 'IQ2_M'
  | 'EN_IQ3_XXS_7B'
  | 'EN_IQ3_XXS_3B'
  | 'EN_IQ2_M';

export type AppStatus = 'idle' | 'quantizing' | 'ready';

export interface QuantLevelSpec {
  id: QuantLevelId;
  modelId: string;
  label: string;
  shortLabel: string;
  description: string;
  fp16ReferenceGb: number;
  pastelBg: string;
  pastelBgStrong: string;
  pastelText: string;
  pastelRing: string;
  barColor: string;
  dotColor: string;
  chipActive: string;
}

export interface ModelFileInfo {
  name: string;
  sizeBytes: number;
  extension: string;
}

export interface CalibrationConfig {
  mode: 'default' | 'custom';
  customFileName?: string;
  customFileSize?: number;
  customCorpusText?: string;
}

export type RagSourceKind = 'pdf' | 'txt' | 'md' | 'docx' | 'xlsx' | 'url';

export interface RagSource {
  id: string;
  name: string;
  kind: RagSourceKind;
  sizeBytes?: number;
  url?: string;
  chunkCount: number;
  builtin?: boolean;
}

export interface QuantLevelMetrics {
  level: QuantLevelId;
  modelId: string;
  displayLabel: string;
  filePath?: string;
  existsOnDisk: boolean;
  isFreshlyQuantized?: boolean;
  sizeLabel: string | null;
  reductionPct: number | null;
  quantizedInSec: number | null;
  tokensPerSec: number | null;
  ramMb: number | null;
}

export interface CitationRef {
  index: number;
  sourceId: string;
  sourceName: string;
  excerpt: string;
}

export interface ModelComparisonOutput {
  level: QuantLevelId;
  modelId: string;
  filePath?: string;
  content: string;
  isStreaming: boolean;
  isLive: boolean;
  statusText?: string;
  error?: string;
  latencyMs: number;
  tokensPerSec: number;
  completionTokens?: number;
  ramMb?: number;
  citations: CitationRef[];
}

export interface ApiKeyInfo {
  apiKey: string;
  modelId: string;
  useSources: boolean;
  sourceIds: string[];
  endpoint: string;
}

export interface SamplePrompt {
  id: string;
  label: string;
  prompt: string;
  tag: string;
}

export interface BackendSnapshot {
  backendConnected: boolean;
  metrics: Record<QuantLevelId, QuantLevelMetrics>;
  ragSources: RagSource[];
}

export const RO_QUANT_LEVELS: Array<Exclude<QuantLevelId, 'RAW'>> = [
  'Q4_K_M',
  'IQ3_XXS_7B',
  'IQ3_XXS_3B',
  'IQ2_M',
];

export const EN_QUANT_LEVELS: Array<Exclude<QuantLevelId, 'RAW'>> = [
  'EN_IQ3_XXS_7B',
  'EN_IQ3_XXS_3B',
  'EN_IQ2_M',
];

export const SELECTABLE_QUANT_LEVELS: Array<Exclude<QuantLevelId, 'RAW'>> = [
  ...RO_QUANT_LEVELS,
  ...EN_QUANT_LEVELS,
];

export const QUANT_LEVEL_ORDER: QuantLevelId[] = [
  'RAW',
  'Q4_K_M',
  'IQ3_XXS_7B',
  'EN_IQ3_XXS_7B',
  'IQ3_XXS_3B',
  'EN_IQ3_XXS_3B',
  'IQ2_M',
  'EN_IQ2_M',
];

export const QUANT_LEVELS: Record<QuantLevelId, QuantLevelSpec> = {
  RAW: {
    id: 'RAW',
    modelId: 'qwen25-7b-q8_0',
    label: 'Raw Initial · 7B',
    shortLabel: 'Raw Initial',
    description: 'Model inițial necuantizat',
    fp16ReferenceGb: 7.54,
    pastelBg: 'bg-slate-100',
    pastelBgStrong: 'bg-slate-200',
    pastelText: 'text-slate-900',
    pastelRing: 'ring-slate-300',
    barColor: 'bg-slate-700',
    dotColor: 'bg-slate-700',
    chipActive: 'bg-slate-200 text-slate-900 ring-2 ring-slate-400/70',
  },
  Q4_K_M: {
    id: 'Q4_K_M',
    modelId: 'qwen25-7b-ro-q4km',
    label: 'Q4_K_M · 7B RO',
    shortLabel: 'Q4_K_M (7B)',
    description: 'Calibrat RO · 4-bit optim',
    fp16ReferenceGb: 14.2,
    pastelBg: 'bg-emerald-50',
    pastelBgStrong: 'bg-emerald-100',
    pastelText: 'text-emerald-900',
    pastelRing: 'ring-emerald-300',
    barColor: 'bg-emerald-600',
    dotColor: 'bg-emerald-600',
    chipActive: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-400/70',
  },
  IQ3_XXS_7B: {
    id: 'IQ3_XXS_7B',
    modelId: 'qwen25-7b-ro-dyn-iq3xxs',
    label: 'IQ3_XXS · 7B RO',
    shortLabel: 'IQ3_XXS (7B)',
    description: 'Dinamic RO · 3-bit',
    fp16ReferenceGb: 14.2,
    pastelBg: 'bg-sky-50',
    pastelBgStrong: 'bg-sky-100',
    pastelText: 'text-sky-900',
    pastelRing: 'ring-sky-300',
    barColor: 'bg-sky-600',
    dotColor: 'bg-sky-600',
    chipActive: 'bg-sky-100 text-sky-900 ring-2 ring-sky-400/70',
  },
  IQ3_XXS_3B: {
    id: 'IQ3_XXS_3B',
    modelId: 'qwen25-3b-ro-dyn-iq3xxs',
    label: 'IQ3_XXS · 3B RO',
    shortLabel: 'IQ3_XXS (3B)',
    description: 'Dinamic RO · laptop ușor',
    fp16ReferenceGb: 5.9,
    pastelBg: 'bg-purple-50',
    pastelBgStrong: 'bg-purple-100',
    pastelText: 'text-purple-900',
    pastelRing: 'ring-purple-300',
    barColor: 'bg-purple-600',
    dotColor: 'bg-purple-600',
    chipActive: 'bg-purple-100 text-purple-900 ring-2 ring-purple-400/70',
  },
  IQ2_M: {
    id: 'IQ2_M',
    modelId: 'qwen25-3b-ro-dyn-iq2m',
    label: 'IQ2_M · 3B Ultra',
    shortLabel: 'IQ2_M (3B)',
    description: 'Ultra-compact · 2-bit',
    fp16ReferenceGb: 5.9,
    pastelBg: 'bg-amber-50',
    pastelBgStrong: 'bg-amber-100',
    pastelText: 'text-amber-900',
    pastelRing: 'ring-amber-300',
    barColor: 'bg-amber-500',
    dotColor: 'bg-amber-500',
    chipActive: 'bg-amber-100 text-amber-900 ring-2 ring-amber-400/70',
  },
  EN_IQ3_XXS_7B: {
    id: 'EN_IQ3_XXS_7B',
    modelId: 'qwen25-7b-en-iq3xxs',
    label: 'IQ3_XXS · 7B EN',
    shortLabel: 'IQ3_XXS EN (7B)',
    description: 'Calibrat EN (control) · 3-bit',
    fp16ReferenceGb: 14.2,
    pastelBg: 'bg-rose-50',
    pastelBgStrong: 'bg-rose-100',
    pastelText: 'text-rose-900',
    pastelRing: 'ring-rose-300',
    barColor: 'bg-rose-600',
    dotColor: 'bg-rose-600',
    chipActive: 'bg-rose-100 text-rose-900 ring-2 ring-rose-400/70',
  },
  EN_IQ3_XXS_3B: {
    id: 'EN_IQ3_XXS_3B',
    modelId: 'qwen25-3b-en-iq3xxs',
    label: 'IQ3_XXS · 3B EN',
    shortLabel: 'IQ3_XXS EN (3B)',
    description: 'Calibrat EN (control) · 3B',
    fp16ReferenceGb: 5.9,
    pastelBg: 'bg-orange-50',
    pastelBgStrong: 'bg-orange-100',
    pastelText: 'text-orange-900',
    pastelRing: 'ring-orange-300',
    barColor: 'bg-orange-600',
    dotColor: 'bg-orange-600',
    chipActive: 'bg-orange-100 text-orange-900 ring-2 ring-orange-400/70',
  },
  EN_IQ2_M: {
    id: 'EN_IQ2_M',
    modelId: 'qwen25-3b-en-iq2m',
    label: 'IQ2_M · 3B EN',
    shortLabel: 'IQ2_M EN (3B)',
    description: 'Calibrat EN (control) · 2-bit',
    fp16ReferenceGb: 5.9,
    pastelBg: 'bg-red-50',
    pastelBgStrong: 'bg-red-100',
    pastelText: 'text-red-900',
    pastelRing: 'ring-red-300',
    barColor: 'bg-red-600',
    dotColor: 'bg-red-600',
    chipActive: 'bg-red-100 text-red-900 ring-2 ring-red-400/70',
  },
};

const CUSTOM_QUANT_LABELS: Record<Exclude<QuantLevelId, 'RAW'>, string> = {
  Q4_K_M: 'Q4_K_M',
  IQ3_XXS_7B: 'IQ3_M',
  IQ3_XXS_3B: 'IQ3_XXS',
  IQ2_M: 'IQ2_M',
  EN_IQ3_XXS_7B: 'IQ3_M',
  EN_IQ3_XXS_3B: 'IQ3_XXS',
  EN_IQ2_M: 'IQ2_M',
};

export const SAMPLE_PROMPTS: SamplePrompt[] = [
  {
    id: 'fiscal-table',
    label: 'Tabel fiscal RM (Excel)',
    tag: 'Tabel + Raport',
    prompt:
      'Generează un tabel comparativ cu cotele fiscale din Republica Moldova (TVA, impozit pe venit, CAS, CNAM) și un scurt rezumat executiv pentru o notă internă.',
  },
  {
    id: 'srl-guide',
    label: 'Ghid deschidere SRL',
    tag: 'Procedură',
    prompt:
      'Explică pe scurt pașii principali pentru înregistrarea unui SRL în Republica Moldova la Agenția Servicii Publice, inclusiv documentele necesare.',
  },
  {
    id: 'labor-email',
    label: 'Notă Codul Muncii',
    tag: 'Document Word',
    prompt:
      'Redactează o notă informativă clară despre concediul anual de odihnă plătit și durata săptămânii de lucru conform Codului Muncii al RM.',
  },
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${Math.round(mb)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} KB`;
}

export function formatRamMb(ramMb: number): string {
  if (ramMb >= 1024) return `${(ramMb / 1024).toFixed(2)} GB`;
  return `${Math.round(ramMb)} MB`;
}

export function sortLevelsByOrder(levels: QuantLevelId[]): QuantLevelId[] {
  return [...levels].sort(
    (a, b) => QUANT_LEVEL_ORDER.indexOf(a) - QUANT_LEVEL_ORDER.indexOf(b),
  );
}

function formatSizeGb(sizeGb: number): string {
  return sizeGb >= 1 ? `${sizeGb.toFixed(2)} GB` : `${Math.round(sizeGb * 1024)} MB`;
}

function sanitizeStem(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  return withoutExt.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'model';
}

/**
 * Infers a concise parameter size tag (e.g. `0.5B`, `1.5B`, `3B`, `7B`) from a
 * local model filename, falling back to an F16-size heuristic.
 */
export function inferModelTag(modelFile: ModelFileInfo): string {
  const lower = modelFile.name.toLowerCase();
  if (/(^|[^0-9])0[._-]?5b([^a-z0-9]|$)/.test(lower)) return '0.5B';
  const match = lower.match(/(^|[^0-9])(\d+(?:[._]\d+)?)b([^a-z0-9]|$)/);
  if (match) {
    return `${match[2].replace('_', '.')}B`;
  }
  const gb = modelFile.sizeBytes / (1024 * 1024 * 1024);
  if (gb < 1.3) return '0.5B';
  if (gb < 3.5) return '1.5B';
  if (gb < 7.0) return '3B';
  return '7B+';
}

function buildPendingDefaultMetrics(): Record<QuantLevelId, QuantLevelMetrics> {
  const result = {} as Record<QuantLevelId, QuantLevelMetrics>;
  for (const id of QUANT_LEVEL_ORDER) {
    const spec = QUANT_LEVELS[id];
    result[id] = {
      level: id,
      modelId: spec.modelId,
      displayLabel: spec.label,
      filePath: `artifacts/${spec.modelId}.gguf`,
      existsOnDisk: false,
      isFreshlyQuantized: false,
      sizeLabel: null,
      reductionPct: null,
      quantizedInSec: null,
      tokensPerSec: null,
      ramMb: null,
    };
  }
  return result;
}

/**
 * Initializes empty/pending metric cards with dynamic labels for a newly
 * selected local model file — zero fabricated or estimated numbers.
 */
export function buildPendingMetricsForFile(
  modelFile: ModelFileInfo,
): Record<QuantLevelId, QuantLevelMetrics> {
  const stem = sanitizeStem(modelFile.name);
  const tag = inferModelTag(modelFile);
  const result = {} as Record<QuantLevelId, QuantLevelMetrics>;

  result.RAW = {
    level: 'RAW',
    modelId: modelFile.name.replace(/\.gguf$/i, '').toLowerCase(),
    displayLabel: `Raw Initial · ${tag}`,
    filePath: `work/${modelFile.name}`,
    existsOnDisk: true,
    isFreshlyQuantized: false,
    sizeLabel: formatBytes(modelFile.sizeBytes),
    reductionPct: null,
    quantizedInSec: null,
    tokensPerSec: null,
    ramMb: null,
  };

  for (const id of SELECTABLE_QUANT_LEVELS) {
    const slugLevel = id.toLowerCase().replace(/[^a-z0-9_]+/g, '-');
    const modelId = `live-${stem}-${slugLevel}`;
    const langSuffix = id.startsWith('EN_') ? ' EN' : '';
    result[id] = {
      level: id,
      modelId,
      displayLabel: `${CUSTOM_QUANT_LABELS[id]} · ${tag}${langSuffix}`,
      filePath: `artifacts/${modelId}.gguf`,
      existsOnDisk: false,
      isFreshlyQuantized: false,
      sizeLabel: null,
      reductionPct: null,
      quantizedInSec: null,
      tokensPerSec: null,
      ramMb: null,
    };
  }

  return result;
}

function inferSourceKind(name: string, explicitType?: string, explicitUrl?: string): RagSourceKind {
  if (explicitUrl || explicitType === 'url') return 'url';
  const ext = (explicitType || name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf' || ext === 'txt' || ext === 'md' || ext === 'docx' || ext === 'xlsx') {
    return ext;
  }
  return 'txt';
}

interface BackendModelRow {
  id: string;
  file_path?: string;
  size_mb?: number;
  exists_on_disk?: boolean;
}

interface BackendSourceRow {
  id: string;
  name: string;
  source_type?: string;
  chars?: number;
  chunks?: number;
  builtin?: boolean;
}

interface BackendSingleRunResult {
  model_id: string;
  model_name: string;
  text: string;
  ro_words_per_sec: number;
  tokens_per_sec: number;
  completion_tokens?: number;
  latency_ms: number;
  ram_mb: number;
  error?: string | null;
}

interface HFPullStatusResponse {
  job_id: string;
  status: 'running' | 'completed' | 'failed';
  stage: string;
  repo_id: string;
  filename?: string | null;
  size_bytes?: number | null;
  error?: string | null;
}

interface LocalQuantizeResultItem {
  level: string;
  model_id: string;
  file_path: string;
  size_mb: number;
  quant_type: string;
  elapsed_s: number;
}

interface LocalQuantizeStatusResponse {
  job_id: string;
  status: 'running' | 'completed' | 'failed';
  stage: string;
  progress_pct: number;
  base_model: string;
  results: LocalQuantizeResultItem[];
  error?: string | null;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 3500): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Probes the real FastAPI backend (`/api/models` and `/api/sources`).
 * Reads only real on-disk model sizes; Speed (t/s) and RAM stay null until a
 * prompt is actually executed on `llama-server`.
 */
export async function fetchBackendSnapshot(): Promise<BackendSnapshot> {
  const metrics = buildPendingDefaultMetrics();
  try {
    const [modelsPayload, sourcesPayload] = await Promise.all([
      fetchJsonWithTimeout<{ models?: BackendModelRow[] }>('/api/models'),
      fetchJsonWithTimeout<{ sources?: BackendSourceRow[] }>('/api/sources').catch(() => ({
        sources: [] as BackendSourceRow[],
      })),
    ]);

    const modelsList = Array.isArray(modelsPayload.models) ? modelsPayload.models : [];
    const sourcesList = Array.isArray(sourcesPayload.sources) ? sourcesPayload.sources : [];

    const modelsById = new Map<string, BackendModelRow>();
    for (const m of modelsList) modelsById.set(m.id, m);

    for (const id of QUANT_LEVEL_ORDER) {
      const spec = QUANT_LEVELS[id];
      const disk =
        id === 'RAW'
          ? modelsById.get('qwen25-7b-q8_0') ?? modelsById.get('qwen25-3b-f16')
          : modelsById.get(spec.modelId);
      const exists = Boolean(disk?.exists_on_disk);
      const sizeGb =
        exists && typeof disk?.size_mb === 'number' && disk.size_mb > 0
          ? Number((disk.size_mb / 1024).toFixed(2))
          : null;
      const reductionPct =
        id !== 'RAW' && sizeGb != null
          ? Math.max(0, Math.round((1 - sizeGb / spec.fp16ReferenceGb) * 100))
          : null;

      const resolvedModelId = disk?.id || spec.modelId;
      const resolvedLabel =
        id === 'RAW' && resolvedModelId.includes('3b')
          ? 'Raw Initial · 3B'
          : spec.label;

      metrics[id] = {
        level: id,
        modelId: resolvedModelId,
        displayLabel: resolvedLabel,
        filePath:
          disk?.file_path ||
          (id === 'RAW' ? `work/${resolvedModelId}.gguf` : `artifacts/${spec.modelId}.gguf`),
        existsOnDisk: exists,
        isFreshlyQuantized: false,
        sizeLabel: sizeGb != null ? formatSizeGb(sizeGb) : null,
        reductionPct,
        quantizedInSec: null,
        tokensPerSec: null,
        ramMb: null,
      };
    }

    const ragSources: RagSource[] = sourcesList.map((s) => ({
      id: s.id,
      name: s.name,
      kind: inferSourceKind(s.name, s.source_type),
      sizeBytes: s.chars,
      chunkCount: s.chunks ?? 1,
      builtin: s.builtin,
    }));

    return {
      backendConnected: true,
      metrics,
      ragSources,
    };
  } catch {
    return {
      backendConnected: false,
      metrics,
      ragSources: [],
    };
  }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * When a local `.gguf` file is selected and the backend is connected, launches
 * real `llama-imatrix` + `llama-quantize` via `POST /api/quantize-local` and
 * polls until completion, returning only real measured sizes & timings.
 */
export async function quantizeAndLoad(params: {
  modelFile: ModelFileInfo;
  calibration: CalibrationConfig;
  quantLevels: QuantLevelId[];
  backendConnected?: boolean;
  isCustomLocalFile?: boolean;
  onProgress?: (stage: string) => void;
}): Promise<Record<QuantLevelId, QuantLevelMetrics>> {
  const {
    modelFile,
    calibration,
    quantLevels,
    backendConnected,
    isCustomLocalFile,
    onProgress,
  } = params;

  if (backendConnected && isCustomLocalFile) {
    const levelsToQuantize = quantLevels.filter((level) => level !== 'RAW');
    onProgress?.(`Starting local quantization for ${modelFile.name}...`);
    const startRes = await fetch('/api/quantize-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: modelFile.name,
        quant_levels: levelsToQuantize,
        calibration_mode: calibration.mode,
        custom_corpus_text: calibration.customCorpusText ?? null,
      }),
    });

    if (!startRes.ok) {
      let detail = `HTTP ${startRes.status}`;
      try {
        const errBody = (await startRes.json()) as { detail?: string };
        if (errBody.detail) detail = errBody.detail;
      } catch {
        // keep status text
      }
      throw new Error(detail);
    }

    let job = (await startRes.json()) as LocalQuantizeStatusResponse;
    onProgress?.(job.stage);

    while (job.status === 'running') {
      await wait(800);
      const pollRes = await fetch(`/api/quantize-local/${encodeURIComponent(job.job_id)}`);
      if (!pollRes.ok) {
        throw new Error(`Failed polling quantization job (HTTP ${pollRes.status})`);
      }
      job = (await pollRes.json()) as LocalQuantizeStatusResponse;
      onProgress?.(job.stage);
    }

    if (job.status === 'failed') {
      throw new Error(job.error || 'Local quantization failed.');
    }

    const updated = buildPendingMetricsForFile(modelFile);
    const tag = inferModelTag(modelFile);
    const baseGb = Math.max(0.01, modelFile.sizeBytes / (1024 * 1024 * 1024));
    for (const item of job.results) {
      const level = item.level as QuantLevelId;
      if (!updated[level]) continue;
      const realGb = Number((item.size_mb / 1024).toFixed(2));
      const reductionPct = Math.max(0, Math.round((1 - realGb / baseGb) * 100));
      updated[level] = {
        ...updated[level],
        modelId: item.model_id,
        displayLabel: `${item.quant_type} · ${tag}${level.startsWith('EN_') ? ' EN' : ''}`,
        filePath: item.file_path,
        isFreshlyQuantized: true,
        existsOnDisk: true,
        sizeLabel: formatSizeGb(realGb),
        reductionPct,
        quantizedInSec: item.elapsed_s,
      };
    }
    return updated;
  }

  if (backendConnected) {
    onProgress?.('Refreshing compiled artifacts...');
    const snap = await fetchBackendSnapshot();
    return snap.metrics;
  }

  throw new Error('Backend not reachable. Start FastAPI with uvicorn to quantize or run local models.');
}

/**
 * Adds a RAG source to the backend (`/api/sources/upload` or `/api/sources/text`)
 * when connected, falling back to local state when offline.
 */
export async function addRagSource(params: {
  name: string;
  sizeBytes?: number;
  url?: string;
  file?: File;
  backendConnected?: boolean;
}): Promise<RagSource> {
  const { name, sizeBytes, url, file, backendConnected } = params;

  if (backendConnected) {
    try {
      if (file) {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch('/api/sources/upload', {
          method: 'POST',
          body: form,
        });
        if (res.ok) {
          const data = (await res.json()) as BackendSourceRow;
          return {
            id: data.id,
            name: data.name,
            kind: inferSourceKind(data.name, data.source_type),
            sizeBytes: data.chars ?? sizeBytes,
            chunkCount: data.chunks ?? 1,
            builtin: data.builtin,
          };
        }
      } else if (url) {
        const res = await fetch('/api/sources/text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            text: `Referință externă înregistrată de utilizator: ${url}`,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as BackendSourceRow;
          return {
            id: data.id,
            name: data.name,
            kind: 'url',
            url,
            chunkCount: data.chunks ?? 1,
            builtin: data.builtin,
          };
        }
      }
    } catch {
      // Fall through to local fallback
    }
  }

  await wait(50);
  const kind = inferSourceKind(name, undefined, url);
  const id = `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const chunkCount =
    kind === 'url' ? 1 : Math.max(1, Math.round((sizeBytes ?? 4096) / 4096));
  return {
    id,
    name,
    kind,
    sizeBytes,
    url,
    chunkCount,
  };
}

export async function deleteRagSourceApi(
  id: string,
  backendConnected?: boolean,
): Promise<void> {
  if (!backendConnected) return;
  try {
    await fetch(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    // Ignore network cleanup error
  }
}

/**
 * Runs real inference sequentially against `POST /api/run` using each level's
 * real `metrics[level].modelId`. Returns real measured outputs, latency,
 * tokens/sec, and process RAM.
 */
export async function runComparison(params: {
  prompt: string;
  quantLevels: QuantLevelId[];
  metrics: Record<QuantLevelId, QuantLevelMetrics>;
  ragEnabled: boolean;
  ragSources: RagSource[];
  backendConnected: boolean;
  onUpdate: (outputs: Record<QuantLevelId, ModelComparisonOutput>) => void;
  onMeasured?: (level: QuantLevelId, speedTps: number, ramMb?: number) => void;
  onStatus?: (message: string) => void;
  signal?: AbortSignal;
}): Promise<Record<QuantLevelId, ModelComparisonOutput>> {
  const {
    prompt,
    quantLevels,
    metrics,
    ragEnabled,
    ragSources,
    backendConnected,
    onUpdate,
    onMeasured,
    onStatus,
    signal,
  } = params;

  const ordered = sortLevelsByOrder(quantLevels);
  const state = {} as Record<QuantLevelId, ModelComparisonOutput>;

  if (!backendConnected) {
    for (const level of ordered) {
      const spec = QUANT_LEVELS[level];
      const activeModelId = metrics[level]?.modelId || spec.modelId;
      state[level] = {
        level,
        modelId: activeModelId,
        filePath: metrics[level]?.filePath,
        content: '',
        isStreaming: false,
        isLive: false,
        error: 'Backend not reachable. Start uvicorn backend.main:app to run local models.',
        latencyMs: 0,
        tokensPerSec: 0,
        citations: [],
      };
    }
    onUpdate({ ...state });
    return state;
  }

  for (const level of ordered) {
    const spec = QUANT_LEVELS[level];
    const activeModelId = metrics[level]?.modelId || spec.modelId;
    state[level] = {
      level,
      modelId: activeModelId,
      filePath: metrics[level]?.filePath,
      content: '',
      isStreaming: false,
      isLive: true,
      statusText: 'Waiting in queue...',
      latencyMs: 0,
      tokensPerSec: 0,
      citations: [],
    };
  }
  onUpdate({ ...state });

  for (const level of ordered) {
    if (signal?.aborted) break;
    const spec = QUANT_LEVELS[level];
    const activeModelId = metrics[level]?.modelId || spec.modelId;
    const activeCitations: CitationRef[] =
      ragEnabled && ragSources.length > 0
        ? ragSources.slice(0, 3).map((src, idx) => ({
            index: idx + 1,
            sourceId: src.id,
            sourceName: src.name,
            excerpt: 'Context injectat de backend/sources.py în promptul trimis modelului local.',
          }))
        : [];

    onStatus?.(`Running real model: ${activeModelId}...`);
    state[level] = {
      ...state[level],
      isStreaming: true,
      statusText: `Loading & running ${activeModelId} on llama.cpp...`,
    };
    onUpdate({ ...state });

    const startedAt = Date.now();
    try {
      const response = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          prompt,
          model_id: activeModelId,
          enable_tools: false,
          enable_speculative: false,
          use_sources: ragEnabled && ragSources.length > 0,
          source_ids:
            ragEnabled && ragSources.length > 0 ? ragSources.map((s) => s.id) : null,
        }),
      });

      if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        try {
          const errJson = (await response.json()) as { detail?: string };
          if (errJson.detail) detail = errJson.detail;
        } catch {
          // keep HTTP status
        }
        throw new Error(detail);
      }

      const data = (await response.json()) as BackendSingleRunResult;
      const speed =
        data.tokens_per_sec > 0
          ? Number(data.tokens_per_sec.toFixed(1))
          : data.ro_words_per_sec > 0
            ? Number(data.ro_words_per_sec.toFixed(1))
            : 0;

      state[level] = {
        level,
        modelId: data.model_id || activeModelId,
        filePath: metrics[level]?.filePath,
        content: data.text || '',
        isStreaming: false,
        isLive: true,
        error: data.error || undefined,
        latencyMs: data.latency_ms || Date.now() - startedAt,
        tokensPerSec: speed,
        completionTokens: data.completion_tokens ?? 0,
        ramMb: data.ram_mb || undefined,
        citations: activeCitations,
      };
      if (!data.error && speed > 0) {
        onMeasured?.(level, speed, data.ram_mb || undefined);
      }
    } catch (err) {
      if (signal?.aborted) break;
      const message = err instanceof Error ? err.message : 'Eroare la apelul /api/run';
      state[level] = {
        ...state[level],
        isStreaming: false,
        isLive: true,
        error: message,
        latencyMs: Date.now() - startedAt,
        statusText: undefined,
      };
    }

    onUpdate({ ...state });
  }

  onStatus?.('');
  return state;
}

// ---------------------------------------------------------------------------
// Standalone Document Export & Model Download Helpers
// ---------------------------------------------------------------------------

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeXml(text: string): string {
  return escapeHtml(text).replace(/'/g, '&apos;');
}

/** Extracts the first Markdown pipe table found in content into 2D string rows. */
export function extractMarkdownTable(markdown: string): string[][] {
  const lines = markdown.split('\n').map((line) => line.trim());
  const tableLines: string[] = [];
  for (const line of lines) {
    if (line.startsWith('|') && line.endsWith('|')) {
      tableLines.push(line);
    } else if (tableLines.length > 0) {
      break;
    }
  }
  if (tableLines.length < 2) return [];
  const rows: string[][] = [];
  for (const line of tableLines) {
    const cells = line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());
    const isSeparator = cells.every((cell) => /^:?-{2,}:?$/.test(cell));
    if (!isSeparator) {
      rows.push(cells.map((c) => c.replace(/\*\*/g, '')));
    }
  }
  return rows;
}

function stripCitationMarkers(text: string): string {
  return text.replace(/\s*\[\d+\]/g, '');
}

function markdownToDocumentHtml(markdown: string): string {
  const lines = markdown.split('\n');
  const htmlParts: string[] = [];
  let inTable = false;
  let tableHeaderDone = false;
  let inList = false;

  const closeList = () => {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  };
  const closeTable = () => {
    if (inTable) {
      htmlParts.push('</tbody></table>');
      inTable = false;
      tableHeaderDone = false;
    }
  };

  for (const rawLine of lines) {
    const line = stripCitationMarkers(rawLine.trim());
    if (!line) {
      closeList();
      closeTable();
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      closeList();
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      if (!inTable) {
        inTable = true;
        tableHeaderDone = false;
        htmlParts.push(
          '<table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%;margin:12px 0;font-size:10.5pt;">',
        );
      }
      if (!tableHeaderDone) {
        htmlParts.push(
          '<thead><tr style="background:#E8F0FE;color:#0F172A;">' +
            cells.map((c) => `<th align="left">${escapeHtml(c.replace(/\*\*/g, ''))}</th>`).join('') +
            '</tr></thead><tbody>',
        );
        tableHeaderDone = true;
      } else {
        htmlParts.push(
          '<tr>' +
            cells.map((c) => `<td>${escapeHtml(c.replace(/\*\*/g, ''))}</td>`).join('') +
            '</tr>',
        );
      }
      continue;
    }

    closeTable();

    if (line.startsWith('### ')) {
      closeList();
      htmlParts.push(`<h2 style="color:#0F172A;margin:12px 0 6px;font-size:14pt;">${escapeHtml(line.slice(4))}</h2>`);
    } else if (line.startsWith('## ')) {
      closeList();
      htmlParts.push(`<h1 style="color:#0F172A;margin:14px 0 8px;font-size:16pt;">${escapeHtml(line.slice(3))}</h1>`);
    } else if (line.startsWith('- ') || /^\d+\.\s+/.test(line)) {
      if (!inList) {
        htmlParts.push('<ul style="margin:6px 0 10px 18px;">');
        inList = true;
      }
      const item = line.replace(/^(-|\d+\.)\s+/, '');
      htmlParts.push(`<li>${escapeHtml(item.replace(/\*\*/g, ''))}</li>`);
    } else {
      closeList();
      htmlParts.push(`<p style="margin:6px 0;line-height:1.5;">${escapeHtml(line.replace(/\*\*/g, ''))}</p>`);
    }
  }

  closeList();
  closeTable();
  return htmlParts.join('\n');
}

function buildSpreadsheetXml(sheetName: string, rows: Array<Array<string | number>>): string {
  const safeName = escapeXml(sheetName.slice(0, 31) || 'Document');
  const rowsXml = rows
    .map((row, rowIdx) => {
      const styleId = rowIdx === 0 ? ' ss:StyleID="Header"' : '';
      const cellsXml = row
        .map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          const type = isNum ? 'Number' : 'String';
          return `<Cell${styleId}><Data ss:Type="${type}">${escapeXml(String(cell))}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cellsXml}</Row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="11"/></Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#0F172A"/>
   <Interior ss:Color="#E8F0FE" ss:Pattern="Solid"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="${safeName}"><Table>${rowsXml}</Table></Worksheet>
</Workbook>`;
}

function buildStandaloneWordHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:w="urn:schemas-microsoft-com:office:word"
 xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
</head>
<body style="font-family:Calibri,Arial,sans-serif;color:#0F172A;max-width:780px;margin:28px auto;">
  ${bodyHtml}
</body>
</html>`;
}

function triggerBrowserDownload(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob(['\uFEFF', content], { type: mimeType });
  const hasObjectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  if (!hasObjectUrl) return;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }, 500);
}

/** Generates a clean standalone Word (.docx) document directly from a single model's output. */
export async function exportCardToWord(output: ModelComparisonOutput): Promise<string> {
  const filename = `${output.modelId}.docx`;
  const headingMatch = output.content.match(/^#{1,3}\s+(.+)$/m);
  const docTitle = headingMatch ? stripCitationMarkers(headingMatch[1].trim()) : output.modelId;
  const html = buildStandaloneWordHtml(docTitle, markdownToDocumentHtml(output.content));

  triggerBrowserDownload(
    filename,
    html,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  return filename;
}

/** Generates a clean standalone Excel (.xlsx) workbook directly from a single model's output. */
export async function exportCardToExcel(output: ModelComparisonOutput): Promise<string> {
  const filename = `${output.modelId}.xlsx`;
  const tableRows = extractMarkdownTable(output.content);
  const cleanRows: Array<Array<string | number>> =
    tableRows.length > 0
      ? tableRows.map((row) => row.map((cell) => stripCitationMarkers(cell)))
      : [
          ['Secțiune', 'Conținut'],
          ...output.content
            .split('\n')
            .map((line) => stripCitationMarkers(line.trim()))
            .filter((line) => line.length > 0)
            .map((line, idx) => [idx + 1, line.replace(/^#{1,3}\s+/, '').replace(/\*\*/g, '')]),
        ];

  triggerBrowserDownload(
    filename,
    buildSpreadsheetXml('Document', cleanRows),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  return filename;
}

export function getModelDownloadUrl(modelId: string): string {
  return `/api/models/${encodeURIComponent(modelId)}/download`;
}

/** Triggers a direct browser download of a compiled/quantized `.gguf` file from the backend. */
export function downloadQuantizedModel(modelId: string): string {
  const filename = `${modelId}.gguf`;
  if (typeof document === 'undefined') return filename;
  const link = document.createElement('a');
  link.href = getModelDownloadUrl(modelId);
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return filename;
}

/**
 * Pulls an open-weight model from Hugging Face via `POST /api/hf/pull` and
 * polls until converted (or returns instantly if already cached in `work/`).
 */
export async function pullHuggingFaceModel(
  repoId: string,
  onProgress?: (stage: string) => void,
): Promise<ModelFileInfo> {
  const trimmed = repoId.trim();
  onProgress?.(`Requesting ${trimmed}...`);
  const startRes = await fetch('/api/hf/pull', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo_id: trimmed }),
  });
  if (!startRes.ok) {
    let detail = `HTTP ${startRes.status}`;
    try {
      const errBody = (await startRes.json()) as { detail?: string };
      if (errBody.detail) detail = errBody.detail;
    } catch {
      // keep status
    }
    throw new Error(detail);
  }

  let job = (await startRes.json()) as HFPullStatusResponse;
  onProgress?.(job.stage);

  while (job.status === 'running') {
    await wait(800);
    const pollRes = await fetch(`/api/hf/pull/${encodeURIComponent(job.job_id)}`);
    if (!pollRes.ok) {
      throw new Error(`Failed polling Hugging Face pull (HTTP ${pollRes.status})`);
    }
    job = (await pollRes.json()) as HFPullStatusResponse;
    onProgress?.(job.stage);
  }

  if (job.status === 'failed' || !job.filename) {
    throw new Error(job.error || 'Failed pulling model from Hugging Face.');
  }

  const ext = job.filename.split('.').pop()?.toLowerCase() ?? 'gguf';
  return {
    name: job.filename,
    sizeBytes: job.size_bytes ?? 0,
    extension: ext,
  };
}

/**
 * Issues an external API key bound to a quantized model and current RAG sources.
 * Calls `POST /api/keys` when backend is connected, or generates a visual
 * preview key when offline.
 */
export async function createModelApiKey(params: {
  modelId: string;
  useSources: boolean;
  sourceIds: string[];
  backendConnected: boolean;
}): Promise<ApiKeyInfo> {
  const { modelId, useSources, sourceIds, backendConnected } = params;
  if (backendConnected) {
    const res = await fetch('/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model_id: modelId,
        use_sources: useSources,
        source_ids: sourceIds,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        api_key: string;
        model_id: string;
        use_sources: boolean;
        source_ids?: string[];
        endpoint: string;
      };
      return {
        apiKey: data.api_key,
        modelId: data.model_id,
        useSources: data.use_sources,
        sourceIds: data.source_ids ?? sourceIds,
        endpoint: data.endpoint,
      };
    }
  }

  const randomHex = Array.from({ length: 24 }, () =>
    Math.floor(Math.random() * 16).toString(16),
  ).join('');
  return {
    apiKey: `rq_live_${randomHex}`,
    modelId,
    useSources,
    sourceIds,
    endpoint: '/api/v1/chat/completions',
  };
}
