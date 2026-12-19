"""Milestone 1 tests: health endpoint, telemetry, CORS, and schema integrity."""

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.main import app
from backend.schemas import HealthResponse

client = TestClient(app)


def test_health_endpoint_contract() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()

    # Validate exact Pydantic contract
    parsed = HealthResponse.model_validate(data)
    assert parsed.status == "ok"
    assert isinstance(parsed.hardware.cpu_name, str) and len(parsed.hardware.cpu_name) > 0
    assert parsed.hardware.ram_total_gb > 0
    assert 0 <= parsed.hardware.ram_used_gb <= parsed.hardware.ram_total_gb
    assert 0.0 <= parsed.hardware.cpu_percent <= 100.0
    assert isinstance(parsed.hardware.offline_mode, bool)
    assert parsed.hardware.gpu_device is None or isinstance(parsed.hardware.gpu_device, str)
    assert isinstance(parsed.llama_cpp_ready, bool)
    assert isinstance(parsed.models_count, int) and parsed.models_count >= 0


def test_health_cors_headers() -> None:
    response = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert response.status_code == 200
    allow_origin = response.headers.get("access-control-allow-origin")
    assert allow_origin in {"http://localhost:5173", "*"}
