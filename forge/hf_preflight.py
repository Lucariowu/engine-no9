"""Fast Hugging Face model preflight inspector for RO-Quant.

Inspects ANY Hugging Face repo ID in <3 seconds by fetching ONLY metadata,
``config.json``, and ``tokenizer.json`` (never model weights).
Returns the exact JSON schema specified in CONTRACTS.md for ``POST /api/hf/preflight``.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import psutil
from huggingface_hub import HfApi, hf_hub_download
from tokenizers import Tokenizer

from forge.tokenizer_lab import (
    SAMPLE_EN,
    SAMPLE_RO,
    compute_token_tax_for_tokenizer,
    rate_token_tax,
)

# Architectures supported by llama.cpp convert_hf_to_gguf.py
SUPPORTED_ARCHITECTURES = {
    "Qwen2ForCausalLM",
    "Qwen3ForCausalLM",
    "LlamaForCausalLM",
    "MistralForCausalLM",
    "MixtralForCausalLM",
    "GemmaForCausalLM",
    "Gemma2ForCausalLM",
    "Gemma3ForCausalLM",
    "Phi3ForCausalLM",
    "PhiForCausalLM",
    "InternLM2ForCausalLM",
    "CohereForCausalLM",
    "Starcoder2ForCausalLM",
    "DeepseekV2ForCausalLM",
    "Olmo2ForCausalLM",
}

SOVEREIGN_LICENSES = {
    "apache-2.0",
    "mit",
    "bsd-3-clause",
    "bsd-2-clause",
    "isc",
    "cc-by-4.0",
    "cc0-1.0",
}

# Approximate effective bits per weight (including small metadata/non-quantized tensor overhead)
QUANT_BPW = {
    "IQ2_M": 2.95,
    "IQ3_XXS": 3.35,
    "IQ3_M": 3.90,
    "Q4_K_M": 4.85,
}


def _extract_license(card_data: Any, tags: list[str] | None) -> str:
    if card_data is not None:
        lic = getattr(card_data, "license", None)
        if not lic and isinstance(card_data, dict):
            lic = card_data.get("license")
        if isinstance(lic, str) and lic.strip():
            return lic.strip()
        if isinstance(lic, list) and lic:
            return str(lic[0]).strip()
    if tags:
        for tag in tags:
            if tag.startswith("license:"):
                return tag.split(":", 1)[1].strip()
    return "unknown"


def _classify_sovereignty(license_str: str, gated: bool) -> str:
    if gated:
        return "gated"
    low = license_str.lower()
    if low in SOVEREIGN_LICENSES or any(tok in low for tok in ("apache-2", "mit", "bsd-")):
        return "sovereign"
    if low in ("unknown", ""):
        return "unknown"
    return "gated"


def _estimate_params_b(model_info: Any, config: dict[str, Any] | None) -> float:
    safetensors_info = getattr(model_info, "safetensors", None)
    if safetensors_info is not None:
        total = getattr(safetensors_info, "total", None)
        if total is None and isinstance(safetensors_info, dict):
            total = safetensors_info.get("total")
        if isinstance(total, (int, float)) and total > 0:
            return round(float(total) / 1e9, 2)

    if config:
        h = config.get("hidden_size") or config.get("n_embd") or 0
        layers = config.get("num_hidden_layers") or config.get("n_layer") or 0
        inter = config.get("intermediate_size") or (h * 4 if h else 0)
        vocab = config.get("vocab_size") or 0
        kv_heads = config.get("num_key_value_heads") or config.get("num_attention_heads") or 1
        heads = config.get("num_attention_heads") or 1
        if h and layers and vocab:
            kv_ratio = kv_heads / max(heads, 1)
            attn_params = h * h * (2.0 + 2.0 * kv_ratio)
            mlp_params = 3.0 * h * inter
            tied = bool(config.get("tie_word_embeddings", False))
            emb_params = vocab * h * (1.0 if tied else 2.0)
            total_est = layers * (attn_params + mlp_params) + emb_params
            return round(total_est / 1e9, 2)
    return 0.0


def _empty_result(repo_id: str, warning: str, gated: bool = False) -> dict[str, Any]:
    return {
        "repo_id": repo_id,
        "supported": False,
        "architecture": "unknown",
        "license": "unknown",
        "sovereignty_tier": "gated" if gated else "unknown",
        "gated": gated,
        "params_b": 0.0,
        "est_f16_gb": 0.0,
        "est_quant_gb": {k: 0.0 for k in QUANT_BPW},
        "fits_local_ram": False,
        "ro_token_tax": {
            "en_tokens": 0,
            "ro_tokens": 0,
            "ro_words": 0,
            "fertility_ratio": 0.0,
            "inflation_pct": 0.0,
            "rating": "poor",
        },
        "warning": warning,
    }


def preflight_model(repo_id: str, hf_token: str | None = None) -> dict[str, Any]:
    """Inspect a Hugging Face repo without downloading model weights."""
    repo_id = repo_id.strip()
    if not repo_id or "/" not in repo_id:
        return _empty_result(
            repo_id,
            "Invalid Hugging Face repository ID. Expected format 'owner/model-name'.",
        )

    api = HfApi(token=hf_token)
    try:
        info = api.model_info(repo_id, token=hf_token)
    except Exception as exc:  # noqa: BLE001
        msg = str(exc)
        is_gated = "401" in msg or "403" in msg or "gated" in msg.lower()
        return _empty_result(
            repo_id,
            f"Could not access repository '{repo_id}': {msg}",
            gated=is_gated,
        )

    gated = bool(getattr(info, "gated", False))
    license_str = _extract_license(getattr(info, "card_data", None), getattr(info, "tags", None))
    sovereignty_tier = _classify_sovereignty(license_str, gated)

    config: dict[str, Any] | None = None
    architecture = "unknown"
    warning_parts: list[str] = []

    try:
        cfg_path = hf_hub_download(
            repo_id=repo_id,
            filename="config.json",
            token=hf_token,
        )
        config = json.loads(Path(cfg_path).read_text(encoding="utf-8"))
        archs = config.get("architectures") or []
        if archs:
            architecture = str(archs[0])
        elif config.get("model_type"):
            architecture = str(config["model_type"])
    except Exception as exc:  # noqa: BLE001
        warning_parts.append(f"Could not fetch config.json: {exc}")

    supported = architecture in SUPPORTED_ARCHITECTURES
    if not supported and architecture != "unknown":
        warning_parts.append(f"Architecture '{architecture}' is not in the verified GGUF allowlist.")
    if gated:
        warning_parts.append("Repository is gated and requires an authorized Hugging Face token.")

    params_b = _estimate_params_b(info, config)
    est_f16_gb = round(params_b * 2.0, 2) if params_b > 0 else 0.0
    est_quant_gb = {
        qname: round(params_b * bpw / 8.0, 2) if params_b > 0 else 0.0
        for qname, bpw in QUANT_BPW.items()
    }

    ram_total_gb = psutil.virtual_memory().total / (1024**3)
    # Check whether the standard Q4_K_M / IQ3_XXS compiled artifact fits comfortably (< 75% RAM)
    fits_local_ram = params_b > 0 and (est_quant_gb["Q4_K_M"] + 0.8) <= (ram_total_gb * 0.75)

    ro_token_tax = {
        "en_tokens": 0,
        "ro_tokens": 0,
        "ro_words": 0,
        "fertility_ratio": 0.0,
        "inflation_pct": 0.0,
        "rating": "poor",
    }
    try:
        tok_path = hf_hub_download(
            repo_id=repo_id,
            filename="tokenizer.json",
            token=hf_token,
        )
        tok = Tokenizer.from_file(tok_path)
        stats = compute_token_tax_for_tokenizer(tok, SAMPLE_RO, SAMPLE_EN)
        inflation = float(stats["inflation_pct"] or 0.0)
        fertility = float(stats["ro_fertility"])
        ro_token_tax = {
            "en_tokens": int(stats["en_tokens"] or 0),
            "ro_tokens": int(stats["ro_tokens"]),
            "ro_words": int(stats["ro_words"]),
            "fertility_ratio": fertility,
            "inflation_pct": inflation,
            "rating": rate_token_tax(inflation, fertility),
        }
    except Exception as exc:  # noqa: BLE001
        warning_parts.append(f"Could not evaluate tokenizer.json: {exc}")

    return {
        "repo_id": repo_id,
        "supported": supported,
        "architecture": architecture,
        "license": license_str,
        "sovereignty_tier": sovereignty_tier,
        "gated": gated,
        "params_b": params_b,
        "est_f16_gb": est_f16_gb,
        "est_quant_gb": est_quant_gb,
        "fits_local_ram": fits_local_ram,
        "ro_token_tax": ro_token_tax,
        "warning": " | ".join(warning_parts) if warning_parts else None,
    }


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python -m forge.hf_preflight <owner/repo>", file=sys.stderr)
        sys.exit(2)
    result = preflight_model(sys.argv[1])
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
