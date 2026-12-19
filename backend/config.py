"""Central filesystem paths and runtime configuration for RO-Quant backend."""

from __future__ import annotations

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = REPO_ROOT / "artifacts"
BENCH_DIR = REPO_ROOT / "bench"
CORPUS_DIR = REPO_ROOT / "corpus"
GENERATED_FILES_DIR = REPO_ROOT / "generated_files"
FRONTEND_DIST_DIR = REPO_ROOT / "frontend" / "dist"

RESULTS_JSON = BENCH_DIR / "results.json"
SENSITIVITY_JSON = BENCH_DIR / "layer_sensitivity.json"
TOKEN_TAX_JSON = BENCH_DIR / "token_tax.json"
NGRAM_CORPUS_FILE = CORPUS_DIR / "cal_ro_full.txt"

ALLOWED_EXPORT_EXTENSIONS = frozenset({".docx", ".xlsx", ".json"})

LLAMA_SERVER_BIN_ENV = "ROQUANT_LLAMA_SERVER_BIN"
OFFLINE_PROBE_TIMEOUT_S = float(os.getenv("ROQUANT_OFFLINE_TIMEOUT_S", "0.4"))
DEFAULT_SERVER_PORT = int(os.getenv("ROQUANT_PORT", "8000"))


def ensure_generated_dir() -> Path:
    """Create and return the directory used for generated tool outputs."""
    GENERATED_FILES_DIR.mkdir(parents=True, exist_ok=True)
    return GENERATED_FILES_DIR
