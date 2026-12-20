"""Tests for POST /api/quantize-local and GET /api/quantize-local/{job_id}."""

from __future__ import annotations

import time
from pathlib import Path
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from backend import routes
from backend.main import app


def test_quantize_local_returns_404_for_missing_file() -> None:
    client = TestClient(app)
    resp = client.post(
        "/api/quantize-local",
        json={"filename": "does-not-exist-xyz.gguf", "quant_levels": ["Q4_K_M"]},
    )
    assert resp.status_code == 404


def test_quantize_local_runs_and_completes(tmp_path: Path, monkeypatch) -> None:
    work_dir = tmp_path / "work"
    artifacts_dir = tmp_path / "artifacts"
    corpus_dir = tmp_path / "corpus"
    work_dir.mkdir()
    artifacts_dir.mkdir()
    corpus_dir.mkdir()

    base_gguf = work_dir / "tiny_05b_f16.gguf"
    base_gguf.write_bytes(b"GGUF" * 1024)
    (corpus_dir / "cal_ro_full.txt").write_text("Republica Moldova Chișinău", encoding="utf-8")

    monkeypatch.setattr(routes, "REPO_ROOT", tmp_path)
    monkeypatch.setattr(routes, "ARTIFACTS_DIR", artifacts_dir)

    fake_quantizer = MagicMock()
    fake_quantizer.compute_imatrix.return_value = {"imatrix_path": str(work_dir / "live.imatrix")}

    def fake_quantize_model(f16_gguf, out_gguf, **kwargs):  # noqa: ANN001, ANN003
        del f16_gguf, kwargs
        Path(out_gguf).write_bytes(b"Q" * 4096)
        return {"out_gguf": str(out_gguf)}

    fake_quantizer.quantize_model.side_effect = fake_quantize_model
    import forge
    monkeypatch.setattr(forge, "quantizer", fake_quantizer, raising=False)
    monkeypatch.setitem(__import__("sys").modules, "forge.quantizer", fake_quantizer)

    client = TestClient(app)
    start = client.post(
        "/api/quantize-local",
        json={"filename": "tiny_05b_f16.gguf", "quant_levels": ["Q4_K_M", "IQ2_M"]},
    )
    assert start.status_code == 200
    job_id = start.json()["job_id"]

    status_data = None
    for _ in range(30):
        poll = client.get(f"/api/quantize-local/{job_id}")
        assert poll.status_code == 200
        status_data = poll.json()
        if status_data["status"] in {"completed", "failed"}:
            break
        time.sleep(0.05)

    assert status_data is not None
    assert status_data["status"] == "completed", status_data.get("error")
    assert len(status_data["results"]) == 2
    assert status_data["results"][0]["quant_type"] == "Q4_K_M"
    assert status_data["results"][1]["quant_type"] == "IQ2_M"
    assert fake_quantizer.compute_imatrix.called
    assert fake_quantizer.quantize_model.call_count == 2


def test_download_model_gguf_streams_file_and_404s_missing(tmp_path: Path, monkeypatch) -> None:
    artifacts_dir = tmp_path / "artifacts"
    artifacts_dir.mkdir()
    gguf_file = artifacts_dir / "live-demo-q4km.gguf"
    gguf_file.write_bytes(b"GGUF-BYTES-123")

    monkeypatch.setattr(routes, "REPO_ROOT", tmp_path)
    monkeypatch.setattr(routes, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setattr(routes, "list_models", lambda: [])

    client = TestClient(app)
    ok = client.get("/api/models/live-demo-q4km/download")
    assert ok.status_code == 200
    assert ok.content == b"GGUF-BYTES-123"
    assert "live-demo-q4km.gguf" in ok.headers.get("content-disposition", "")

    missing = client.get("/api/models/nonexistent-gguf-id/download")
    assert missing.status_code == 404


def test_quantize_local_supports_ro_and_en_baselines(tmp_path: Path, monkeypatch) -> None:
    work_dir = tmp_path / "work"
    artifacts_dir = tmp_path / "artifacts"
    corpus_dir = tmp_path / "corpus"
    work_dir.mkdir()
    artifacts_dir.mkdir()
    corpus_dir.mkdir()

    base_gguf = work_dir / "tiny_05b_f16.gguf"
    base_gguf.write_bytes(b"GGUF" * 1024)
    (corpus_dir / "cal_ro_full.txt").write_text("Republica Moldova Chișinău", encoding="utf-8")
    (corpus_dir / "cal_en.txt").write_text("Moldova English calibration baseline", encoding="utf-8")

    monkeypatch.setattr(routes, "REPO_ROOT", tmp_path)
    monkeypatch.setattr(routes, "ARTIFACTS_DIR", artifacts_dir)

    imatrix_corpora: list[str] = []
    quant_calls: list[tuple[str, str]] = []

    fake_quantizer = MagicMock()

    def fake_compute_imatrix(f16_gguf, corpus_path, out_imatrix, **kwargs):  # noqa: ANN001, ANN003
        del f16_gguf, kwargs
        imatrix_corpora.append(Path(corpus_path).name)
        Path(out_imatrix).write_bytes(b"IMTX")
        return {"imatrix_path": str(out_imatrix)}

    def fake_quantize_model(f16_gguf, out_gguf, imatrix_path, quant_type, **kwargs):  # noqa: ANN001, ANN003
        del f16_gguf, kwargs
        quant_calls.append((Path(imatrix_path).name, quant_type))
        Path(out_gguf).write_bytes(b"Q" * 2048)
        return {"out_gguf": str(out_gguf)}

    fake_quantizer.compute_imatrix.side_effect = fake_compute_imatrix
    fake_quantizer.quantize_model.side_effect = fake_quantize_model
    import forge
    monkeypatch.setattr(forge, "quantizer", fake_quantizer, raising=False)
    monkeypatch.setitem(__import__("sys").modules, "forge.quantizer", fake_quantizer)

    client = TestClient(app)
    start = client.post(
        "/api/quantize-local",
        json={"filename": "tiny_05b_f16.gguf", "quant_levels": ["IQ3_XXS_3B", "EN_IQ3_XXS_3B"]},
    )
    assert start.status_code == 200
    job_id = start.json()["job_id"]

    status_data = None
    for _ in range(30):
        poll = client.get(f"/api/quantize-local/{job_id}")
        assert poll.status_code == 200
        status_data = poll.json()
        if status_data["status"] in {"completed", "failed"}:
            break
        time.sleep(0.05)

    assert status_data is not None
    assert status_data["status"] == "completed", status_data.get("error")
    assert imatrix_corpora == ["cal_ro_full.txt", "cal_en.txt"]
    assert quant_calls == [
        ("live_tiny_05b_f16.imatrix", "IQ3_XXS"),
        ("live_tiny_05b_f16_en.imatrix", "IQ3_XXS"),
    ]
    assert [r["level"] for r in status_data["results"]] == ["IQ3_XXS_3B", "EN_IQ3_XXS_3B"]


def test_hf_pull_returns_cached_base_model(tmp_path: Path, monkeypatch) -> None:
    work_dir = tmp_path / "work"
    work_dir.mkdir()
    cached = work_dir / "smoke_qwen25_05b_f16.gguf"
    cached.write_bytes(b"GGUF" * 512)
    monkeypatch.setattr(routes, "REPO_ROOT", tmp_path)

    client = TestClient(app)
    resp = client.post("/api/hf/pull", json={"repo_id": "Qwen/Qwen2.5-0.5B-Instruct"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "completed"
    assert data["filename"] == "smoke_qwen25_05b_f16.gguf"
    assert data["size_bytes"] == cached.stat().st_size


def test_api_key_creation_and_external_chat_endpoint(monkeypatch) -> None:
    from backend import runtime
    from backend.schemas import ArenaResult

    def fake_run_single(**kwargs):  # noqa: ANN003
        return ArenaResult(
            model_id=kwargs["model_id"],
            model_name=kwargs["model_id"],
            text="Răspuns extern API.",
            ro_words_per_sec=20.0,
            tokens_per_sec=25.0,
            completion_tokens=42,
            latency_ms=500,
            ram_mb=1200.0,
            tool_calls=[],
            error=None,
        )

    monkeypatch.setattr(runtime.runtime_manager, "run_single", fake_run_single)

    client = TestClient(app)
    unauth = client.post(
        "/api/v1/chat/completions",
        json={"messages": [{"role": "user", "content": "Salut"}]},
    )
    assert unauth.status_code == 401

    key_resp = client.post(
        "/api/keys",
        json={"model_id": "qwen25-7b-ro-q4km", "use_sources": False, "source_ids": []},
    )
    assert key_resp.status_code == 200
    api_key = key_resp.json()["api_key"]
    assert api_key.startswith("rq_live_")

    bad = client.post(
        "/api/v1/chat/completions",
        headers={"Authorization": "Bearer rq_invalid"},
        json={"messages": [{"role": "user", "content": "Salut"}]},
    )
    assert bad.status_code == 401

    ok = client.post(
        "/api/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json={"messages": [{"role": "user", "content": "Care este cota TVA?"}]},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["model"] == "qwen25-7b-ro-q4km"
    assert body["choices"][0]["message"]["content"] == "Răspuns extern API."
    assert body["usage"]["completion_tokens"] == 42
