"""Tests for forge.corpus_builder and generated corpus/ files."""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

from forge.corpus_builder import CORPUS_DIR, normalize_ro_text

EXPECTED_FILES = [
    "cal_en.txt",
    "cal_ro_general.txt",
    "cal_ro_legal.txt",
    "cal_ro_tools.txt",
    "cal_ro_full.txt",
    "eval_ro_general.txt",
    "eval_ro_legal.txt",
    "eval_qa_md_30.json",
]

LEGACY_CEDILLAS = set("\u015f\u015e\u0163\u0162")  # ş Ş ţ Ţ
MASKED_RE = re.compile(r"(?:<NE>|\[NE\]|__NE__|\[MASK\]|<mask>)", re.IGNORECASE)
HTML_TAG_RE = re.compile(r"</?(?:div|p|span|script|style|table|tr|td|a|br|h[1-6])\b", re.IGNORECASE)


def _norm_para(p: str) -> str:
    return re.sub(r"\s+", " ", p.lower()).strip()


def test_normalize_ro_text_fixes_cedillas_html_and_masks() -> None:
    dirty = (
        "<div>Aşa se scrie în Chişinău şi Bălţi pentru constituţie!</div> "
        "<NE> [MASK] [1] [necesită citare]   Ţara noastră.\n\n"
        "== Titlu ==\n\n"
        "Al doilea paragraf suficient de lung pentru a rămâne în corpus după normalizare."
    )
    # Use NFD input to verify NFC output
    nfd_dirty = unicodedata.normalize("NFD", dirty)
    clean = normalize_ro_text(nfd_dirty)
    assert unicodedata.is_normalized("NFC", clean)
    assert not (set(clean) & LEGACY_CEDILLAS)
    assert "ș" in clean and "ț" in clean and "Ț" in clean
    assert "<div>" not in clean
    assert "<NE>" not in clean
    assert "[MASK]" not in clean
    assert "[necesită citare]" not in clean
    assert "== Titlu ==" not in clean
    assert "Al doilea paragraf" in clean


def test_all_corpus_files_exist_and_meet_min_sizes() -> None:
    for name in EXPECTED_FILES:
        path = CORPUS_DIR / name
        assert path.is_file(), f"Missing corpus file: {path}"
        assert path.stat().st_size > 0, f"Empty corpus file: {path}"

    for cal_name in ("cal_en.txt", "cal_ro_general.txt", "cal_ro_legal.txt", "cal_ro_full.txt"):
        text = (CORPUS_DIR / cal_name).read_text(encoding="utf-8")
        assert len(text) >= 120_000, f"{cal_name} too small: {len(text):,} chars"

    for eval_name in ("eval_ro_general.txt", "eval_ro_legal.txt"):
        text = (CORPUS_DIR / eval_name).read_text(encoding="utf-8")
        assert len(text) >= 30_000, f"{eval_name} too small: {len(text):,} chars"

    tools_text = (CORPUS_DIR / "cal_ro_tools.txt").read_text(encoding="utf-8")
    assert len(tools_text) >= 50_000, f"cal_ro_tools.txt too small: {len(tools_text):,} chars"
    for tool_name in ("create_docx", "create_xlsx", "create_json_extract"):
        assert tool_name in tools_text, f"Missing tool {tool_name} in cal_ro_tools.txt"


def test_romanian_corpora_are_clean_nfc_no_cedillas_or_masks() -> None:
    ro_files = [
        "cal_ro_general.txt",
        "cal_ro_legal.txt",
        "cal_ro_tools.txt",
        "cal_ro_full.txt",
        "eval_ro_general.txt",
        "eval_ro_legal.txt",
        "eval_qa_md_30.json",
    ]
    for name in ro_files:
        content = (CORPUS_DIR / name).read_text(encoding="utf-8")
        assert unicodedata.is_normalized("NFC", content), f"{name} is not NFC normalized"
        bad_cedillas = set(content) & LEGACY_CEDILLAS
        assert not bad_cedillas, f"{name} contains legacy cedillas: {bad_cedillas}"
        assert not MASKED_RE.search(content), f"{name} contains masked NE/MASK tokens"
        assert not HTML_TAG_RE.search(content), f"{name} contains raw HTML tags"


def test_zero_overlap_between_calibration_and_eval() -> None:
    cal_paras: set[str] = set()
    for name in ("cal_en.txt", "cal_ro_general.txt", "cal_ro_legal.txt", "cal_ro_tools.txt", "cal_ro_full.txt"):
        text = (CORPUS_DIR / name).read_text(encoding="utf-8")
        for para in text.split("\n\n"):
            p = _norm_para(para)
            if len(p) >= 60:
                cal_paras.add(p)

    for eval_name in ("eval_ro_general.txt", "eval_ro_legal.txt"):
        text = (CORPUS_DIR / eval_name).read_text(encoding="utf-8")
        eval_paras = {_norm_para(p) for p in text.split("\n\n") if len(_norm_para(p)) >= 60}
        overlap = cal_paras & eval_paras
        assert not overlap, f"Leakage detected in {eval_name}: {len(overlap)} overlapping paragraphs"

    # Also ensure eval QA prompts do not appear verbatim in tool/full calibration corpora
    qa_items = json.loads((CORPUS_DIR / "eval_qa_md_30.json").read_text(encoding="utf-8"))
    cal_tools_low = (CORPUS_DIR / "cal_ro_tools.txt").read_text(encoding="utf-8").lower()
    cal_full_low = (CORPUS_DIR / "cal_ro_full.txt").read_text(encoding="utf-8").lower()
    for item in qa_items:
        p = item["prompt"].lower().strip()
        assert p not in cal_tools_low, f"Eval QA {item['id']} leaked into cal_ro_tools.txt"
        assert p not in cal_full_low, f"Eval QA {item['id']} leaked into cal_ro_full.txt"


def test_eval_qa_md_30_schema() -> None:
    qa_items = json.loads((CORPUS_DIR / "eval_qa_md_30.json").read_text(encoding="utf-8"))
    assert len(qa_items) == 30
    ids = [x["id"] for x in qa_items]
    assert len(set(ids)) == 30
    categories = {x["category"] for x in qa_items}
    assert categories == {"general", "legal", "tool"}

    valid_tools = {"create_docx", "create_xlsx", "create_json_extract"}
    tool_count = 0
    for item in qa_items:
        assert isinstance(item["prompt"], str) and len(item["prompt"]) > 15
        assert isinstance(item["expected_keywords"], list) and len(item["expected_keywords"]) >= 1
        assert isinstance(item["required_args"], list)
        if item["category"] == "tool":
            tool_count += 1
            assert item["expected_tool"] in valid_tools
        else:
            assert item["expected_tool"] is None
    assert tool_count == 8
