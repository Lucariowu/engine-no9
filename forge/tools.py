"""Offline workplace document tool executor for RO-Quant.

Implements the exact 3 sovereign office tools declared in CONTRACTS.md:
  - ``create_docx``: formatted Word (.docx) document with Romanian diacritics
  - ``create_xlsx``: styled Excel (.xlsx) workbook with bold headers & autosized cols
  - ``create_json_extract``: clean UTF-8 structured JSON extract

Also parses ``<tool_call>`` / fenced / raw JSON blocks from model output and returns
CONTRACTS.md-compatible ``ArenaResult.tool_calls`` records.
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Any

from docx import Document
from docx.shared import Pt
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from forge.device import REPO_ROOT

DEFAULT_OUT_DIR = REPO_ROOT / "generated_files"

_TOOL_CALL_TAG_RE = re.compile(r"<tool_call>\s*(\{.*?\})\s*</tool_call>", re.DOTALL)
_FENCED_JSON_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL | re.IGNORECASE)


def _sanitize_filename(name: str | None, expected_ext: str, fallback: str = "document") -> str:
    raw = str(name or fallback).strip()
    # Prevent path traversal
    raw = Path(raw.replace("\\", "/")).name
    # Strip diacritics for filesystem compatibility across OSes
    ascii_name = "".join(
        ch for ch in unicodedata.normalize("NFD", raw) if unicodedata.category(ch) != "Mn"
    )
    stem = Path(ascii_name).stem if ascii_name.lower().endswith(expected_ext.lower()) else ascii_name
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._-")
    if not stem:
        stem = fallback
    return f"{stem}{expected_ext}"


def _coerce_number(val: Any) -> Any:
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return val
    if isinstance(val, str):
        s = val.strip().replace(" ", "")
        try:
            return int(s)
        except ValueError:
            pass
        try:
            return float(s.replace(",", "."))
        except ValueError:
            pass
    return val


def create_docx(
    filename: str = "document.docx",
    title: str = "Document Oficial",
    organization: str | None = None,
    sections: list[Any] | None = None,
    content: str | None = None,
    author: str | None = None,
    budget_mdl: Any = None,
    out_dir: Path = DEFAULT_OUT_DIR,
    **_: Any,
) -> Path:
    """Create a formatted ``.docx`` file preserving Romanian diacritics."""
    out_dir.mkdir(parents=True, exist_ok=True)
    safe_name = _sanitize_filename(filename, ".docx", fallback="raport_md")
    out_path = out_dir / safe_name

    doc = Document()
    doc.add_heading(str(title), level=1)

    meta_parts: list[str] = []
    if organization:
        meta_parts.append(f"Instituție: {organization}")
    if author:
        meta_parts.append(f"Autor: {author}")
    if budget_mdl is not None:
        meta_parts.append(f"Buget estimat: {budget_mdl} MDL")
    if meta_parts:
        p = doc.add_paragraph(" | ".join(meta_parts))
        if p.runs:
            p.runs[0].italic = True
            p.runs[0].font.size = Pt(10)

    if content:
        doc.add_paragraph(str(content))

    for sec in sections or []:
        if isinstance(sec, dict):
            heading = sec.get("heading") or sec.get("title")
            body = sec.get("body") or sec.get("content") or sec.get("text")
            if heading:
                doc.add_heading(str(heading), level=2)
            if body:
                doc.add_paragraph(str(body))
        elif isinstance(sec, str) and sec.strip():
            doc.add_paragraph(sec.strip())

    doc.save(str(out_path))
    return out_path


def create_xlsx(
    filename: str = "registru.xlsx",
    headers: list[Any] | None = None,
    rows: list[Any] | None = None,
    sheet_name: str = "Date",
    out_dir: Path = DEFAULT_OUT_DIR,
    **_: Any,
) -> Path:
    """Create a styled ``.xlsx`` workbook with bold headers and auto-sized columns."""
    out_dir.mkdir(parents=True, exist_ok=True)
    safe_name = _sanitize_filename(filename, ".xlsx", fallback="registru_md")
    out_path = out_dir / safe_name

    wb = Workbook()
    ws = wb.active
    clean_sheet = re.sub(r"[\[\]:*?/\\]", "_", str(sheet_name or "Date"))[:31] or "Date"
    ws.title = clean_sheet

    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill(fill_type="solid", start_color="1E3A5F", end_color="1E3A5F")

    col_widths: dict[int, int] = {}
    if headers:
        row_vals = [str(h) for h in headers]
        ws.append(row_vals)
        for col_idx, val in enumerate(row_vals, start=1):
            cell = ws.cell(row=1, column=col_idx)
            cell.font = header_font
            cell.fill = header_fill
            col_widths[col_idx] = max(col_widths.get(col_idx, 10), len(val) + 4)

    for row in rows or []:
        if isinstance(row, dict) and headers:
            vals = [_coerce_number(row.get(h, "")) for h in headers]
        elif isinstance(row, (list, tuple)):
            vals = [_coerce_number(v) for v in row]
        else:
            vals = [str(row)]
        ws.append(vals)
        for col_idx, val in enumerate(vals, start=1):
            col_widths[col_idx] = max(col_widths.get(col_idx, 10), min(50, len(str(val)) + 4))

    for col_idx, width in col_widths.items():
        ws.column_dimensions[get_column_letter(col_idx)].width = width

    wb.save(str(out_path))
    return out_path


def create_json_extract(
    data: dict[str, Any] | list[Any] | None = None,
    schema_name: str | None = "extract",
    filename: str | None = None,
    source_summary: str | None = None,
    out_dir: Path = DEFAULT_OUT_DIR,
    **extra: Any,
) -> Path:
    """Write a clean UTF-8 JSON structured extraction file."""
    out_dir.mkdir(parents=True, exist_ok=True)
    target_name = filename or f"{schema_name or 'extract'}.json"
    safe_name = _sanitize_filename(target_name, ".json", fallback="extract_md")
    out_path = out_dir / safe_name

    payload: dict[str, Any] = {
        "schema_name": schema_name or "extract",
    }
    if source_summary:
        payload["source_summary"] = source_summary
    payload["data"] = data if data is not None else extra
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return out_path


TOOL_REGISTRY = {
    "create_docx": create_docx,
    "create_xlsx": create_xlsx,
    "create_json_extract": create_json_extract,
}


def parse_tool_calls(text: str) -> list[dict[str, Any]]:
    """Extract tool call dicts (``{name, arguments}``) from model output."""
    candidates: list[str] = []
    for pattern in (_TOOL_CALL_TAG_RE, _FENCED_JSON_RE):
        candidates.extend(m.group(1) for m in pattern.finditer(text))
    if not candidates:
        start = text.find("{")
        end = text.rfind("}")
        if 0 <= start < end:
            candidates.append(text[start : end + 1])

    calls: list[dict[str, Any]] = []
    for raw in candidates:
        try:
            obj = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if not isinstance(obj, dict):
            continue
        name = obj.get("name") or obj.get("tool")
        args = obj.get("arguments") or obj.get("args") or obj.get("parameters")
        if isinstance(name, str) and name in TOOL_REGISTRY and isinstance(args, dict):
            calls.append({"name": name, "arguments": args})
    return calls


def execute_tool_calls(text: str, out_dir: Path = DEFAULT_OUT_DIR) -> list[dict[str, Any]]:
    """Parse and execute all tool calls, returning CONTRACTS.md ``tool_calls`` schema."""
    results: list[dict[str, Any]] = []
    for call in parse_tool_calls(text):
        name = call["name"]
        args = call["arguments"]
        fn = TOOL_REGISTRY[name]
        try:
            out_path = fn(**args, out_dir=out_dir)
            fname = out_path.name
            results.append(
                {
                    "name": name,
                    "arguments": args,
                    "status": "success",
                    "output_file": str(out_path),
                    "download_url": f"/api/files/{fname}",
                }
            )
        except Exception as exc:  # noqa: BLE001
            results.append(
                {
                    "name": name,
                    "arguments": args,
                    "status": "error",
                    "output_file": None,
                    "download_url": None,
                    "error": str(exc),
                }
            )
    return results
