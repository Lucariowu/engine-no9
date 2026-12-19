"""Milestone 4 contract tests: verify ALL 10 endpoints from CONTRACTS.md return HTTP 200 and match schemas."""

from __future__ import annotations

import json
import time
from pathlib import Path
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from backend import config, fallbacks, routes, tools
from backend.main import app
from backend.schemas import (
    ArenaResult,
    ArenaRunResponse,
    BenchmarksResponse,
    CompileStartResponse,
    CompileStatusResponse,
    HealthResponse,
    HFPreflightResponse,
    ModelsResponse,
    SensitivityResponse,
    TokenizerLabResponse,
)

client = TestClient(app)


def test_01_get_health() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    HealthResponse.model_validate(resp.json())


def test_02_get_models() -> None:
    resp = client.get("/api/models")
    assert resp.status_code == 200
    parsed = ModelsResponse.model_validate(resp.json())
    assert isinstance(parsed.models, list)


def test_03_post_hf_preflight(monkeypatch) -> None:
    # Avoid slow external network dependency inside unit test by mocking HfApi
    fake_info = MagicMock()
    fake_info.gated = False
    fake_info.config = {"architectures": ["Qwen2ForCausalLM"]}
    fake_info.tags = ["license:apache-2.0"]
    fake_info.card_data = MagicMock(license="apache-2.0")
    fake_info.safetensors = MagicMock(total=3_090_000_000)

    fake_api = MagicMock()
    fake_api.model_info.return_value = fake_info
    monkeypatch.setattr("huggingface_hub.HfApi", lambda token=None: fake_api)

    resp = client.post(
        "/api/hf/preflight",
        json={"repo_id": "Qwen/Qwen2.5-3B-Instruct", "hf_token": None},
    )
    assert resp.status_code == 200
    parsed = HFPreflightResponse.model_validate(resp.json())
    assert parsed.repo_id == "Qwen/Qwen2.5-3B-Instruct"
    assert parsed.supported is True
    assert parsed.sovereignty_tier == "sovereign"
    assert parsed.params_b == 3.09
    assert parsed.est_quant_gb.IQ3_XXS > 0


def test_04_and_05_compile_lifecycle() -> None:
    start_resp = client.post(
        "/api/compile",
        json={
            "repo_id": "Qwen/Qwen2.5-3B-Instruct",
            "preset_corpus": "ro_full",
            "custom_text": "Text de calibrare în limba română pentru Republica Moldova.",
            "target_quant": "IQ3_XXS",
            "dynamic_mixed_precision": True,
            "enable_ngram_cache": True,
        },
    )
    assert start_resp.status_code == 200
    job_id = CompileStartResponse.model_validate(start_resp.json()).job_id

    deadline = time.monotonic() + 5.0
    final_status = None
    while time.monotonic() < deadline:
        poll = client.get(f"/api/compile/{job_id}")
        assert poll.status_code == 200
        parsed = CompileStatusResponse.model_validate(poll.json())
        if parsed.status == "completed":
            final_status = parsed
            break
        time.sleep(0.05)

    assert final_status is not None
    assert final_status.progress_pct == 100
    assert final_status.output_gguf is not None
    assert final_status.modelfile is not None
    assert "--tensor-type" in final_status.recipe_flags
    assert len(final_status.logs) > 0

    missing = client.get("/api/compile/does-not-exist")
    assert missing.status_code == 404


def test_06_get_benchmarks_fallback_and_real(tmp_path: Path, monkeypatch) -> None:
    # Missing file -> fallback
    monkeypatch.setattr(fallbacks, "RESULTS_JSON", tmp_path / "missing_results.json")
    resp = client.get("/api/benchmarks")
    assert resp.status_code == 200
    parsed = BenchmarksResponse.model_validate(resp.json())
    assert len(parsed.models) > 0

    # Real file -> reads from disk immediately
    real_data = {
        "generated_at": "2026-12-19T12:00:00Z",
        "reference_hardware": "RTX 4090 Test Rig",
        "models": [
            {
                "id": "real-model-1",
                "name": "Real Forge Model",
                "base_model": "Qwen/Qwen2.5-3B-Instruct",
                "calibration": "ro_full",
                "quant_type": "IQ3_XXS-RO-Dyn",
                "file_path": "artifacts/real-model-1.gguf",
                "size_mb": 1410.0,
                "ram_mb": 2050.0,
                "ppl_ro": 8.95,
                "kl_div_ro": 0.11,
                "ro_words_per_sec": 14.2,
                "qa_accuracy_pct": 81.5,
                "tool_accuracy_pct": 90.0,
            }
        ],
        "cross_task_matrix": [
            {"calibration": "ro_full", "general_ppl": 8.95, "legal_ppl": 9.02, "tool_acc_pct": 90.0}
        ],
    }
    real_file = tmp_path / "results.json"
    real_file.write_text(json.dumps(real_data), encoding="utf-8")
    monkeypatch.setattr(fallbacks, "RESULTS_JSON", real_file)

    resp_real = client.get("/api/benchmarks")
    assert resp_real.status_code == 200
    parsed_real = BenchmarksResponse.model_validate(resp_real.json())
    assert parsed_real.models[0].id == "real-model-1"
    assert parsed_real.reference_hardware == "RTX 4090 Test Rig"


def test_07_get_sensitivity_fallback_and_real(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(fallbacks, "SENSITIVITY_JSON", tmp_path / "missing_sens.json")
    resp = client.get("/api/sensitivity")
    assert resp.status_code == 200
    parsed = SensitivityResponse.model_validate(resp.json())
    assert len(parsed.layers) > 0

    real_file = tmp_path / "layer_sensitivity.json"
    real_file.write_text(
        json.dumps(
            {
                "model_name": "RealSensitivityModel",
                "layers": [
                    {
                        "layer_idx": 0,
                        "tensor_name": "blk.0.ffn_down.weight",
                        "en_kurtosis": 3.5,
                        "ro_kurtosis": 9.2,
                        "delta_kl_en": 0.001,
                        "delta_kl_ro": 0.005,
                        "protected": True,
                        "assigned_type": "q5_k",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(fallbacks, "SENSITIVITY_JSON", real_file)
    resp_real = client.get("/api/sensitivity")
    assert resp_real.status_code == 200
    parsed_real = SensitivityResponse.model_validate(resp_real.json())
    assert parsed_real.model_name == "RealSensitivityModel"


def test_08_post_tokenizer_lab() -> None:
    resp = client.post(
        "/api/tokenizer-lab",
        json={
            "text_ro": "Hotărârea Guvernului Republicii Moldova privind digitalizarea serviciilor publice.",
            "text_en": "Government decision of the Republic of Moldova regarding digitalization of public services.",
        },
    )
    assert resp.status_code == 200
    parsed = TokenizerLabResponse.model_validate(resp.json())
    assert len(parsed.results) >= 3
    for row in parsed.results:
        assert row.ro_tokens > 0
        assert row.en_tokens is not None and row.en_tokens > 0
        assert row.ro_fertility > 0
        assert row.inflation_pct is not None


def test_09_post_arena_run(monkeypatch) -> None:
    def fake_run_arena(prompt, model_a_id, model_b_id, enable_tools, enable_speculative):
        return (
            ArenaResult(
                model_id=model_a_id,
                model_name="Model A",
                text="Răspuns A cu diacritice: șțâăî.",
                ro_words_per_sec=11.2,
                tokens_per_sec=18.5,
                latency_ms=450,
                ram_mb=1800.0,
                tool_calls=[],
                error=None,
            ),
            ArenaResult(
                model_id=model_b_id,
                model_name="Model B",
                text="Răspuns B cu diacritice: șțâăî.",
                ro_words_per_sec=14.1,
                tokens_per_sec=22.3,
                latency_ms=360,
                ram_mb=1920.0,
                tool_calls=[],
                error=None,
            ),
        )

    monkeypatch.setattr(routes.runtime_manager, "run_arena", fake_run_arena)
    resp = client.post(
        "/api/arena/run",
        json={
            "prompt": "Scrie un rezumat scurt în română.",
            "model_a_id": "model-a",
            "model_b_id": "model-b",
            "enable_tools": True,
            "enable_speculative": True,
        },
    )
    assert resp.status_code == 200
    parsed = ArenaRunResponse.model_validate(resp.json())
    assert parsed.model_a.model_id == "model-a"
    assert parsed.model_b.model_id == "model-b"


def test_10_get_generated_file(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(config, "GENERATED_FILES_DIR", tmp_path)
    monkeypatch.setattr(tools, "ensure_generated_dir", lambda: tmp_path)

    tools.create_json_extract("contract_check.json", "test", {"oraș": "Chișinău"})
    resp = client.get("/api/files/contract_check.json")
    assert resp.status_code == 200
    assert resp.json()["fields"]["oraș"] == "Chișinău"
