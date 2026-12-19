import type {
  ArenaRunRequest,
  ArenaRunResponse,
  BenchmarksResponse,
  CompileJobResponse,
  CompileRequest,
  HFPreflightRequest,
  HFPreflightResponse,
  HealthResponse,
  LayerSensitivityResponse,
  ModelsResponse,
  TokenizerLabRequest,
  TokenizerLabResponse,
} from '../types/contracts';

export const FIXTURE_HEALTH: HealthResponse = {
  status: 'ok',
  hardware: {
    cpu_name: 'AMD Ryzen 7 7840U (8C/16T)',
    ram_total_gb: 15.4,
    ram_used_gb: 6.2,
    cpu_percent: 18.4,
    gpu_device: null,
    offline_mode: true,
  },
  llama_cpp_ready: true,
  models_count: 5,
};

export const FIXTURE_MODELS: ModelsResponse = {
  models: [
    {
      id: 'qwen25-3b-en-iq3xxs',
      name: 'Qwen2.5-3B (EN-Quant Baseline)',
      file_path: 'artifacts/qwen25-3b-en-iq3xxs.gguf',
      size_mb: 1412.0,
      calibration: 'en_baseline',
      quant_type: 'IQ3_XXS',
      exists_on_disk: true,
    },
    {
      id: 'qwen25-3b-ro-dyn-iq3xxs',
      name: 'Qwen2.5-3B (RO-Quant Dynamic)',
      file_path: 'artifacts/qwen25-3b-ro-dyn-iq3xxs.gguf',
      size_mb: 1480.5,
      calibration: 'ro_full',
      quant_type: 'IQ3_XXS-RO-Dyn',
      exists_on_disk: true,
    },
    {
      id: 'qwen25-3b-ro-legal-iq3m',
      name: 'Qwen2.5-3B (RO-Legal IQ3_M)',
      file_path: 'artifacts/qwen25-3b-ro-legal-iq3m.gguf',
      size_mb: 1624.8,
      calibration: 'ro_legal',
      quant_type: 'IQ3_M-RO-Dyn',
      exists_on_disk: true,
    },
    {
      id: 'qwen25-3b-ro-gen-iq2m',
      name: 'Qwen2.5-3B (RO-Compact IQ2_M)',
      file_path: 'artifacts/qwen25-3b-ro-gen-iq2m.gguf',
      size_mb: 1185.2,
      calibration: 'ro_general',
      quant_type: 'IQ2_M-RO-Dyn',
      exists_on_disk: true,
    },
    {
      id: 'qwen25-3b-q4km-ref',
      name: 'Qwen2.5-3B (Q4_K_M Reference)',
      file_path: 'artifacts/qwen25-3b-q4km.gguf',
      size_mb: 1931.4,
      calibration: 'en_baseline',
      quant_type: 'Q4_K_M',
      exists_on_disk: true,
    },
  ],
};

export const FIXTURE_BENCHMARKS: BenchmarksResponse = {
  generated_at: '2026-12-19T14:30:00Z',
  reference_hardware: 'AMD Ryzen 7 7840U · 16 GB RAM · CPU-only AVX-512',
  models: [
    {
      id: 'qwen25-3b-ro-gen-iq2m',
      name: 'Qwen2.5-3B RO-Compact',
      base_model: 'Qwen/Qwen2.5-3B-Instruct',
      calibration: 'ro_general',
      quant_type: 'IQ2_M-RO-Dyn',
      file_path: 'artifacts/qwen25-3b-ro-gen-iq2m.gguf',
      size_mb: 1185.2,
      ram_mb: 1820.0,
      ppl_ro: 10.64,
      kl_div_ro: 0.218,
      ro_words_per_sec: 13.4,
      qa_accuracy_pct: 69.2,
      tool_accuracy_pct: 75.0,
    },
    {
      id: 'qwen25-3b-en-iq3xxs',
      name: 'Qwen2.5-3B EN-Quant',
      base_model: 'Qwen/Qwen2.5-3B-Instruct',
      calibration: 'en_baseline',
      quant_type: 'IQ3_XXS',
      file_path: 'artifacts/qwen25-3b-en-iq3xxs.gguf',
      size_mb: 1412.0,
      ram_mb: 2040.0,
      ppl_ro: 11.98,
      kl_div_ro: 0.312,
      ro_words_per_sec: 8.6,
      qa_accuracy_pct: 61.5,
      tool_accuracy_pct: 55.0,
    },
    {
      id: 'qwen25-3b-ro-dyn-iq3xxs',
      name: 'Qwen2.5-3B RO-Quant Dynamic',
      base_model: 'Qwen/Qwen2.5-3B-Instruct',
      calibration: 'ro_full',
      quant_type: 'IQ3_XXS-RO-Dyn',
      file_path: 'artifacts/qwen25-3b-ro-dyn-iq3xxs.gguf',
      size_mb: 1480.5,
      ram_mb: 2150.0,
      ppl_ro: 9.42,
      kl_div_ro: 0.145,
      ro_words_per_sec: 12.1,
      qa_accuracy_pct: 78.3,
      tool_accuracy_pct: 90.0,
    },
    {
      id: 'qwen25-3b-ro-legal-iq3m',
      name: 'Qwen2.5-3B RO-Legal Dynamic',
      base_model: 'Qwen/Qwen2.5-3B-Instruct',
      calibration: 'ro_legal',
      quant_type: 'IQ3_M-RO-Dyn',
      file_path: 'artifacts/qwen25-3b-ro-legal-iq3m.gguf',
      size_mb: 1624.8,
      ram_mb: 2340.0,
      ppl_ro: 9.18,
      kl_div_ro: 0.119,
      ro_words_per_sec: 11.2,
      qa_accuracy_pct: 81.7,
      tool_accuracy_pct: 85.0,
    },
    {
      id: 'qwen25-3b-q4km-ref',
      name: 'Qwen2.5-3B Q4_K_M Ref',
      base_model: 'Qwen/Qwen2.5-3B-Instruct',
      calibration: 'en_baseline',
      quant_type: 'Q4_K_M',
      file_path: 'artifacts/qwen25-3b-q4km.gguf',
      size_mb: 1931.4,
      ram_mb: 2680.0,
      ppl_ro: 9.35,
      kl_div_ro: 0.132,
      ro_words_per_sec: 8.1,
      qa_accuracy_pct: 77.5,
      tool_accuracy_pct: 80.0,
    },
  ],
  cross_task_matrix: [
    { calibration: 'en_baseline', general_ppl: 11.2, legal_ppl: 12.8, tool_acc_pct: 55.0 },
    { calibration: 'ro_general', general_ppl: 9.5, legal_ppl: 10.7, tool_acc_pct: 75.0 },
    { calibration: 'ro_legal', general_ppl: 9.9, legal_ppl: 8.7, tool_acc_pct: 85.0 },
    { calibration: 'ro_full', general_ppl: 9.3, legal_ppl: 9.0, tool_acc_pct: 90.0 },
  ],
};

// Realistic 36-layer profile matching Qwen2.5-3B architecture
const PROTECTED_LAYERS = new Set([0, 1, 2, 14, 18, 22, 33, 34, 35]);

export const FIXTURE_SENSITIVITY: LayerSensitivityResponse = {
  model_name: 'Qwen/Qwen2.5-3B-Instruct',
  layers: Array.from({ length: 36 }, (_, i) => {
    const isEdge = i <= 2 || i >= 33;
    const isMidPeak = i === 14 || i === 18 || i === 22;
    const isProtected = PROTECTED_LAYERS.has(i);
    const wave = Math.sin(i * 0.45) * 1.4 + Math.cos(i * 0.27) * 0.8;
    const enKurt = Number((3.6 + (isEdge ? 2.4 : 0.4) + Math.abs(wave) * 0.55).toFixed(2));
    const roSpike = isEdge ? 4.8 : isMidPeak ? 4.2 : 1.1;
    const roKurt = Number((enKurt + roSpike + (i % 5 === 0 ? 0.9 : 0.2)).toFixed(2));
    const deltaKlEn = Number((0.0008 + (isEdge ? 0.0014 : 0.0003) + (i % 4) * 0.0001).toFixed(4));
    const deltaKlRo = Number((deltaKlEn * (isProtected ? 3.2 : 1.45) + (isMidPeak ? 0.0018 : 0)).toFixed(4));
    return {
      layer_idx: i,
      tensor_name: `blk.${i}.ffn_down.weight`,
      en_kurtosis: enKurt,
      ro_kurtosis: roKurt,
      delta_kl_en: deltaKlEn,
      delta_kl_ro: deltaKlRo,
      protected: isProtected,
      assigned_type: isProtected ? (i === 0 || i === 35 ? 'q6_k' : 'q5_k') : 'iq3_xxs',
    };
  }),
};

export function getFixturePreflight(req: HFPreflightRequest): HFPreflightResponse {
  const id = req.repo_id.trim();
  const presets: Record<string, HFPreflightResponse> = {
    'Qwen/Qwen2.5-3B-Instruct': {
      repo_id: id,
      supported: true,
      architecture: 'Qwen2ForCausalLM',
      license: 'Apache-2.0',
      sovereignty_tier: 'sovereign',
      gated: false,
      params_b: 3.09,
      est_f16_gb: 6.18,
      est_quant_gb: { IQ2_M: 1.18, IQ3_XXS: 1.48, IQ3_M: 1.62, Q4_K_M: 1.93 },
      fits_local_ram: true,
      ro_token_tax: {
        en_tokens: 27,
        ro_tokens: 42,
        ro_words: 24,
        fertility_ratio: 1.75,
        inflation_pct: 55.6,
        rating: 'moderate',
      },
      warning: null,
    },
    'Qwen/Qwen2.5-7B-Instruct': {
      repo_id: id,
      supported: true,
      architecture: 'Qwen2ForCausalLM',
      license: 'Apache-2.0',
      sovereignty_tier: 'sovereign',
      gated: false,
      params_b: 7.62,
      est_f16_gb: 15.24,
      est_quant_gb: { IQ2_M: 2.74, IQ3_XXS: 3.41, IQ3_M: 3.78, Q4_K_M: 4.68 },
      fits_local_ram: true,
      ro_token_tax: {
        en_tokens: 27,
        ro_tokens: 42,
        ro_words: 24,
        fertility_ratio: 1.75,
        inflation_pct: 55.6,
        rating: 'moderate',
      },
      warning: 'Q4_K_M + KV cache requires ~7.8 GB RAM on 15 GB laptop. Recommend IQ3_XXS or IQ3_M for concurrent office tools.',
    },
    'OpenLLM-Ro/RoLlama3-8b-Instruct': {
      repo_id: id,
      supported: true,
      architecture: 'LlamaForCausalLM',
      license: 'Llama-3 Community',
      sovereignty_tier: 'sovereign',
      gated: false,
      params_b: 8.03,
      est_f16_gb: 16.06,
      est_quant_gb: { IQ2_M: 2.95, IQ3_XXS: 3.62, IQ3_M: 4.02, Q4_K_M: 4.92 },
      fits_local_ram: true,
      ro_token_tax: {
        en_tokens: 28,
        ro_tokens: 34,
        ro_words: 24,
        fertility_ratio: 1.42,
        inflation_pct: 21.4,
        rating: 'good',
      },
      warning: null,
    },
    'meta-llama/Llama-3.2-3B-Instruct': {
      repo_id: id,
      supported: true,
      architecture: 'LlamaForCausalLM',
      license: 'Llama-3.2 Community',
      sovereignty_tier: 'gated',
      gated: true,
      params_b: 3.21,
      est_f16_gb: 6.42,
      est_quant_gb: { IQ2_M: 1.24, IQ3_XXS: 1.54, IQ3_M: 1.71, Q4_K_M: 2.02 },
      fits_local_ram: true,
      ro_token_tax: {
        en_tokens: 26,
        ro_tokens: 45,
        ro_words: 24,
        fertility_ratio: 1.88,
        inflation_pct: 73.1,
        rating: 'poor',
      },
      warning: 'Repository is gated on Hugging Face. Provide a valid HF_TOKEN or select an Apache-2.0 sovereign alternative.',
    },
  };

  if (presets[id]) return presets[id];

  const isGated = id.toLowerCase().includes('meta-llama') || id.toLowerCase().includes('gemma');
  const isLarge = id.includes('14B') || id.includes('32B') || id.includes('70B');
  const params = id.includes('70B') ? 70.6 : id.includes('14B') ? 14.8 : id.includes('8B') || id.includes('8b') ? 8.0 : id.includes('7B') ? 7.6 : 3.2;

  return {
    repo_id: id,
    supported: true,
    architecture: id.toLowerCase().includes('qwen') ? 'Qwen2ForCausalLM' : 'LlamaForCausalLM',
    license: isGated ? 'Gated Community License' : 'Apache-2.0',
    sovereignty_tier: isGated ? 'gated' : 'unknown',
    gated: isGated,
    params_b: params,
    est_f16_gb: Number((params * 2).toFixed(2)),
    est_quant_gb: {
      IQ2_M: Number((params * 0.37).toFixed(2)),
      IQ3_XXS: Number((params * 0.46).toFixed(2)),
      IQ3_M: Number((params * 0.51).toFixed(2)),
      Q4_K_M: Number((params * 0.61).toFixed(2)),
    },
    fits_local_ram: !isLarge,
    ro_token_tax: {
      en_tokens: 27,
      ro_tokens: 41,
      ro_words: 24,
      fertility_ratio: 1.71,
      inflation_pct: 51.9,
      rating: 'moderate',
    },
    warning: isLarge
      ? 'Estimated memory footprint exceeds 15 GB target laptop RAM. Choose a 3B–8B model.'
      : isGated
        ? 'Gated model requires HF_TOKEN approval.'
        : null,
  };
}

export function getFixtureTokenizerLab(req: TokenizerLabRequest): TokenizerLabResponse {
  const roWords = req.text_ro.trim() ? req.text_ro.trim().split(/\s+/).length : 0;
  const enWords = req.text_en && req.text_en.trim() ? req.text_en.trim().split(/\s+/).length : null;
  const diacritics = (req.text_ro.match(/[ăâîșțĂÂÎȘȚşţ]/g) || []).length;
  const diacriticPenalty = Math.min(diacritics * 0.35, 8);

  const specs = [
    { name: 'RoLlama3 (RO-Adapted)', roMult: 1.38, enMult: 1.12, diaWeight: 0.2 },
    { name: 'Gemma-2 (256k Vocab)', roMult: 1.44, enMult: 1.1, diaWeight: 0.3 },
    { name: 'Qwen2.5 (152k Vocab)', roMult: 1.72, enMult: 1.13, diaWeight: 0.65 },
    { name: 'Mistral-7B v0.3', roMult: 1.94, enMult: 1.16, diaWeight: 0.85 },
    { name: 'Llama-3.2 (128k Vocab)', roMult: 1.88, enMult: 1.14, diaWeight: 0.8 },
    { name: 'GPT-4o (o200k_base)', roMult: 1.51, enMult: 1.11, diaWeight: 0.35 },
  ];

  return {
    results: specs.map((s) => {
      const roTokens = Math.max(roWords, Math.round(roWords * s.roMult + diacriticPenalty * s.diaWeight));
      const enTokens = enWords !== null ? Math.max(enWords, Math.round(enWords * s.enMult)) : null;
      const fertility = roWords > 0 ? Number((roTokens / roWords).toFixed(2)) : 0;
      const inflation = enTokens && enTokens > 0 ? Number((((roTokens - enTokens) / enTokens) * 100).toFixed(1)) : null;
      return {
        name: s.name,
        ro_tokens: roTokens,
        en_tokens: enTokens,
        ro_words: roWords,
        ro_fertility: fertility,
        inflation_pct: inflation,
      };
    }),
  };
}

export function getFixtureArenaRun(req: ArenaRunRequest): ArenaRunResponse {
  const isLegalDoc = req.prompt.toLowerCase().includes('codul fiscal') || req.prompt.toLowerCase().includes('docx');
  const isJsonExtract = req.prompt.toLowerCase().includes('json') || req.prompt.toLowerCase().includes('legis.md');
  const specBoost = req.enable_speculative ? 1.24 : 1.0;

  const modelAName =
    FIXTURE_MODELS.models.find((m) => m.id === req.model_a_id)?.name ?? req.model_a_id;
  const modelBName =
    FIXTURE_MODELS.models.find((m) => m.id === req.model_b_id)?.name ?? req.model_b_id;

  if (isJsonExtract) {
    return {
      model_a: {
        model_id: req.model_a_id,
        model_name: modelAName,
        text: 'Am extras informațiile din text. Obligația principală este depunerea declarației până la termenul indicat în articol. Amenda poate varia între 500 și 2000 MDL în funcție de întârziere. Nota: structura JSON incompletă — lipsește câmpul temei legal și unitatea monetară standardizată.',
        ro_words_per_sec: 8.4,
        tokens_per_sec: 14.9,
        latency_ms: 4820,
        ram_mb: 2048,
        tool_calls: req.enable_tools
          ? [
              {
                name: 'create_json_extract',
                arguments: {
                  source: 'legis.md',
                  obligatii: ['Depunerea declarației fiscale'],
                  sanctiuni_mdl: null,
                },
                status: 'error',
                output_file: null,
                download_url: null,
              },
            ]
          : [],
        error: null,
      },
      model_b: {
        model_id: req.model_b_id,
        model_name: modelBName,
        text: 'Extracție juridică finalizată conform standardului legis.md al Republicii Moldova:\n\n• Obligații identificate: 3 clauze executorii (înregistrare fiscală, depunere declarație anuală, achitare impozit pe venit).\n• Termen limită: 30 aprilie (art. 83 alin. (4) Codul Fiscal RM).\n• Sancțiuni: 200–1.500 MDL pentru persoane fizice; 1.000–5.000 MDL pentru persoane juridice (Codul Contravențional art. 301).\n\nFișierul JSON validat este pregătit pentru import în sistemele interne.',
        ro_words_per_sec: Number((12.3 * specBoost).toFixed(1)),
        tokens_per_sec: Number((21.8 * specBoost).toFixed(1)),
        latency_ms: Math.round(3180 / specBoost),
        ram_mb: 2145,
        tool_calls: req.enable_tools
          ? [
              {
                name: 'create_json_extract',
                arguments: {
                  filename: 'extras_legis_md_cod_fiscal.json',
                  jurisdiction: 'Republica Moldova',
                  act_normativ: 'Codul Fiscal RM nr. 1163-XIII',
                  obligatii: [
                    'Depunerea declarației cu privire la impozitul pe venit',
                    'Achitarea integrală a obligației fiscale calculate',
                    'Păstrarea documentelor primare justificative timp de 4 ani',
                  ],
                  termen_limita: '30 aprilie a anului următor perioadei fiscale',
                  sanctiuni_mdl: { persoane_fizice: '200 - 1500 MDL', persoane_juridice: '1000 - 5000 MDL' },
                },
                status: 'success',
                output_file: 'extras_legis_md_cod_fiscal.json',
                download_url: '/api/files/extras_legis_md_cod_fiscal.json',
              },
            ]
          : [],
        error: null,
      },
    };
  }

  if (isLegalDoc) {
    return {
      model_a: {
        model_id: req.model_a_id,
        model_name: modelAName,
        text: 'Conform articolului 83 din Codul Fiscal, contribuabilii trebuie să depună declarația de venit. Pot genera o schiță text pentru cererea către autoritatea fiscală, însă nu am reușit să atașez tabelul complet cu amenzile în MDL și formatarea Word solicitată.\n\nRecomandare generală: verificați termenele aplicabile pe site-ul SFS.',
        ro_words_per_sec: 8.6,
        tokens_per_sec: 15.1,
        latency_ms: 5210,
        ram_mb: 2040,
        tool_calls: req.enable_tools
          ? [
              {
                name: 'create_docx',
                arguments: { title: 'Cerere fiscala', article: '83', language: 'ro' },
                status: 'success',
                output_file: 'cerere_baseline_draft.docx',
                download_url: '/api/files/cerere_baseline_draft.docx',
              },
              {
                name: 'create_xlsx',
                arguments: { sheet: 'Amenzi', currency: 'MDL' },
                status: 'error',
                output_file: null,
                download_url: null,
              },
            ]
          : [],
        error: null,
      },
      model_b: {
        model_id: req.model_b_id,
        model_name: modelBName,
        text: 'În temeiul art. 83 din Codul Fiscal al Republicii Moldova (nr. 1163-XIII din 24.04.1997), am redactat local documentele oficiale cu diacritice corecte:\n\n1. Cerere oficială către Serviciul Fiscal de Stat (.docx) — include datele solicitantului, temeiul legal (art. 83 alin. (2)-(4)), solicitarea de prelungire/rectificare și semnătura regulamentară.\n2. Registru de conformitate și sancțiuni în MDL (.xlsx) — conține termenele-limită pentru persoane fizice și juridice, baza de calcul și amenzile contravenționale (art. 301 RM).\n\nProcesare 100% offline — niciun caracter nu a părăsit acest dispozitiv.',
        ro_words_per_sec: Number((12.4 * specBoost).toFixed(1)),
        tokens_per_sec: Number((22.1 * specBoost).toFixed(1)),
        latency_ms: Math.round(3340 / specBoost),
        ram_mb: 2150,
        tool_calls: req.enable_tools
          ? [
              {
                name: 'create_docx',
                arguments: {
                  filename: 'cerere_sfs_art83_cod_fiscal.docx',
                  titlu: 'CERERE OFICIALĂ — Serviciul Fiscal de Stat al RM',
                  temei_legal: 'Art. 83 din Codul Fiscal al Republicii Moldova nr. 1163-XIII',
                  sectiuni: ['Date contribuabil', 'Expunere faptică', 'Solicitare expresă', 'Anexe'],
                },
                status: 'success',
                output_file: 'cerere_sfs_art83_cod_fiscal.docx',
                download_url: '/api/files/cerere_sfs_art83_cod_fiscal.docx',
              },
              {
                name: 'create_xlsx',
                arguments: {
                  filename: 'termene_si_amenzi_mdl_art83.xlsx',
                  sheet_name: 'Termene & Amenzi MDL',
                  columns: ['Categorie', 'Termen Limită', 'Referință Legală', 'Amendă Min (MDL)', 'Amendă Max (MDL)'],
                  rows: 6,
                },
                status: 'success',
                output_file: 'termene_si_amenzi_mdl_art83.xlsx',
                download_url: '/api/files/termene_si_amenzi_mdl_art83.xlsx',
              },
            ]
          : [],
        error: null,
      },
    };
  }

  // Diacritic-less citizen query default
  return {
    model_a: {
      model_id: req.model_a_id,
      model_name: modelAName,
      text: 'Concediul anual in Moldova este de cel putin 28 de zile calendaristice. Nu se includ sarbatorile nelucratoare. Angajatii au dreptul la concediu dupa 6 luni de munca. Plata se face inainte de concediu.',
      ro_words_per_sec: 8.9,
      tokens_per_sec: 15.6,
      latency_ms: 4120,
      ram_mb: 2040,
      tool_calls: [],
      error: null,
    },
    model_b: {
      model_id: req.model_b_id,
      model_name: modelBName,
      text: 'Conform Codului Muncii al Republicii Moldova (art. 112–118), condițiile principale pentru concediul anual de odihnă sunt:\n\n• Durată minimă: 28 de zile calendaristice pe an (sărbătorile nelucrătoare nu se includ în această durată).\n• Când poți solicita: după primele 6 luni de muncă la același angajator (cu excepții legale pentru femei însărcinate, minori și alți beneficiari).\n• Indemnizația de concediu: se achită de angajator cu cel puțin 3 zile calendaristice înainte de plecarea în concediu.\n• Amânare / divizare: concediul poate fi împărțit în părți, dintre care cel puțin una trebuie să aibă minim 14 zile calendaristice.',
      ro_words_per_sec: Number((12.8 * specBoost).toFixed(1)),
      tokens_per_sec: Number((22.6 * specBoost).toFixed(1)),
      latency_ms: Math.round(2890 / specBoost),
      ram_mb: 2140,
      tool_calls: [],
      error: null,
    },
  };
}

export function buildFixtureCompileJob(jobId: string, req: CompileRequest, pollStep: number): CompileJobResponse {
  const clamped = Math.min(pollStep, 4);
  const stages = [
    { status: 'queued' as const, stage: 'Queued for sovereign compilation', pct: 10 },
    { status: 'running' as const, stage: 'Computing Romanian imatrix calibration', pct: 38 },
    { status: 'running' as const, stage: 'Profiling layer kurtosis & delta KL', pct: 68 },
    { status: 'running' as const, stage: `Quantizing weights → ${req.target_quant}`, pct: 90 },
    { status: 'completed' as const, stage: 'Completed — GGUF artifact verified', pct: 100 },
  ];
  const current = stages[clamped];
  const slug = req.repo_id.split('/').pop()?.toLowerCase().replace(/[^a-z0-9]+/g, '-') ?? 'model';
  const outputFile = `artifacts/${slug}-${req.preset_corpus}-${req.target_quant.toLowerCase()}.gguf`;

  const recipeFlags = [
    `--imatrix work/${slug}-${req.preset_corpus}.imatrix`,
    ...(req.dynamic_mixed_precision
      ? [
          '--tensor-type "blk.0.ffn_down.weight=q6_k"',
          '--tensor-type "blk.1.ffn_down.weight=q5_k"',
          '--tensor-type "blk.14.ffn_down.weight=q5_k"',
          '--tensor-type "blk.18.ffn_down.weight=q5_k"',
          '--tensor-type "blk.22.ffn_down.weight=q5_k"',
          '--tensor-type "blk.35.ffn_down.weight=q6_k"',
        ]
      : []),
    req.target_quant,
  ];

  const allLogs = [
    `[00:00.1] Loaded target repo: ${req.repo_id}`,
    `[00:00.4] Corpus preset: ${req.preset_corpus}${req.custom_text ? ' (+ custom .txt attached)' : ''}`,
    `[00:01.2] Running llama-imatrix on 512 Romanian calibration chunks...`,
    `[00:03.8] Computed activation outliers across 36 transformer blocks`,
    req.dynamic_mixed_precision
      ? `[00:05.1] Protecting 9 RO-critical tensors (Q5_K/Q6_K) based on ΔKL_ro rank`
      : `[00:05.1] Dynamic mixed-precision disabled (uniform ${req.target_quant})`,
    `[00:07.4] Executing llama-quantize ${recipeFlags.join(' ')}`,
    req.enable_ngram_cache
      ? `[00:09.2] Attached Moldovan legal n-gram cache (34,120 phrases)`
      : `[00:09.2] N-gram speculative cache skipped`,
    `[00:10.0] Verified GGUF integrity & generated Ollama Modelfile → ${outputFile}`,
  ];

  const visibleLogs = allLogs.slice(0, Math.min(allLogs.length, (clamped + 1) * 2));

  const modelfile =
    current.status === 'completed'
      ? `FROM ./${outputFile}
PARAMETER temperature 0.2
PARAMETER top_p 0.9
PARAMETER num_ctx 4096
SYSTEM """Ești un asistent suveran offline optimizat pentru limba română și legislația Republicii Moldova (legis.md). Răspunzi clar, cu diacritice corecte (ă, â, î, ș, ț), exclusiv local."""`
      : null;

  return {
    job_id: jobId,
    status: current.status,
    stage: current.stage,
    progress_pct: current.pct,
    logs: visibleLogs,
    recipe_flags: recipeFlags,
    output_gguf: current.status === 'completed' ? outputFile : null,
    output_size_mb: current.status === 'completed' ? (req.target_quant === 'IQ2_M' ? 1185.2 : req.target_quant === 'Q4_K_M' ? 1931.4 : req.target_quant === 'IQ3_M' ? 1624.8 : 1480.5) : null,
    modelfile,
    error: null,
  };
}
