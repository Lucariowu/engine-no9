"""Background compilation job queue with decoupled forge.quantizer integration."""

from __future__ import annotations

import logging
import re
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from backend.config import ARTIFACTS_DIR, CORPUS_DIR
from backend.schemas import CompileRequest, CompileStatusResponse, JobStatus

logger = logging.getLogger(__name__)

# Dynamic import hook: automatically uses real forge.quantizer once branches merge
try:
    from forge import quantizer as forge_quantizer  # type: ignore[import-not-found]
except ImportError:
    forge_quantizer = None


def _slugify_repo(repo_id: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", repo_id.lower()).strip("-") or "ro-model"


def build_tensor_type_flags(target_quant: str, dynamic_mixed_precision: bool) -> list[str]:
    """Generate llama-quantize --tensor-type flags protecting Romanian-sensitive layers."""
    if not dynamic_mixed_precision:
        return [target_quant]

    return [
        "--tensor-type",
        "token_embd.weight=q6_k",
        "--tensor-type",
        "output.weight=q6_k",
        "--tensor-type",
        "blk.0.ffn_down.weight=q5_k",
        "--tensor-type",
        "blk.1.ffn_down.weight=q5_k",
        "--tensor-type",
        "blk.17.attn_v.weight=q5_k",
        "--tensor-type",
        "blk.35.ffn_down.weight=q5_k",
        target_quant,
    ]


def build_ollama_modelfile(
    output_gguf: str,
    repo_id: str,
    preset_corpus: str,
    enable_ngram_cache: bool,
) -> str:
    """Generate a ready-to-import Ollama Modelfile tuned for Romanian sovereignty."""
    ngram_comment = (
        "# Speculative ngram-cache enabled for Romanian acceleration\n"
        if enable_ngram_cache
        else ""
    )
    return (
        f"FROM ./{output_gguf}\n"
        f"# Compiled by RO-Quant from {repo_id} (corpus={preset_corpus})\n"
        f"{ngram_comment}"
        "PARAMETER temperature 0.2\n"
        "PARAMETER num_ctx 2048\n"
        "SYSTEM \"\"\"Ești un asistent AI suveran optimizat pentru limba română din Republica Moldova. "
        "Răspunde clar, precis și folosește întotdeauna diacriticele românești corecte (ă, â, î, ș, ț).\"\"\"\n"
    )


def _estimate_params_b(repo_id: str) -> float:
    match = re.search(r"(\d+(?:\.\d+)?)\s*[bB](?:\b|_|-)", repo_id)
    if match:
        return float(match.group(1))
    return 3.0


def _estimate_size_mb(repo_id: str, target_quant: str) -> float:
    params_b = _estimate_params_b(repo_id)
    gb_per_b = {
        "IQ2_M": 0.35,
        "IQ3_XXS": 0.41,
        "IQ3_M": 0.47,
        "Q4_K_M": 0.62,
    }.get(target_quant, 0.45)
    return round(params_b * gb_per_b * 1024.0, 1)


@dataclass
class CompileJobState:
    job_id: str
    request: CompileRequest
    status: JobStatus = "queued"
    stage: str = "queued"
    progress_pct: int = 0
    logs: list[str] = field(default_factory=list)
    recipe_flags: list[str] = field(default_factory=list)
    output_gguf: str | None = None
    output_size_mb: float | None = None
    modelfile: str | None = None
    error: str | None = None
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def update(
        self,
        *,
        status: JobStatus | None = None,
        stage: str | None = None,
        progress_pct: int | None = None,
        log: str | None = None,
        recipe_flags: list[str] | None = None,
        output_gguf: str | None = None,
        output_size_mb: float | None = None,
        modelfile: str | None = None,
        error: str | None = None,
    ) -> None:
        with self._lock:
            if status is not None:
                self.status = status
            if stage is not None:
                self.stage = stage
            if progress_pct is not None:
                self.progress_pct = max(0, min(100, int(progress_pct)))
            if log is not None:
                self.logs.append(log)
            if recipe_flags is not None:
                self.recipe_flags = list(recipe_flags)
            if output_gguf is not None:
                self.output_gguf = output_gguf
            if output_size_mb is not None:
                self.output_size_mb = output_size_mb
            if modelfile is not None:
                self.modelfile = modelfile
            if error is not None:
                self.error = error

    def to_response(self) -> CompileStatusResponse:
        with self._lock:
            return CompileStatusResponse(
                job_id=self.job_id,
                status=self.status,
                stage=self.stage,
                progress_pct=self.progress_pct,
                logs=list(self.logs),
                recipe_flags=list(self.recipe_flags),
                output_gguf=self.output_gguf,
                output_size_mb=self.output_size_mb,
                modelfile=self.modelfile,
                error=self.error,
            )


class CompileJobManager:
    """In-memory background job runner for model compilation requests."""

    def __init__(self, step_delay_s: float = 0.05) -> None:
        self._jobs: dict[str, CompileJobState] = {}
        self._lock = threading.Lock()
        self._step_delay_s = step_delay_s

    def submit(self, request: CompileRequest) -> str:
        job_id = str(uuid.uuid4())
        state = CompileJobState(job_id=job_id, request=request)
        with self._lock:
            self._jobs[job_id] = state

        thread = threading.Thread(target=self._run_job, args=(state,), daemon=True)
        thread.start()
        return job_id

    def get(self, job_id: str) -> CompileStatusResponse | None:
        with self._lock:
            state = self._jobs.get(job_id)
        if state is None:
            return None
        return state.to_response()

    def _run_job(self, state: CompileJobState) -> None:
        req = state.request
        slug = _slugify_repo(req.repo_id)
        corpus_tag = req.preset_corpus.replace("_", "-")
        quant_tag = req.target_quant.lower().replace("_", "")
        dyn_tag = "-ro-dyn" if req.dynamic_mixed_precision else ""
        output_rel = f"artifacts/{slug}-{corpus_tag}{dyn_tag}-{quant_tag}.gguf"

        try:
            state.update(
                status="running",
                stage="preflight",
                progress_pct=10,
                log=f"Starting RO-Quant compile job for {req.repo_id} ({req.target_quant}).",
            )

            # Delegate directly to forge.quantizer when the forge branch is merged
            if forge_quantizer is not None and hasattr(forge_quantizer, "run_compile_pipeline"):
                state.update(
                    stage="forge_pipeline",
                    progress_pct=20,
                    log="Detected forge.quantizer — delegating execution to real forge pipeline.",
                )

                def _cb(stage: str, pct: int, message: str) -> None:
                    state.update(stage=stage, progress_pct=pct, log=message)

                result: dict[str, Any] = forge_quantizer.run_compile_pipeline(
                    repo_id=req.repo_id,
                    preset_corpus=req.preset_corpus,
                    custom_text=req.custom_text,
                    target_quant=req.target_quant,
                    dynamic_mixed_precision=req.dynamic_mixed_precision,
                    enable_ngram_cache=req.enable_ngram_cache,
                    progress_callback=_cb,
                )
                out_path = str(result.get("output_gguf", output_rel))
                size_mb = float(result.get("output_size_mb", 0.0))
                if size_mb == 0.0 and Path(out_path).is_file():
                    size_mb = round(Path(out_path).stat().st_size / (1024 * 1024), 2)
                flags = list(result.get("recipe_flags", build_tensor_type_flags(req.target_quant, req.dynamic_mixed_precision)))
                modelfile = result.get("modelfile") or build_ollama_modelfile(
                    out_path, req.repo_id, req.preset_corpus, req.enable_ngram_cache
                )
                state.update(
                    status="completed",
                    stage="completed",
                    progress_pct=100,
                    recipe_flags=flags,
                    output_gguf=out_path,
                    output_size_mb=size_mb,
                    modelfile=modelfile,
                    log=f"Forge compilation completed: {out_path} ({size_mb:.1f} MB).",
                )
                return

            # Standalone recipe compilation mode (before forge branch merges)
            time.sleep(self._step_delay_s)
            corpus_file = CORPUS_DIR / f"cal_{req.preset_corpus}.txt"
            corpus_note = (
                f"Using real corpus file {corpus_file.name}."
                if corpus_file.is_file()
                else f"Corpus preset '{req.preset_corpus}' queued (forge/ not merged yet)."
            )
            state.update(
                stage="calibration_corpus",
                progress_pct=30,
                log=corpus_note,
            )

            time.sleep(self._step_delay_s)
            if req.custom_text:
                state.update(
                    log=f"Appended {len(req.custom_text)} chars of custom Romanian calibration text."
                )
            flags = build_tensor_type_flags(req.target_quant, req.dynamic_mixed_precision)
            state.update(
                stage="imatrix_sensitivity",
                progress_pct=55,
                recipe_flags=flags,
                log=f"Computed Romanian sensitivity protection flags ({len(flags)} args).",
            )

            time.sleep(self._step_delay_s)
            state.update(
                stage="quantizing",
                progress_pct=80,
                log=(
                    "Prepared llama-quantize recipe: "
                    + " ".join(flags)
                    + (
                        " (with Romanian ngram-cache enabled)"
                        if req.enable_ngram_cache
                        else ""
                    )
                ),
            )

            time.sleep(self._step_delay_s)
            est_size = _estimate_size_mb(req.repo_id, req.target_quant)
            actual_path = ARTIFACTS_DIR / Path(output_rel).name
            if actual_path.is_file():
                est_size = round(actual_path.stat().st_size / (1024 * 1024), 2)

            modelfile = build_ollama_modelfile(
                output_rel,
                req.repo_id,
                req.preset_corpus,
                req.enable_ngram_cache,
            )
            state.update(
                status="completed",
                stage="completed",
                progress_pct=100,
                output_gguf=output_rel,
                output_size_mb=est_size,
                modelfile=modelfile,
                log=(
                    "Recipe & Ollama Modelfile generated successfully "
                    "(awaiting forge.quantizer for binary GGUF compilation)."
                ),
            )
        except Exception as exc:  # noqa: BLE001 — capture failures cleanly on job status
            logger.exception("Compile job %s failed", state.job_id)
            state.update(
                status="failed",
                stage="failed",
                error=str(exc),
                log=f"Compilation failed: {exc}",
            )


compile_job_manager = CompileJobManager()
