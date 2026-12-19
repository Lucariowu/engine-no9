"""Hardware telemetry, offline connectivity probe, and llama-server detection."""

from __future__ import annotations

import os
import platform
import shutil
import socket
import subprocess
from pathlib import Path

import psutil

from backend.config import ARTIFACTS_DIR, LLAMA_SERVER_BIN_ENV, OFFLINE_PROBE_TIMEOUT_S, REPO_ROOT
from backend.schemas import HardwareInfo


def detect_cpu_name() -> str:
    """Return a clean human-readable CPU model name."""
    cpuinfo = Path("/proc/cpuinfo")
    if cpuinfo.exists():
        try:
            for line in cpuinfo.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.lower().startswith("model name"):
                    _, _, value = line.partition(":")
                    cleaned = value.strip()
                    if cleaned:
                        return cleaned
        except OSError:
            pass

    proc = platform.processor().strip()
    if proc:
        return proc
    return platform.machine() or "Unknown CPU"


def detect_gpu_device() -> str | None:
    """Best-effort non-blocking GPU detection (NVIDIA CUDA or ROCm)."""
    nvidia_smi = shutil.which("nvidia-smi")
    if nvidia_smi:
        try:
            out = subprocess.run(
                [nvidia_smi, "--query-gpu=name", "--format=csv,noheader"],
                capture_output=True,
                text=True,
                timeout=1.5,
                check=False,
            )
            if out.returncode == 0 and out.stdout.strip():
                return out.stdout.strip().splitlines()[0].strip()
        except (OSError, subprocess.SubprocessError):
            pass

    rocm_smi = shutil.which("rocm-smi")
    if rocm_smi:
        try:
            out = subprocess.run(
                [rocm_smi, "--showproductname"],
                capture_output=True,
                text=True,
                timeout=1.5,
                check=False,
            )
            if out.returncode == 0:
                for line in out.stdout.splitlines():
                    if "Card Series:" in line or "Card series:" in line:
                        return line.split(":", 1)[1].strip()
        except (OSError, subprocess.SubprocessError):
            pass

    return None


def find_llama_server_binary() -> str | None:
    """Locate the local llama-server executable if installed."""
    env_bin = os.getenv(LLAMA_SERVER_BIN_ENV)
    if env_bin:
        candidate = Path(env_bin)
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)

    in_path = shutil.which("llama-server")
    if in_path:
        return in_path

    # Check common repo-local locations (gitignored / external binary drops)
    local_candidates = [
        REPO_ROOT / "tools" / "llama.cpp" / "build" / "bin" / "llama-server",
        REPO_ROOT / "bin" / "llama-server",
        REPO_ROOT / "llama.cpp" / "build" / "bin" / "llama-server",
        REPO_ROOT / "backend" / "bin" / "llama-server",
        Path.home() / ".local" / "bin" / "llama-server",
    ]
    for path in local_candidates:
        if path.is_file() and os.access(path, os.X_OK):
            return str(path)
    return None


def check_offline_mode(timeout_s: float = OFFLINE_PROBE_TIMEOUT_S) -> bool:
    """Return True when external connectivity is unavailable (fast non-blocking TCP probe)."""
    if os.getenv("ROQUANT_FORCE_OFFLINE", "").lower() in {"1", "true", "yes"}:
        return True
    try:
        with socket.create_connection(("huggingface.co", 443), timeout=timeout_s):
            return False
    except OSError:
        return True


def count_local_gguf_models() -> int:
    """Count GGUF model files currently present in artifacts/."""
    if not ARTIFACTS_DIR.is_dir():
        return 0
    return sum(1 for p in ARTIFACTS_DIR.iterdir() if p.is_file() and p.suffix.lower() == ".gguf")


def get_hardware_info() -> HardwareInfo:
    """Collect live CPU, RAM, GPU, and offline telemetry via psutil."""
    vm = psutil.virtual_memory()
    ram_total_gb = round(vm.total / (1024**3), 2)
    ram_used_gb = round((vm.total - vm.available) / (1024**3), 2)
    # Non-blocking CPU percent read (interval=None uses delta since previous call)
    cpu_pct = round(float(psutil.cpu_percent(interval=None)), 1)

    return HardwareInfo(
        cpu_name=detect_cpu_name(),
        ram_total_gb=ram_total_gb,
        ram_used_gb=ram_used_gb,
        cpu_percent=cpu_pct,
        gpu_device=detect_gpu_device(),
        offline_mode=check_offline_mode(),
    )
