"""Offline reference source manager for RAG (file upload + pasted text).

Persists user-imported sources under ``work/imported_sources/`` (gitignored)
alongside the built-in Moldovan legal/civic knowledge base
(``corpus/kb_moldova_official.txt``), and grounds Arena prompts via
``forge.rag.BM25Index``.
"""

from __future__ import annotations

import io
import json
import re
import threading
import unicodedata
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.config import CORPUS_DIR, REPO_ROOT

BUILTIN_SOURCE_ID = "builtin-kb-moldova"
BUILTIN_SOURCE_PATH = CORPUS_DIR / "kb_moldova_official.txt"
IMPORTED_SOURCES_DIR = REPO_ROOT / "work" / "imported_sources"
MANIFEST_PATH = IMPORTED_SOURCES_DIR / "manifest.json"

ALLOWED_SOURCE_EXTENSIONS = frozenset({".txt", ".md", ".docx", ".pdf", ".json"})
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MiB

_CEDILLA_MAP = str.maketrans(
    {
        "\u015f": "\u0219",  # ş -> ș
        "\u015e": "\u0218",  # Ş -> Ș
        "\u0163": "\u021b",  # ţ -> ț
        "\u0162": "\u021a",  # Ţ -> Ț
    }
)
_lock = threading.Lock()


def _normalize_text(text: str) -> str:
    cleaned = unicodedata.normalize("NFC", text or "").translate(_CEDILLA_MAP)
    cleaned = unicodedata.normalize("NFC", cleaned)
    cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n")
    paras = [re.sub(r"[ \t]+", " ", p).strip() for p in re.split(r"\n\s*\n+", cleaned)]
    return "\n\n".join(p for p in paras if p)


def _count_chunks(text: str) -> int:
    return sum(1 for p in text.split("\n\n") if len(p.strip()) >= 25)


def _safe_display_name(raw_name: str) -> str:
    name = Path(raw_name.replace("\\", "/")).name.strip()
    name = re.sub(r"[\x00-\x1f]+", "", name)
    return name[:120] or "sursa_importata.txt"


def _load_manifest() -> list[dict[str, Any]]:
    if not MANIFEST_PATH.is_file():
        return []
    try:
        data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def _save_manifest(entries: list[dict[str, Any]]) -> None:
    IMPORTED_SOURCES_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(
        json.dumps(entries, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def _builtin_entry() -> dict[str, Any] | None:
    if not BUILTIN_SOURCE_PATH.is_file():
        return None
    text = BUILTIN_SOURCE_PATH.read_text(encoding="utf-8", errors="replace")
    return {
        "id": BUILTIN_SOURCE_ID,
        "name": "kb_moldova_official.txt",
        "source_type": "builtin",
        "chars": len(text),
        "chunks": _count_chunks(text),
        "created_at": "2026-12-19T00:00:00+00:00",
        "builtin": True,
    }


def _extract_text_from_bytes(filename: str, raw_bytes: bytes) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_SOURCE_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_SOURCE_EXTENSIONS))
        raise ValueError(f"Unsupported source extension '{ext or 'none'}'. Allowed: {allowed}")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise ValueError(f"Source file exceeds {MAX_UPLOAD_BYTES // (1024 * 1024)} MiB limit.")

    if ext in {".txt", ".md"}:
        return raw_bytes.decode("utf-8", errors="replace")

    if ext == ".json":
        text = raw_bytes.decode("utf-8", errors="replace")
        try:
            obj = json.loads(text)
            return json.dumps(obj, ensure_ascii=False, indent=2)
        except json.JSONDecodeError:
            return text

    if ext == ".docx":
        from docx import Document

        doc = Document(io.BytesIO(raw_bytes))
        parts: list[str] = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        return "\n\n".join(parts)

    if ext == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(raw_bytes))
        pages = [(page.extract_text() or "").strip() for page in reader.pages]
        return "\n\n".join(p for p in pages if p)

    raise ValueError(f"Unsupported source extension '{ext}'.")


def _persist_source(name: str, source_type: str, raw_text: str) -> dict[str, Any]:
    norm = _normalize_text(raw_text)
    if len(norm) < 10:
        raise ValueError("Source contains insufficient readable text (minimum 10 characters).")

    source_id = f"src-{uuid.uuid4().hex[:10]}"
    with _lock:
        IMPORTED_SOURCES_DIR.mkdir(parents=True, exist_ok=True)
        text_path = IMPORTED_SOURCES_DIR / f"{source_id}.txt"
        text_path.write_text(norm + "\n", encoding="utf-8")

        entry: dict[str, Any] = {
            "id": source_id,
            "name": _safe_display_name(name),
            "source_type": source_type,
            "chars": len(norm),
            "chunks": _count_chunks(norm),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "builtin": False,
        }
        entries = _load_manifest()
        entries.insert(0, entry)
        _save_manifest(entries)
        return entry


def list_sources() -> list[dict[str, Any]]:
    """Return built-in knowledge base followed by user-imported sources (newest first)."""
    items: list[dict[str, Any]] = []
    builtin = _builtin_entry()
    if builtin is not None:
        items.append(builtin)
    with _lock:
        for entry in _load_manifest():
            text_path = IMPORTED_SOURCES_DIR / f"{entry['id']}.txt"
            if text_path.is_file():
                items.append(entry)
    return items


def import_file_source(filename: str, raw_bytes: bytes) -> dict[str, Any]:
    """Extract, normalize, and store an uploaded reference file (.txt/.md/.docx/.pdf/.json)."""
    ext = Path(filename).suffix.lower().lstrip(".") or "file"
    extracted = _extract_text_from_bytes(filename, raw_bytes)
    return _persist_source(filename, ext, extracted)


def import_text_source(name: str, text: str) -> dict[str, Any]:
    """Normalize and store pasted Romanian/legal/workplace reference text."""
    return _persist_source(name or "text_importat.txt", "text", text)


def delete_source(source_id: str) -> bool:
    """Delete a user-imported source. Raises ValueError for built-in sources."""
    if source_id == BUILTIN_SOURCE_ID:
        raise ValueError("Built-in Moldovan knowledge base cannot be deleted.")
    if not re.fullmatch(r"src-[a-f0-9]+", source_id):
        return False
    with _lock:
        entries = _load_manifest()
        remaining = [e for e in entries if e.get("id") != source_id]
        if len(remaining) == len(entries):
            return False
        text_path = IMPORTED_SOURCES_DIR / f"{source_id}.txt"
        if text_path.is_file():
            text_path.unlink()
        _save_manifest(remaining)
        return True


def _resolve_source_paths(source_ids: list[str] | None) -> list[tuple[str, Path]]:
    selected = set(source_ids) if source_ids is not None else None
    resolved: list[tuple[str, Path]] = []

    if BUILTIN_SOURCE_PATH.is_file() and (selected is None or BUILTIN_SOURCE_ID in selected):
        resolved.append(("kb_moldova_official.txt", BUILTIN_SOURCE_PATH))

    with _lock:
        for entry in _load_manifest():
            sid = str(entry.get("id", ""))
            if selected is not None and sid not in selected:
                continue
            p = IMPORTED_SOURCES_DIR / f"{sid}.txt"
            if p.is_file():
                resolved.append((str(entry.get("name", p.name)), p))
    return resolved


def build_grounded_prompt(
    query: str,
    source_ids: list[str] | None = None,
    top_k: int = 3,
) -> tuple[str, list[dict[str, Any]]]:
    """Retrieve top-k passages from selected local sources and wrap query for grounded answering."""
    source_pairs = _resolve_source_paths(source_ids)
    if not source_pairs:
        return query, []

    name_by_file = {p.name: display for display, p in source_pairs}
    paths = [p for _, p in source_pairs]

    from forge.rag import BM25Index

    index = BM25Index(paths)
    refs = index.retrieve(query, top_k=top_k)
    if not refs:
        return query, []

    for ref in refs:
        ref["source"] = name_by_file.get(ref["source"], ref["source"])

    ref_block = "\n".join(
        f"[Referință {i} — {r['source']}]: {r['text']}"
        for i, r in enumerate(refs, start=1)
    )
    prompt = (
        "Răspunde scurt, precis și corect în limba română (cu diacritice ș, ț, ă, î, â) "
        "folosind EXCLUSIV referințele oficiale de mai jos (dacă informația nu este în "
        "referințe, spune clar acest lucru):\n\n"
        f"{ref_block}\n\n"
        f"Întrebare: {query}"
    )
    return prompt, refs
