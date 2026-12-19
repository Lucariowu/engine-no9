"""Offline Romanian-aware document generation tools for llama-server tool calling."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Pt, RGBColor
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from backend.config import ALLOWED_EXPORT_EXTENSIONS, ensure_generated_dir

DEFAULT_FONT = "DejaVu Sans"
PRIMARY_HEX = "1B365D"
ACCENT_HEX = "2E5B88"
HEADER_TEXT_HEX = "FFFFFF"
TOTAL_FILL_HEX = "EEF3F8"
ALT_ROW_HEX = "F7F9FC"
BORDER_HEX = "CBD5E1"

_INVALID_FILENAME_CHARS = re.compile(r"[^A-Za-z0-9ăâîșțĂÂÎȘȚ._\-]+")
_INVALID_SHEET_CHARS = re.compile(r"[\[\]:*?/\\]")

MEDIA_TYPES: dict[str, str] = {
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".json": "application/json; charset=utf-8",
}


def sanitize_filename(filename: str, required_ext: str) -> str:
    """Normalize a requested filename into a safe basename with the required extension."""
    if not filename or not isinstance(filename, str):
        raise ValueError("Filename must be a non-empty string.")
    if "\x00" in filename or "/" in filename or "\\" in filename or ".." in filename:
        raise ValueError(f"Unsafe filename rejected: {filename!r}")

    stem = Path(filename.strip()).stem
    stem = _INVALID_FILENAME_CHARS.sub("_", stem).strip("._-")
    if not stem:
        stem = f"roquant_export_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}"
    if len(stem) > 96:
        stem = stem[:96]
    return f"{stem}{required_ext}"


def resolve_safe_output_path(filename: str) -> Path:
    """Resolve a filename strictly inside generated_files/, rejecting traversal attempts."""
    if not filename or "\x00" in filename:
        raise ValueError("Invalid filename.")
    if "/" in filename or "\\" in filename or ".." in filename:
        raise ValueError("Path traversal attempt rejected.")

    base_dir = ensure_generated_dir().resolve()
    candidate = (base_dir / filename).resolve()
    if candidate.parent != base_dir:
        raise ValueError("Resolved path escapes generated_files directory.")
    if candidate.suffix.lower() not in ALLOWED_EXPORT_EXTENSIONS:
        raise ValueError(f"Unsupported file extension: {candidate.suffix!r}")
    return candidate


def _set_run_font(run: Any, font_name: str = DEFAULT_FONT, size_pt: float | None = None,
                  bold: bool | None = None, italic: bool | None = None,
                  color: RGBColor | None = None) -> None:
    run.font.name = font_name
    r_pr = run._element.get_or_add_rPr()
    r_fonts = r_pr.find(qn("w:rFonts"))
    if r_fonts is None:
        r_fonts = OxmlElement("w:rFonts")
        r_pr.insert(0, r_fonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        r_fonts.set(qn(attr), font_name)
    if size_pt is not None:
        run.font.size = Pt(size_pt)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic
    if color is not None:
        run.font.color.rgb = color


def _set_cell_shading(cell: Any, fill_hex: str) -> None:
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def _set_table_borders(table: Any, color_hex: str = BORDER_HEX) -> None:
    tbl_pr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{color_hex}"/>'
        f'  <w:left w:val="single" w:sz="4" w:space="0" w:color="{color_hex}"/>'
        f'  <w:bottom w:val="single" w:sz="4" w:space="0" w:color="{color_hex}"/>'
        f'  <w:right w:val="single" w:sz="4" w:space="0" w:color="{color_hex}"/>'
        f'  <w:insideH w:val="single" w:sz="4" w:space="0" w:color="{color_hex}"/>'
        f'  <w:insideV w:val="single" w:sz="4" w:space="0" w:color="{color_hex}"/>'
        f"</w:tblBorders>"
    )
    tbl_pr.append(borders)


def create_docx(
    filename: str,
    title: str,
    subtitle: str,
    sections: list[dict[str, str]],
    table: dict[str, Any] | None = None,
) -> Path:
    """Create a styled UTF-8 .docx document preserving Romanian diacritics."""
    safe_name = sanitize_filename(filename, ".docx")
    output_path = ensure_generated_dir() / safe_name

    doc = Document()
    normal_style = doc.styles["Normal"]
    normal_style.font.name = DEFAULT_FONT
    normal_style.font.size = Pt(10.5)
    r_pr = normal_style.element.get_or_add_rPr()
    r_fonts = OxmlElement("w:rFonts")
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        r_fonts.set(qn(attr), DEFAULT_FONT)
    r_pr.append(r_fonts)

    primary_rgb = RGBColor(0x1B, 0x36, 0x5D)
    accent_rgb = RGBColor(0x2E, 0x5B, 0x88)
    muted_rgb = RGBColor(0x47, 0x55, 0x69)

    title_p = doc.add_paragraph()
    title_p.paragraph_format.space_after = Pt(4)
    title_run = title_p.add_run(str(title))
    _set_run_font(title_run, size_pt=18, bold=True, color=primary_rgb)

    if subtitle:
        sub_p = doc.add_paragraph()
        sub_p.paragraph_format.space_after = Pt(12)
        sub_run = sub_p.add_run(str(subtitle))
        _set_run_font(sub_run, size_pt=11, italic=True, color=muted_rgb)

    for section in sections:
        heading_text = str(section.get("heading", "")).strip()
        body_text = str(section.get("body", "")).strip()
        if heading_text:
            h_p = doc.add_paragraph()
            h_p.paragraph_format.space_before = Pt(10)
            h_p.paragraph_format.space_after = Pt(4)
            h_run = h_p.add_run(heading_text)
            _set_run_font(h_run, size_pt=12.5, bold=True, color=accent_rgb)
        if body_text:
            for paragraph_line in body_text.splitlines():
                b_p = doc.add_paragraph()
                b_p.paragraph_format.space_after = Pt(4)
                b_run = b_p.add_run(paragraph_line)
                _set_run_font(b_run, size_pt=10.5)

    if table and isinstance(table, dict):
        headers = [str(h) for h in table.get("headers", [])]
        rows = table.get("rows", [])
        if headers:
            t_p = doc.add_paragraph()
            t_p.paragraph_format.space_before = Pt(10)
            t_p.paragraph_format.space_after = Pt(4)

            docx_table = doc.add_table(rows=1, cols=len(headers))
            docx_table.alignment = WD_TABLE_ALIGNMENT.CENTER
            _set_table_borders(docx_table)

            hdr_cells = docx_table.rows[0].cells
            for idx, header_text in enumerate(headers):
                cell = hdr_cells[idx]
                _set_cell_shading(cell, PRIMARY_HEX)
                p = cell.paragraphs[0]
                run = p.add_run(header_text)
                _set_run_font(run, size_pt=9.5, bold=True, color=RGBColor(0xFF, 0xFF, 0xFF))

            for r_idx, row_values in enumerate(rows):
                row_cells = docx_table.add_row().cells
                fill = ALT_ROW_HEX if r_idx % 2 == 1 else "FFFFFF"
                for c_idx in range(len(headers)):
                    val = row_values[c_idx] if c_idx < len(row_values) else ""
                    cell = row_cells[c_idx]
                    if fill != "FFFFFF":
                        _set_cell_shading(cell, fill)
                    p = cell.paragraphs[0]
                    run = p.add_run(str(val))
                    _set_run_font(run, size_pt=9.5)

    doc.save(str(output_path))
    return output_path


def create_xlsx(
    filename: str,
    sheet_name: str,
    headers: list[str],
    rows: list[list[str | int | float]],
    sum_columns: list[int] | None = None,
) -> Path:
    """Create a styled .xlsx workbook with auto-fitted widths and real Excel SUM formulas."""
    safe_name = sanitize_filename(filename, ".xlsx")
    output_path = ensure_generated_dir() / safe_name

    wb = Workbook()
    ws = wb.active
    clean_sheet = _INVALID_SHEET_CHARS.sub(" ", (sheet_name or "Raport").strip())[:31] or "Raport"
    ws.title = clean_sheet

    thin_side = Side(style="thin", color=BORDER_HEX)
    border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    header_fill = PatternFill(start_color=PRIMARY_HEX, end_color=PRIMARY_HEX, fill_type="solid")
    alt_fill = PatternFill(start_color=ALT_ROW_HEX, end_color=ALT_ROW_HEX, fill_type="solid")
    total_fill = PatternFill(start_color=TOTAL_FILL_HEX, end_color=TOTAL_FILL_HEX, fill_type="solid")

    header_font = Font(name=DEFAULT_FONT, size=10.5, bold=True, color=HEADER_TEXT_HEX)
    body_font = Font(name=DEFAULT_FONT, size=10, color="1E293B")
    total_font = Font(name=DEFAULT_FONT, size=10, bold=True, color=PRIMARY_HEX)

    # Drop completely empty rows that small quantized models occasionally emit
    clean_rows = [r for r in rows if any(cell not in (None, "") for cell in r)]
    num_cols = max([len(headers)] + [len(r) for r in clean_rows] + [1])

    # Header row
    for col_idx, header in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col_idx, value=str(header))
        cell.font = header_font
        cell.fill = header_fill
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 24

    # Data rows
    for row_offset, row_values in enumerate(clean_rows):
        excel_row = row_offset + 2
        is_alt = row_offset % 2 == 1
        for col_idx in range(1, num_cols + 1):
            value = row_values[col_idx - 1] if col_idx - 1 < len(row_values) else ""
            cell = ws.cell(row=excel_row, column=col_idx, value=value)
            cell.font = body_font
            cell.border = border
            if is_alt:
                cell.fill = alt_fill
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                cell.alignment = Alignment(horizontal="right", vertical="center")
                cell.number_format = "#,##0.00" if isinstance(value, float) else "#,##0"
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

    # Optional Excel =SUM(...) row
    valid_sum_cols = sorted({c for c in (sum_columns or []) if 0 <= c < num_cols})
    if valid_sum_cols and clean_rows:
        first_data_row = 2
        last_data_row = len(clean_rows) + 1
        total_row = last_data_row + 1
        for col_idx in range(num_cols):
            cell = ws.cell(row=total_row, column=col_idx + 1)
            cell.fill = total_fill
            cell.border = border
            cell.font = total_font
            if col_idx in valid_sum_cols:
                col_letter = get_column_letter(col_idx + 1)
                cell.value = f"=SUM({col_letter}{first_data_row}:{col_letter}{last_data_row})"
                cell.alignment = Alignment(horizontal="right", vertical="center")
                cell.number_format = "#,##0.00"
            elif col_idx == 0:
                cell.value = "TOTAL"
                cell.alignment = Alignment(horizontal="left", vertical="center")

    # Auto-fit column widths
    for col_idx in range(1, num_cols + 1):
        col_letter = get_column_letter(col_idx)
        max_len = len(str(headers[col_idx - 1])) if col_idx - 1 < len(headers) else 8
        for row_values in clean_rows:
            if col_idx - 1 < len(row_values):
                cell_str = str(row_values[col_idx - 1])
                longest_line = max((len(line) for line in cell_str.splitlines()), default=0)
                if longest_line > max_len:
                    max_len = longest_line
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, 12), 48)

    ws.freeze_panes = "A2"
    wb.save(str(output_path))
    return output_path


def create_json_extract(
    filename: str,
    document_type: str,
    fields: dict[str, Any],
) -> Path:
    """Write a UTF-8 JSON extraction preserving Romanian diacritics cleanly."""
    safe_name = sanitize_filename(filename, ".json")
    output_path = ensure_generated_dir() / safe_name

    payload = {
        "document_type": str(document_type),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "fields": fields,
    }
    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return output_path


RO_QUANT_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "create_docx",
            "description": (
                "Generează un document Word (.docx) formatat profesional în limba română, "
                "cu diacritice corecte (ă, â, î, ș, ț), titlu, subtitlu, secțiuni și tabel opțional. "
                "Folosește acest instrument pentru cereri, contracte, note informative sau procese-verbale."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "filename": {
                        "type": "string",
                        "description": "Numele fișierului de ieșire cu extensia .docx (ex: cerere_granted.docx).",
                    },
                    "title": {
                        "type": "string",
                        "description": "Titlul principal al documentului în limba română.",
                    },
                    "subtitle": {
                        "type": "string",
                        "description": "Subtitlul sau instituția/data documentului.",
                    },
                    "sections": {
                        "type": "array",
                        "description": "Lista secțiunilor documentului, fiecare cu titlu (heading) și conținut (body).",
                        "items": {
                            "type": "object",
                            "properties": {
                                "heading": {"type": "string"},
                                "body": {"type": "string"},
                            },
                            "required": ["heading", "body"],
                            "additionalProperties": False,
                        },
                    },
                    "table": {
                        "type": ["object", "null"],
                        "description": "Tabel opțional cu anteturi (headers) și rânduri (rows).",
                        "properties": {
                            "headers": {"type": "array", "items": {"type": "string"}},
                            "rows": {
                                "type": "array",
                                "items": {"type": "array", "items": {"type": "string"}},
                            },
                        },
                        "required": ["headers", "rows"],
                        "additionalProperties": False,
                    },
                },
                "required": ["filename", "title", "subtitle", "sections", "table"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_xlsx",
            "description": (
                "Generează un fișier Excel (.xlsx) în limba română cu antet stilizat, "
                "coloane redimensionate automat și formule reale =SUM(...) pentru coloanele numerice în MDL."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "filename": {
                        "type": "string",
                        "description": "Numele fișierului de ieșire cu extensia .xlsx (ex: buget_mdl.xlsx).",
                    },
                    "sheet_name": {
                        "type": "string",
                        "description": "Numele foii de calcul Excel (maxim 31 de caractere).",
                    },
                    "headers": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Anteturile coloanelor tabelului.",
                    },
                    "rows": {
                        "type": "array",
                        "items": {
                            "type": "array",
                            "items": {"type": ["string", "integer", "number"]},
                        },
                        "description": "Rândurile tabelului cu valori text sau numerice.",
                    },
                    "sum_columns": {
                        "type": ["array", "null"],
                        "items": {"type": "integer"},
                        "description": "Indicii (de la 0) ai coloanelor numerice pentru care se adaugă formula =SUM(...).",
                    },
                },
                "required": ["filename", "sheet_name", "headers", "rows", "sum_columns"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_json_extract",
            "description": (
                "Extrage și salvează date structurate într-un fișier JSON UTF-8 în limba română "
                "(cu diacritice păstrate intacte: ă, â, î, ș, ț), pentru facturi, contracte sau acte de identitate."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "filename": {
                        "type": "string",
                        "description": "Numele fișierului de ieșire cu extensia .json (ex: factura_extras.json).",
                    },
                    "document_type": {
                        "type": "string",
                        "description": "Tipul documentului analizat (ex: factura_fiscala, contract, cerere).",
                    },
                    "fields": {
                        "type": "object",
                        "description": "Dicționarul cu câmpurile și valorile extrase din document.",
                    },
                },
                "required": ["filename", "document_type", "fields"],
                "additionalProperties": False,
            },
        },
    },
]


def execute_tool_call(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Dispatch an LLM tool call to the matching local generator."""
    try:
        if name == "create_docx":
            path = create_docx(
                filename=arguments["filename"],
                title=arguments["title"],
                subtitle=arguments.get("subtitle", ""),
                sections=arguments.get("sections", []),
                table=arguments.get("table"),
            )
        elif name == "create_xlsx":
            path = create_xlsx(
                filename=arguments["filename"],
                sheet_name=arguments.get("sheet_name", "Raport"),
                headers=arguments["headers"],
                rows=arguments.get("rows", []),
                sum_columns=arguments.get("sum_columns"),
            )
        elif name == "create_json_extract":
            path = create_json_extract(
                filename=arguments["filename"],
                document_type=arguments["document_type"],
                fields=arguments.get("fields", {}),
            )
        else:
            return {
                "status": "error",
                "output_file": None,
                "download_url": None,
                "error": f"Unknown tool: {name}",
            }

        return {
            "status": "success",
            "output_file": path.name,
            "download_url": f"/api/files/{path.name}",
            "error": None,
        }
    except Exception as exc:  # noqa: BLE001 — tool failures must be reported cleanly in ArenaResult
        return {
            "status": "error",
            "output_file": None,
            "download_url": None,
            "error": str(exc),
        }
