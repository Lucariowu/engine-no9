"""FastAPI entry point for RO-Quant (Sovereign Romanian Model Compiler)."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.config import FRONTEND_DIST_DIR
from backend.schemas import HealthResponse
from backend.telemetry import count_local_gguf_models, find_llama_server_binary, get_hardware_info
from backend.tools import MEDIA_TYPES, resolve_safe_output_path

app = FastAPI(
    title="RO-Quant Backend",
    description="Sovereign Romanian Model Compiler & Local CPU Runtime API",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:3000",
        "*",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthResponse)
def get_health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        hardware=get_hardware_info(),
        llama_cpp_ready=find_llama_server_binary() is not None,
        models_count=count_local_gguf_models(),
    )


@app.get("/api/files/{filename}")
def download_generated_file(filename: str) -> FileResponse:
    try:
        file_path = resolve_safe_output_path(filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Generated file not found.")

    media_type = MEDIA_TYPES.get(file_path.suffix.lower(), "application/octet-stream")
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        filename=file_path.name,
    )


if FRONTEND_DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST_DIR), html=True), name="frontend")
