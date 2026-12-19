"""Tests for forge.rag (offline Moldovan BM25) and forge.tools (DOCX/XLSX/JSON executor)."""

from __future__ import annotations

import json
import unicodedata
from pathlib import Path

from docx import Document
from openpyxl import load_workbook

from forge.device import REPO_ROOT
from forge.rag import build_rag_prompt, retrieve
from forge.tools import create_docx, create_json_extract, create_xlsx, execute_tool_calls


def test_kb_is_nfc_clean_and_disjoint_from_eval() -> None:
    kb_path = REPO_ROOT / "corpus" / "kb_moldova_official.txt"
    text = kb_path.read_text(encoding="utf-8")
    assert unicodedata.is_normalized("NFC", text)
    assert not (set(text) & set("\u015f\u015e\u0163\u0162"))

    kb_paras = {p.strip().lower() for p in text.split("\n\n") if len(p.strip()) >= 60}
    for eval_name in ("eval_ro_general.txt", "eval_ro_legal.txt"):
        eval_text = (REPO_ROOT / "corpus" / eval_name).read_text(encoding="utf-8")
        eval_paras = {p.strip().lower() for p in eval_text.split("\n\n") if len(p.strip()) >= 60}
        assert not (kb_paras & eval_paras), f"KB leaked into {eval_name}"


def test_rag_retrieves_moldovan_legal_and_civic_facts() -> None:
    checks = [
        ("Care este cota standard TVA în Republica Moldova?", "20%"),
        ("Care este cota unică a impozitului pe venit?", "12%"),
        ("Durata normală a timpului de muncă săptămânal?", "40"),
        ("Durata minimă a concediului de odihnă anual?", "28"),
        ("Vinărie subterană la nord de Chișinău?", "Cricova"),
        ("Cel mai mare oraș din nordul Republicii Moldova?", "Bălți"),
        ("Ce reprezintă abrevierea UTM?", "Universitatea Tehnică"),
        ("Când și-a proclamat Republica Moldova independența?", "27 august 1991"),
        ("La ce dată a fost adoptată Constituția Republicii Moldova?", "29 iulie 1994"),
    ]
    for query, expected in checks:
        refs = retrieve(query, top_k=3)
        assert refs, f"No refs returned for: {query}"
        blob = " ".join(r["text"] for r in refs)
        assert expected.lower() in blob.lower(), f"Expected '{expected}' for '{query}', got: {blob[:200]}"

    prompt, _ = build_rag_prompt("Care este cota standard TVA?", top_k=2)
    assert "[Referință 1" in prompt
    assert "20%" in prompt


def test_create_docx_xlsx_json_files(tmp_path: Path) -> None:
    # Test path traversal prevention and Romanian diacritics preservation
    docx_path = create_docx(
        filename="../../nota_oficiala.docx",
        title="Notă informativă Chișinău",
        organization="Primăria Municipiului Chișinău",
        sections=[{"heading": "Buget", "body": "Suma alocată este 250000 MDL pentru educație și știință."}],
        out_dir=tmp_path,
    )
    assert docx_path.parent == tmp_path
    assert docx_path.name == "nota_oficiala.docx"
    doc = Document(str(docx_path))
    full_text = "\n".join(p.text for p in doc.paragraphs)
    assert "Chișinău" in full_text
    assert "știință" in full_text

    xlsx_path = create_xlsx(
        filename="../buget_scola.xlsx",
        sheet_name="Buget 2026",
        headers=["Categorie", "Sumă (MDL)"],
        rows=[["Salarii", "1100000"], ["Cloud", 140000]],
        out_dir=tmp_path,
    )
    assert xlsx_path.parent == tmp_path
    wb = load_workbook(str(xlsx_path))
    ws = wb["Buget 2026"]
    assert ws["A1"].value == "Categorie"
    assert ws["B2"].value == 1100000
    assert ws["B3"].value == 140000

    json_path = create_json_extract(
        schema_name="factura_fiscală",
        data={"nr": "MD-9042", "furnizor": "SRL Energia Sud", "total_mdl": 84500},
        out_dir=tmp_path,
    )
    assert json_path.parent == tmp_path
    loaded = json.loads(json_path.read_text(encoding="utf-8"))
    assert loaded["data"]["nr"] == "MD-9042"
    assert loaded["data"]["total_mdl"] == 84500


def test_execute_tool_calls_matches_contract(tmp_path: Path) -> None:
    model_output = (
        '<tool_call>\n'
        '{"name": "create_xlsx", "arguments": {"filename": "raport.xlsx", '
        '"headers": ["Produs", "Preț"], "rows": [["Mere", 12]]}}\n'
        "</tool_call>"
    )
    results = execute_tool_calls(model_output, out_dir=tmp_path)
    assert len(results) == 1
    item = results[0]
    assert set(item.keys()) == {"name", "arguments", "status", "output_file", "download_url"}
    assert item["name"] == "create_xlsx"
    assert item["status"] == "success"
    assert Path(item["output_file"]).is_file()
    assert item["download_url"] == "/api/files/raport.xlsx"
