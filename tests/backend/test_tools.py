"""Milestone 2 tests: offline Romanian docx/xlsx/json generators and safe file download."""

from __future__ import annotations

import json
from pathlib import Path

from docx import Document
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from backend import config, tools
from backend.main import app

RO_DIACRITICS = "ăâîșțĂÂÎȘȚ"


def test_create_docx_preserves_romanian_diacritics(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(config, "GENERATED_FILES_DIR", tmp_path)
    monkeypatch.setattr(tools, "ensure_generated_dir", lambda: tmp_path)

    out_path = tools.create_docx(
        filename="cerere_moldova.docx",
        title=f"Cerere oficială — Chișinău ({RO_DIACRITICS})",
        subtitle="Ministerul Dezvoltării Economice și Digitalizării",
        sections=[
            {
                "heading": "1. Obiectul solicitării",
                "body": "Solicităm alocarea resurselor financiare pentru digitalizarea serviciilor publice în Republica Moldova.",
            },
            {
                "heading": "2. Temeiul legal",
                "body": "În conformitate cu legislația în vigoare privind protecția datelor cu caracter personal.",
            },
        ],
        table={
            "headers": ["Poziție", "Descriere", "Suma (MDL)"],
            "rows": [
                ["1", "Licențe și configurare locală", "12500.00"],
                ["2", "Instruirea funcționarilor publici", "7800.50"],
            ],
        },
    )

    assert out_path.exists()
    assert out_path.suffix == ".docx"

    doc = Document(str(out_path))
    full_text = "\n".join(p.text for p in doc.paragraphs)
    assert RO_DIACRITICS in full_text
    assert "Chișinău" in full_text
    assert "funcționarilor" not in full_text  # it's in the table
    assert len(doc.tables) == 1
    table_text = "\n".join(cell.text for row in doc.tables[0].rows for cell in row.cells)
    assert "Instruirea funcționarilor publici" in table_text
    assert "Suma (MDL)" in table_text


def test_create_xlsx_preserves_diacritics_and_sum_formulas(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(config, "GENERATED_FILES_DIR", tmp_path)
    monkeypatch.setattr(tools, "ensure_generated_dir", lambda: tmp_path)

    out_path = tools.create_xlsx(
        filename="buget_primarie.xlsx",
        sheet_name=f"Buget MDL {RO_DIACRITICS}",
        headers=["Nr.", "Articol cheltuieli", "Sumă aprobată (MDL)", "Executat (MDL)"],
        rows=[
            [],
            [1, "Echipamente rețea și servere Chișinău", 45000.0, 41250.5],
            [2, "Întreținere și asistență tehnică", 12500.0, 11800.0],
        ],
        sum_columns=[2, 3],
    )

    assert out_path.exists()
    assert out_path.suffix == ".xlsx"

    wb = load_workbook(str(out_path), data_only=False)
    ws = wb.active
    assert len(ws.title) <= 31
    assert ws["B2"].value == "Echipamente rețea și servere Chișinău"
    assert ws["B3"].value == "Întreținere și asistență tehnică"
    assert ws["A4"].value == "TOTAL"
    assert ws["C4"].value == "=SUM(C2:C3)"
    assert ws["D4"].value == "=SUM(D2:D3)"
    assert ws["C1"].value == "Sumă aprobată (MDL)"


def test_create_json_extract_preserves_utf8_diacritics(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(config, "GENERATED_FILES_DIR", tmp_path)
    monkeypatch.setattr(tools, "ensure_generated_dir", lambda: tmp_path)

    out_path = tools.create_json_extract(
        filename="extras_factura.json",
        document_type="factură_fiscală",
        fields={
            "emitent": "Î.S. Poșta Moldovei",
            "beneficiar": "Consiliul Raional Orhei",
            "observații": f"Toate diacriticele: {RO_DIACRITICS}",
            "total_mdl": 15420.75,
        },
    )

    assert out_path.exists()
    raw = out_path.read_text(encoding="utf-8")
    # Ensure Romanian diacritics are NOT escaped as \uXXXX
    assert RO_DIACRITICS in raw
    assert "Î.S. Poșta Moldovei" in raw

    data = json.loads(raw)
    assert data["document_type"] == "factură_fiscală"
    assert data["fields"]["total_mdl"] == 15420.75


def test_ro_quant_tools_schema_structure() -> None:
    names = [t["function"]["name"] for t in tools.RO_QUANT_TOOLS]
    assert names == ["create_docx", "create_xlsx", "create_json_extract"]
    for tool_def in tools.RO_QUANT_TOOLS:
        assert tool_def["type"] == "function"
        fn = tool_def["function"]
        assert fn["description"]
        assert fn["parameters"]["type"] == "object"
        assert "required" in fn["parameters"]


def test_download_endpoint_and_path_traversal_rejection(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(config, "GENERATED_FILES_DIR", tmp_path)
    monkeypatch.setattr(tools, "ensure_generated_dir", lambda: tmp_path)

    res = tools.execute_tool_call(
        "create_json_extract",
        {
            "filename": "test_download.json",
            "document_type": "notă",
            "fields": {"text": RO_DIACRITICS},
        },
    )
    assert res["status"] == "success"
    assert res["download_url"] == "/api/files/test_download.json"

    client = TestClient(app)
    ok = client.get(res["download_url"])
    assert ok.status_code == 200
    assert RO_DIACRITICS in ok.text
    assert "attachment" in ok.headers.get("content-disposition", "").lower()

    # Path traversal and invalid extension rejections
    for bad in [
        "..%2Fsecrets.json",
        "%2e%2e%2fetc%2fpasswd",
        "subdir%2Ffile.json",
        "script.py",
    ]:
        bad_resp = client.get(f"/api/files/{bad}")
        assert bad_resp.status_code in {400, 404}

    # Direct resolver checks
    for bad_name in ["../secret.json", "../../etc/passwd", "a/b.docx", "a\\b.xlsx", "evil.sh"]:
        try:
            tools.resolve_safe_output_path(bad_name)
            raise AssertionError(f"Expected ValueError for {bad_name!r}")
        except ValueError:
            pass
