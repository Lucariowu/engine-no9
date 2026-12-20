"""REST API routes implementing every endpoint in CONTRACTS.md verbatim."""

from __future__ import annotations

import logging
import re
import secrets
import threading
import time
import uuid
from pathlib import Path
from typing import Any

import psutil
from fastapi import APIRouter, File, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse

from backend.config import ARTIFACTS_DIR, REPO_ROOT
from backend.fallbacks import load_benchmark_results, load_layer_sensitivity
from backend.jobs import compile_job_manager
from backend.runtime import count_romanian_words, list_models, runtime_manager
from backend.schemas import (
    ApiKeyCreateRequest,
    ApiKeyCreateResponse,
    ArenaResult,
    ArenaRunRequest,
    ArenaRunResponse,
    BenchmarksResponse,
    CompileRequest,
    CompileStartResponse,
    CompileStatusResponse,
    EstQuantGB,
    ExternalChatRequest,
    HFPreflightRequest,
    HFPreflightResponse,
    HFPullRequest,
    HFPullStatusResponse,
    LocalQuantizeRequest,
    LocalQuantizeResultItem,
    LocalQuantizeStatusResponse,
    ModelsResponse,
    RoTokenTax,
    SensitivityResponse,
    SingleRunRequest,
    SourceDeleteResponse,
    SourceItem,
    SourcesResponse,
    SourceTextImportRequest,
    TokenizerLabRequest,
    TokenizerLabResponse,
    TokenizerResultEntry,
)
from backend.sources import (
    delete_source,
    import_file_source,
    import_text_source,
    list_sources,
)
from backend.tools import MEDIA_TYPES, resolve_safe_output_path

logger = logging.getLogger(__name__)

# Decoupled dynamic imports — automatically switch to real forge/ modules once merged
try:
    from forge import hf_preflight as forge_hf_preflight  # type: ignore[import-not-found]
except ImportError:
    forge_hf_preflight = None

try:
    from forge import tokenizer_lab as forge_tokenizer_lab  # type: ignore[import-not-found]
except ImportError:
    forge_tokenizer_lab = None

router = APIRouter(prefix="/api")

_SUPPORTED_ARCH_HINTS = (
    "qwen",
    "llama",
    "mistral",
    "mixtral",
    "gemma",
    "phi",
    "deepseek",
    "falcon",
    "internlm",
    "command",
    "smollm",
    "rollama",
    "mpt",
    "bloom",
)

_SOVEREIGN_LICENSES = (
    "apache-2.0",
    "mit",
    "bsd",
    "cc-by",
    "openrail",
    "mpl",
    "gpl",
    "lgpl",
    "qwen",
)

_RO_SAMPLE_DEFAULT = (
    "Autoritățile din Chișinău au aprobat strategia națională pentru digitalizarea "
    "serviciilor publice și protecția datelor cu caracter personal în Republica Moldova."
)
_EN_SAMPLE_DEFAULT = (
    "The authorities in Chisinau approved the national strategy for the digitalization "
    "of public services and personal data protection in the Republic of Moldova."
)
_DIACRITIC_RE = re.compile(r"[ăâîșțĂÂÎȘȚ]")


def _estimate_tokens_for_family(text: str, ro_multiplier: float, diacritic_penalty: float) -> int:
    """Lightweight deterministic token estimator when forge.tokenizer_lab isn't merged."""
    words = count_romanian_words(text)
    if words == 0:
        return 0
    diacritics = len(_DIACRITIC_RE.findall(text))
    punctuation = len(re.findall(r"[.,;:!?()\[\]{}\"'—–-]", text))
    est = words * ro_multiplier + diacritics * diacritic_penalty + punctuation * 0.5
    return max(1, int(round(est)))


def _compute_token_tax_summary(text_ro: str, text_en: str, family_mult: float, penalty: float) -> RoTokenTax:
    ro_words = max(1, count_romanian_words(text_ro))
    ro_tokens = _estimate_tokens_for_family(text_ro, family_mult, penalty)
    en_tokens = max(1, _estimate_tokens_for_family(text_en, 1.22, 0.0))
    fertility = round(ro_tokens / ro_words, 2)
    inflation = round(((ro_tokens - en_tokens) / en_tokens) * 100.0, 1)
    if fertility <= 1.45:
        rating = "good"
    elif fertility <= 1.9:
        rating = "moderate"
    else:
        rating = "poor"
    return RoTokenTax(
        en_tokens=en_tokens,
        ro_tokens=ro_tokens,
        ro_words=ro_words,
        fertility_ratio=fertility,
        inflation_pct=inflation,
        rating=rating,
    )


def _fallback_hf_preflight(req: HFPreflightRequest) -> HFPreflightResponse:
    """Live lightweight huggingface_hub preflight with offline graceful degradation."""
    repo_id = req.repo_id.strip()
    architecture = "Unknown"
    license_str = "unknown"
    gated = False
    params_b = 0.0
    warning: str | None = None

    try:
        from huggingface_hub import HfApi

        api = HfApi(token=req.hf_token or None)
        info = api.model_info(repo_id, files_metadata=False)
        gated = bool(getattr(info, "gated", False))

        config = getattr(info, "config", None) or {}
        if isinstance(config, dict):
            archs = config.get("architectures") or []
            if archs:
                architecture = str(archs[0])
            elif config.get("model_type"):
                architecture = str(config["model_type"])

        tags = list(getattr(info, "tags", None) or [])
        card_data = getattr(info, "card_data", None)
        if card_data is not None and getattr(card_data, "license", None):
            license_str = str(card_data.license)
        else:
            for tag in tags:
                if isinstance(tag, str) and tag.startswith("license:"):
                    license_str = tag.split(":", 1)[1]
                    break

        safetensors = getattr(info, "safetensors", None)
        total_params = getattr(safetensors, "total", None) if safetensors is not None else None
        if isinstance(total_params, (int, float)) and total_params > 0:
            params_b = round(float(total_params) / 1e9, 2)
    except Exception as exc:  # noqa: BLE001 — handle offline mode or HF API errors cleanly
        warning = f"Live Hugging Face lookup unavailable ({exc.__class__.__name__}); using local heuristic."
        logger.info("HF preflight fell back to heuristic for %s: %s", repo_id, exc)

    if params_b <= 0:
        match = re.search(r"(\d+(?:\.\d+)?)\s*[bB](?:\b|_|-)", repo_id)
        params_b = float(match.group(1)) if match else 3.0

    if architecture == "Unknown":
        for hint in _SUPPORTED_ARCH_HINTS:
            if hint in repo_id.lower():
                architecture = f"{hint.capitalize()}ForCausalLM"
                break

    arch_check = f"{architecture} {repo_id}".lower()
    supported = any(hint in arch_check for hint in _SUPPORTED_ARCH_HINTS)

    lic_lower = license_str.lower()
    if gated:
        sovereignty_tier = "gated"
    elif any(key in lic_lower for key in _SOVEREIGN_LICENSES):
        sovereignty_tier = "sovereign"
    else:
        sovereignty_tier = "unknown"

    est_f16_gb = round(params_b * 2.0, 2)
    est_quant = EstQuantGB(
        IQ2_M=round(params_b * 0.35, 2),
        IQ3_XXS=round(params_b * 0.41, 2),
        IQ3_M=round(params_b * 0.47, 2),
        Q4_K_M=round(params_b * 0.62, 2),
    )

    total_ram_gb = psutil.virtual_memory().total / (1024**3)
    fits_local_ram = (est_quant.IQ3_XXS + 0.9) <= (total_ram_gb * 0.75)

    # Slightly better token efficiency heuristic for Romanian-tuned or Llama-3/Gemma families
    if "ro" in repo_id.lower():
        tax = _compute_token_tax_summary(_RO_SAMPLE_DEFAULT, _EN_SAMPLE_DEFAULT, 1.32, 0.25)
    elif "gemma" in repo_id.lower():
        tax = _compute_token_tax_summary(_RO_SAMPLE_DEFAULT, _EN_SAMPLE_DEFAULT, 1.48, 0.4)
    elif "qwen" in repo_id.lower():
        tax = _compute_token_tax_summary(_RO_SAMPLE_DEFAULT, _EN_SAMPLE_DEFAULT, 1.62, 0.55)
    else:
        tax = _compute_token_tax_summary(_RO_SAMPLE_DEFAULT, _EN_SAMPLE_DEFAULT, 1.56, 0.5)

    if gated and not warning:
        warning = "Model is gated on Hugging Face; provide hf_token to inspect weights."
    elif not supported and not warning:
        warning = f"Architecture '{architecture}' may not be supported by llama.cpp conversion scripts."

    return HFPreflightResponse(
        repo_id=repo_id,
        supported=supported,
        architecture=architecture,
        license=license_str,
        sovereignty_tier=sovereignty_tier,
        gated=gated,
        params_b=params_b,
        est_f16_gb=est_f16_gb,
        est_quant_gb=est_quant,
        fits_local_ram=fits_local_ram,
        ro_token_tax=tax,
        warning=warning,
    )


def _fallback_tokenizer_lab(req: TokenizerLabRequest) -> TokenizerLabResponse:
    """Fallback tokenizer fertility & inflation comparison before forge.tokenizer_lab merges."""
    ro_words = max(1, count_romanian_words(req.text_ro))
    profiles = [
        ("RoLlama-3 (RO-adapted)", 1.28, 0.2),
        ("Gemma-2", 1.46, 0.4),
        ("Llama-3.2", 1.54, 0.48),
        ("Qwen2.5", 1.62, 0.55),
        ("Mistral-7B", 1.78, 0.72),
    ]
    results: list[TokenizerResultEntry] = []
    for name, ro_mult, diac_pen in profiles:
        ro_tokens = _estimate_tokens_for_family(req.text_ro, ro_mult, diac_pen)
        fertility = round(ro_tokens / ro_words, 2)
        en_tokens: int | None = None
        inflation: float | None = None
        if req.text_en and req.text_en.strip():
            en_tokens = max(1, _estimate_tokens_for_family(req.text_en, 1.22, 0.0))
            inflation = round(((ro_tokens - en_tokens) / en_tokens) * 100.0, 1)
        results.append(
            TokenizerResultEntry(
                name=name,
                ro_tokens=ro_tokens,
                en_tokens=en_tokens,
                ro_words=ro_words,
                ro_fertility=fertility,
                inflation_pct=inflation,
            )
        )
    return TokenizerLabResponse(results=results)


# --- 2. GET /api/models ---


@router.get("/models", response_model=ModelsResponse)
def get_models() -> ModelsResponse:
    return ModelsResponse(models=list_models())


@router.get("/models/{model_id}/download")
def download_model_gguf(model_id: str) -> FileResponse:
    """Stream a compiled or freshly quantized .gguf artifact from artifacts/."""
    safe_id = Path(model_id).name
    if not safe_id or safe_id != model_id or "/" in model_id or "\\" in model_id:
        raise HTTPException(status_code=400, detail="Invalid model ID.")

    artifacts_root = ARTIFACTS_DIR.resolve()
    resolved: Path | None = None

    for entry in list_models():
        if entry.id == safe_id and entry.exists_on_disk:
            candidate = (REPO_ROOT / entry.file_path).resolve()
            if candidate.is_file() and candidate.is_relative_to(artifacts_root):
                resolved = candidate
                break

    if resolved is None:
        direct = (artifacts_root / f"{safe_id}.gguf").resolve()
        if direct.is_file() and direct.is_relative_to(artifacts_root):
            resolved = direct

    if resolved is None:
        raise HTTPException(status_code=404, detail=f"Model '{safe_id}' not found on disk.")

    return FileResponse(
        path=str(resolved),
        media_type="application/octet-stream",
        filename=resolved.name,
    )


# --- 3. POST /api/hf/preflight ---


@router.post("/hf/preflight", response_model=HFPreflightResponse)
def post_hf_preflight(req: HFPreflightRequest) -> HFPreflightResponse:
    if forge_hf_preflight is not None:
        for fn_name in ("preflight_model", "run_preflight", "inspect_repo"):
            fn = getattr(forge_hf_preflight, fn_name, None)
            if callable(fn):
                data: dict[str, Any] = fn(req.repo_id, hf_token=req.hf_token)
                return HFPreflightResponse.model_validate(data)
    return _fallback_hf_preflight(req)


# --- 4. POST /api/compile & 5. GET /api/compile/{job_id} ---


@router.post("/compile", response_model=CompileStartResponse)
def post_compile(req: CompileRequest) -> CompileStartResponse:
    job_id = compile_job_manager.submit(req)
    return CompileStartResponse(job_id=job_id)


@router.get("/compile/{job_id}", response_model=CompileStatusResponse)
def get_compile_status(job_id: str) -> CompileStatusResponse:
    status = compile_job_manager.get(job_id)
    if status is None:
        raise HTTPException(status_code=404, detail=f"Compile job '{job_id}' not found.")
    return status


# --- 6. GET /api/benchmarks ---


@router.get("/benchmarks", response_model=BenchmarksResponse)
def get_benchmarks() -> BenchmarksResponse:
    data, _ = load_benchmark_results()
    return BenchmarksResponse.model_validate(data)


# --- 7. GET /api/sensitivity ---


@router.get("/sensitivity", response_model=SensitivityResponse)
def get_sensitivity() -> SensitivityResponse:
    data, _ = load_layer_sensitivity()
    return SensitivityResponse.model_validate(data)


# --- 8. POST /api/tokenizer-lab ---


@router.post("/tokenizer-lab", response_model=TokenizerLabResponse)
def post_tokenizer_lab(req: TokenizerLabRequest) -> TokenizerLabResponse:
    if forge_tokenizer_lab is not None:
        for fn_name in ("analyze_tokenizers", "run_tokenizer_lab", "compare_tokenizers"):
            fn = getattr(forge_tokenizer_lab, fn_name, None)
            if callable(fn):
                data = fn(text_ro=req.text_ro, text_en=req.text_en)
                if isinstance(data, list):
                    return TokenizerLabResponse.model_validate({"results": data})
                return TokenizerLabResponse.model_validate(data)
    return _fallback_tokenizer_lab(req)


# --- 9. POST /api/arena/run ---


@router.post("/arena/run", response_model=ArenaRunResponse)
def post_arena_run(req: ArenaRunRequest) -> ArenaRunResponse:
    effective_prompt = req.prompt
    if req.use_sources:
        from backend.sources import build_grounded_prompt

        effective_prompt, _ = build_grounded_prompt(
            req.prompt,
            source_ids=req.source_ids,
            top_k=3,
        )
    result_a, result_b = runtime_manager.run_arena(
        prompt=effective_prompt,
        model_a_id=req.model_a_id,
        model_b_id=req.model_b_id,
        enable_tools=req.enable_tools,
        enable_speculative=req.enable_speculative,
    )
    return ArenaRunResponse(model_a=result_a, model_b=result_b)


# --- 9b. POST /api/run (single-model Sovereign Runner) ---


@router.post("/run", response_model=ArenaResult)
def post_single_run(req: SingleRunRequest) -> ArenaResult:
    effective_prompt = req.prompt
    if req.use_sources:
        from backend.sources import build_grounded_prompt

        effective_prompt, _ = build_grounded_prompt(
            req.prompt,
            source_ids=req.source_ids,
            top_k=3,
        )
    return runtime_manager.run_single(
        model_id=req.model_id,
        prompt=effective_prompt,
        enable_tools=req.enable_tools,
        enable_speculative=req.enable_speculative,
    )


# --- 11. Offline Reference Sources (RAG import & management) ---


@router.get("/sources", response_model=SourcesResponse)
def get_sources() -> SourcesResponse:
    return SourcesResponse(sources=[SourceItem.model_validate(s) for s in list_sources()])


@router.post("/sources/upload", response_model=SourceItem)
async def post_sources_upload(file: UploadFile = File(...)) -> SourceItem:
    raw = await file.read()
    try:
        entry = import_file_source(file.filename or "sursa.txt", raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return SourceItem.model_validate(entry)


@router.post("/sources/text", response_model=SourceItem)
def post_sources_text(req: SourceTextImportRequest) -> SourceItem:
    try:
        entry = import_text_source(req.name, req.text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return SourceItem.model_validate(entry)


@router.delete("/sources/{source_id}", response_model=SourceDeleteResponse)
def delete_source_by_id(source_id: str) -> SourceDeleteResponse:
    try:
        deleted = delete_source(source_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Source '{source_id}' not found.")
    return SourceDeleteResponse(deleted=True, id=source_id)


# --- 10. GET /api/files/{filename} ---


@router.get("/files/{filename}")
def download_generated_file(filename: str) -> FileResponse:
    try:
        file_path = resolve_safe_output_path(filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Generated file not found.")

    media_type = MEDIA_TYPES.get(file_path.suffix.lower(), "application/octet-stream")
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        filename=file_path.name,
    )


# --- 12. POST /api/quantize-local & GET /api/quantize-local/{job_id} ---

_LOCAL_QUANT_LOCK = threading.Lock()
_LOCAL_QUANT_JOBS: dict[str, LocalQuantizeStatusResponse] = {}
_LEVEL_TO_QTYPE: dict[str, str] = {
    "Q4_K_M": "Q4_K_M",
    "IQ3_XXS_7B": "IQ3_M",
    "IQ3_XXS_3B": "IQ3_XXS",
    "IQ3_XXS": "IQ3_XXS",
    "IQ2_M": "IQ2_M",
    "EN_IQ3_XXS_7B": "IQ3_M",
    "EN_IQ3_XXS_3B": "IQ3_XXS",
    "EN_IQ2_M": "IQ2_M",
    "Q8_0": "Q8_0",
}


def _resolve_local_gguf(filename: str) -> Path | None:
    safe_name = Path(filename).name
    if not safe_name or not safe_name.lower().endswith(".gguf"):
        return None
    candidates = [
        REPO_ROOT / "work" / safe_name,
        ARTIFACTS_DIR / safe_name,
        REPO_ROOT / "work" / "sweep" / safe_name,
    ]
    for path in candidates:
        if path.is_file():
            return path
    return None


def _update_local_quant_job(job_id: str, **updates: Any) -> None:
    with _LOCAL_QUANT_LOCK:
        current = _LOCAL_QUANT_JOBS.get(job_id)
        if current is None:
            return
        _LOCAL_QUANT_JOBS[job_id] = current.model_copy(update=updates)


def _run_local_quantize_worker(
    job_id: str,
    base_path: Path,
    quant_levels: list[str],
    calibration_mode: str,
    custom_corpus_text: str | None,
) -> None:
    try:
        from forge import quantizer as forge_quantizer  # type: ignore[import-not-found]

        work_dir = REPO_ROOT / "work"
        work_dir.mkdir(parents=True, exist_ok=True)
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

        size_mb = base_path.stat().st_size / (1024 * 1024)
        chunks = 12 if size_mb < 2000 else 24
        safe_stem = re.sub(r"[^a-z0-9._-]+", "-", base_path.stem.lower()).strip("-") or "model"

        needs_ro = any(not lvl.startswith("EN_") for lvl in quant_levels)
        needs_en = any(lvl.startswith("EN_") for lvl in quant_levels)

        ro_imatrix_path: Path | None = None
        en_imatrix_path: Path | None = None

        if needs_ro:
            if calibration_mode == "custom" and custom_corpus_text and custom_corpus_text.strip():
                ro_corpus_path = work_dir / f"live_custom_corpus_{job_id}.txt"
                ro_corpus_path.write_text(custom_corpus_text.strip(), encoding="utf-8")
                ro_label = "custom Romanian dataset"
            else:
                ro_corpus_path = REPO_ROOT / "corpus" / "cal_ro_full.txt"
                if not ro_corpus_path.is_file():
                    raise FileNotFoundError(f"Default calibration corpus not found: {ro_corpus_path}")
                ro_label = "Default Romanian Corpus"

            ro_imatrix_path = work_dir / f"live_{safe_stem}.imatrix"
            _update_local_quant_job(
                job_id,
                stage=f"Computing Romanian imatrix ({chunks} chunks, {ro_label})...",
                progress_pct=15,
            )
            forge_quantizer.compute_imatrix(
                f16_gguf=base_path,
                corpus_path=ro_corpus_path,
                out_imatrix=ro_imatrix_path,
                chunks=chunks,
                ctx_size=512,
            )

        if needs_en:
            en_corpus_path = REPO_ROOT / "corpus" / "cal_en.txt"
            if not en_corpus_path.is_file():
                raise FileNotFoundError(f"English calibration corpus not found: {en_corpus_path}")
            en_imatrix_path = work_dir / f"live_{safe_stem}_en.imatrix"
            _update_local_quant_job(
                job_id,
                stage=f"Computing English baseline imatrix ({chunks} chunks, cal_en.txt)...",
                progress_pct=25 if needs_ro else 15,
            )
            forge_quantizer.compute_imatrix(
                f16_gguf=base_path,
                corpus_path=en_corpus_path,
                out_imatrix=en_imatrix_path,
                chunks=chunks,
                ctx_size=512,
            )

        results: list[LocalQuantizeResultItem] = []
        total = max(1, len(quant_levels))
        for idx, level in enumerate(quant_levels):
            is_en = level.startswith("EN_")
            qtype = _LEVEL_TO_QTYPE.get(level, "Q4_K_M")
            slug_level = re.sub(r"[^a-z0-9_]+", "-", level.lower()).strip("-")
            out_gguf = ARTIFACTS_DIR / f"live-{safe_stem}-{slug_level}.gguf"
            active_imatrix = en_imatrix_path if is_en else ro_imatrix_path
            lang_tag = "EN" if is_en else "RO"
            pct = 35 + int((idx / total) * 60)
            _update_local_quant_job(
                job_id,
                stage=f"Quantizing {base_path.name} -> {qtype} {lang_tag} ({idx + 1}/{total})...",
                progress_pct=pct,
            )
            t0 = time.perf_counter()
            forge_quantizer.quantize_model(
                f16_gguf=base_path,
                out_gguf=out_gguf,
                imatrix_path=active_imatrix,
                quant_type=qtype,
                allow_requantize=True,
                write_modelfile=True,
            )
            elapsed_s = round(time.perf_counter() - t0, 2)
            out_size_mb = round(out_gguf.stat().st_size / (1024 * 1024), 2)
            rel_path = str(out_gguf.relative_to(REPO_ROOT))
            results.append(
                LocalQuantizeResultItem(
                    level=level,
                    model_id=out_gguf.stem.lower(),
                    file_path=rel_path,
                    size_mb=out_size_mb,
                    quant_type=qtype,
                    elapsed_s=elapsed_s,
                )
            )

        _update_local_quant_job(
            job_id,
            status="completed",
            stage=f"Completed {len(results)} quantized model(s) from {base_path.name}",
            progress_pct=100,
            results=results,
        )
    except Exception as exc:  # noqa: BLE001 — surface failure cleanly in job status
        logger.exception("Local quantization job %s failed", job_id)
        _update_local_quant_job(
            job_id,
            status="failed",
            stage="Quantization failed",
            error=str(exc),
        )


@router.post("/quantize-local", response_model=LocalQuantizeStatusResponse)
def post_quantize_local(req: LocalQuantizeRequest) -> LocalQuantizeStatusResponse:
    base_path = _resolve_local_gguf(req.filename)
    if base_path is None:
        raise HTTPException(
            status_code=404,
            detail=(
                f"Local GGUF '{Path(req.filename).name}' was not found in work/ or artifacts/. "
                "Place the base .gguf file in work/ to quantize it locally."
            ),
        )
    if not req.quant_levels:
        raise HTTPException(status_code=400, detail="Select at least one quantization level.")

    job_id = uuid.uuid4().hex[:10]
    status = LocalQuantizeStatusResponse(
        job_id=job_id,
        status="running",
        stage=f"Queued quantization for {base_path.name}...",
        progress_pct=5,
        base_model=base_path.name,
        results=[],
    )
    with _LOCAL_QUANT_LOCK:
        _LOCAL_QUANT_JOBS[job_id] = status

    worker = threading.Thread(
        target=_run_local_quantize_worker,
        args=(job_id, base_path, req.quant_levels, req.calibration_mode, req.custom_corpus_text),
        daemon=True,
    )
    worker.start()
    return status


@router.get("/quantize-local/{job_id}", response_model=LocalQuantizeStatusResponse)
def get_quantize_local_status(job_id: str) -> LocalQuantizeStatusResponse:
    with _LOCAL_QUANT_LOCK:
        status = _LOCAL_QUANT_JOBS.get(job_id)
    if status is None:
        raise HTTPException(status_code=404, detail=f"Quantization job '{job_id}' not found.")
    return status


# --- 13. POST /api/hf/pull & GET /api/hf/pull/{job_id} ---

_HF_PULL_LOCK = threading.Lock()
_HF_PULL_JOBS: dict[str, HFPullStatusResponse] = {}
_HF_CACHED_MAP: dict[str, str] = {
    "qwen/qwen2.5-0.5b-instruct": "smoke_qwen25_05b_f16.gguf",
    "qwen/qwen2.5-3b-instruct": "qwen25-3b-f16.gguf",
    "qwen/qwen2.5-7b-instruct": "qwen25-7b-q8_0.gguf",
}


def _update_hf_pull_job(job_id: str, **updates: Any) -> None:
    with _HF_PULL_LOCK:
        current = _HF_PULL_JOBS.get(job_id)
        if current is None:
            return
        _HF_PULL_JOBS[job_id] = current.model_copy(update=updates)


def _run_hf_pull_worker(job_id: str, repo_id: str, out_path: Path) -> None:
    try:
        from forge import quantizer as forge_quantizer  # type: ignore[import-not-found]

        _update_hf_pull_job(job_id, stage=f"Pulling & converting {repo_id}...")
        result_path = Path(
            forge_quantizer.pull_and_convert_hf(
                repo_id=repo_id,
                out_path=out_path,
                outtype="f16",
                log_cb=lambda msg: _update_hf_pull_job(job_id, stage=str(msg)[:120]),
            )
        )
        size_bytes = result_path.stat().st_size if result_path.is_file() else 0
        _update_hf_pull_job(
            job_id,
            status="completed",
            stage=f"Ready: {result_path.name}",
            filename=result_path.name,
            size_bytes=size_bytes,
        )
    except Exception as exc:  # noqa: BLE001 — report pull failure cleanly
        logger.exception("HF pull job %s failed for %s", job_id, repo_id)
        _update_hf_pull_job(
            job_id,
            status="failed",
            stage="Pull failed",
            error=str(exc),
        )


@router.post("/hf/pull", response_model=HFPullStatusResponse)
def post_hf_pull(req: HFPullRequest) -> HFPullStatusResponse:
    repo_id = req.repo_id.strip()
    if not re.fullmatch(r"[A-Za-z0-9._-]+/[A-Za-z0-9._-]+", repo_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid Hugging Face repo ID. Expected format: org/model-name",
        )

    work_dir = REPO_ROOT / "work"
    work_dir.mkdir(parents=True, exist_ok=True)
    job_id = uuid.uuid4().hex[:10]

    cached_name = _HF_CACHED_MAP.get(repo_id.lower())
    if cached_name:
        cached_path = work_dir / cached_name
        if cached_path.is_file():
            status = HFPullStatusResponse(
                job_id=job_id,
                status="completed",
                stage=f"Found cached base model: {cached_path.name}",
                repo_id=repo_id,
                filename=cached_path.name,
                size_bytes=cached_path.stat().st_size,
            )
            with _HF_PULL_LOCK:
                _HF_PULL_JOBS[job_id] = status
            return status

    slug = re.sub(r"[^a-z0-9._-]+", "-", repo_id.lower().replace("/", "-")).strip("-") or "hf-model"
    out_path = work_dir / f"{slug}-f16.gguf"
    if out_path.is_file() and out_path.stat().st_size > 1_000_000:
        status = HFPullStatusResponse(
            job_id=job_id,
            status="completed",
            stage=f"Found cached base model: {out_path.name}",
            repo_id=repo_id,
            filename=out_path.name,
            size_bytes=out_path.stat().st_size,
        )
        with _HF_PULL_LOCK:
            _HF_PULL_JOBS[job_id] = status
        return status

    status = HFPullStatusResponse(
        job_id=job_id,
        status="running",
        stage=f"Queued Hugging Face pull for {repo_id}...",
        repo_id=repo_id,
    )
    with _HF_PULL_LOCK:
        _HF_PULL_JOBS[job_id] = status

    worker = threading.Thread(
        target=_run_hf_pull_worker,
        args=(job_id, repo_id, out_path),
        daemon=True,
    )
    worker.start()
    return status


@router.get("/hf/pull/{job_id}", response_model=HFPullStatusResponse)
def get_hf_pull_status(job_id: str) -> HFPullStatusResponse:
    with _HF_PULL_LOCK:
        status = _HF_PULL_JOBS.get(job_id)
    if status is None:
        raise HTTPException(status_code=404, detail=f"HF pull job '{job_id}' not found.")
    return status


# --- 14. External API Keys & OpenAI-compatible RAG Chat Endpoint ---

_API_KEYS_LOCK = threading.Lock()
_API_KEYS: dict[str, dict[str, Any]] = {}


@router.post("/keys", response_model=ApiKeyCreateResponse)
def post_create_api_key(req: ApiKeyCreateRequest) -> ApiKeyCreateResponse:
    api_key = f"rq_live_{secrets.token_hex(12)}"
    bound_sources = list(req.source_ids or [])
    with _API_KEYS_LOCK:
        _API_KEYS[api_key] = {
            "model_id": req.model_id,
            "use_sources": bool(req.use_sources),
            "source_ids": bound_sources,
        }
    return ApiKeyCreateResponse(
        api_key=api_key,
        model_id=req.model_id,
        use_sources=bool(req.use_sources),
        source_ids=bound_sources,
        endpoint="/api/v1/chat/completions",
    )


@router.post("/v1/chat/completions")
def post_external_chat_completions(
    req: ExternalChatRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer API key.")
    token = authorization.split(" ", 1)[1].strip()
    with _API_KEYS_LOCK:
        meta = _API_KEYS.get(token)
    if meta is None:
        raise HTTPException(status_code=401, detail="Invalid or expired API key.")

    user_messages = [m.content for m in req.messages if m.role == "user" and m.content.strip()]
    if not user_messages:
        raise HTTPException(status_code=400, detail="Request must contain at least one user message.")

    prompt = user_messages[-1]
    if meta["use_sources"]:
        from backend.sources import build_grounded_prompt

        source_ids = meta["source_ids"] if meta["source_ids"] else None
        prompt, _ = build_grounded_prompt(prompt, source_ids=source_ids, top_k=3)

    result = runtime_manager.run_single(
        model_id=meta["model_id"],
        prompt=prompt,
        enable_tools=False,
        enable_speculative=False,
    )
    if result.error:
        raise HTTPException(status_code=500, detail=result.error)

    return {
        "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": result.model_id,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": result.text},
                "finish_reason": "stop",
            }
        ],
        "usage": {
            "prompt_tokens": 0,
            "completion_tokens": result.completion_tokens,
            "total_tokens": result.completion_tokens,
        },
    }
