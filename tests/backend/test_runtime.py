"""Milestone 3 tests: llama-server runtime manager, tool execution, and sequential swap."""

from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock

import httpx
from docx import Document

from backend import config, runtime, tools


def _make_mock_response(payload: dict) -> MagicMock:
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = 200
    resp.json.return_value = payload
    resp.raise_for_status.return_value = None
    return resp


def test_count_romanian_words_diacritics() -> None:
    assert runtime.count_romanian_words("Chișinău — digitalizarea serviciilor publice în țară!") == 6
    assert runtime.count_romanian_words("") == 0


def test_build_command_speculative_flags_and_graceful_drop(tmp_path: Path, monkeypatch) -> None:
    artifacts_dir = tmp_path / "artifacts"
    artifacts_dir.mkdir()
    main_model = artifacts_dir / "qwen25-3b-ro-dyn.gguf"
    draft_model = artifacts_dir / "qwen25-0.5b-instruct.gguf"
    main_model.write_bytes(b"GGUF")
    draft_model.write_bytes(b"GGUF")
    corpus_file = tmp_path / "cal_ro_full.txt"
    corpus_file.write_text("Republica Moldova Chișinău", encoding="utf-8")

    monkeypatch.setattr(runtime, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setattr(runtime, "NGRAM_CORPUS_FILE", corpus_file)

    mgr = runtime.LlamaServerManager()
    mgr._help_cache["/bin/new-llama"] = {"-m", "--jinja", "--spec-type", "-md", "--lookup-cache-static"}
    cmd_new = mgr.build_command("/bin/new-llama", main_model, 8091, enable_speculative=True)
    assert "--jinja" in cmd_new
    assert "--spec-type" in cmd_new and "ngram-cache" in cmd_new
    assert "-md" in cmd_new and str(draft_model) in cmd_new

    # Older binary drops unsupported speculative and jinja flags cleanly
    mgr._help_cache["/bin/old-llama"] = {"-m", "--host", "--port", "-c", "-t"}
    cmd_old = mgr.build_command("/bin/old-llama", main_model, 8092, enable_speculative=True)
    assert "--jinja" not in cmd_old
    assert "--spec-type" not in cmd_old
    assert "-md" not in cmd_old


def test_generate_completion_text_output(monkeypatch) -> None:
    mock_resp = _make_mock_response(
        {
            "choices": [
                {
                    "message": {
                        "role": "assistant",
                        "content": "Guvernul Republicii Moldova sprijină digitalizarea și inovația locală.",
                    }
                }
            ],
            "timings": {"predicted_ms": 500.0, "predicted_per_second": 24.5},
            "usage": {"completion_tokens": 12},
        }
    )
    monkeypatch.setattr(httpx, "post", lambda *args, **kwargs: mock_resp)

    mgr = runtime.LlamaServerManager()
    res = mgr.generate_completion(
        base_url="http://127.0.0.1:9999",
        model_id="m1",
        model_name="Model Test",
        prompt="Explică digitalizarea.",
        enable_tools=False,
        ram_mb=1520.0,
    )
    assert res.error is None
    assert "digitalizarea" in res.text
    assert res.ro_words_per_sec == 16.0  # 8 words / 0.5s
    assert res.tokens_per_sec == 24.5
    assert res.ram_mb == 1520.0
    assert res.tool_calls == []


def test_generate_completion_executes_tool_call_to_docx(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(config, "GENERATED_FILES_DIR", tmp_path)
    monkeypatch.setattr(tools, "ensure_generated_dir", lambda: tmp_path)

    tool_args = {
        "filename": "nota_informativa.docx",
        "title": "Notă informativă — Chișinău",
        "subtitle": "RO-Quant Runtime",
        "sections": [{"heading": "Rezumat", "body": "Document generat cu diacritice: ăâîșțĂÂÎȘȚ"}],
        "table": None,
    }
    mock_resp = _make_mock_response(
        {
            "choices": [
                {
                    "message": {
                        "role": "assistant",
                        "content": "Am generat documentul solicitat.",
                        "tool_calls": [
                            {
                                "id": "call_1",
                                "type": "function",
                                "function": {
                                    "name": "create_docx",
                                    "arguments": json.dumps(tool_args, ensure_ascii=False),
                                },
                            }
                        ],
                    }
                }
            ],
            "timings": {"predicted_ms": 1000.0, "predicted_per_second": 18.0},
            "usage": {"completion_tokens": 18},
        }
    )
    monkeypatch.setattr(httpx, "post", lambda *args, **kwargs: mock_resp)

    mgr = runtime.LlamaServerManager()
    res = mgr.generate_completion(
        base_url="http://127.0.0.1:9999",
        model_id="m1",
        model_name="Model Test",
        prompt="Generează o notă informativă docx.",
        enable_tools=True,
        ram_mb=1800.0,
    )
    assert len(res.tool_calls) == 1
    tc = res.tool_calls[0]
    assert tc.status == "success"
    assert tc.output_file == "nota_informativa.docx"
    assert tc.download_url == "/api/files/nota_informativa.docx"

    doc = Document(str(tmp_path / "nota_informativa.docx"))
    assert "ăâîșțĂÂÎȘȚ" in "\n".join(p.text for p in doc.paragraphs)


def test_generate_completion_resilient_to_malformed_tool_call(monkeypatch) -> None:
    mock_resp = _make_mock_response(
        {
            "choices": [
                {
                    "message": {
                        "role": "assistant",
                        "content": "Încerc să creez fișierul.",
                        "tool_calls": [
                            {
                                "id": "call_bad",
                                "type": "function",
                                "function": {
                                    "name": "create_xlsx",
                                    "arguments": "{invalid json...",
                                },
                            }
                        ],
                    }
                }
            ],
            "timings": {"predicted_ms": 250.0, "predicted_per_second": 10.0},
        }
    )
    monkeypatch.setattr(httpx, "post", lambda *args, **kwargs: mock_resp)

    mgr = runtime.LlamaServerManager()
    res = mgr.generate_completion(
        base_url="http://127.0.0.1:9999",
        model_id="m1",
        model_name="Model Test",
        prompt="Fă un tabel.",
        enable_tools=True,
        ram_mb=1000.0,
    )
    assert res.error is None
    assert len(res.tool_calls) == 1
    assert res.tool_calls[0].status == "error"
    assert res.tool_calls[0].output_file is None


def test_run_single_reports_missing_gguf_gracefully() -> None:
    mgr = runtime.LlamaServerManager()
    res = mgr.run_single(
        model_id="nonexistent-missing-model-xyz",
        prompt="Salut",
        enable_tools=False,
        enable_speculative=False,
    )
    assert res.error is not None
    assert "not present on disk" in res.error or "not found" in res.error
    assert res.tool_calls == []


def test_list_models_discovers_raw_gguf_in_work_dir(tmp_path: Path, monkeypatch) -> None:
    artifacts_dir = tmp_path / "artifacts"
    work_dir = tmp_path / "work"
    artifacts_dir.mkdir()
    work_dir.mkdir()
    raw_gguf = work_dir / "base_05b_f16.gguf"
    raw_gguf.write_bytes(b"GGUF")

    monkeypatch.setattr(runtime, "REPO_ROOT", tmp_path)
    monkeypatch.setattr(runtime, "ARTIFACTS_DIR", artifacts_dir)
    monkeypatch.setattr(runtime, "load_benchmark_results", lambda: ({"models": []}, "empty"))

    models = runtime.list_models()
    assert len(models) == 1
    assert models[0].id == "base_05b_f16"
    assert models[0].file_path == "work/base_05b_f16.gguf"
    assert models[0].calibration == "raw"
    assert models[0].exists_on_disk is True


def test_run_arena_executes_sequentially_and_stops_between_models(monkeypatch) -> None:
    events: list[str] = []
    mgr = runtime.LlamaServerManager()

    def fake_single(model_id: str, prompt: str, enable_tools: bool, enable_speculative: bool):
        events.append(f"run:{model_id}")
        return runtime.ArenaResult(
            model_id=model_id,
            model_name=model_id,
            text="Ok",
            ro_words_per_sec=10.0,
            tokens_per_sec=15.0,
            latency_ms=100,
            ram_mb=1200.0,
            tool_calls=[],
            error=None,
        )

    monkeypatch.setattr(mgr, "run_single", fake_single)
    monkeypatch.setattr(mgr, "stop", lambda: events.append("stop"))

    a, b = mgr.run_arena("Salut", "model_a", "model_b", enable_tools=True, enable_speculative=True)
    assert a.model_id == "model_a"
    assert b.model_id == "model_b"
    assert events == ["run:model_a", "stop", "run:model_b"]
