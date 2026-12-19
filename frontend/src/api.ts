/**
 * RoQuant — Single API Layer (Live FastAPI Backend + Offline Demo Fallback)
 *
 * Wired directly to the real backend endpoints in `backend/routes.py`:
 * - GET    /api/models               (list compiled GGUF artifacts on disk)
 * - GET    /api/benchmarks           (real size, RAM, speed, PPL & QA metrics)
 * - POST   /api/run                  (real llama.cpp inference per model_id)
 * - GET    /api/sources              (list RAG sources)
 * - POST   /api/sources/upload       (upload RAG file)
 * - POST   /api/sources/text         (import URL/text reference note)
 * - DELETE /api/sources/{source_id}  (delete RAG source)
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

function buildDefaultMetrics(): Record<QuantLevelId, QuantLevelMetrics> {
  const result = {} as Record<QuantLevelId, QuantLevelMetrics>;
  for (const id of QUANT_LEVEL_ORDER) {
    const spec = QUANT_LEVELS[id];
    const reductionPct = Math.round((1 - spec.baseSizeGb / spec.fp16ReferenceGb) * 100);
    result[id] = {
      level: id,
      modelId: spec.modelId,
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
        // Blend QA accuracy and perplexity signal smoothly into a 0-100 score
        const pplPenalty =
          typeof bench.ppl_ro === 'number' ? Math.max(0, (bench.ppl_ro - 6.0) * 3.5) : 0;
        fluency = Math.round(
          Math.min(99, Math.max(55, 0.55 * bench.qa_accuracy_pct + 0.45 * (98 - pplPenalty))),
        );
      }

      metrics[id] = {
        level: id,
        modelId: spec.modelId,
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
 * Refreshes real model metadata from the backend when connected, or simulates
 * a short 3-stage calibration/load sequence in offline demo mode.
 */
export async function quantizeAndLoad(params: {
  modelFile: ModelFileInfo;
  calibration: CalibrationConfig;
  quantLevels: QuantLevelId[];
  backendConnected?: boolean;
  onProgress?: (stage: string) => void;
}): Promise<Record<QuantLevelId, QuantLevelMetrics>> {
  const { calibration, quantLevels, backendConnected, onProgress } = params;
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

  return buildDefaultMetrics();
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
 * backend is connected (avoiding OOM by letting `llama-server` swap models
 * cleanly between runs). Falls back to simulated streaming offline.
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
      state[level] = {
        level,
        modelId: spec.modelId,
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
      const activeCitations: CitationRef[] =
        ragEnabled && ragSources.length > 0
          ? ragSources.slice(0, 3).map((src, idx) => ({
              index: idx + 1,
              sourceId: src.id,
              sourceName: src.name,
              excerpt: 'Context injectat de backend/sources.py în promptul trimis modelului local.',
            }))
          : [];

      onStatus?.(`Running real model: ${spec.modelId}...`);
      state[level] = {
        ...state[level],
        isStreaming: true,
        statusText: `Loading & running ${spec.modelId} on llama.cpp...`,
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
            model_id: spec.modelId,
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
          modelId: data.model_id || spec.modelId,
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
    const built = buildMockResponse(level, prompt, ragEnabled, ragSources);
    const words = built.content.match(/\S+\s*/g) ?? [built.content];
    fullTexts.set(level, words);
    cursors.set(level, 0);
    state[level] = {
      level,
      modelId: spec.modelId,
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
// Export Helpers (.docx Word-compatible & .xlsx SpreadsheetML XML downloads)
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

function markdownToSimpleHtml(markdown: string): string {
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
    const line = rawLine.trim();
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
      htmlParts.push(`<h3 style="color:#1A73E8;margin:14px 0 6px;">${escapeHtml(line.slice(4))}</h3>`);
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

function buildSpreadsheetXml(sheets: Array<{ name: string; rows: Array<Array<string | number>> }>): string {
  const worksheetXml = sheets
    .map((sheet) => {
      const safeName = escapeXml(sheet.name.slice(0, 31));
      const rowsXml = sheet.rows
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
      return `<Worksheet ss:Name="${safeName}"><Table>${rowsXml}</Table></Worksheet>`;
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
 ${worksheetXml}
</Workbook>`;
}

function buildWordHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:w="urn:schemas-microsoft-com:office:word"
 xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
</head>
<body style="font-family:Calibri,Arial,sans-serif;color:#0F172A;max-width:780px;margin:24px auto;">
  <div style="border-bottom:2px solid #1A73E8;padding-bottom:8px;margin-bottom:16px;">
    <h1 style="margin:0;color:#1A73E8;font-size:18pt;">${escapeHtml(title)}</h1>
    <p style="margin:4px 0 0;color:#475569;font-size:9.5pt;">Generat cu RoQuant — Romanian-Aware Quantizer · ${escapeHtml(new Date().toLocaleString('ro-RO'))}</p>
  </div>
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

/** Exports a single quantization card output as a Word-compatible .docx file. */
export async function exportCardToWord(
  output: ModelComparisonOutput,
  prompt: string,
  ragSources: RagSource[],
): Promise<string> {
  const filename = `roquant-${output.modelId}-raport.docx`;
  const sourcesHtml =
    ragSources.length > 0 && output.citations.length > 0
      ? `<h4 style="margin-top:16px;color:#334155;">Surse utilizate (RAG)</h4><ul>${output.citations
          .map((c) => `<li><strong>[${c.index}] ${escapeHtml(c.sourceName)}</strong> — ${escapeHtml(c.excerpt)}</li>`)
          .join('')}</ul>`
      : '';

  const html = buildWordHtml(
    `RoQuant — Raport ${QUANT_LEVELS[output.level].label}`,
    `<p style="background:#F1F4F9;padding:10px 12px;border-radius:8px;"><strong>Prompt:</strong> ${escapeHtml(prompt)}</p>
     <p style="font-size:9.5pt;color:#475569;">Model: ${escapeHtml(output.modelId)} · Sursă: ${output.isLive ? 'Live llama.cpp' : 'Demo'} · Latență: ${output.latencyMs} ms · Viteză: ${output.tokensPerSec} t/s</p>
     ${markdownToSimpleHtml(output.content)}
     ${sourcesHtml}`,
  );

  triggerBrowserDownload(
    filename,
    html,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  return filename;
}

/** Exports a single quantization card output (parsed table if present) as .xlsx. */
export async function exportCardToExcel(
  output: ModelComparisonOutput,
  prompt: string,
): Promise<string> {
  const filename = `roquant-${output.modelId}-date.xlsx`;
  const tableRows = extractMarkdownTable(output.content);
  const sheetRows: Array<Array<string | number>> =
    tableRows.length > 0
      ? tableRows
      : [
          ['Câmp', 'Valoare'],
          ['Model ID', output.modelId],
          ['Nivel cuantizare', QUANT_LEVELS[output.level].label],
          ['Prompt', prompt],
          ['Latență (ms)', output.latencyMs],
          ['Viteză (t/s)', output.tokensPerSec],
          ['Răspuns', output.content.replace(/\n+/g, ' ').trim()],
        ];

  const xml = buildSpreadsheetXml([
    { name: output.level.slice(0, 31), rows: sheetRows },
    {
      name: 'Meta',
      rows: [
        ['Câmp', 'Valoare'],
        ['Prompt', prompt],
        ['Model ID', output.modelId],
        ['Mod', output.isLive ? 'Live llama.cpp' : 'Demo'],
        ['Latență (ms)', output.latencyMs],
        ['Viteză (t/s)', output.tokensPerSec],
      ],
    },
  ]);

  triggerBrowserDownload(
    filename,
    xml,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  return filename;
}

/** Exports the full side-by-side comparison report (prompt, metrics, outputs, sources). */
export async function exportComparisonReport(
  format: 'docx' | 'xlsx',
  payload: {
    modelName: string;
    prompt: string;
    selectedLevels: QuantLevelId[];
    metrics: Record<QuantLevelId, QuantLevelMetrics>;
    outputs: Partial<Record<QuantLevelId, ModelComparisonOutput>>;
    ragSources: RagSource[];
    ragEnabled: boolean;
  },
): Promise<string> {
  const { modelName, prompt, selectedLevels, metrics, outputs, ragSources, ragEnabled } = payload;
  const ordered = sortLevelsByOrder(selectedLevels);

  if (format === 'docx') {
    const filename = 'roquant-comparatie-raport.docx';
    const metricRows = ordered
      .map((lvl) => {
        const m = metrics[lvl];
        return `<tr><td>${escapeHtml(QUANT_LEVELS[lvl].label)}</td><td>${escapeHtml(m.sizeLabel)}</td><td>${m.reductionPct}%</td><td>${m.tokensPerSec} t/s</td><td>${m.memoryGb} GB</td><td>${escapeHtml(m.estQuantTimeShort)}</td><td>${m.romanianFluencyScore}/100</td></tr>`;
      })
      .join('');

    const sectionsHtml = ordered
      .map((lvl) => {
        const out = outputs[lvl];
        if (!out) return '';
        return `<div style="margin-top:18px;padding-top:10px;border-top:1px solid #CBD5E1;">
          <h2 style="margin:0 0 6px;color:#0F172A;font-size:13pt;">${escapeHtml(QUANT_LEVELS[lvl].label)} — ${escapeHtml(out.modelId)} (${out.latencyMs} ms · ${out.tokensPerSec} t/s)</h2>
          ${markdownToSimpleHtml(out.content)}
        </div>`;
      })
      .join('');

    const sourcesHtml =
      ragEnabled && ragSources.length > 0
        ? `<div style="margin-top:18px;padding-top:10px;border-top:1px solid #CBD5E1;">
            <h3 style="color:#1A73E8;">Surse RAG active</h3>
            <ul>${ragSources.map((s) => `<li>${escapeHtml(s.name)} (${s.kind.toUpperCase()})</li>`).join('')}</ul>
          </div>`
        : '';

    const html = buildWordHtml(
      'RoQuant — Raport Comparativ Cuantizare Română',
      `<p><strong>Model de referință:</strong> ${escapeHtml(modelName)}</p>
       <p style="background:#F1F4F9;padding:10px 12px;border-radius:8px;"><strong>Prompt comparat:</strong> ${escapeHtml(prompt || '(Niciun prompt rulat încă)')}</p>
       <h3 style="color:#1A73E8;">Metrici comparative</h3>
       <table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%;font-size:9.5pt;">
        <thead><tr style="background:#E8F0FE;"><th align="left">Nivel</th><th align="left">Dimensiune</th><th align="left">Reducere</th><th align="left">Viteză</th><th align="left">Memorie</th><th align="left">Timp cuant.</th><th align="left">Fluență RO</th></tr></thead>
        <tbody>${metricRows}</tbody>
       </table>
       ${sectionsHtml}
       ${sourcesHtml}`,
    );

    triggerBrowserDownload(
      filename,
      html,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    return filename;
  }

  const filename = 'roquant-comparatie-date.xlsx';
  const metricsSheet: Array<Array<string | number>> = [
    [
      'Nivel',
      'Model ID',
      'Dimensiune',
      'Reducere (%)',
      'Viteză (t/s)',
      'Memorie (GB)',
      'Timp cuantizare (est.)',
      'Fluență RO (/100)',
      'Latență (ms)',
    ],
    ...ordered.map((lvl) => {
      const m = metrics[lvl];
      return [
        QUANT_LEVELS[lvl].label,
        m.modelId,
        m.sizeLabel,
        m.reductionPct,
        m.tokensPerSec,
        m.memoryGb,
        m.estQuantTimeShort,
        m.romanianFluencyScore,
        outputs[lvl]?.latencyMs ?? 0,
      ];
    }),
  ];

  const sheets: Array<{ name: string; rows: Array<Array<string | number>> }> = [
    { name: 'Metrici', rows: metricsSheet },
    {
      name: 'Raspunsuri',
      rows: [
        ['Nivel', 'Model ID', 'Mod', 'Prompt', 'Răspuns'],
        ...ordered.map((lvl) => [
          QUANT_LEVELS[lvl].label,
          metrics[lvl].modelId,
          outputs[lvl]?.isLive ? 'Live' : 'Demo',
          prompt,
          (outputs[lvl]?.content ?? '').replace(/\n+/g, ' ').trim(),
        ]),
      ],
    },
  ];

  for (const lvl of ordered) {
    const table = outputs[lvl] ? extractMarkdownTable(outputs[lvl]!.content) : [];
    if (table.length > 0) {
      sheets.push({ name: `Tabel_${lvl}`.slice(0, 31), rows: table });
    }
  }

  if (ragEnabled && ragSources.length > 0) {
    sheets.push({
      name: 'Surse_RAG',
      rows: [
        ['Nume sursă', 'Tip', 'Fragmente', 'URL'],
        ...ragSources.map((s) => [s.name, s.kind.toUpperCase(), s.chunkCount, s.url ?? '']),
      ],
    });
  }

  triggerBrowserDownload(
    filename,
    buildSpreadsheetXml(sheets),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  return filename;
}
