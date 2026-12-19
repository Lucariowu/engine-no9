/**
 * RoQuant — Single API & Mock Adapter Layer
 *
 * All quantization, inference/streaming, RAG source management, and document
 * export (.docx / .xlsx) operations are isolated here so real backend
 * endpoints can be plugged in without touching UI components.
 *
 * Existing backend routes available in this repo:
 * - POST   /api/compile              (quantization job start)
 * - GET    /api/compile/{job_id}     (quantization job polling)
 * - POST   /api/run                  (grounded Romanian inference)
 * - GET    /api/sources              (list RAG sources)
 * - POST   /api/sources/upload       (upload RAG file)
 * - DELETE /api/sources/{source_id}  (delete RAG source)
 * - GET    /api/files/{filename}     (download generated .docx/.xlsx)
 */

export type QuantLevelId = 'FP16' | 'Q8_0' | 'Q4_K_M' | 'Q2_K';

export type AppStatus = 'idle' | 'quantizing' | 'ready';

export interface QuantLevelSpec {
  id: QuantLevelId;
  label: string;
  shortLabel: string;
  description: string;
  bitsPerWeight: number;
  sizeFactor: number;
  speedMultiplier: number;
  memoryOverheadGb: number;
  baseFluencyScore: number;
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
}

export interface QuantLevelMetrics {
  level: QuantLevelId;
  sizeGb: number;
  sizeLabel: string;
  reductionPct: number;
  tokensPerSec: number;
  memoryGb: number;
  romanianFluencyScore: number;
}

export interface CitationRef {
  index: number;
  sourceId: string;
  sourceName: string;
  excerpt: string;
}

export interface ModelComparisonOutput {
  level: QuantLevelId;
  content: string;
  isStreaming: boolean;
  latencyMs: number;
  tokensPerSec: number;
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

export const QUANT_LEVEL_ORDER: QuantLevelId[] = ['FP16', 'Q8_0', 'Q4_K_M', 'Q2_K'];

export const QUANT_LEVELS: Record<QuantLevelId, QuantLevelSpec> = {
  FP16: {
    id: 'FP16',
    label: 'FP16 Baseline',
    shortLabel: 'FP16',
    description: 'Referință fără pierderi',
    bitsPerWeight: 16,
    sizeFactor: 1.0,
    speedMultiplier: 1.0,
    memoryOverheadGb: 1.2,
    baseFluencyScore: 98,
    pastelBg: 'bg-purple-50',
    pastelBgStrong: 'bg-purple-100',
    pastelText: 'text-purple-900',
    pastelRing: 'ring-purple-300',
    barColor: 'bg-purple-600',
    dotColor: 'bg-purple-600',
    chipActive: 'bg-purple-100 text-purple-900 ring-2 ring-purple-400/70',
  },
  Q8_0: {
    id: 'Q8_0',
    label: 'Q8_0 High',
    shortLabel: 'Q8_0',
    description: 'Precizie ridicată · 8-bit',
    bitsPerWeight: 8,
    sizeFactor: 0.53,
    speedMultiplier: 1.65,
    memoryOverheadGb: 0.9,
    baseFluencyScore: 96,
    pastelBg: 'bg-sky-50',
    pastelBgStrong: 'bg-sky-100',
    pastelText: 'text-sky-900',
    pastelRing: 'ring-sky-300',
    barColor: 'bg-sky-600',
    dotColor: 'bg-sky-600',
    chipActive: 'bg-sky-100 text-sky-900 ring-2 ring-sky-400/70',
  },
  Q4_K_M: {
    id: 'Q4_K_M',
    label: 'Q4_K_M Balanced',
    shortLabel: 'Q4_K_M',
    description: 'Calibrat RO · 4-bit optim',
    bitsPerWeight: 4.8,
    sizeFactor: 0.31,
    speedMultiplier: 2.55,
    memoryOverheadGb: 0.7,
    baseFluencyScore: 93,
    pastelBg: 'bg-emerald-50',
    pastelBgStrong: 'bg-emerald-100',
    pastelText: 'text-emerald-900',
    pastelRing: 'ring-emerald-300',
    barColor: 'bg-emerald-600',
    dotColor: 'bg-emerald-600',
    chipActive: 'bg-emerald-100 text-emerald-900 ring-2 ring-emerald-400/70',
  },
  Q2_K: {
    id: 'Q2_K',
    label: 'Q2_K Ultra-Compact',
    shortLabel: 'Q2_K',
    description: 'Ultra-compact · 2-bit',
    bitsPerWeight: 2.6,
    sizeFactor: 0.19,
    speedMultiplier: 3.45,
    memoryOverheadGb: 0.5,
    baseFluencyScore: 76,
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

function buildMetricsForModel(
  baseSizeBytes: number,
  calibrationMode: 'default' | 'custom',
): Record<QuantLevelId, QuantLevelMetrics> {
  const safeBytes = Math.max(baseSizeBytes || 0, 1.5 * 1024 * 1024 * 1024);
  const fp16Gb = safeBytes / (1024 * 1024 * 1024);
  // Real-world inspired throughput baseline scaled smoothly by model size
  const baseSpeed = Math.max(7.2, Math.min(28.0, 92 / Math.max(fp16Gb, 3.5)));
  const calibrationBonus = calibrationMode === 'default' ? 0 : 1;

  const result = {} as Record<QuantLevelId, QuantLevelMetrics>;
  for (const id of QUANT_LEVEL_ORDER) {
    const spec = QUANT_LEVELS[id];
    const sizeGb = Number((fp16Gb * spec.sizeFactor).toFixed(2));
    const reductionPct = id === 'FP16' ? 0 : Math.round((1 - spec.sizeFactor) * 100);
    const tokensPerSec = Number((baseSpeed * spec.speedMultiplier).toFixed(1));
    const memoryGb = Number((sizeGb + spec.memoryOverheadGb).toFixed(2));
    const fluency = Math.min(99, spec.baseFluencyScore + (id === 'FP16' ? 0 : calibrationBonus));

    result[id] = {
      level: id,
      sizeGb,
      sizeLabel: sizeGb >= 1 ? `${sizeGb.toFixed(2)} GB` : `${Math.round(sizeGb * 1024)} MB`,
      reductionPct,
      tokensPerSec,
      memoryGb,
      romanianFluencyScore: fluency,
    };
  }
  return result;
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
 * Placeholder for POST /api/compile + polling GET /api/compile/{job_id}.
 * Simulates a brief 3-stage Romanian-aware calibration & loading sequence.
 */
export async function quantizeAndLoad(params: {
  modelFile: ModelFileInfo;
  calibration: CalibrationConfig;
  quantLevels: QuantLevelId[];
  onProgress?: (stage: string) => void;
}): Promise<Record<QuantLevelId, QuantLevelMetrics>> {
  const { modelFile, calibration, quantLevels, onProgress } = params;
  const stages = [
    `Analiză straturi sensibile RO (${quantLevels.length} variante)...`,
    calibration.mode === 'default'
      ? 'Aplicare calibrare imatrix (Corpus Român Implicit)...'
      : `Aplicare calibrare imatrix (${calibration.customFileName ?? 'dataset personalizat'})...`,
    'Încărcare variante cuantizate în memorie...',
  ];

  for (const stage of stages) {
    onProgress?.(stage);
    await wait(520);
  }

  return buildMetricsForModel(modelFile.sizeBytes, calibration.mode);
}

function inferSourceKind(name: string, explicitUrl?: string): RagSourceKind {
  if (explicitUrl) return 'url';
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'pdf' || ext === 'txt' || ext === 'md' || ext === 'docx' || ext === 'xlsx') {
    return ext;
  }
  return 'txt';
}

/**
 * Placeholder for POST /api/sources/upload or URL ingestion endpoint.
 */
export async function addRagSource(params: {
  name: string;
  sizeBytes?: number;
  url?: string;
}): Promise<RagSource> {
  await wait(120);
  const kind = inferSourceKind(params.name, params.url);
  const id = `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const chunkCount = kind === 'url' ? 6 : Math.max(3, Math.min(48, Math.round((params.sizeBytes ?? 24000) / 4096)));
  return {
    id,
    name: params.name,
    kind,
    sizeBytes: params.sizeBytes,
    url: params.url,
    chunkCount,
  };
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

  const count = Math.min(ragSources.length, level === 'Q2_K' ? 2 : 3);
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
): { content: string; citations: CitationRef[]; promptKind: 'fiscal' | 'srl' | 'labor' | 'general' } {
  const promptKind = detectPromptKind(prompt);
  const citations = buildCitationsForLevel(level, ragEnabled, ragSources, promptKind);
  const c1 = citations[0] ? ' [1]' : '';
  const c2 = citations[1] ? ' [2]' : '';
  const c3 = citations[2] ? ' [3]' : '';

  if (promptKind === 'fiscal') {
    if (level === 'FP16') {
      return {
        promptKind,
        citations,
        content: `### Rezumat executiv — Cotele fiscale din Republica Moldova

Conform cadrului fiscal în vigoare, obligațiile principale pentru companii și salariați sunt sintetizate mai jos${c1}:

| Taxă / Contribuție | Cotă standard | Cotă redusă / Regim | Plătitor principal | Bază legală |
| --- | --- | --- | --- | --- |
| TVA | 20% | 8% (alimente de bază, HoReCa, medicamente) | Furnizor / consumator final | Codul Fiscal, Titlul III${c1} |
| Impozit pe venit (persoane fizice) | 12% | Scutire personală anuală aplicabilă | Angajat (reținere la sursă) | Codul Fiscal, Art. 15${c2} |
| Impozit pe venit (juridice) | 12% | 4% pentru ÎMM (regim operațional) | Companie | Codul Fiscal, Titlul II${c2} |
| Contribuții CAS (sector privat) | 24% | 29% sector bugetar | Angajator | Legea nr. 489/1999${c3} |
| Prime CNAM (asigurare medicală) | 9% | Sumă fixă pentru neasigurați | Angajat / asigurat | Legea nr. 1593/2002${c3} |

**Concluzie pentru nota internă:** Bugetarea corectă a costului salarial total trebuie să includă contribuția de **24% CAS** la nivelul angajatorului, în timp ce angajatul suportă **9% CNAM** și **12% impozit pe venit** (după deducerea contribuțiilor și scutirilor aplicabile).`,
      };
    }

    if (level === 'Q8_0') {
      return {
        promptKind,
        citations,
        content: `### Rezumat executiv — Regim fiscal Republica Moldova

Mai jos este comparația principalelor taxe și contribuții obligatorii aplicabile în mediul de afaceri din RM${c1}:

| Taxă / Contribuție | Cotă standard | Observații / Excepții | Plătitor |
| --- | --- | --- | --- |
| TVA | 20% | 8% pentru pâine, lactate, medicamente și servicii HoReCa | Furnizor plătitor TVA${c1} |
| Impozit pe venit (PF) | 12% | Se aplică după scutirile personale | Angajat${c2} |
| Impozit pe venit (PJ) | 12% | 4% din venitul operațional pentru ÎMM | Companie${c2} |
| CAS (sector privat) | 24% | 29% pentru sectorul bugetar | Angajator${c3} |
| CNAM | 9% | Primă obligatorie de asigurare medicală | Angajat${c3} |

**Recomandare:** Utilizați tabelul de mai sus în format **.xlsx** pentru modelarea rapidă a bugetului salarial și în **.docx** pentru circulație internă.`,
      };
    }

    if (level === 'Q4_K_M') {
      return {
        promptKind,
        citations,
        content: `### Notă executivă — Cotele fiscale din RM (Q4_K_M calibrat RO)

Modelul comprimă dimensiunea cu **69%** păstrând acuratețea diacriticelor și structura tabelară${c1}:

| Taxă / Contribuție | Cotă standard | Cotă redusă / Observații | Plătitor |
| --- | --- | --- | --- |
| TVA | 20% | 8% (produse esențiale, HoReCa, medicamente) | Furnizor${c1} |
| Impozit pe venit | 12% | 4% regim simplificat ÎMM | Angajat / Companie${c2} |
| CAS (sector privat) | 24% | 29% instituții publice | Angajator${c3} |
| CNAM (asigurare medicală) | 9% | Reținut direct din salariul brut | Angajat${c3} |

**Sinteză:** Pentru o notă internă completă, evidențiați diferența dintre costul brut al angajatorului (+24% CAS) și reținerile din salariul angajatului (9% CNAM și 12% impozit pe venit).`,
      };
    }

    // Q2_K — faster, visibly slightly rougher diacritics / briefer phrasing
    return {
      promptKind,
      citations,
      content: `### Cotele fiscale RM (rezumat scurt)

Principalele cote fiscale din Moldova sunt${c1}:

| Taxa | Cota | Cine plateste |
| --- | --- | --- |
| TVA | 20% (redus 8%) | Consumator / firma${c1} |
| Impozit venit | 12% | Angajat / companie${c2} |
| CAS privat | 24% | Angajator${c2} |
| CNAM | 9% | Angajat |

Nota: modelul ultra-compact Q2_K raspunde foarte rapid si pastreaza cifrele de baza, dar poate omite uneori diacriticele (ă, â, î, ș, ț) si detaliile juridice privind exceptiile pentru IMM-uri.`,
    };
  }

  if (promptKind === 'srl') {
    if (level === 'Q2_K') {
      return {
        promptKind,
        citations,
        content: `### Pasi inregistrare SRL in Moldova

1. Verificati denumirea firmei la ASP${c1}.
2. Pregatiti cererea tip, actul de constituire si decizia fondatorilor.
3. Achitati taxa de inregistrare (standard 24h sau urgenta)${c2}.
4. Deschideti cont bancar si inregistrati compania fiscal.

Observatie: raspuns sintetic, ideal pentru schite rapide; unele diacritice lipsesc din cauza cuantizarii agresive pe 2 biti.`,
      };
    }

    return {
      promptKind,
      citations,
      content: `### Înregistrarea unui SRL în Republica Moldova (${level})

Procedura la **Agenția Servicii Publice (ASP)** presupune următorii pași principali${c1}:

| Etapa | Documente necesare | Termen estimat |
| --- | --- | --- |
| 1. Rezervarea denumirii | Cerere + verificarea disponibilității denumirii | Pe loc${c1} |
| 2. Depunerea dosarului | Decizia de fondare, statutul/actul de constituire, buletinele fondatorilor | 1 zi lucrătoare${c2} |
| 3. Achitarea taxei de stat | Dovada plății (regim standard 24h sau urgență 4h) | La depunere${c2} |
| 4. Activare post-înregistrare | Extras din Registrul de Stat, cont bancar, evidență fiscală | 1–2 zile${c3} |

- **Bază recomandată:** ${level === 'Q4_K_M' ? 'Calibrarea pe corpus românesc păstrează terminologia juridică exactă la o fracțiune din memoria FP16.' : 'Terminologie juridică și administrativă complet aliniată cu ghidurile oficiale ASP.'}`,
    };
  }

  if (promptKind === 'labor') {
    if (level === 'Q2_K') {
      return {
        promptKind,
        citations,
        content: `### Nota informativa — Codul Muncii

- Durata saptamanii de lucru este de maximum 40 de ore${c1}.
- Concediul anual de odihna platit are cel putin 28 de zile calendaristice${c2}.
- Concediul poate fi impartit, cu o parte de minimum 14 zile.

Nota: formulare compacta generata la viteza maxima pe 2 biti.`,
      };
    }

    return {
      promptKind,
      citations,
      content: `### Notă informativă — Timpul de muncă și concediul anual (${level})

În conformitate cu prevederile **Codului Muncii al Republicii Moldova**, se stabilesc următoarele reguli de bază${c1}:

- **Durata săptămânii de lucru:** maximum **40 de ore pe săptămână** pentru salariații cu normă întreagă (Art. 95)${c1}.
- **Concediul anual de odihnă plătit:** minimum **28 de zile calendaristice**, excluzând zilele de sărbătoare nelucrătoare (Art. 113)${c2}.
- **Fracționarea concediului:** poate fi acordat în tranșe prin acordul părților, cu condiția ca una dintre tranșe să aibă cel puțin **14 zile calendaristice** (Art. 115)${c3}.

| Parametru | Valoare minimă / maximă | Referință legală |
| --- | --- | --- |
| Program normal săptămânal | Max. 40 ore | Codul Muncii, Art. 95 |
| Concediu anual plătit | Min. 28 zile calendaristice | Codul Muncii, Art. 113 |
| Tranșă minimă continuă | Min. 14 zile calendaristice | Codul Muncii, Art. 115 |`,
    };
  }

  // Generic Romanian prompt
  if (level === 'Q2_K') {
    return {
      promptKind,
      citations,
      content: `Raspuns rapid (${level}) pentru: "${prompt}".\n\n- Rezumat scurt generat local, fara trimitere de date in cloud${c1}.\n- Viteza mare de raspuns, dar acuratete redusa a diacriticelor comparativ cu Q4_K_M calibrat pe romana${c2}.`,
    };
  }

  return {
    promptKind,
    citations,
    content: `### Răspuns generat local — ${level}\n\nAnaliză pentru solicitarea: **„${prompt}”**${c1}.\n\n- **Acuratețe lingvistică:** Diacriticele românești (**ă, â, î, ș, ț**) și structura frazelor sunt păstrate clar datorită calibrării pe corpusul românesc${c2}.\n- **Execuție locală:** Procesare privată pe dispozitiv${ragEnabled ? `, ancorată în ${ragSources.length} sursă(e) RAG active` : ''}.\n- **Export pregătit:** Puteți descărca instant acest răspuns în format **Word (.docx)** sau **Excel (.xlsx)** folosind acțiunile de mai jos.`,
  };
}

/**
 * Placeholder for concurrent streaming against POST /api/run.
 * Emits realistic token-by-token updates tailored to each quant level's speed.
 */
export async function streamComparison(params: {
  prompt: string;
  quantLevels: QuantLevelId[];
  metrics: Record<QuantLevelId, QuantLevelMetrics>;
  ragEnabled: boolean;
  ragSources: RagSource[];
  onUpdate: (outputs: Record<QuantLevelId, ModelComparisonOutput>) => void;
  signal?: AbortSignal;
}): Promise<Record<QuantLevelId, ModelComparisonOutput>> {
  const { prompt, quantLevels, metrics, ragEnabled, ragSources, onUpdate, signal } = params;

  const state = {} as Record<QuantLevelId, ModelComparisonOutput>;
  const fullTexts = new Map<QuantLevelId, string[]>();
  const cursors = new Map<QuantLevelId, number>();
  const startTimes = new Map<QuantLevelId, number>();
  const startedAt = Date.now();

  for (const level of quantLevels) {
    const built = buildMockResponse(level, prompt, ragEnabled, ragSources);
    const words = built.content.match(/\S+\s*/g) ?? [built.content];
    fullTexts.set(level, words);
    cursors.set(level, 0);
    startTimes.set(level, startedAt);
    state[level] = {
      level,
      content: '',
      isStreaming: true,
      latencyMs: 0,
      tokensPerSec: metrics[level]?.tokensPerSec ?? 12,
      citations: built.citations,
    };
  }

  onUpdate({ ...state });

  const stepCounts: Record<QuantLevelId, number> = {
    FP16: 3,
    Q8_0: 5,
    Q4_K_M: 8,
    Q2_K: 11,
  };

  let allDone = false;
  while (!allDone && !signal?.aborted) {
    await wait(55, signal);
    if (signal?.aborted) break;

    allDone = true;
    const now = Date.now();
    for (const level of quantLevels) {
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
          latencyMs: Math.max(120, now - (startTimes.get(level) ?? startedAt)),
        };
      }
    }
    onUpdate({ ...state });
  }

  if (!signal?.aborted) {
    const finalNow = Date.now();
    for (const level of quantLevels) {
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
 * Returns an instant pitch-ready preset showcasing a 7B model compared across
 * FP16 Baseline, Q4_K_M Balanced (RO-calibrated), and Q2_K Ultra-Compact.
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
  const selectedLevels: QuantLevelId[] = ['FP16', 'Q4_K_M', 'Q2_K'];
  const metrics = buildMetricsForModel(modelFile.sizeBytes, 'default');
  const prompt = SAMPLE_PROMPTS[0].prompt;

  const outputs = {} as Record<QuantLevelId, ModelComparisonOutput>;
  const latencyMap: Record<QuantLevelId, number> = {
    FP16: 4120,
    Q8_0: 2560,
    Q4_K_M: 1580,
    Q2_K: 940,
  };

  for (const level of QUANT_LEVEL_ORDER) {
    const built = buildMockResponse(level, prompt, true, ragSources);
    outputs[level] = {
      level,
      content: built.content,
      isStreaming: false,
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
  const filename = `roquant-${output.level.toLowerCase()}-raport.docx`;
  const sourcesHtml =
    ragSources.length > 0 && output.citations.length > 0
      ? `<h4 style="margin-top:16px;color:#334155;">Surse utilizate (RAG)</h4><ul>${output.citations
          .map((c) => `<li><strong>[${c.index}] ${escapeHtml(c.sourceName)}</strong> — ${escapeHtml(c.excerpt)}</li>`)
          .join('')}</ul>`
      : '';

  const html = buildWordHtml(
    `RoQuant — Raport ${QUANT_LEVELS[output.level].label}`,
    `<p style="background:#F1F4F9;padding:10px 12px;border-radius:8px;"><strong>Prompt:</strong> ${escapeHtml(prompt)}</p>
     <p style="font-size:9.5pt;color:#475569;">Latență: ${output.latencyMs} ms · Viteză: ${output.tokensPerSec} tok/s</p>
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
  const filename = `roquant-${output.level.toLowerCase()}-date.xlsx`;
  const tableRows = extractMarkdownTable(output.content);
  const sheetRows: Array<Array<string | number>> =
    tableRows.length > 0
      ? tableRows
      : [
          ['Câmp', 'Valoare'],
          ['Nivel cuantizare', QUANT_LEVELS[output.level].label],
          ['Prompt', prompt],
          ['Latență (ms)', output.latencyMs],
          ['Viteză (tok/s)', output.tokensPerSec],
          ['Răspuns', output.content.replace(/\n+/g, ' ').trim()],
        ];

  const xml = buildSpreadsheetXml([
    { name: output.level, rows: sheetRows },
    {
      name: 'Meta',
      rows: [
        ['Câmp', 'Valoare'],
        ['Prompt', prompt],
        ['Nivel cuantizare', output.level],
        ['Latență (ms)', output.latencyMs],
        ['Viteză (tok/s)', output.tokensPerSec],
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

  if (format === 'docx') {
    const filename = 'roquant-comparatie-raport.docx';
    const metricRows = selectedLevels
      .map((lvl) => {
        const m = metrics[lvl];
        return `<tr><td>${escapeHtml(QUANT_LEVELS[lvl].label)}</td><td>${escapeHtml(m.sizeLabel)}</td><td>${m.reductionPct}%</td><td>${m.tokensPerSec} tok/s</td><td>${m.memoryGb} GB</td><td>${m.romanianFluencyScore}/100</td></tr>`;
      })
      .join('');

    const sectionsHtml = selectedLevels
      .map((lvl) => {
        const out = outputs[lvl];
        if (!out) return '';
        return `<div style="margin-top:18px;padding-top:10px;border-top:1px solid #CBD5E1;">
          <h2 style="margin:0 0 6px;color:#0F172A;font-size:13pt;">${escapeHtml(QUANT_LEVELS[lvl].label)} (${out.latencyMs} ms · ${out.tokensPerSec} tok/s)</h2>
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
      `<p><strong>Model de bază:</strong> ${escapeHtml(modelName)}</p>
       <p style="background:#F1F4F9;padding:10px 12px;border-radius:8px;"><strong>Prompt comparat:</strong> ${escapeHtml(prompt || '(Niciun prompt rulat încă)')}</p>
       <h3 style="color:#1A73E8;">Metrici comparative</h3>
       <table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%;font-size:10pt;">
        <thead><tr style="background:#E8F0FE;"><th align="left">Nivel</th><th align="left">Dimensiune</th><th align="left">Reducere</th><th align="left">Tokens/sec</th><th align="left">Memorie</th><th align="left">Fluență RO</th></tr></thead>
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
    ['Nivel', 'Dimensiune', 'Reducere (%)', 'Tokens/sec', 'Memorie (GB)', 'Fluență RO (/100)', 'Latență (ms)'],
    ...selectedLevels.map((lvl) => {
      const m = metrics[lvl];
      return [
        QUANT_LEVELS[lvl].label,
        m.sizeLabel,
        m.reductionPct,
        m.tokensPerSec,
        m.memoryGb,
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
        ['Nivel', 'Prompt', 'Răspuns'],
        ...selectedLevels.map((lvl) => [
          QUANT_LEVELS[lvl].label,
          prompt,
          (outputs[lvl]?.content ?? '').replace(/\n+/g, ' ').trim(),
        ]),
      ],
    },
  ];

  for (const lvl of selectedLevels) {
    const table = outputs[lvl] ? extractMarkdownTable(outputs[lvl]!.content) : [];
    if (table.length > 0) {
      sheets.push({ name: `Tabel_${lvl}`, rows: table });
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
