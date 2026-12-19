// Exact TypeScript interfaces matching CONTRACTS.md (frozen team contract).

export type CalibrationType = 'en_baseline' | 'ro_general' | 'ro_legal' | 'ro_full';
export type PresetCorpus = 'ro_general' | 'ro_legal' | 'ro_full';
export type QuantTarget = 'IQ2_M' | 'IQ3_XXS' | 'IQ3_M' | 'Q4_K_M';
export type SovereigntyTier = 'sovereign' | 'gated' | 'unknown';
export type TokenTaxRating = 'good' | 'moderate' | 'poor';
export type CompileStatus = 'queued' | 'running' | 'completed' | 'failed';
export type ToolCallStatus = 'success' | 'error';

// --- Shared JSON Contracts ---

export interface BenchmarkModel {
  id: string;
  name: string;
  base_model: string;
  calibration: CalibrationType;
  quant_type: string;
  file_path: string;
  size_mb: number;
  ram_mb: number;
  ppl_ro: number;
  kl_div_ro: number;
  ro_words_per_sec: number;
  qa_accuracy_pct: number;
  tool_accuracy_pct: number;
}

export interface CrossTaskMatrixEntry {
  calibration: CalibrationType;
  general_ppl: number;
  legal_ppl: number;
  tool_acc_pct: number;
}

// 6. GET /api/benchmarks (matches bench/results.json)
export interface BenchmarksResponse {
  generated_at: string;
  reference_hardware: string;
  models: BenchmarkModel[];
  cross_task_matrix: CrossTaskMatrixEntry[];
}

export interface LayerSensitivityEntry {
  layer_idx: number;
  tensor_name: string;
  en_kurtosis: number;
  ro_kurtosis: number;
  delta_kl_en: number;
  delta_kl_ro: number;
  protected: boolean;
  assigned_type: string;
}

// 7. GET /api/sensitivity (matches bench/layer_sensitivity.json)
export interface LayerSensitivityResponse {
  model_name: string;
  layers: LayerSensitivityEntry[];
}

export interface TokenTaxEntry {
  name: string;
  ro_tokens: number;
  en_tokens: number;
  ro_words: number;
  ro_fertility: number;
  inflation_pct: number;
}

// Matches bench/token_tax.json
export interface TokenTaxFile {
  sample_ro: string;
  sample_en: string;
  tokenizers: TokenTaxEntry[];
}

// --- Backend REST API Contracts ---

export interface HardwareInfo {
  cpu_name: string;
  ram_total_gb: number;
  ram_used_gb: number;
  cpu_percent: number;
  gpu_device: string | null;
  offline_mode: boolean;
}

// 1. GET /api/health
export interface HealthResponse {
  status: string;
  hardware: HardwareInfo;
  llama_cpp_ready: boolean;
  models_count: number;
}

export interface ModelItem {
  id: string;
  name: string;
  file_path: string;
  size_mb: number;
  calibration: string;
  quant_type: string;
  exists_on_disk: boolean;
}

// 2. GET /api/models
export interface ModelsResponse {
  models: ModelItem[];
}

// 3. POST /api/hf/preflight
export interface HFPreflightRequest {
  repo_id: string;
  hf_token: string | null;
}

export interface EstQuantGb {
  IQ2_M: number;
  IQ3_XXS: number;
  IQ3_M: number;
  Q4_K_M: number;
}

export interface RoTokenTax {
  en_tokens: number;
  ro_tokens: number;
  ro_words: number;
  fertility_ratio: number;
  inflation_pct: number;
  rating: TokenTaxRating;
}

export interface HFPreflightResponse {
  repo_id: string;
  supported: boolean;
  architecture: string;
  license: string;
  sovereignty_tier: SovereigntyTier;
  gated: boolean;
  params_b: number;
  est_f16_gb: number;
  est_quant_gb: EstQuantGb;
  fits_local_ram: boolean;
  ro_token_tax: RoTokenTax;
  warning: string | null;
}

// 4. POST /api/compile
export interface CompileRequest {
  repo_id: string;
  preset_corpus: PresetCorpus;
  custom_text: string | null;
  target_quant: QuantTarget;
  dynamic_mixed_precision: boolean;
  enable_ngram_cache: boolean;
}

export interface CompileCreateResponse {
  job_id: string;
}

// 5. GET /api/compile/{job_id}
export interface CompileJobResponse {
  job_id: string;
  status: CompileStatus;
  stage: string;
  progress_pct: number;
  logs: string[];
  recipe_flags: string[];
  output_gguf: string | null;
  output_size_mb: number | null;
  modelfile: string | null;
  error: string | null;
}

// 8. POST /api/tokenizer-lab
export interface TokenizerLabRequest {
  text_ro: string;
  text_en: string | null;
}

export interface TokenizerLabResultEntry {
  name: string;
  ro_tokens: number;
  en_tokens: number | null;
  ro_words: number;
  ro_fertility: number;
  inflation_pct: number | null;
}

export interface TokenizerLabResponse {
  results: TokenizerLabResultEntry[];
}

// 9. POST /api/arena/run
export interface ArenaRunRequest {
  prompt: string;
  model_a_id: string;
  model_b_id: string;
  enable_tools: boolean;
  enable_speculative: boolean;
  use_sources?: boolean;
  source_ids?: string[] | null;
}

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
  status: ToolCallStatus;
  output_file: string | null;
  download_url: string | null;
}

export interface ArenaResult {
  model_id: string;
  model_name: string;
  text: string;
  ro_words_per_sec: number;
  tokens_per_sec: number;
  latency_ms: number;
  ram_mb: number;
  tool_calls: ToolCall[];
  error: string | null;
}

export interface ArenaRunResponse {
  model_a: ArenaResult;
  model_b: ArenaResult;
}

export interface SingleRunRequest {
  prompt: string;
  model_id: string;
  enable_tools: boolean;
  enable_speculative: boolean;
  use_sources?: boolean;
  source_ids?: string[] | null;
}

// 10. GET /api/files/{filename} -> helper URL builder in api/client.ts

// 11. Offline Reference Sources (RAG import & management)
export interface SourceItem {
  id: string;
  name: string;
  source_type: string;
  chars: number;
  chunks: number;
  created_at: string;
  builtin: boolean;
}

export interface SourcesResponse {
  sources: SourceItem[];
}

export interface SourceTextImportRequest {
  name: string;
  text: string;
}

export interface SourceDeleteResponse {
  deleted: boolean;
  id: string;
}
