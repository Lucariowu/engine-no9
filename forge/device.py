"""Device auto-detection and llama.cpp binary lookup for RO-Quant Forge."""

from __future__ import annotations

import json
import os
import platform
import re
import shutil
import subprocess
from dataclasses import asdict, dataclass
from pathlib import Path

import psutil

REPO_ROOT = Path(__file__).resolve().parent.parent

_DEVICE_LINE_RE = re.compile(
    r"^\s*(?P<id>[A-Za-z0-9_]+):\s+(?P<name>.+?)"
    r"(?:\s+\((?P<total>\d+)\s*MiB,\s*(?P<free>\d+)\s*MiB\s+free\))?\s*$"
)

_INTEGRATED_PATTERNS = re.compile(
    r"(?:680M|780M|880M|890M|REMBRANDT|PHOENIX|HAWK\s*POINT|STRIX|"
    r"Radeon\s+Graphics|Intel.*UHD|Intel.*Iris|Iris\s+Xe|"
    r"llvmpipe|lavapipe|SwiftShader|Software|\bCPU\b)",
    re.IGNORECASE,
)

_DISCRETE_PATTERNS = re.compile(
    r"(?:RX\s*\d{4}|NAVI\d*|RTX\s*\d{3,4}|GTX\s*\d{3,4}|"
    r"Tesla|A\d{2,3}|H\d{2,3}|L\d{1,2}S?|Intel.*Arc|"
    r"Radeon\s+PRO\s+W\d{4}|MI\d{2,3})",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class DeviceInfo:
    """Represents a compute device reported by ``llama-cli --list-devices``."""

    device_id: str
    name: str
    backend: str
    vram_total_mb: int | None
    vram_free_mb: int | None
    is_discrete: bool


def _infer_backend(device_id: str) -> str:
    low = device_id.lower()
    if low.startswith("vulkan"):
        return "vulkan"
    if low.startswith("cuda"):
        return "cuda"
    if low.startswith("metal") or low.startswith("mtl"):
        return "metal"
    if low.startswith("rocm") or low.startswith("hip"):
        return "rocm"
    if low.startswith("cpu"):
        return "cpu"
    return "unknown"


def _infer_is_discrete(name: str) -> bool:
    if _INTEGRATED_PATTERNS.search(name):
        return False
    if _DISCRETE_PATTERNS.search(name):
        return True
    return False


def find_llama_bin(name: str) -> Path | None:
    """Locate a llama.cpp binary or helper script (e.g. ``llama-cli``, ``convert_hf_to_gguf.py``)."""
    search_dirs: list[Path] = []
    env_dir = os.environ.get("LLAMA_CPP_DIR")
    if env_dir:
        p = Path(env_dir)
        search_dirs.extend([p / "build" / "bin", p / "bin", p])

    search_dirs.extend(
        [
            REPO_ROOT / "tools" / "llama.cpp" / "build" / "bin",
            REPO_ROOT / "tools" / "llama.cpp",
        ]
    )

    for directory in search_dirs:
        candidate = directory / name
        if candidate.is_file():
            return candidate

    which_hit = shutil.which(name)
    if which_hit:
        return Path(which_hit)

    return None


def parse_list_devices(output: str) -> list[DeviceInfo]:
    """Parse ``llama-cli --list-devices`` output into structured :class:`DeviceInfo` entries."""
    devices: list[DeviceInfo] = []
    for raw_line in output.splitlines():
        line = raw_line.strip()
        if not line or line.lower().startswith("available devices"):
            continue
        match = _DEVICE_LINE_RE.match(raw_line)
        if not match:
            continue
        device_id = match.group("id")
        name = match.group("name").strip()
        total_str = match.group("total")
        free_str = match.group("free")
        vram_total_mb = int(total_str) if total_str is not None else None
        vram_free_mb = int(free_str) if free_str is not None else None
        backend = _infer_backend(device_id)
        is_discrete = _infer_is_discrete(name) if backend != "cpu" else False
        devices.append(
            DeviceInfo(
                device_id=device_id,
                name=name,
                backend=backend,
                vram_total_mb=vram_total_mb,
                vram_free_mb=vram_free_mb,
                is_discrete=is_discrete,
            )
        )
    return devices


def select_best_device(devices: list[DeviceInfo]) -> DeviceInfo | None:
    """Select the best compute device, strongly preferring the discrete RX 6800S Vulkan GPU."""
    gpu_devices = [d for d in devices if d.backend != "cpu"]
    if not gpu_devices:
        return None

    def sort_key(d: DeviceInfo) -> tuple[int, int, int, int]:
        is_rx6800s = 1 if ("rx 6800s" in d.name.lower() or "6800s" in d.name.lower()) else 0
        is_vulkan = 1 if d.backend == "vulkan" else 0
        is_disc = 1 if d.is_discrete else 0
        vram = d.vram_total_mb or 0
        return (is_disc, is_rx6800s, is_vulkan, vram)

    return max(gpu_devices, key=sort_key)


def list_devices(llama_cli_path: Path | str | None = None) -> list[DeviceInfo]:
    """Invoke ``llama-cli --list-devices`` and return all discovered devices."""
    cli = Path(llama_cli_path) if llama_cli_path is not None else find_llama_bin("llama-cli")
    if cli is None or not cli.is_file():
        return []
    try:
        proc = subprocess.run(
            [str(cli), "--list-devices"],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return []

    combined = "\n".join(part for part in (proc.stdout, proc.stderr) if part)
    devices = parse_list_devices(combined)
    if proc.returncode != 0 and not devices:
        return []
    return devices


def detect_gpu_device(llama_cli_path: Path | str | None = None) -> DeviceInfo | None:
    """Auto-detect the best GPU device (discrete RX 6800S Vulkan preferred), or ``None`` for CPU."""
    return select_best_device(list_devices(llama_cli_path))


def get_llama_device_args(device: DeviceInfo | None = None, ngl: int = 99) -> list[str]:
    """Return llama.cpp CLI arguments for offloading to ``device`` (or CPU fallback)."""
    if device is None:
        return ["-ngl", "0"]
    return ["--device", device.device_id, "-ngl", str(ngl)]


def _get_cpu_name() -> str:
    cpuinfo = Path("/proc/cpuinfo")
    if cpuinfo.is_file():
        try:
            for line in cpuinfo.read_text(encoding="utf-8", errors="ignore").splitlines():
                if line.lower().startswith("model name"):
                    _, _, value = line.partition(":")
                    if value.strip():
                        return value.strip()
        except OSError:
            pass
    return platform.processor() or platform.machine() or "Unknown CPU"


def get_hardware_summary() -> dict[str, object]:
    """Return hardware telemetry matching the backend/benchmark contract."""
    mem = psutil.virtual_memory()
    device = detect_gpu_device()
    return {
        "cpu_name": _get_cpu_name(),
        "ram_total_gb": round(mem.total / (1024**3), 2),
        "ram_used_gb": round(mem.used / (1024**3), 2),
        "cpu_percent": float(psutil.cpu_percent(interval=None)),
        "gpu_device": device.device_id if device is not None else None,
        "gpu_name": device.name if device is not None else None,
    }


def main() -> None:
    devices = list_devices()
    selected = select_best_device(devices)
    payload = {
        "devices": [asdict(d) for d in devices],
        "selected": asdict(selected) if selected is not None else None,
        "llama_args": get_llama_device_args(selected),
        "hardware": get_hardware_summary(),
    }
    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    main()
