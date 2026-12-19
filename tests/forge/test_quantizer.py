"""Unit and E2E tests for forge.quantizer."""

from __future__ import annotations

import math
from pathlib import Path

import pytest

from forge.corpus_builder import CORPUS_DIR
from forge.device import REPO_ROOT
from forge.quantizer import (
    analyze_layer_sensitivity,
    compute_imatrix,
    generate_dynamic_recipe,
    generate_modelfile,
    parse_imatrix_statistics,
    pull_and_convert_hf,
    quantize_model,
)

SAMPLE_MODERN_STATS = """
Computing tensor statistics for work/en.imatrix (4 tensors)

 Layer | Tensor                                   |       Mean    StdDev        Skew        Kurt   H Norm |           ∑ E[A²]    Gain |      L2 Dist       PCC       Cov
---------------------------------------------------------------------------------------------------------------------------------------------------------------------
     0 | blk.0.attn_v.weight                      |     0.0102    0.1520      0.4200      6.1200   82.40% |          412.5000    1.22 |       0.1234    0.9810    0.0420
     0 | blk.0.ffn_down.weight                    |     0.0021    0.2140      0.8100     12.4500   78.10% |         1850.2500    1.85 |       0.3456    0.9620    0.0810
     1 | blk.1.ffn_gate.weight                    |    -0.0010    0.1100      0.1100      3.1000   91.20% |          210.0000    1.04 |       0.0890    0.9910    0.0110
output | output.weight                            |     0.0050    0.3100      0.6500      9.8000   80.50% |         3200.0000    2.10 |       0.4500    0.9500    0.1200
"""

SAMPLE_LEGACY_STATS = """
 Layer | Tensor                                   |       Mean    StdDev        Skew        Kurt   H Norm |           ∑ E[A²]    Gain |       PCC       Cov
---------------------------------------------------------------------------------------------------------------------------------------------------------
     0 | blk.0.ffn_down.weight                    |     0.0030    0.1900      0.5500      8.2000   79.00% |          950.0000    1.45 |    0.9700    0.0600
"""


def test_parse_imatrix_statistics_modern_and_legacy() -> None:
    modern = parse_imatrix_statistics(SAMPLE_MODERN_STATS)
    assert len(modern) == 4
    assert modern["blk.0.ffn_down.weight"]["layer_idx"] == 0
    assert math.isclose(modern["blk.0.ffn_down.weight"]["kurtosis"], 12.45)
    assert math.isclose(modern["blk.0.ffn_down.weight"]["energy_sum"], 1850.25)
    assert modern["output.weight"]["layer_idx"] == 999

    legacy = parse_imatrix_statistics(SAMPLE_LEGACY_STATS)
    assert len(legacy) == 1
    assert math.isclose(legacy["blk.0.ffn_down.weight"]["kurtosis"], 8.2)
    assert math.isclose(legacy["blk.0.ffn_down.weight"]["pcc"], 0.97)


def test_analyze_layer_sensitivity_and_recipe() -> None:
    en = parse_imatrix_statistics(SAMPLE_MODERN_STATS)
    ro = parse_imatrix_statistics(
        SAMPLE_MODERN_STATS.replace("12.4500", "24.8000").replace("9.8000", "18.5000")
    )
    sens = analyze_layer_sensitivity(en, ro, model_name="test-model", base_quant="IQ3_XXS")
    assert set(sens.keys()) == {"model_name", "layers"}
    assert len(sens["layers"]) == 4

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
    protected = []
    for row in sens["layers"]:
        assert set(row.keys()) == expected_keys
        for k in ("en_kurtosis", "ro_kurtosis", "delta_kl_en", "delta_kl_ro"):
            assert math.isfinite(row[k]) and row[k] >= 0.0
        if row["protected"]:
            protected.append(row)
            assert row["assigned_type"] in {"q5_k", "q6_k"}
    assert len(protected) >= 1

    flags = generate_dynamic_recipe(sens, base_quant="IQ3_XXS")
    assert len(flags) >= 2
    assert any(f in flags for f in ("--output-tensor-type", "--token-embedding-type", "--tensor-type"))


def test_generate_modelfile() -> None:
    mf = generate_modelfile("/tmp/ro-test-iq3xxs.gguf", model_name="ro-test")
    assert "FROM ./ro-test-iq3xxs.gguf" in mf
    assert "PARAMETER num_ctx" in mf
    assert "diacriticele românești" in mf


def test_e2e_qwen25_05b_pipeline() -> None:
    work_dir = REPO_ROOT / "work"
    f16_path = work_dir / "smoke_qwen25_05b_f16.gguf"
    if not f16_path.is_file():
        pull_and_convert_hf("Qwen/Qwen2.5-0.5B-Instruct", f16_path)
    assert f16_path.is_file() and f16_path.stat().st_size > 100_000_000

    en_imat = work_dir / "smoke_05b_en.imatrix"
    ro_imat = work_dir / "smoke_05b_ro.imatrix"
    en_res = compute_imatrix(f16_path, CORPUS_DIR / "cal_en.txt", en_imat, chunks=4)
    ro_res = compute_imatrix(f16_path, CORPUS_DIR / "cal_ro_full.txt", ro_imat, chunks=4)
    assert len(en_res["tensors"]) > 50
    assert len(ro_res["tensors"]) > 50

    sens = analyze_layer_sensitivity(
        en_res["tensors"],
        ro_res["tensors"],
        model_name="Qwen/Qwen2.5-0.5B-Instruct",
        base_quant="IQ3_XXS",
    )
    protected = [r for r in sens["layers"] if r["protected"]]
    assert 0.15 <= len(protected) / len(sens["layers"]) <= 0.30

    flags = generate_dynamic_recipe(sens, base_quant="IQ3_XXS")
    assert len(flags) > 0

    out_gguf = work_dir / "smoke_qwen25_05b_ro_dyn.gguf"
    q_res = quantize_model(
        f16_path,
        out_gguf,
        imatrix_path=ro_imat,
        quant_type="IQ3_XXS",
        tensor_type_flags=flags,
    )
    assert Path(q_res["output_gguf"]).is_file()
    assert 0 < out_gguf.stat().st_size < f16_path.stat().st_size
    assert q_res["modelfile_path"] is not None
    assert Path(q_res["modelfile_path"]).is_file()
