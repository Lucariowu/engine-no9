"""Tests for forge.hf_preflight and forge.tokenizer_lab."""

from __future__ import annotations

import json
import math
import time
from pathlib import Path

from forge.hf_preflight import preflight_model
from forge.tokenizer_lab import (
    DEFAULT_BENCH_PATH,
    SAMPLE_EN,
    SAMPLE_RO,
    analyze_token_tax,
)

REQUIRED_PREFLIGHT_KEYS = {
    "repo_id",
    "supported",
    "architecture",
    "license",
    "sovereignty_tier",
    "gated",
    "params_b",
    "est_f16_gb",
    "est_quant_gb",
    "fits_local_ram",
    "ro_token_tax",
    "warning",
}


def test_offline_tokenizer_lab() -> None:
    results = analyze_token_tax(SAMPLE_RO, SAMPLE_EN)
    assert len(results) >= 3, f"Expected >=3 cached tokenizers, got {len(results)}"
    for item in results:
        assert isinstance(item["name"], str) and item["name"]
        assert isinstance(item["ro_tokens"], int) and item["ro_tokens"] > 0
        assert isinstance(item["en_tokens"], int) and item["en_tokens"] > 0
        assert isinstance(item["ro_words"], int) and item["ro_words"] > 0
        assert isinstance(item["ro_fertility"], (int, float)) and item["ro_fertility"] > 0
        assert not math.isnan(item["ro_fertility"])
        assert isinstance(item["inflation_pct"], (int, float))
        assert not math.isnan(item["inflation_pct"])


def test_offline_tokenizer_lab_without_en() -> None:
    results = analyze_token_tax(SAMPLE_RO, None)
    assert len(results) >= 3
    for item in results:
        assert item["en_tokens"] is None
        assert item["inflation_pct"] is None
        assert item["ro_tokens"] > 0


def test_token_tax_json_matches_contract() -> None:
    assert DEFAULT_BENCH_PATH.is_file(), "bench/token_tax.json is missing"
    data = json.loads(Path(DEFAULT_BENCH_PATH).read_text(encoding="utf-8"))
    assert set(data.keys()) == {"sample_ro", "sample_en", "tokenizers"}
    assert isinstance(data["sample_ro"], str) and len(data["sample_ro"]) > 40
    assert isinstance(data["sample_en"], str) and len(data["sample_en"]) > 40
    assert isinstance(data["tokenizers"], list) and len(data["tokenizers"]) >= 3

    expected_tok_keys = {
        "name",
        "ro_tokens",
        "en_tokens",
        "ro_words",
        "ro_fertility",
        "inflation_pct",
    }
    for tok in data["tokenizers"]:
        assert set(tok.keys()) == expected_tok_keys
        for k, v in tok.items():
            if isinstance(v, float):
                assert math.isfinite(v), f"Non-finite float in {k}: {v}"


def test_preflight_invalid_repo() -> None:
    res = preflight_model("definitely-not-a-real-org/nonexistent-ro-quant-model-xyz")
    assert set(res.keys()) == REQUIRED_PREFLIGHT_KEYS
    assert res["supported"] is False
    assert isinstance(res["warning"], str) and len(res["warning"]) > 0

    bad_format = preflight_model("no-slash-repo")
    assert set(bad_format.keys()) == REQUIRED_PREFLIGHT_KEYS
    assert bad_format["supported"] is False
    assert isinstance(bad_format["warning"], str) and len(bad_format["warning"]) > 0


def test_preflight_qwen25_3b() -> None:
    t0 = time.monotonic()
    res = preflight_model("Qwen/Qwen2.5-3B-Instruct")
    elapsed = time.monotonic() - t0
    assert set(res.keys()) == REQUIRED_PREFLIGHT_KEYS
    assert res["repo_id"] == "Qwen/Qwen2.5-3B-Instruct"
    assert res["supported"] is True
    assert res["architecture"] == "Qwen2ForCausalLM"
    # Qwen2.5-3B-Instruct uses custom qwen-research license ("other"), so it is NOT sovereign.
    assert res["sovereignty_tier"] == "gated"
    assert res["gated"] is False
    assert 2.5 <= res["params_b"] <= 3.5
    assert set(res["est_quant_gb"].keys()) == {"IQ2_M", "IQ3_XXS", "IQ3_M", "Q4_K_M"}
    assert res["est_quant_gb"]["IQ2_M"] < res["est_quant_gb"]["Q4_K_M"] < res["est_f16_gb"]
    tax = res["ro_token_tax"]
    assert set(tax.keys()) == {
        "en_tokens",
        "ro_tokens",
        "ro_words",
        "fertility_ratio",
        "inflation_pct",
        "rating",
    }
    assert tax["en_tokens"] > 0 and tax["ro_tokens"] > 0 and tax["ro_words"] > 0
    assert tax["rating"] in {"good", "moderate", "poor"}
    assert elapsed < 10.0, f"Preflight took too long: {elapsed:.2f}s"


def test_preflight_sovereign_apache2() -> None:
    res = preflight_model("Qwen/Qwen2.5-1.5B-Instruct")
    assert set(res.keys()) == REQUIRED_PREFLIGHT_KEYS
    assert res["supported"] is True
    assert res["license"].lower() == "apache-2.0"
    assert res["sovereignty_tier"] == "sovereign"
    assert res["gated"] is False
