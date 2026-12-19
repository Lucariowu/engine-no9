"""FastAPI entry point for RO-Quant (Sovereign Romanian Model Compiler)."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.config import FRONTEND_DIST_DIR
from backend.routes import router as api_router
from backend.schemas import HealthResponse
from backend.telemetry import count_local_gguf_models, find_llama_server_binary, get_hardware_info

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


app.include_router(api_router)


if FRONTEND_DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST_DIR), html=True), name="frontend")
