"""Tests for offline reference source import, normalization, RAG grounding, and deletion."""

from __future__ import annotations

import io
from pathlib import Path

from docx import Document
from fastapi.testclient import TestClient

import backend.sources as sources_mod
from backend.main import app


def _patch_sources_dir(monkeypatch, tmp_path: Path) -> None:
    imp_dir = tmp_path / "imported_sources"
    monkeypatch.setattr(sources_mod, "IMPORTED_SOURCES_DIR", imp_dir)
    monkeypatch.setattr(sources_mod, "MANIFEST_PATH", imp_dir / "manifest.json")


def test_list_sources_includes_builtin(monkeypatch, tmp_path: Path) -> None:
    _patch_sources_dir(monkeypatch, tmp_path)
    client = TestClient(app)
    res = client.get("/api/sources")
    assert res.status_code == 200
    items = res.json()["sources"]
    assert any(s["id"] == sources_mod.BUILTIN_SOURCE_ID and s["builtin"] is True for s in items)


def test_import_text_normalizes_grounds_and_deletes(monkeypatch, tmp_path: Path) -> None:
    _patch_sources_dir(monkeypatch, tmp_path)
    client = TestClient(app)

    res = client.post(
        "/api/sources/text",
        json={
            "name": "politica_interna.txt",
            "text": "Programul de lucru în Chişinău începe la ora 09:00 şi oferă 32 zile de concediu anual suplimentar.",
        },
    )
    assert res.status_code == 200
    created = res.json()
    sid = created["id"]
    assert created["builtin"] is False
    assert created["name"] == "politica_interna.txt"
    assert created["chars"] > 40

    # Verify legacy cedillas were converted to proper comma-below ș/ț
    saved = (tmp_path / "imported_sources" / f"{sid}.txt").read_text(encoding="utf-8")
    assert "Chișinău" in saved
    assert "și" in saved
    assert "ş" not in saved and "ţ" not in saved

    # Verify RAG retrieves from the newly imported source
    prompt, refs = sources_mod.build_grounded_prompt(
        "Câte zile de concediu suplimentar oferă politica internă?",
        source_ids=[sid],
        top_k=2,
    )
    assert refs
    assert "32 zile" in prompt
    assert refs[0]["source"] == "politica_interna.txt"

    # Delete succeeds
    del_res = client.delete(f"/api/sources/{sid}")
    assert del_res.status_code == 200
    assert del_res.json() == {"deleted": True, "id": sid}

    # Deleting built-in source is forbidden
    bad_del = client.delete(f"/api/sources/{sources_mod.BUILTIN_SOURCE_ID}")
    assert bad_del.status_code == 400


def test_upload_txt_docx_and_reject_unsupported(monkeypatch, tmp_path: Path) -> None:
    _patch_sources_dir(monkeypatch, tmp_path)
    client = TestClient(app)

    # .txt upload
    r_txt = client.post(
        "/api/sources/upload",
        files={"file": ("contract_md.txt", b"Contract nr. 77/2026 semnat cu Prim\xc4\x83ria B\xc4\x83l\xc8\x9bi pentru 910000 MDL.", "text/plain")},
    )
    assert r_txt.status_code == 200
    assert r_txt.json()["source_type"] == "txt"

    # .docx upload
    buf = io.BytesIO()
    doc = Document()
    doc.add_paragraph("Regulament intern pentru laboratorul AI din Republica Moldova.")
    doc.save(buf)
    r_docx = client.post(
        "/api/sources/upload",
        files={
            "file": (
                "regulament.docx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r_docx.status_code == 200
    assert r_docx.json()["source_type"] == "docx"

    # Unsupported extension -> 400
    r_bad = client.post(
        "/api/sources/upload",
        files={"file": ("malware.exe", b"MZ1234567890abcdef", "application/octet-stream")},
    )
    assert r_bad.status_code == 400


def test_single_run_endpoint_with_rag_grounding(monkeypatch, tmp_path: Path) -> None:
    from backend.routes import runtime_manager
    from backend.schemas import ArenaResult

    _patch_sources_dir(monkeypatch, tmp_path)
    captured: dict[str, object] = {}

    def fake_run_single(model_id: str, prompt: str, enable_tools: bool, enable_speculative: bool):
        captured["model_id"] = model_id
        captured["prompt"] = prompt
        captured["enable_tools"] = enable_tools
        captured["enable_speculative"] = enable_speculative
        return ArenaResult(
            model_id=model_id,
            model_name="Qwen2.5-7B RO-Dyn",
            text="Cota standard TVA este 20%.",
            ro_words_per_sec=19.8,
            tokens_per_sec=45.0,
            latency_ms=420,
            ram_mb=399.5,
            tool_calls=[],
            error=None,
        )

    monkeypatch.setattr(runtime_manager, "run_single", fake_run_single)
    client = TestClient(app)
    resp = client.post(
        "/api/run",
        json={
            "prompt": "Care este cota standard TVA?",
            "model_id": "qwen25-7b-ro-dyn-iq3xxs",
            "enable_tools": True,
            "enable_speculative": False,
            "use_sources": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["model_id"] == "qwen25-7b-ro-dyn-iq3xxs"
    assert body["text"] == "Cota standard TVA este 20%."
    assert "[Referință 1" in str(captured["prompt"])
    assert "20%" in str(captured["prompt"])

