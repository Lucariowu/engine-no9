# RO-Quant — Frozen Team Contract (READ-ONLY)
All 3 branches MUST follow these exact folder boundaries, schemas, and endpoints.
Do NOT modify files outside your assigned directories.

## Directory Ownership
- Branch `feat/forge-pipeline` (Powerful Laptop / GPU): OWNS `forge/`, `corpus/`, `bench/`, `artifacts/`
- Branch `feat/backend-runtime` (Laptop B / Backend): OWNS `backend/`, `tests/backend/`
- Branch `feat/frontend-studio` (Laptop C / Frontend): OWNS `frontend/`

## Shared JSON File Contracts (Produced by `forge/`, Read by `backend/` & `frontend/`)

### 1. `bench/results.json`
{
  "generated_at": "ISO-8601 string",
  "reference_hardware": "string",
  "models": [
    {
      "id": "string (e.g. qwen25-3b-ro-dyn-iq3xxs)",
      "name": "string (display name)",
      "base_model": "string (e.g. Qwen/Qwen2.5-3B-Instruct)",
      "calibration": "en_baseline | ro_general | ro_legal | ro_full",
      "quant_type": "string (e.g. IQ3_XXS-RO-Dyn)",
      "file_path": "string (relative path in artifacts/, e.g. artifacts/qwen25-3b-ro-dyn.gguf)",
      "size_mb": 1480.5,
      "ram_mb": 2150.0,
      "ppl_ro": 9.42,
      "kl_div_ro": 0.145,
      "ro_words_per_sec": 11.8,
      "qa_accuracy_pct": 76.7,
      "tool_accuracy_pct": 85.0
    }
  ],
  "cross_task_matrix": [
    { "calibration": "en_baseline", "general_ppl": 11.2, "legal_ppl": 12.8, "tool_acc_pct": 55.0 }
  ]
}

### 2. `bench/layer_sensitivity.json`
{
  "model_name": "string",
  "layers": [
    {
      "layer_idx": 0,
      "tensor_name": "blk.0.ffn_down.weight",
      "en_kurtosis": 4.2,
      "ro_kurtosis": 8.9,
      "delta_kl_en": 0.0012,
      "delta_kl_ro": 0.0041,
      "protected": true,
      "assigned_type": "q5_k"
    }
  ]
}

### 3. `bench/token_tax.json`
{
  "sample_ro": "string",
  "sample_en": "string",
  "tokenizers": [
    {
      "name": "string (e.g. Qwen2.5)",
      "ro_tokens": 42,
      "en_tokens": 27,
      "ro_words": 24,
      "ro_fertility": 1.75,
      "inflation_pct": 55.6
    }
  ]
}

## Backend REST API Contract (Base URL: `http://localhost:8000`)
1. `GET /api/health`
   -> `{ "status": "ok", "hardware": { "cpu_name": str, "ram_total_gb": float, "ram_used_gb": float, "cpu_percent": float, "gpu_device": str|null, "offline_mode": bool }, "llama_cpp_ready": bool, "models_count": int }`
2. `GET /api/models`
   -> `{ "models": [{ "id": str, "name": str, "file_path": str, "size_mb": float, "calibration": str, "quant_type": str, "exists_on_disk": bool }] }`
3. `POST /api/hf/preflight`
   Body: `{ "repo_id": str, "hf_token": str|null }`
   -> `{ "repo_id": str, "supported": bool, "architecture": str, "license": str, "sovereignty_tier": "sovereign"|"gated"|"unknown", "gated": bool, "params_b": float, "est_f16_gb": float, "est_quant_gb": { "IQ2_M": float, "IQ3_XXS": float, "IQ3_M": float, "Q4_K_M": float }, "fits_local_ram": bool, "ro_token_tax": { "en_tokens": int, "ro_tokens": int, "ro_words": int, "fertility_ratio": float, "inflation_pct": float, "rating": "good"|"moderate"|"poor" }, "warning": str|null }`
4. `POST /api/compile`
   Body: `{ "repo_id": str, "preset_corpus": "ro_general"|"ro_legal"|"ro_full", "custom_text": str|null, "target_quant": "IQ2_M"|"IQ3_XXS"|"IQ3_M"|"Q4_K_M", "dynamic_mixed_precision": bool, "enable_ngram_cache": bool }`
   -> `{ "job_id": str }`
5. `GET /api/compile/{job_id}`
   -> `{ "job_id": str, "status": "queued"|"running"|"completed"|"failed", "stage": str, "progress_pct": int, "logs": str[], "recipe_flags": str[], "output_gguf": str|null, "output_size_mb": float|null, "modelfile": str|null, "error": str|null }`
6. `GET /api/benchmarks` -> exact schema of `bench/results.json`
7. `GET /api/sensitivity` -> exact schema of `bench/layer_sensitivity.json`
8. `POST /api/tokenizer-lab`
   Body: `{ "text_ro": str, "text_en": str|null }`
   -> `{ "results": [{ "name": str, "ro_tokens": int, "en_tokens": int|null, "ro_words": int, "ro_fertility": float, "inflation_pct": float|null }] }`
9. `POST /api/arena/run`
   Body: `{ "prompt": str, "model_a_id": str, "model_b_id": str, "enable_tools": bool, "enable_speculative": bool }`
   -> `{ "model_a": ArenaResult, "model_b": ArenaResult }`
   where `ArenaResult`:
   `{ "model_id": str, "model_name": str, "text": str, "ro_words_per_sec": float, "tokens_per_sec": float, "latency_ms": int, "ram_mb": float, "tool_calls": [{ "name": str, "arguments": dict, "status": "success"|"error", "output_file": str|null, "download_url": str|null }], "error": str|null }`
10. `GET /api/files/{filename}` -> streams generated `.docx`, `.xlsx`, or `.json` file as attachment.
