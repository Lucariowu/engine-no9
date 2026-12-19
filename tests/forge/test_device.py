"""Unit and smoke tests for forge.device."""

from __future__ import annotations

from forge.device import (
    detect_gpu_device,
    find_llama_bin,
    get_llama_device_args,
    parse_list_devices,
    select_best_device,
)

SAMPLE_DUAL_AMD = """Available devices:
  Vulkan0: AMD Radeon 680M (RADV REMBRANDT) (8112 MiB, 7508 MiB free)
  Vulkan1: AMD Radeon RX 6800S (RADV NAVI23) (8176 MiB, 8160 MiB free)
"""

SAMPLE_DUAL_AMD_REVERSED = """Available devices:
  Vulkan0: AMD Radeon RX 6800S (RADV NAVI23) (8176 MiB, 8160 MiB free)
  Vulkan1: AMD Radeon 680M (RADV REMBRANDT) (8112 MiB, 7508 MiB free)
"""


def test_parse_dual_amd_selects_rx6800s() -> None:
    devices = parse_list_devices(SAMPLE_DUAL_AMD)
    assert len(devices) == 2
    assert devices[0].device_id == "Vulkan0"
    assert devices[0].is_discrete is False
    assert devices[1].device_id == "Vulkan1"
    assert devices[1].is_discrete is True
    assert devices[1].vram_total_mb == 8176
    assert devices[1].vram_free_mb == 8160

    best = select_best_device(devices)
    assert best is not None
    assert best.device_id == "Vulkan1"
    assert "6800S" in best.name
    assert best.is_discrete is True
    assert get_llama_device_args(best) == ["--device", "Vulkan1", "-ngl", "99"]


def test_parse_reversed_order_selects_rx6800s() -> None:
    devices = parse_list_devices(SAMPLE_DUAL_AMD_REVERSED)
    best = select_best_device(devices)
    assert best is not None
    assert best.device_id == "Vulkan0"
    assert "6800S" in best.name


def test_cpu_fallback_when_no_devices() -> None:
    devices = parse_list_devices("Available devices:\n")
    assert devices == []
    assert select_best_device(devices) is None
    assert get_llama_device_args(None) == ["-ngl", "0"]


def test_missing_binary_returns_none() -> None:
    assert detect_gpu_device("/nonexistent/llama-cli") is None


def test_real_rx6800s_detection() -> None:
    device = detect_gpu_device()
    assert device is not None
    assert device.backend == "vulkan"
    assert device.is_discrete is True
    assert "6800S" in device.name
    assert "680M" not in device.name


def test_all_required_llama_tools_found() -> None:
    required = [
        "llama-cli",
        "llama-imatrix",
        "llama-quantize",
        "llama-perplexity",
        "llama-server",
        "convert_hf_to_gguf.py",
    ]
    for name in required:
        path = find_llama_bin(name)
        assert path is not None, f"Missing required llama.cpp tool: {name}"
        assert path.is_file(), f"Path is not a file: {path}"
