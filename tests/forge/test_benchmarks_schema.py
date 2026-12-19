"""Strict schema validation tests for bench/*.json against CONTRACTS.md."""

from __future__ import annotations

import json
import math
from pathlib import Path

from forge.device import REPO_ROOT

BENCH_DIR = REPO_ROOT / "bench"
VALID_CALIBRATIONS = {"en_baseline", "ro_general", "ro_legal", "ro_full"}


def _assert_finite(val: object, field: str) -> None:
    assert isinstance(val, (int, float)) and not isinstance(val, bool), f"{field} not numeric: {val!r}"
    assert math.isfinite(float(val)), f"{field} not finite: {val!r}"


def test_results_json_matches_contract() -> None:
    path = BENCH_DIR / "results.json"
    assert path.is_file(), "bench/results.json missing"
    data = json.loads(path.read_text(encoding="utf-8"))

    assert set(data.keys()) == {
        "generated_at",
        "reference_hardware",
        "models",
        "cross_task_matrix",
    }
    assert isinstance(data["generated_at"], str) and "T" in data["generated_at"]
    assert isinstance(data["reference_hardware"], str) and len(data["reference_hardware"]) > 5

    models = data["models"]
    assert isinstance(models, list) and len(models) >= 4
    expected_model_keys = {
        "id",
        "name",
        "base_model",
        "calibration",
        "quant_type",
        "file_path",
        "size_mb",
        "ram_mb",
        "ppl_ro",
        "kl_div_ro",
        "ro_words_per_sec",
        "qa_accuracy_pct",
        "tool_accuracy_pct",
    }
    seen_ids: set[str] = set()
    for m in models:
        assert set(m.keys()) == expected_model_keys
        assert m["id"] not in seen_ids
        seen_ids.add(m["id"])
        assert m["calibration"] in VALID_CALIBRATIONS
        assert m["file_path"].startswith("artifacts/") and m["file_path"].endswith(".gguf")
        for f in ("size_mb", "ram_mb", "ppl_ro", "kl_div_ro", "ro_words_per_sec", "qa_accuracy_pct", "tool_accuracy_pct"):
            _assert_finite(m[f], f"{m['id']}.{f}")
        assert m["size_mb"] > 0
        assert m["ram_mb"] > 0
        assert m["ppl_ro"] > 0
        assert m["kl_div_ro"] >= 0
        assert m["ro_words_per_sec"] > 0
        assert 0.0 <= m["qa_accuracy_pct"] <= 100.0
        assert 0.0 <= m["tool_accuracy_pct"] <= 100.0

    matrix = data["cross_task_matrix"]
    assert isinstance(matrix, list) and len(matrix) == 4
    matrix_cals = {row["calibration"] for row in matrix}
    assert matrix_cals == VALID_CALIBRATIONS
    for row in matrix:
        assert set(row.keys()) == {"calibration", "general_ppl", "legal_ppl", "tool_acc_pct"}
        _assert_finite(row["general_ppl"], "general_ppl")
        _assert_finite(row["legal_ppl"], "legal_ppl")
        _assert_finite(row["tool_acc_pct"], "tool_acc_pct")
        assert row["general_ppl"] > 0 and row["legal_ppl"] > 0
        assert 0.0 <= row["tool_acc_pct"] <= 100.0


def test_layer_sensitivity_json_matches_contract() -> None:
    path = BENCH_DIR / "layer_sensitivity.json"
    assert path.is_file(), "bench/layer_sensitivity.json missing"
    data = json.loads(path.read_text(encoding="utf-8"))

    assert set(data.keys()) == {"model_name", "layers"}
    assert isinstance(data["model_name"], str) and data["model_name"]
    layers = data["layers"]
    assert isinstance(layers, list) and len(layers) > 100

    expected_keys = {
        "layer_idx",
        "tensor_name",
        "en_kurtosis",
        "ro_kurtosis",
        "delta_kl_en",
        "delta_kl_ro",
        "protected",
        "assigned_type",
    }
    protected_count = 0
    for row in layers:
        assert set(row.keys()) == expected_keys
        assert isinstance(row["layer_idx"], int)
        assert isinstance(row["tensor_name"], str) and row["tensor_name"]
        assert isinstance(row["protected"], bool)
        assert isinstance(row["assigned_type"], str) and row["assigned_type"]
        for k in ("en_kurtosis", "ro_kurtosis", "delta_kl_en", "delta_kl_ro"):
            _assert_finite(row[k], f"{row['tensor_name']}.{k}")
            assert row[k] >= 0.0
        if row["protected"]:
            protected_count += 1
    assert 0 < protected_count < len(layers)


def test_token_tax_json_matches_contract() -> None:
    path = BENCH_DIR / "token_tax.json"
    assert path.is_file(), "bench/token_tax.json missing"
    data = json.loads(path.read_text(encoding="utf-8"))
    assert set(data.keys()) == {"sample_ro", "sample_en", "tokenizers"}
    assert isinstance(data["tokenizers"], list) and len(data["tokenizers"]) >= 3
    for tok in data["tokenizers"]:
        assert set(tok.keys()) == {
            "name",
            "ro_tokens",
            "en_tokens",
            "ro_words",
            "ro_fertility",
            "inflation_pct",
        }
        _assert_finite(tok["ro_fertility"], f"{tok['name']}.ro_fertility")
        _assert_finite(tok["inflation_pct"], f"{tok['name']}.inflation_pct")


def test_quant_sweep_and_charts_exist() -> None:
    sweep_path = BENCH_DIR / "sweep_quant_levels.json"
    assert sweep_path.is_file(), "bench/sweep_quant_levels.json missing"
    sweep = json.loads(sweep_path.read_text(encoding="utf-8"))
    points = sweep.get("points", [])
    assert len(points) >= 10, f"Expected >=10 sweep points, got {len(points)}"
    covered_tiers = {p["quant_tier"] for p in points}
    assert {"IQ2_XXS", "IQ2_M", "IQ3_XXS", "IQ3_M", "Q4_K_M"} <= covered_tiers
    for p in points:
        for k in ("size_mb", "bpw_approx", "general_ppl", "general_kld", "legal_ppl", "legal_kld", "avg_ppl", "avg_kld"):
            _assert_finite(p[k], f"{p['quant_tier']}.{p['calibration']}.{k}")

    charts_dir = BENCH_DIR / "charts"
    expected_charts = [
        "01_pareto_quant_sweep.png",
        "02_cross_task_ablation.png",
        "03_layer_sensitivity_heatmap.png",
        "04_romanian_token_tax.png",
        "05_scaling_and_rag_tools.png",
    ]
    for name in expected_charts:
        cp = charts_dir / name
        assert cp.is_file(), f"Missing chart: {cp}"
        assert cp.stat().st_size > 20_000, f"Chart looks too small/empty: {cp}"

    report = BENCH_DIR / "REPORT.md"
    assert report.is_file() and report.stat().st_size > 500

