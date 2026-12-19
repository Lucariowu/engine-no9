"""One-command launcher for the RO-Quant FastAPI backend on port 8000."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import uvicorn

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def main() -> None:
    host = os.getenv("ROQUANT_HOST", "0.0.0.0")
    port = int(os.getenv("ROQUANT_PORT", "8000"))
    reload_flag = os.getenv("ROQUANT_RELOAD", "0").lower() in {"1", "true", "yes"}
    uvicorn.run(
        "backend.main:app",
        host=host,
        port=port,
        reload=reload_flag,
        log_level=os.getenv("ROQUANT_LOG_LEVEL", "info"),
    )


if __name__ == "__main__":
    main()
