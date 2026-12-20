"""Local CPU llama-server manager with Romanian words/sec metrics and speculative decoding."""

from __future__ import annotations

import atexit
import json
import logging
import re
import socket
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

import httpx
import psutil

from backend.config import ARTIFACTS_DIR, NGRAM_CORPUS_FILE, REPO_ROOT
from backend.fallbacks import load_benchmark_results
from backend.schemas import ArenaResult, ArenaToolCall, ModelEntry
from backend.telemetry import find_llama_server_binary
from backend.tools import RO_QUANT_TOOLS, execute_tool_call

logger = logging.getLogger(__name__)

_WORD_RE = re.compile(r"\b[\wăâîșțĂÂÎȘȚ]+\b", re.UNICODE)


def count_romanian_words(text: str) -> int:
    """Count words accurately including Romanian diacritics."""
    if not text:
        return 0
    return len(_WORD_RE.findall(text))


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _physical_cpu_cores() -> int:
    cores = psutil.cpu_count(logical=False)
    if cores and cores > 0:
        return cores
    logical = psutil.cpu_count(logical=True) or 4
    return max(1, logical // 2)


def _infer_quant_from_filename(name: str) -> str:
    upper = name.upper()
    for token in ("IQ3_XXS-RO-DYN", "IQ3_XXS", "IQ3_M", "IQ2_M", "Q4_K_M", "Q4_K_S", "Q5_K_M", "Q8_0", "F16"):
        if token in upper:
            return token
    return "GGUF"


def _infer_calibration_from_filename(name: str) -> str:
    lower = name.lower()
    if "ro-full" in lower or "ro_full" in lower:
        return "ro_full"
    if "ro-legal" in lower or "ro_legal" in lower:
        return "ro_legal"
    if "ro-general" in lower or "ro_general" in lower or "ro-dyn" in lower:
        return "ro_general"
    return "en_baseline"


def _resolve_artifact_path(file_path: str) -> Path:
    p = Path(file_path)
    if p.is_absolute():
        return p
    return (REPO_ROOT / p).resolve()


def list_models() -> list[ModelEntry]:
    """Combine bench/results.json metadata with actual .gguf files discovered in artifacts/."""
    entries: list[ModelEntry] = []
    seen_ids: set[str] = set()
    seen_paths: set[Path] = set()

    bench_data, _ = load_benchmark_results()
    for item in bench_data.get("models", []):
        rel_path = str(item.get("file_path", ""))
        abs_path = _resolve_artifact_path(rel_path)
        exists = abs_path.is_file()
        size_mb = (
            round(abs_path.stat().st_size / (1024 * 1024), 2)
            if exists
            else float(item.get("size_mb", 0.0))
        )
        model_id = str(item["id"])
        entries.append(
            ModelEntry(
                id=model_id,
                name=str(item.get("name", model_id)),
                file_path=rel_path,
                size_mb=size_mb,
                calibration=str(item.get("calibration", "en_baseline")),
                quant_type=str(item.get("quant_type", "GGUF")),
                exists_on_disk=exists,
            )
        )
        seen_ids.add(model_id)
        seen_paths.add(abs_path)

    # Discover any additional .gguf files placed directly in artifacts/
    if ARTIFACTS_DIR.is_dir():
        for gguf in sorted(ARTIFACTS_DIR.glob("*.gguf")):
            resolved = gguf.resolve()
            if resolved in seen_paths:
                continue
            model_id = gguf.stem.lower()
            if model_id in seen_ids:
                continue
            rel = str(gguf.relative_to(REPO_ROOT))
            entries.append(
                ModelEntry(
                    id=model_id,
                    name=gguf.stem,
                    file_path=rel,
                    size_mb=round(gguf.stat().st_size / (1024 * 1024), 2),
                    calibration=_infer_calibration_from_filename(gguf.stem),
                    quant_type=_infer_quant_from_filename(gguf.stem),
                    exists_on_disk=True,
                )
            )
            seen_ids.add(model_id)
            seen_paths.add(resolved)

    # Discover raw base .gguf models placed directly in work/ for baseline comparison
    work_dir = REPO_ROOT / "work"
    if work_dir.is_dir():
        for gguf in sorted(work_dir.glob("*.gguf")):
            resolved = gguf.resolve()
            if resolved in seen_paths:
                continue
            model_id = gguf.stem.lower()
            if model_id in seen_ids:
                continue
            rel = str(gguf.relative_to(REPO_ROOT))
            entries.append(
                ModelEntry(
                    id=model_id,
                    name=gguf.stem,
                    file_path=rel,
                    size_mb=round(gguf.stat().st_size / (1024 * 1024), 2),
                    calibration="raw",
                    quant_type=_infer_quant_from_filename(gguf.stem),
                    exists_on_disk=True,
                )
            )
            seen_ids.add(model_id)
            seen_paths.add(resolved)

    return entries


def find_model_entry(model_id: str) -> ModelEntry | None:
    for entry in list_models():
        if entry.id == model_id:
            return entry
    return None


def find_draft_model(exclude_path: Path) -> Path | None:
    """Locate an optional 0.5B draft GGUF in artifacts/ for speculative decoding."""
    if not ARTIFACTS_DIR.is_dir():
        return None
    target_resolved = exclude_path.resolve()
    candidates = sorted(ARTIFACTS_DIR.glob("*0.5b*.gguf")) + sorted(ARTIFACTS_DIR.glob("*0.5B*.gguf"))
    for candidate in candidates:
        if candidate.is_file() and candidate.resolve() != target_resolved:
            return candidate.resolve()
    return None


def _parse_supported_flags(binary_path: str) -> set[str]:
    """Inspect `llama-server --help` output to detect supported CLI flags."""
    try:
        proc = subprocess.run(
            [binary_path, "--help"],
            capture_output=True,
            text=True,
            timeout=5.0,
            check=False,
        )
        text = (proc.stdout or "") + "\n" + (proc.stderr or "")
    except (OSError, subprocess.SubprocessError):
        return set()
    return set(re.findall(r"(?<!\w)(--[a-z0-9-]+|-[a-zA-Z]{1,2})(?=[\s,=])", text))


def _find_ngram_cache_file() -> Path | None:
    """Return a precomputed ngram lookup cache file if present alongside the Romanian corpus."""
    for candidate in (
        NGRAM_CORPUS_FILE.with_suffix(".ngram"),
        NGRAM_CORPUS_FILE.with_suffix(".bin"),
        NGRAM_CORPUS_FILE,
    ):
        if candidate.is_file():
            return candidate
    return None


class LlamaServerManager:
    """Manages a single local CPU llama-server instance with safe sequential swapping."""

    def __init__(self, startup_timeout_s: float = 90.0, request_timeout_s: float = 180.0) -> None:
        self._startup_timeout_s = startup_timeout_s
        self._request_timeout_s = request_timeout_s
        self._lock = threading.Lock()
        self._arena_lock = threading.Lock()
        self._proc: subprocess.Popen[str] | None = None
        self._port: int | None = None
        self._active_key: tuple[str, bool] | None = None
        self._help_cache: dict[str, set[str]] = {}
        atexit.register(self.stop)

    @property
    def base_url(self) -> str | None:
        if self._port is None:
            return None
        return f"http://127.0.0.1:{self._port}"

    def _get_supported_flags(self, binary_path: str) -> set[str]:
        if binary_path not in self._help_cache:
            self._help_cache[binary_path] = _parse_supported_flags(binary_path)
        return self._help_cache[binary_path]

    def build_command(
        self,
        binary_path: str,
        model_path: Path,
        port: int,
        enable_speculative: bool,
    ) -> list[str]:
        """Build the llama-server command line, dropping flags unsupported by this binary."""
        supported = self._get_supported_flags(binary_path)
        cmd = [
            binary_path,
            "-m",
            str(model_path),
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "-c",
            "2048",
            "-t",
            str(_physical_cpu_cores()),
        ]
        # Enable discrete Vulkan GPU offload automatically when available
        if Path(binary_path).is_file() and (
            "--device" in supported or "-ngl" in supported or "--n-gpu-layers" in supported
        ):
            try:
                from forge.device import detect_gpu_device as detect_forge_gpu  # type: ignore[import-not-found]

                gpu = detect_forge_gpu()
                if gpu is not None and getattr(gpu, "device_id", None):
                    if "--device" in supported:
                        cmd.extend(["--device", str(gpu.device_id)])
                    if "-ngl" in supported:
                        cmd.extend(["-ngl", "99"])
                    elif "--n-gpu-layers" in supported:
                        cmd.extend(["--n-gpu-layers", "99"])
                    logger.info("Using GPU offload: %s (%s)", gpu.device_id, getattr(gpu, "name", ""))
            except Exception as exc:  # noqa: BLE001 — fall back to CPU cleanly
                logger.debug("Skipping GPU offload detection: %s", exc)

        # Enable Jinja chat template rendering for native tool calling if supported
        if not supported or "--jinja" in supported:
            cmd.append("--jinja")

        if enable_speculative:
            if "--spec-type" in supported:
                cmd.extend(["--spec-type", "ngram-cache"])
                ngram_file = _find_ngram_cache_file()
                if ngram_file is not None and ngram_file.suffix in {".bin", ".ngram"}:
                    if "--lookup-cache-static" in supported:
                        cmd.extend(["--lookup-cache-static", str(ngram_file)])
                elif ngram_file is not None:
                    logger.info(
                        "Romanian corpus %s detected for ngram-cache speculative decoding.",
                        ngram_file,
                    )
            else:
                logger.info("llama-server build does not support --spec-type; skipping ngram-cache.")

            draft_path = find_draft_model(model_path)
            if draft_path is not None and ("-md" in supported or "--model-draft" in supported):
                flag = "-md" if "-md" in supported else "--model-draft"
                cmd.extend([flag, str(draft_path)])
                logger.info("Enabling speculative draft model: %s", draft_path.name)

        return cmd

    def _is_alive(self) -> bool:
        return self._proc is not None and self._proc.poll() is None

    def get_process_ram_mb(self) -> float:
        if not self._is_alive() or self._proc is None:
            return 0.0
        try:
            proc = psutil.Process(self._proc.pid)
            rss = proc.memory_info().rss
            for child in proc.children(recursive=True):
                try:
                    rss += child.memory_info().rss
                except psutil.Error:
                    pass
            return round(rss / (1024 * 1024), 1)
        except psutil.Error:
            return 0.0

    def ensure_running(self, model_path: Path, enable_speculative: bool) -> str:
        """Start or reuse llama-server for the requested model. Returns base URL."""
        key = (str(model_path.resolve()), bool(enable_speculative))
        with self._lock:
            if self._is_alive() and self._active_key == key and self._port is not None:
                return f"http://127.0.0.1:{self._port}"

            self._stop_unlocked()

            binary = find_llama_server_binary()
            if not binary:
                raise RuntimeError(
                    "llama-server binary not found. Install llama.cpp or set ROQUANT_LLAMA_SERVER_BIN."
                )
            if not model_path.is_file():
                raise FileNotFoundError(f"GGUF model file not found on disk: {model_path}")

            port = _find_free_port()
            cmd = self.build_command(binary, model_path, port, enable_speculative)
            logger.info("Launching llama-server: %s", " ".join(cmd))

            self._proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            self._port = port
            self._active_key = key

            base_url = f"http://127.0.0.1:{port}"
            deadline = time.monotonic() + self._startup_timeout_s
            with httpx.Client(trust_env=False) as client:
                while time.monotonic() < deadline:
                    if self._proc.poll() is not None:
                        stderr_tail = (self._proc.stderr.read() if self._proc.stderr else "").strip()[-500:]
                        self._stop_unlocked()
                        raise RuntimeError(
                            f"llama-server exited prematurely during startup: {stderr_tail or 'no stderr'}"
                        )
                    try:
                        resp = client.get(f"{base_url}/health", timeout=1.0)
                        if resp.status_code == 200:
                            return base_url
                    except httpx.HTTPError:
                        pass
                    time.sleep(0.25)

            self._stop_unlocked()
            raise TimeoutError(
                f"llama-server did not become healthy within {self._startup_timeout_s}s."
            )

    def _stop_unlocked(self) -> None:
        proc = self._proc
        self._proc = None
        self._port = None
        self._active_key = None
        if proc is None:
            return
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5.0)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5.0)

    def stop(self) -> None:
        with self._lock:
            self._stop_unlocked()

    def _parse_and_execute_tool_calls(self, message: dict[str, Any]) -> list[ArenaToolCall]:
        raw_calls = message.get("tool_calls") or []
        results: list[ArenaToolCall] = []
        if not isinstance(raw_calls, list):
            return results

        for call in raw_calls:
            if not isinstance(call, dict):
                continue
            fn = call.get("function") or {}
            name = str(fn.get("name", "")).strip()
            raw_args = fn.get("arguments", {})

            parsed_args: dict[str, Any]
            if isinstance(raw_args, dict):
                parsed_args = raw_args
            elif isinstance(raw_args, str):
                try:
                    decoded = json.loads(raw_args)
                except json.JSONDecodeError:
                    results.append(
                        ArenaToolCall(
                            name=name or "unknown",
                            arguments={"raw_arguments": raw_args},
                            status="error",
                            output_file=None,
                            download_url=None,
                        )
                    )
                    continue
                if not isinstance(decoded, dict):
                    results.append(
                        ArenaToolCall(
                            name=name or "unknown",
                            arguments={"raw_arguments": raw_args},
                            status="error",
                            output_file=None,
                            download_url=None,
                        )
                    )
                    continue
                parsed_args = decoded
            else:
                results.append(
                    ArenaToolCall(
                        name=name or "unknown",
                        arguments={"raw_arguments": str(raw_args)},
                        status="error",
                        output_file=None,
                        download_url=None,
                    )
                )
                continue

            outcome = execute_tool_call(name, parsed_args)
            results.append(
                ArenaToolCall(
                    name=name,
                    arguments=parsed_args,
                    status=outcome["status"],
                    output_file=outcome["output_file"],
                    download_url=outcome["download_url"],
                )
            )
        return results

    def generate_completion(
        self,
        base_url: str,
        model_id: str,
        model_name: str,
        prompt: str,
        enable_tools: bool,
        ram_mb: float | None = None,
    ) -> ArenaResult:
        """Send a /v1/chat/completions request and compute Romanian words/sec + tool outputs."""
        payload: dict[str, Any] = {
            "model": model_id,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Ești un asistent suveran în limba română pentru Republica Moldova. "
                        "Răspunde corect cu diacritice românești (ă, â, î, ș, ț). "
                        "Când utilizatorul cere generarea unui fișier (.docx, .xlsx, .json), "
                        "apelează instrumentul corespunzător."
                    ),
                },
                {"role": "user", "content": prompt},
            ],
            "temperature": 0.2,
            "max_tokens": 512,
        }
        if enable_tools:
            payload["tools"] = RO_QUANT_TOOLS
            payload["tool_choice"] = "auto"

        start = time.perf_counter()
        resp = httpx.post(
            f"{base_url}/v1/chat/completions",
            json=payload,
            timeout=self._request_timeout_s,
        )
        elapsed_s = max(time.perf_counter() - start, 1e-4)
        latency_ms = int(round(elapsed_s * 1000))
        resp.raise_for_status()
        body = resp.json()

        choices = body.get("choices") or []
        message = choices[0].get("message", {}) if choices else {}
        text = str(message.get("content") or "")
        tool_calls = self._parse_and_execute_tool_calls(message) if enable_tools else []

        timings = body.get("timings") or {}
        usage = body.get("usage") or {}

        gen_s = elapsed_s
        predicted_ms = timings.get("predicted_ms")
        if isinstance(predicted_ms, (int, float)) and predicted_ms > 0:
            gen_s = predicted_ms / 1000.0

        words_count = count_romanian_words(text)
        if words_count == 0 and tool_calls:
            # Count words emitted inside structured tool arguments when the model replies purely via tool call
            args_text = " ".join(json.dumps(tc.arguments, ensure_ascii=False) for tc in tool_calls)
            words_count = count_romanian_words(args_text)

        ro_words_per_sec = round(words_count / gen_s, 2) if gen_s > 0 else 0.0

        raw_completion_tokens = usage.get("completion_tokens") or timings.get("predicted_n") or 0
        try:
            completion_tokens = max(0, int(raw_completion_tokens))
        except (TypeError, ValueError):
            completion_tokens = 0

        tps = timings.get("predicted_per_second")
        if isinstance(tps, (int, float)) and tps > 0:
            tokens_per_sec = round(float(tps), 2)
        else:
            tokens_per_sec = round(float(completion_tokens) / gen_s, 2) if completion_tokens and gen_s > 0 else 0.0

        measured_ram = ram_mb if ram_mb is not None else self.get_process_ram_mb()

        return ArenaResult(
            model_id=model_id,
            model_name=model_name,
            text=text,
            ro_words_per_sec=ro_words_per_sec,
            tokens_per_sec=tokens_per_sec,
            completion_tokens=completion_tokens,
            latency_ms=latency_ms,
            ram_mb=measured_ram,
            tool_calls=tool_calls,
            error=None,
        )

    def run_single(
        self,
        model_id: str,
        prompt: str,
        enable_tools: bool,
        enable_speculative: bool,
    ) -> ArenaResult:
        """Load one model, run inference + tools, and return a complete ArenaResult."""
        entry = find_model_entry(model_id)
        if entry is None:
            return ArenaResult(
                model_id=model_id,
                model_name=model_id,
                text="",
                ro_words_per_sec=0.0,
                tokens_per_sec=0.0,
                latency_ms=0,
                ram_mb=0.0,
                tool_calls=[],
                error=f"Model '{model_id}' not found in catalog or artifacts/.",
            )

        model_path = _resolve_artifact_path(entry.file_path)
        if not model_path.is_file():
            return ArenaResult(
                model_id=entry.id,
                model_name=entry.name,
                text="",
                ro_words_per_sec=0.0,
                tokens_per_sec=0.0,
                latency_ms=0,
                ram_mb=0.0,
                tool_calls=[],
                error=f"GGUF file not present on disk: {entry.file_path}",
            )

        try:
            base_url = self.ensure_running(model_path, enable_speculative=enable_speculative)
            return self.generate_completion(
                base_url=base_url,
                model_id=entry.id,
                model_name=entry.name,
                prompt=prompt,
                enable_tools=enable_tools,
            )
        except Exception as exc:  # noqa: BLE001 — surface runtime errors cleanly per contract
            logger.exception("Arena inference failed for model %s", model_id)
            return ArenaResult(
                model_id=entry.id,
                model_name=entry.name,
                text="",
                ro_words_per_sec=0.0,
                tokens_per_sec=0.0,
                latency_ms=0,
                ram_mb=self.get_process_ram_mb(),
                tool_calls=[],
                error=str(exc),
            )

    def run_arena(
        self,
        prompt: str,
        model_a_id: str,
        model_b_id: str,
        enable_tools: bool,
        enable_speculative: bool,
        use_sources: bool = False,
        source_ids: list[str] | None = None,
    ) -> tuple[ArenaResult, ArenaResult]:
        """Run Model A then unload/swap to Model B sequentially to prevent OOM."""
        effective_prompt = prompt
        if use_sources:
            from backend.sources import build_grounded_prompt

            effective_prompt, _ = build_grounded_prompt(
                prompt,
                source_ids=source_ids,
                top_k=3,
            )
        with self._arena_lock:
            result_a = self.run_single(
                model_id=model_a_id,
                prompt=effective_prompt,
                enable_tools=enable_tools,
                enable_speculative=enable_speculative,
            )
            if model_b_id != model_a_id:
                self.stop()
            result_b = self.run_single(
                model_id=model_b_id,
                prompt=effective_prompt,
                enable_tools=enable_tools,
                enable_speculative=enable_speculative,
            )
            return result_a, result_b


runtime_manager = LlamaServerManager()
