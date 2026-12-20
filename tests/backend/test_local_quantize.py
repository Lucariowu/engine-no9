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
