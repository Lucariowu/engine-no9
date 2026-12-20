"""Strict Pydantic v2 request/response contracts matching CONTRACTS.md verbatim."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

CalibrationType = Literal["en_baseline", "ro_general", "ro_legal", "ro_full"]
PresetCorpusType = Literal["ro_general", "ro_legal", "ro_full"]
QuantTargetType = Literal["IQ2_M", "IQ3_XXS", "IQ3_M", "Q4_K_M"]
SovereigntyTier = Literal["sovereign", "gated", "unknown"]
TokenTaxRating = Literal["good", "moderate", "poor"]
JobStatus = Literal["queued", "running", "completed", "failed"]
ToolCallStatus = Literal["success", "error"]


# --- Shared JSON File Contracts ---


class BenchmarkModel(BaseModel):
    id: str
    name: str
    base_model: str
    calibration: CalibrationType
    quant_type: str
    file_path: str
    size_mb: float
    ram_mb: float
    ppl_ro: float
    kl_div_ro: float
    ro_words_per_sec: float
    qa_accuracy_pct: float
    tool_accuracy_pct: float


class CrossTaskMatrixEntry(BaseModel):
    calibration: str
    general_ppl: float
    legal_ppl: float
    tool_acc_pct: float


class BenchmarksResponse(BaseModel):
    generated_at: str
    reference_hardware: str
    models: list[BenchmarkModel]
    cross_task_matrix: list[CrossTaskMatrixEntry]


class LayerSensitivityEntry(BaseModel):
    layer_idx: int
    tensor_name: str
    en_kurtosis: float
    ro_kurtosis: float
    delta_kl_en: float
    delta_kl_ro: float
    protected: bool
    assigned_type: str


class SensitivityResponse(BaseModel):
    model_name: str
    layers: list[LayerSensitivityEntry]


# --- 1. GET /api/health ---


class HardwareInfo(BaseModel):
    cpu_name: str
    ram_total_gb: float
    ram_used_gb: float
    cpu_percent: float
    gpu_device: str | None = None
    offline_mode: bool


class HealthResponse(BaseModel):
    status: str
    hardware: HardwareInfo
    llama_cpp_ready: bool
    models_count: int


# --- 2. GET /api/models ---


class ModelEntry(BaseModel):
    id: str
    name: str
    file_path: str
    size_mb: float
    calibration: str
    quant_type: str
    exists_on_disk: bool


class ModelsResponse(BaseModel):
    models: list[ModelEntry]


# --- 3. POST /api/hf/preflight ---


class HFPreflightRequest(BaseModel):
    repo_id: str
    hf_token: str | None = None


class EstQuantGB(BaseModel):
    IQ2_M: float
    IQ3_XXS: float
    IQ3_M: float
    Q4_K_M: float


class RoTokenTax(BaseModel):
    en_tokens: int
    ro_tokens: int
    ro_words: int
    fertility_ratio: float
    inflation_pct: float
    rating: TokenTaxRating


class HFPreflightResponse(BaseModel):
    repo_id: str
    supported: bool
    architecture: str
    license: str
    sovereignty_tier: SovereigntyTier
    gated: bool
    params_b: float
    est_f16_gb: float
    est_quant_gb: EstQuantGB
    fits_local_ram: bool
    ro_token_tax: RoTokenTax
    warning: str | None = None


# --- 4. POST /api/compile & 5. GET /api/compile/{job_id} ---


class CompileRequest(BaseModel):
    repo_id: str
    preset_corpus: PresetCorpusType
    custom_text: str | None = None
    target_quant: QuantTargetType
    dynamic_mixed_precision: bool
    enable_ngram_cache: bool


class CompileStartResponse(BaseModel):
    job_id: str


class CompileStatusResponse(BaseModel):
    job_id: str
    status: JobStatus
    stage: str
    progress_pct: int = Field(ge=0, le=100)
    logs: list[str]
    recipe_flags: list[str]
    output_gguf: str | None = None
    output_size_mb: float | None = None
    modelfile: str | None = None
    error: str | None = None


# --- 8. POST /api/tokenizer-lab ---


class TokenizerLabRequest(BaseModel):
    text_ro: str
    text_en: str | None = None


class TokenizerResultEntry(BaseModel):
    name: str
    ro_tokens: int
    en_tokens: int | None = None
    ro_words: int
    ro_fertility: float
    inflation_pct: float | None = None


class TokenizerLabResponse(BaseModel):
    results: list[TokenizerResultEntry]


# --- 9. POST /api/arena/run ---


class ArenaRunRequest(BaseModel):
    prompt: str
    model_a_id: str
    model_b_id: str
    enable_tools: bool
    enable_speculative: bool
    use_sources: bool = False
    source_ids: list[str] | None = None


class ArenaToolCall(BaseModel):
    name: str
    arguments: dict[str, Any]
    status: ToolCallStatus
    output_file: str | None = None
    download_url: str | None = None


class ArenaResult(BaseModel):
    model_id: str
    model_name: str
    text: str
    ro_words_per_sec: float
    tokens_per_sec: float
    completion_tokens: int = 0
    latency_ms: int
    ram_mb: float
    tool_calls: list[ArenaToolCall]
    error: str | None = None


class ArenaRunResponse(BaseModel):
    model_a: ArenaResult
    model_b: ArenaResult


class SingleRunRequest(BaseModel):
    prompt: str
    model_id: str
    enable_tools: bool = True
    enable_speculative: bool = False
    use_sources: bool = True
    source_ids: list[str] | None = None


# --- 11. Offline Reference Sources (RAG import & management) ---


class SourceItem(BaseModel):
    id: str
    name: str
    source_type: str
    chars: int
    chunks: int
    created_at: str
    builtin: bool


class SourcesResponse(BaseModel):
    sources: list[SourceItem]


class SourceTextImportRequest(BaseModel):
    name: str
    text: str


class SourceDeleteResponse(BaseModel):
    deleted: bool
    id: str


# --- 12. Real Local GGUF Quantization (for uploaded/selected local models) ---


class LocalQuantizeRequest(BaseModel):
    filename: str
    quant_levels: list[str]
    calibration_mode: Literal["default", "custom"] = "default"
    custom_corpus_text: str | None = None


class LocalQuantizeResultItem(BaseModel):
    level: str
    model_id: str
    file_path: str
    size_mb: float
    quant_type: str
    elapsed_s: float


class LocalQuantizeStatusResponse(BaseModel):
    job_id: str
    status: Literal["running", "completed", "failed"]
    stage: str
    progress_pct: int
    base_model: str
    results: list[LocalQuantizeResultItem] = Field(default_factory=list)
    error: str | None = None


# --- 13. Pull Open-Weight Model from Hugging Face ---


class HFPullRequest(BaseModel):
    repo_id: str


class HFPullStatusResponse(BaseModel):
    job_id: str
    status: Literal["running", "completed", "failed"]
    stage: str
    repo_id: str
    filename: str | None = None
    size_bytes: int | None = None
    error: str | None = None


# --- 14. External API Keys & OpenAI-compatible RAG endpoint ---


class ApiKeyCreateRequest(BaseModel):
    model_id: str
    use_sources: bool = True
    source_ids: list[str] | None = None


class ApiKeyCreateResponse(BaseModel):
    api_key: str
    model_id: str
    use_sources: bool
    source_ids: list[str] = Field(default_factory=list)
    endpoint: str


class ExternalChatMessage(BaseModel):
    role: str
    content: str


class ExternalChatRequest(BaseModel):
    model: str | None = None
    messages: list[ExternalChatMessage]
