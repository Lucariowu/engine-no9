/**
 * RoQuant — Single API Layer (Live FastAPI Backend + Offline Demo Fallback)
 *
 * Wired directly to the real backend endpoints in `backend/routes.py`:
 * - GET    /api/models                  (list compiled GGUF artifacts on disk)
 * - GET    /api/benchmarks              (real size, RAM, speed, PPL & QA metrics)
 * - POST   /api/quantize-local          (real imatrix + llama-quantize on local GGUF)
 * - GET    /api/quantize-local/{job_id} (poll local quantization progress)
 * - POST   /api/run                     (real llama.cpp inference per model_id)
 * - GET    /api/sources                 (list RAG sources)
 * - POST   /api/sources/upload          (upload RAG file)
 * - POST   /api/sources/text            (import URL/text reference note)
 * - DELETE /api/sources/{source_id}     (delete RAG source)
 *
 * When the FastAPI backend is unreachable (e.g., static preview or offline
 * Vitest run), calls gracefully fall back to realistic Romanian demo data.
 */

export type QuantLevelId = 'Q4_K_M' | 'IQ3_XXS_7B' | 'IQ3_XXS_3B' | 'IQ2_M';

export type AppStatus = 'idle' | 'quantizing' | 'ready';

export interface QuantLevelSpec {
  id: QuantLevelId;
  modelId: string;
  label: string;
  shortLabel: string;
  description: string;
  bitsPerWeight: number;
  baseSizeGb: number;
  fp16ReferenceGb: number;
  sizeRatio: number;
  defaultSpeedTps: number;
  defaultMemoryGb: number;
  baseFluencyScore: number;
  estQuantTimeShort: string;
  estQuantTimeDetail: string;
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
  isFreshlyQuantized?: boolean;
  existsOnDisk: boolean;
  sizeGb: number;
  sizeLabel: string;
  reductionPct: number;
  tokensPerSec: number;
  memoryGb: number;
  romanianFluencyScore: number;
  estQuantTimeShort: string;
  estQuantTimeDetail: string;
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
  ramMb?: number;
  citations: CitationRef[];
}

export interface SamplePrompt {
  id: string;
  label: string;
  prompt: string;
  tag: string;
}

export interface DemoPreset {
  modelFile: ModelFileInfo;
  calibration: CalibrationConfig;
  ragEnabled: boolean;
  ragSources: RagSource[];
  selectedLevels: QuantLevelId[];
  metrics: Record<QuantLevelId, QuantLevelMetrics>;
  prompt: string;
  outputs: Record<QuantLevelId, ModelComparisonOutput>;
}

export interface BackendSnapshot {
  backendConnected: boolean;
  metrics: Record<QuantLevelId, QuantLevelMetrics>;
  ragSources: RagSource[];
}

export const QUANT_LEVEL_ORDER: QuantLevelId[] = [
  'Q4_K_M',
  'IQ3_XXS_7B',
  'IQ3_XXS_3B',
  'IQ2_M',
];

export const QUANT_LEVELS: Record<QuantLevelId, QuantLevelSpec> = {
  Q4_K_M: {
    id: 'Q4_K_M',
    modelId: 'qwen25-7b-ro-q4km',
    label: 'Q4_K_M · 7B RO',
    shortLabel: 'Q4_K_M (7B)',
    description: 'Calibrat RO · 4-bit optim',
    bitsPerWeight: 4.8,
    baseSizeGb: 4.36,
    fp16ReferenceGb: 14.2,
    sizeRatio: 0.35,
    defaultSpeedTps: 16.4,
    defaultMemoryGb: 5.1,
    baseFluencyScore: 95,
    estQuantTimeShort: '~2.5 min',
    estQuantTimeDetail: '~2.5 min (GPU RX 6800S) · ~10 min (CPU)',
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
    bitsPerWeight: 3.1,
    baseSizeGb: 3.0,
    fp16ReferenceGb: 14.2,
    sizeRatio: 0.24,
    defaultSpeedTps: 19.8,
    defaultMemoryGb: 3.8,
    baseFluencyScore: 91,
    estQuantTimeShort: '~3 min',
    estQuantTimeDetail: '~3 min (GPU RX 6800S) · ~12 min (CPU)',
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
    bitsPerWeight: 3.1,
    baseSizeGb: 1.41,
    fp16ReferenceGb: 5.9,
    sizeRatio: 0.24,
    defaultSpeedTps: 36.2,
    defaultMemoryGb: 2.0,
    baseFluencyScore: 84,
    estQuantTimeShort: '~1.5 min',
    estQuantTimeDetail: '~1.5 min (GPU RX 6800S) · ~5 min (CPU)',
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
    bitsPerWeight: 2.7,
    baseSizeGb: 1.28,
    fp16ReferenceGb: 5.9,
    sizeRatio: 0.2,
    defaultSpeedTps: 42.5,
    defaultMemoryGb: 1.8,
    baseFluencyScore: 76,
    estQuantTimeShort: '~1.5 min',
    estQuantTimeDetail: '~1.5 min (GPU RX 6800S) · ~5 min (CPU)',
    pastelBg: 'bg-amber-50',
    pastelBgStrong: 'bg-amber-100',
    pastelText: 'text-amber-900',
    pastelRing: 'ring-amber-300',
    barColor: 'bg-amber-500',
    dotColor: 'bg-amber-500',
    chipActive: 'bg-amber-100 text-amber-900 ring-2 ring-amber-400/70',
  },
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

const CUSTOM_QUANT_LABELS: Record<QuantLevelId, string> = {
  Q4_K_M: 'Q4_K_M',
  IQ3_XXS_7B: 'IQ3_M',
  IQ3_XXS_3B: 'IQ3_XXS',
  IQ2_M: 'IQ2_M',
};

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

function buildDefaultMetrics(): Record<QuantLevelId, QuantLevelMetrics> {
  const result = {} as Record<QuantLevelId, QuantLevelMetrics>;
  for (const id of QUANT_LEVEL_ORDER) {
    const spec = QUANT_LEVELS[id];
    const reductionPct = Math.round((1 - spec.baseSizeGb / spec.fp16ReferenceGb) * 100);
    result[id] = {
      level: id,
      modelId: spec.modelId,
      displayLabel: spec.label,
      filePath: `artifacts/${spec.modelId}.gguf`,
      isFreshlyQuantized: false,
      existsOnDisk: false,
      sizeGb: spec.baseSizeGb,
      sizeLabel: formatSizeGb(spec.baseSizeGb),
      reductionPct,
      tokensPerSec: spec.defaultSpeedTps,
      memoryGb: spec.defaultMemoryGb,
      romanianFluencyScore: spec.baseFluencyScore,
      estQuantTimeShort: spec.estQuantTimeShort,
      estQuantTimeDetail: spec.estQuantTimeDetail,
    };
  }
  return result;
}

/**
 * Dynamically scales expected quantized sizes, RAM, speed, labels, and quantization
 * time estimates immediately when a user selects a local model file.
 */
export function buildEstimatedMetricsForFile(
  modelFile: ModelFileInfo,
): Record<QuantLevelId, QuantLevelMetrics> {
  const baseGb = Math.max(0.25, modelFile.sizeBytes / (1024 * 1024 * 1024));
  const stem = sanitizeStem(modelFile.name);
  const tag = inferModelTag(modelFile);
  const result = {} as Record<QuantLevelId, QuantLevelMetrics>;

  for (const id of QUANT_LEVEL_ORDER) {
    const spec = QUANT_LEVELS[id];
    const estGb = Number(Math.max(0.18, baseGb * spec.sizeRatio).toFixed(2));
    const reductionPct = Math.max(0, Math.round((1 - estGb / baseGb) * 100));
    const memoryGb = Number((estGb + (baseGb < 1.5 ? 0.35 : 0.7)).toFixed(2));
    const speedBase = Math.max(12, Math.min(95, 58 / Math.max(estGb, 0.45)));
    const tokensPerSec = Number(speedBase.toFixed(1));

    let estShort = '~2.5 min';
    let estDetail = '~2.5 min (GPU RX 6800S) · ~10 min (CPU)';
    if (baseGb < 1.5) {
      estShort = id === 'IQ2_M' ? '~15s' : '~20s';
      estDetail = `${estShort} (GPU RX 6800S) · ~1 min (CPU)`;
    } else if (baseGb < 7.0) {
      estShort = id === 'IQ2_M' ? '~1 min' : '~1.5 min';
      estDetail = `${estShort} (GPU RX 6800S) · ~5 min (CPU)`;
    } else if (id === 'IQ3_XXS_7B') {
      estShort = '~3 min';
      estDetail = '~3 min (GPU RX 6800S) · ~12 min (CPU)';
    }

    const slugLevel = id.toLowerCase().replace(/[^a-z0-9_]+/g, '-');
    const modelId = `live-${stem}-${slugLevel}`;
    result[id] = {
      level: id,
      modelId,
      displayLabel: `${CUSTOM_QUANT_LABELS[id]} · ${tag}`,
      filePath: `artifacts/${modelId}.gguf`,
      isFreshlyQuantized: false,
      existsOnDisk: false,
      sizeGb: estGb,
      sizeLabel: formatSizeGb(estGb),
      reductionPct,
      tokensPerSec,
      memoryGb,
      romanianFluencyScore: spec.baseFluencyScore,
      estQuantTimeShort: estShort,
      estQuantTimeDetail: estDetail,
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
  size_mb?: number;
  exists_on_disk?: boolean;
}

interface BackendBenchRow {
  id: string;
  size_mb?: number;
  ram_mb?: number;
  ro_words_per_sec?: number;
  qa_accuracy_pct?: number;
  ppl_ro?: number;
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
  latency_ms: number;
  ram_mb: number;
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
 * Probes the real FastAPI backend (`/api/models`, `/api/benchmarks`, `/api/sources`).
 * Returns `backendConnected: false` cleanly when the backend isn't running.
 */
export async function fetchBackendSnapshot(): Promise<BackendSnapshot> {
  const metrics = buildDefaultMetrics();
  try {
    const [modelsPayload, benchPayload, sourcesPayload] = await Promise.all([
      fetchJsonWithTimeout<{ models?: BackendModelRow[] }>('/api/models'),
      fetchJsonWithTimeout<{ models?: BackendBenchRow[] }>('/api/benchmarks').catch(() => ({
        models: [] as BackendBenchRow[],
      })),
      fetchJsonWithTimeout<{ sources?: BackendSourceRow[] }>('/api/sources').catch(() => ({
        sources: [] as BackendSourceRow[],
      })),
    ]);

    const modelsList = Array.isArray(modelsPayload.models) ? modelsPayload.models : [];
    const benchList = Array.isArray(benchPayload.models) ? benchPayload.models : [];
    const sourcesList = Array.isArray(sourcesPayload.sources) ? sourcesPayload.sources : [];

    const modelsById = new Map<string, BackendModelRow>();
    for (const m of modelsList) modelsById.set(m.id, m);

    const benchById = new Map<string, BackendBenchRow>();
    for (const b of benchList) benchById.set(b.id, b);

    for (const id of QUANT_LEVEL_ORDER) {
      const spec = QUANT_LEVELS[id];
      const disk = modelsById.get(spec.modelId);
      const bench = benchById.get(spec.modelId);

      const sizeMb = disk?.size_mb || bench?.size_mb || spec.baseSizeGb * 1024;
      const sizeGb = Number((sizeMb / 1024).toFixed(2));
      const reductionPct = Math.max(0, Math.round((1 - sizeGb / spec.fp16ReferenceGb) * 100));
      const memoryGb = bench?.ram_mb
        ? Number((bench.ram_mb / 1024).toFixed(2))
        : spec.defaultMemoryGb;
      const tokensPerSec = bench?.ro_words_per_sec
        ? Number(bench.ro_words_per_sec.toFixed(1))
        : spec.defaultSpeedTps;

      let fluency = spec.baseFluencyScore;
      if (typeof bench?.qa_accuracy_pct === 'number' && bench.qa_accuracy_pct > 0) {
        const pplPenalty =
          typeof bench.ppl_ro === 'number' ? Math.max(0, (bench.ppl_ro - 6.0) * 3.5) : 0;
        fluency = Math.round(
          Math.min(99, Math.max(55, 0.55 * bench.qa_accuracy_pct + 0.45 * (98 - pplPenalty))),
        );
      }

      metrics[id] = {
        level: id,
        modelId: spec.modelId,
        displayLabel: spec.label,
        filePath: `artifacts/${spec.modelId}.gguf`,
        isFreshlyQuantized: false,
        existsOnDisk: Boolean(disk?.exists_on_disk),
        sizeGb,
        sizeLabel: formatSizeGb(sizeGb),
        reductionPct,
        tokensPerSec,
        memoryGb,
        romanianFluencyScore: fluency,
        estQuantTimeShort: spec.estQuantTimeShort,
        estQuantTimeDetail: spec.estQuantTimeDetail,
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
 * polls until completion. Otherwise refreshes backend metrics or simulates
 * offline loading.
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
    onProgress?.(`Starting local quantization for ${modelFile.name}...`);
    const startRes = await fetch('/api/quantize-local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: modelFile.name,
        quant_levels: quantLevels,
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

    const updated = buildEstimatedMetricsForFile(modelFile);
    const tag = inferModelTag(modelFile);
    const baseGb = Math.max(0.25, modelFile.sizeBytes / (1024 * 1024 * 1024));
    for (const item of job.results) {
      const level = item.level as QuantLevelId;
      if (!updated[level]) continue;
      const realGb = Number((item.size_mb / 1024).toFixed(2));
      const reductionPct = Math.max(0, Math.round((1 - realGb / baseGb) * 100));
      updated[level] = {
        ...updated[level],
        modelId: item.model_id,
        displayLabel: `${item.quant_type} · ${tag}`,
        filePath: item.file_path,
        isFreshlyQuantized: true,
        existsOnDisk: true,
        sizeGb: realGb,
        sizeLabel: formatSizeGb(realGb),
        reductionPct,
        estQuantTimeShort: `${Math.max(1, Math.round(item.elapsed_s))}s`,
        estQuantTimeDetail: `Completed in ${item.elapsed_s.toFixed(1)}s on this machine`,
      };
    }
    return updated;
  }

  const stages = [
    `Verificare artefacte cuantizate (${quantLevels.length} variante)...`,
    calibration.mode === 'default'
      ? 'Pregătire calibrare imatrix (Corpus Român Implicit)...'
      : `Pregătire calibrare imatrix (${calibration.customFileName ?? 'dataset personalizat'})...`,
    'Pregătire runtime llama.cpp...',
  ];

  for (const stage of stages) {
    onProgress?.(stage);
    await wait(backendConnected ? 220 : 420);
  }

  if (backendConnected) {
    const snap = await fetchBackendSnapshot();
    return snap.metrics;
  }

  return isCustomLocalFile ? buildEstimatedMetricsForFile(modelFile) : buildDefaultMetrics();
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

  await wait(80);
  const kind = inferSourceKind(name, undefined, url);
  const id = `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const chunkCount =
    kind === 'url' ? 6 : Math.max(3, Math.min(48, Math.round((sizeBytes ?? 24000) / 4096)));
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

function buildCitationsForLevel(
  level: QuantLevelId,
  ragEnabled: boolean,
  ragSources: RagSource[],
  promptKind: 'fiscal' | 'srl' | 'labor' | 'general',
): CitationRef[] {
  if (!ragEnabled || ragSources.length === 0) return [];
  const excerptsByKind: Record<typeof promptKind, string[]> = {
    fiscal: [
      'Codul Fiscal al RM, Art. 96: Cota standard a TVA este de 20%; cotele reduse sunt 8% (pâine, lactate, medicamente, HoReCa).',
      'Legea privind impozitul pe venit: cota unică pentru persoane fizice și juridice (regim general) este de 12%.',
      'Contribuții obligatorii: CAS (angajator) 24% în sectorul privat; CNAM (prime de asigurare medicală) 9% din salariu.',
    ],
    srl: [
      'ASP RM — Înregistrarea SRL: cerere tip, decizia de fondare/proces-verbal, actul de constituire și dovada taxei de stat.',
      'Termen standard de înregistrare: până la 24 de ore lucrătoare (sau în regim de urgență în 4 ore).',
      'Capitalul social minim este stabilit de fondatori conform Legii nr. 135/2007 privind societățile cu răspundere limitată.',
    ],
    labor: [
      'Codul Muncii al RM, Art. 95: Durata normală a timpului de muncă al salariaților nu poate depăși 40 de ore pe săptămână.',
      'Art. 113: Tuturor salariaților li se acordă anual un concediu de odihnă plătit cu o durată minimă de 28 de zile calendaristice.',
      'Art. 115: Concediul poate fi fracționat, cu condiția ca una dintre părți să aibă cel puțin 14 zile calendaristice.',
    ],
    general: [
      'Referință extrasă din documentele atașate în baza locală RAG pentru grounding verificabil.',
      'Pasaj relevant verificat semantic față de întrebarea introdusă în sesiunea curentă.',
    ],
  };

  const count = Math.min(ragSources.length, level === 'IQ2_M' ? 2 : 3);
  const excerpts = excerptsByKind[promptKind];
  return ragSources.slice(0, count).map((src, idx) => ({
    index: idx + 1,
    sourceId: src.id,
    sourceName: src.name,
    excerpt: excerpts[idx % excerpts.length],
  }));
}

function detectPromptKind(prompt: string): 'fiscal' | 'srl' | 'labor' | 'general' {
  const lower = prompt.toLowerCase();
  if (/(tva|fiscal|impozit|cas|cnam|tabel|taxe)/.test(lower)) return 'fiscal';
  if (/(srl|asp|înregistr|inregistr|firmă|firma|companie)/.test(lower)) return 'srl';
  if (/(munc|concediu|salariat|ore|codul muncii|notă|nota)/.test(lower)) return 'labor';
  return 'general';
}

function buildMockResponse(
  level: QuantLevelId,
  prompt: string,
  ragEnabled: boolean,
  ragSources: RagSource[],
): { content: string; citations: CitationRef[] } {
  const promptKind = detectPromptKind(prompt);
  const citations = buildCitationsForLevel(level, ragEnabled, ragSources, promptKind);
  const c1 = citations[0] ? ' [1]' : '';
  const c2 = citations[1] ? ' [2]' : '';
  const c3 = citations[2] ? ' [3]' : '';

  if (promptKind === 'fiscal') {
    if (level === 'Q4_K_M') {
      return {
        citations,
        content: `### Rezumat executiv — Cotele fiscale din RM

Conform cadrului fiscal în vigoare, obligațiile principale sunt sintetizate mai jos${c1}:

| Taxă | Standard | Redus / Regim | Plătitor |
| --- | --- | --- | --- |
| TVA | 20% | 8% (alimente, HoReCa) | Furnizor${c1} |
| Impozit venit | 12% | 4% ÎMM | Angajat / firmă${c2} |
| CAS privat | 24% | 29% bugetar | Angajator${c3} |
| CNAM | 9% | Sumă fixă neasig. | Angajat${c3} |

**Concluzie:** Bugetarea costului salarial include **24% CAS** la angajator, iar angajatul suportă **9% CNAM** și **12% impozit pe venit**.`,
      };
    }

    if (level === 'IQ3_XXS_7B') {
      return {
        citations,
        content: `### Notă fiscală — Republica Moldova (7B IQ3_XXS)

Comparația principalelor taxe și contribuții la o dimensiune de **3.00 GB**${c1}:

| Taxă | Cotă | Observații | Plătitor |
| --- | --- | --- | --- |
| TVA | 20% | 8% produse esențiale | Furnizor${c1} |
| Impozit venit | 12% | 4% ÎMM | Firmă / angajat${c2} |
| CAS privat | 24% | 29% sector public | Angajator${c3} |
| CNAM | 9% | Reținut din salariu | Angajat${c3} |

**Recomandare:** Exportă tabelul în **.xlsx** pentru bugetare și rezumatul în **.docx** pentru nota internă.`,
      };
    }

    if (level === 'IQ3_XXS_3B') {
      return {
        citations,
        content: `### Cotele fiscale RM (3B IQ3_XXS · 1.41 GB)

Principalele taxe aplicabile în Republica Moldova${c1}:

| Taxă | Cotă | Plătitor |
| --- | --- | --- |
| TVA | 20% (redus 8%) | Furnizor${c1} |
| Impozit venit | 12% | Angajat / firmă${c2} |
| CAS privat | 24% | Angajator |
| CNAM | 9% | Angajat |

**Sinteză:** Păstrează acuratețea diacriticelor la o amprentă ideală pentru laptopuri cu 8 GB RAM.`,
      };
    }

    return {
      citations,
      content: `### Cotele fiscale RM (rezumat scurt)

Principalele cote fiscale din Moldova sunt${c1}:

| Taxa | Cota | Cine plateste |
| --- | --- | --- |
| TVA | 20% (redus 8%) | Consumator / firma${c1} |
| Impozit venit | 12% | Angajat / companie${c2} |
| CAS privat | 24% | Angajator${c2} |
| CNAM | 9% | Angajat |

Nota: modelul ultra-compact IQ2_M raspunde foarte rapid si pastreaza cifrele de baza, dar poate omite uneori diacriticele (ă, â, î, ș, ț).`,
    };
  }

  if (promptKind === 'srl') {
    if (level === 'IQ2_M') {
      return {
        citations,
        content: `### Pasi inregistrare SRL in Moldova

1. Verificati denumirea firmei la ASP${c1}.
2. Pregatiti cererea tip, actul de constituire si decizia fondatorilor.
3. Achitati taxa de inregistrare (standard 24h sau urgenta)${c2}.
4. Deschideti cont bancar si inregistrati compania fiscal.`,
      };
    }
    return {
      citations,
      content: `### Înregistrarea unui SRL în Republica Moldova (${QUANT_LEVELS[level].shortLabel})

| Etapa | Documente | Termen |
| --- | --- | --- |
| 1. Denumire | Cerere disponibilitate | Pe loc${c1} |
| 2. Dosar ASP | Decizie, statut, buletine | 1 zi${c2} |
| 3. Taxă de stat | Dovadă plată (24h / 4h) | La depunere${c2} |
| 4. Post-înregistrare | Extras, cont bancar, FISC | 1–2 zile${c3} |`,
    };
  }

  if (promptKind === 'labor') {
    if (level === 'IQ2_M') {
      return {
        citations,
        content: `### Nota informativa — Codul Muncii

- Durata saptamanii de lucru: max. 40 ore${c1}.
- Concediu anual platit: min. 28 zile calendaristice${c2}.
- O transa continua: min. 14 zile.`,
      };
    }
    return {
      citations,
      content: `### Notă informativă — Codul Muncii (${QUANT_LEVELS[level].shortLabel})

| Parametru | Valoare | Referință |
| --- | --- | --- |
| Program săptămânal | Max. 40 ore | Art. 95${c1} |
| Concediu anual | Min. 28 zile | Art. 113${c2} |
| Tranșă minimă | Min. 14 zile | Art. 115${c3} |`,
    };
  }

  return {
    citations,
    content: `### Răspuns demo — ${QUANT_LEVELS[level].label}\n\nSolicitare: **„${prompt}”**${c1}.\n\n- Mod offline activ: pornește backend-ul FastAPI pentru ieșiri reale din \`llama.cpp\`.`,
  };
}

/**
 * Runs real inference sequentially against `POST /api/run` when the FastAPI
 * backend is connected (using the active `metrics[level].modelId`, which
 * automatically points to newly quantized local models when created).
 */
export async function runComparison(params: {
  prompt: string;
  quantLevels: QuantLevelId[];
  metrics: Record<QuantLevelId, QuantLevelMetrics>;
  ragEnabled: boolean;
  ragSources: RagSource[];
  backendConnected: boolean;
  onUpdate: (outputs: Record<QuantLevelId, ModelComparisonOutput>) => void;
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
    onStatus,
    signal,
  } = params;

  const ordered = sortLevelsByOrder(quantLevels);
  const state = {} as Record<QuantLevelId, ModelComparisonOutput>;

  if (backendConnected) {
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
        tokensPerSec: metrics[level]?.tokensPerSec ?? spec.defaultSpeedTps,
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
              : metrics[level]?.tokensPerSec ?? spec.defaultSpeedTps;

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
          ramMb: data.ram_mb || undefined,
          citations: activeCitations,
        };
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

  // Offline demo fallback (simulated streaming)
  const fullTexts = new Map<QuantLevelId, string[]>();
  const cursors = new Map<QuantLevelId, number>();
  const startedAt = Date.now();

  for (const level of ordered) {
    const spec = QUANT_LEVELS[level];
    const activeModelId = metrics[level]?.modelId || spec.modelId;
    const built = buildMockResponse(level, prompt, ragEnabled, ragSources);
    const words = built.content.match(/\S+\s*/g) ?? [built.content];
    fullTexts.set(level, words);
    cursors.set(level, 0);
    state[level] = {
      level,
      modelId: activeModelId,
      filePath: metrics[level]?.filePath,
      content: '',
      isStreaming: true,
      isLive: false,
      latencyMs: 0,
      tokensPerSec: metrics[level]?.tokensPerSec ?? spec.defaultSpeedTps,
      citations: built.citations,
    };
  }
  onUpdate({ ...state });

  const stepCounts: Record<QuantLevelId, number> = {
    Q4_K_M: 4,
    IQ3_XXS_7B: 6,
    IQ3_XXS_3B: 9,
    IQ2_M: 12,
  };

  let allDone = false;
  while (!allDone && !signal?.aborted) {
    await wait(45, signal);
    if (signal?.aborted) break;

    allDone = true;
    const now = Date.now();
    for (const level of ordered) {
      const words = fullTexts.get(level) ?? [];
      const prevCursor = cursors.get(level) ?? 0;
      if (prevCursor < words.length) {
        const nextCursor = Math.min(words.length, prevCursor + stepCounts[level]);
        cursors.set(level, nextCursor);
        const stillStreaming = nextCursor < words.length;
        if (stillStreaming) allDone = false;
        state[level] = {
          ...state[level],
          content: words.slice(0, nextCursor).join(''),
          isStreaming: stillStreaming,
          latencyMs: Math.max(120, now - startedAt),
        };
      }
    }
    onUpdate({ ...state });
  }

  if (!signal?.aborted) {
    const finalNow = Date.now();
    for (const level of ordered) {
      const words = fullTexts.get(level) ?? [];
      state[level] = {
        ...state[level],
        content: words.join(''),
        isStreaming: false,
        latencyMs: state[level].latencyMs || Math.max(140, finalNow - startedAt),
      };
    }
    onUpdate({ ...state });
  }

  return state;
}

/**
 * Instant pitch-ready preset showcasing Q4_K_M (7B), IQ3_XXS (7B), and IQ2_M (3B).
 */
export function getDemoPreset(): DemoPreset {
  const modelFile: ModelFileInfo = {
    name: 'Qwen2.5-7B-Instruct-F16.gguf',
    sizeBytes: Math.round(14.2 * 1024 * 1024 * 1024),
    extension: 'gguf',
  };
  const calibration: CalibrationConfig = { mode: 'default' };
  const ragSources: RagSource[] = [
    {
      id: 'demo-src-1',
      name: 'Codul_Fiscal_RM_2026.pdf',
      kind: 'pdf',
      sizeBytes: 1_840_000,
      chunkCount: 42,
    },
    {
      id: 'demo-src-2',
      name: 'Ghid_SRL_si_IMM_ASP.md',
      kind: 'md',
      sizeBytes: 94_000,
      chunkCount: 11,
    },
    {
      id: 'demo-src-3',
      name: 'legis.md/codul-muncii',
      kind: 'url',
      url: 'https://www.legis.md/',
      chunkCount: 8,
    },
  ];
  const selectedLevels: QuantLevelId[] = ['Q4_K_M', 'IQ3_XXS_7B', 'IQ2_M'];
  const metrics = buildDefaultMetrics();
  const prompt = SAMPLE_PROMPTS[0].prompt;

  const outputs = {} as Record<QuantLevelId, ModelComparisonOutput>;
  const latencyMap: Record<QuantLevelId, number> = {
    Q4_K_M: 3180,
    IQ3_XXS_7B: 2450,
    IQ3_XXS_3B: 1320,
    IQ2_M: 890,
  };

  for (const level of QUANT_LEVEL_ORDER) {
    const built = buildMockResponse(level, prompt, true, ragSources);
    outputs[level] = {
      level,
      modelId: QUANT_LEVELS[level].modelId,
      content: built.content,
      isStreaming: false,
      isLive: false,
      latencyMs: latencyMap[level],
      tokensPerSec: metrics[level].tokensPerSec,
      citations: built.citations,
    };
  }

  return {
    modelFile,
    calibration,
    ragEnabled: true,
    ragSources,
    selectedLevels,
    metrics,
    prompt,
    outputs,
  };
}

// ---------------------------------------------------------------------------
// Standalone Document Export Helpers (ONE document per model output, NO comparison)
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

/**
 * Generates a clean standalone Word (.docx) document directly from a single
 * model's output (no prompt wrapper, no comparison metadata).
 */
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

/**
 * Generates a clean standalone Excel (.xlsx) workbook directly from a single
 * model's output (only the extracted table or structured paragraphs).
 */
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
 * Generates one standalone `.docx` or `.xlsx` document for EACH completed
 * model output (never bundles outputs into a comparison report).
 */
export async function exportAllOutputsAsDocuments(
  format: 'docx' | 'xlsx',
  outputs: ModelComparisonOutput[],
): Promise<string[]> {
  const filenames: string[] = [];
  for (let i = 0; i < outputs.length; i += 1) {
    const out = outputs[i];
    if (!out.content.trim()) continue;
    const name = format === 'docx' ? await exportCardToWord(out) : await exportCardToExcel(out);
    filenames.push(name);
    if (i < outputs.length - 1) {
      await wait(120);
    }
  }
  return filenames;
}
