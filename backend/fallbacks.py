"""Fallback sample data used ONLY when bench/*.json files do not yet exist on disk."""

from __future__ import annotations

import json
import logging
from typing import Any

from backend.config import RESULTS_JSON, SENSITIVITY_JSON

logger = logging.getLogger(__name__)


FALLBACK_RESULTS: dict[str, Any] = {
    "generated_at": "2026-01-01T00:00:00+00:00",
    "reference_hardware": "Fallback sample (awaiting bench/results.json from forge branch)",
    "models": [
        {
            "id": "qwen25-3b-en-iq3xxs",
            "name": "Qwen2.5-3B IQ3_XXS (EN baseline)",
            "base_model": "Qwen/Qwen2.5-3B-Instruct",
            "calibration": "en_baseline",
            "quant_type": "IQ3_XXS",
            "file_path": "artifacts/qwen25-3b-en-iq3xxs.gguf",
            "size_mb": 1340.0,
            "ram_mb": 1980.0,
            "ppl_ro": 11.24,
            "kl_div_ro": 0.284,
            "ro_words_per_sec": 12.1,
            "qa_accuracy_pct": 63.3,
            "tool_accuracy_pct": 55.0,
        },
        {
            "id": "qwen25-3b-ro-dyn-iq3xxs",
            "name": "Qwen2.5-3B IQ3_XXS-RO-Dyn (Sovereign)",
            "base_model": "Qwen/Qwen2.5-3B-Instruct",
            "calibration": "ro_full",
            "quant_type": "IQ3_XXS-RO-Dyn",
            "file_path": "artifacts/qwen25-3b-ro-dyn-iq3xxs.gguf",
            "size_mb": 1480.5,
            "ram_mb": 2150.0,
            "ppl_ro": 9.42,
            "kl_div_ro": 0.145,
            "ro_words_per_sec": 11.8,
            "qa_accuracy_pct": 76.7,
            "tool_accuracy_pct": 85.0,
        },
        {
            "id": "qwen25-3b-q4km",
            "name": "Qwen2.5-3B Q4_K_M (Reference)",
            "base_model": "Qwen/Qwen2.5-3B-Instruct",
            "calibration": "ro_general",
            "quant_type": "Q4_K_M",
            "file_path": "artifacts/qwen25-3b-q4km.gguf",
            "size_mb": 1930.2,
            "ram_mb": 2680.0,
            "ppl_ro": 9.18,
            "kl_div_ro": 0.122,
            "ro_words_per_sec": 10.4,
            "qa_accuracy_pct": 78.9,
            "tool_accuracy_pct": 88.0,
        },
    ],
    "cross_task_matrix": [
        {"calibration": "en_baseline", "general_ppl": 11.2, "legal_ppl": 12.8, "tool_acc_pct": 55.0},
        {"calibration": "ro_general", "general_ppl": 9.7, "legal_ppl": 10.9, "tool_acc_pct": 75.0},
        {"calibration": "ro_legal", "general_ppl": 10.1, "legal_ppl": 9.1, "tool_acc_pct": 72.0},
        {"calibration": "ro_full", "general_ppl": 9.4, "legal_ppl": 9.3, "tool_acc_pct": 85.0},
    ],
}


FALLBACK_SENSITIVITY: dict[str, Any] = {
    "model_name": "Qwen/Qwen2.5-3B-Instruct (fallback sample)",
    "layers": [
        {
            "layer_idx": i,
            "tensor_name": f"blk.{i}.ffn_down.weight",
            "en_kurtosis": round(4.0 + (i % 5) * 0.4, 2),
            "ro_kurtosis": round(6.2 + (i % 6) * 0.9, 2),
            "delta_kl_en": round(0.001 + (i % 4) * 0.0005, 4),
            "delta_kl_ro": round(0.002 + (i % 5) * 0.0012, 4),
            "protected": i in {0, 1, 2, 17, 18, 34, 35},
            "assigned_type": "q5_k" if i in {0, 1, 2, 17, 18, 34, 35} else "iq3_xxs",
        }
        for i in range(36)
    ],
}


def load_benchmark_results() -> tuple[dict[str, Any], bool]:
    """Load bench/results.json if present; otherwise return fallback data.

    Returns (data, is_fallback).
    """
    if RESULTS_JSON.is_file():
        return json.loads(RESULTS_JSON.read_text(encoding="utf-8")), False
    logger.warning(
        "bench/results.json not found — serving fallback sample data (is_fallback=True)."
    )
    return FALLBACK_RESULTS, True


def load_layer_sensitivity() -> tuple[dict[str, Any], bool]:
    """Load bench/layer_sensitivity.json if present; otherwise return fallback data.

    Returns (data, is_fallback).
    """
    if SENSITIVITY_JSON.is_file():
        return json.loads(SENSITIVITY_JSON.read_text(encoding="utf-8")), False
    logger.warning(
        "bench/layer_sensitivity.json not found — serving fallback sample data (is_fallback=True)."
    )
    return FALLBACK_SENSITIVITY, True
