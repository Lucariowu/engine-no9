"""Multi-level quantization sweep on Qwen2.5-3B-Instruct (RX 6800S Vulkan).

Compares 5 exact byte-matched compression tiers:
  - IQ2_XXS (~1080 MiB): en_baseline vs ro_full
  - IQ2_M   (1314 MiB):  uncalibrated vs en_baseline vs ro_full
  - IQ3_XXS (1440 MiB):  uncalibrated vs en_baseline vs ro_full
  - IQ3_M   (~1620 MiB): en_baseline vs ro_full
  - Q4_K_M  (~1850 MiB): en_baseline vs ro_full

Reuses cached F16 KLD bases and existing artifacts/*.gguf files; temporary sweep
GGUFs are stored under work/sweep/ (gitignored).
Writes ``bench/sweep_quant_levels.json``.
"""

from __future__ import annotations

import json
import math
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bench.run_benchmarks import (
    ARTIFACTS_DIR,
    BENCH_DIR,
    CTX_SIZE,
    F16_MODEL,
    PPL_CHUNKS,
    WORK_DIR,
    _run_ppl_kld,
)
from forge.corpus_builder import CORPUS_DIR
from forge.device import detect_gpu_device, find_llama_bin, get_llama_device_args
from forge.quantizer import quantize_model

SWEEP_DIR = WORK_DIR / "sweep"
SWEEP_OUT = BENCH_DIR / "sweep_quant_levels.json"
PARAMS_COUNT = 3.09e9

# (tier_name, base_quant, target_bytes_str, uncal_quant, reuse_en, reuse_ro)
TIERS = [
    ("IQ2_XXS", "IQ2_XXS", "1132462080", None, None, None),
    (
        "IQ2_M",
        "IQ2_M",
        "1378186560",
        "Q2_K",
        ARTIFACTS_DIR / "qwen25-3b-en-iq2m.gguf",
        ARTIFACTS_DIR / "qwen25-3b-ro-dyn-iq2m.gguf",
    ),
    (
        "IQ3_XXS",
        "IQ3_XXS",
        "1509672256",
        "Q3_K_S",
        ARTIFACTS_DIR / "qwen25-3b-en-iq3xxs.gguf",
        ARTIFACTS_DIR / "qwen25-3b-ro-dyn-iq3xxs.gguf",
    ),
    ("IQ3_M", "IQ3_M", "1698693120", None, None, None),
    ("Q4_K_M", "Q4_K_M", "1939865600", None, None, None),
]


def _ensure_gguf(
    out_path: Path,
    base_quant: str,
    imatrix_path: Path | None,
    target_size: str | None,
) -> Path:
    if out_path.is_file() and out_path.stat().st_size > 200_000_000:
        print(f"[skip] Reusing {out_path.name} ({out_path.stat().st_size / (1024**2):.2f} MiB)")
        return out_path
    print(f"[sweep-quant] Building {out_path.name} ({base_quant}, imat={imatrix_path.name if imatrix_path else 'NONE'}, target={target_size})...")
    t0 = time.monotonic()
    quantize_model(
        F16_MODEL,
        out_path,
        imatrix_path=imatrix_path,
        quant_type=base_quant,
        target_size=target_size,
        write_modelfile=False,
    )
    print(f"[sweep-quant] {out_path.name} done in {time.monotonic() - t0:.1f}s ({out_path.stat().st_size / (1024**2):.2f} MiB)")
    return out_path


def run_sweep() -> dict[str, Any]:
    SWEEP_DIR.mkdir(parents=True, exist_ok=True)
    en_imat = WORK_DIR / "qwen25_3b_en.imatrix"
    ro_imat = WORK_DIR / "qwen25_3b_ro_full.imatrix"
    kld_gen = WORK_DIR / "f16_ro_general.kld"
    kld_leg = WORK_DIR / "f16_ro_legal.kld"

    for p in (F16_MODEL, en_imat, ro_imat, kld_gen, kld_leg):
        if not p.is_file():
            raise FileNotFoundError(f"Missing required cached file: {p}")

    dev_args = get_llama_device_args(detect_gpu_device(), ngl=99)
    print(f"Running 5-tier quantization sweep on {dev_args}...")

    points: list[dict[str, Any]] = []
    tier_summaries: list[dict[str, Any]] = []

    for tier, base_q, target_bytes, uncal_quant, reuse_en, reuse_ro in TIERS:
        print(f"\n=== Tier {tier} (target={int(target_bytes) / (1024**2):.1f} MiB) ===")
        candidates: list[tuple[str, Path]] = []

        if uncal_quant:
            # Pure uncalibrated k-quant (no imatrix — what standard Ollama/HF downloads use!)
            uncal_path = SWEEP_DIR / f"qwen25-3b-uncal-{uncal_quant.lower()}.gguf"
            _ensure_gguf(uncal_path, uncal_quant, None, None)
            candidates.append(("uncalibrated", uncal_path))

        en_path = reuse_en if (reuse_en and reuse_en.is_file()) else SWEEP_DIR / f"qwen25-3b-en-{tier.lower()}.gguf"
        _ensure_gguf(en_path, base_q, en_imat, target_bytes)
        candidates.append(("en_baseline", en_path))

        ro_path = reuse_ro if (reuse_ro and reuse_ro.is_file()) else SWEEP_DIR / f"qwen25-3b-ro-{tier.lower()}.gguf"
        _ensure_gguf(ro_path, base_q, ro_imat, target_bytes)
        candidates.append(("ro_full", ro_path))

        tier_pts: dict[str, dict[str, Any]] = {}
        for cal, gguf_path in candidates:
            size_bytes = gguf_path.stat().st_size
            size_mb = round(size_bytes / (1024**2), 2)
            bpw = round(size_bytes * 8.0 / PARAMS_COUNT, 2)
            gen_ppl, gen_kld = _run_ppl_kld(gguf_path, CORPUS_DIR / "eval_ro_general.txt", kld_gen, dev_args)
            leg_ppl, leg_kld = _run_ppl_kld(gguf_path, CORPUS_DIR / "eval_ro_legal.txt", kld_leg, dev_args)
            pt = {
                "quant_tier": tier,
                "calibration": cal,
                "size_mb": size_mb,
                "bpw_approx": bpw,
                "general_ppl": round(gen_ppl, 4),
                "general_kld": round(gen_kld, 6),
                "legal_ppl": round(leg_ppl, 4),
                "legal_kld": round(leg_kld, 6),
                "avg_ppl": round((gen_ppl + leg_ppl) / 2.0, 4),
                "avg_kld": round((gen_kld + leg_kld) / 2.0, 6),
            }
            for k in ("size_mb", "bpw_approx", "general_ppl", "general_kld", "legal_ppl", "legal_kld", "avg_ppl", "avg_kld"):
                if not math.isfinite(pt[k]):
                    raise RuntimeError(f"Non-finite value in {tier}/{cal}/{k}: {pt[k]}")
            points.append(pt)
            tier_pts[cal] = pt

        summary: dict[str, Any] = {
            "quant_tier": tier,
            "size_mb": tier_pts["ro_full"]["size_mb"],
            "bpw_approx": tier_pts["ro_full"]["bpw_approx"],
            "ro_avg_kld": tier_pts["ro_full"]["avg_kld"],
            "en_avg_kld": tier_pts["en_baseline"]["avg_kld"],
            "kld_reduction_vs_en_pct": round(
                (tier_pts["en_baseline"]["avg_kld"] - tier_pts["ro_full"]["avg_kld"])
                / max(tier_pts["en_baseline"]["avg_kld"], 1e-9)
                * 100.0,
                1,
            ),
            "legal_kld_reduction_vs_en_pct": round(
                (tier_pts["en_baseline"]["legal_kld"] - tier_pts["ro_full"]["legal_kld"])
                / max(tier_pts["en_baseline"]["legal_kld"], 1e-9)
                * 100.0,
                1,
            ),
        }
        if "uncalibrated" in tier_pts:
            summary["uncal_avg_kld"] = tier_pts["uncalibrated"]["avg_kld"]
            summary["uncal_size_mb"] = tier_pts["uncalibrated"]["size_mb"]
            summary["kld_reduction_vs_uncal_pct"] = round(
                (tier_pts["uncalibrated"]["avg_kld"] - tier_pts["ro_full"]["avg_kld"])
                / max(tier_pts["uncalibrated"]["avg_kld"], 1e-9)
                * 100.0,
                1,
            )
        tier_summaries.append(summary)

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "model": "Qwen/Qwen2.5-3B-Instruct",
        "eval_tokens_per_corpus": PPL_CHUNKS * CTX_SIZE,
        "points": points,
        "tier_summaries": tier_summaries,
    }
    SWEEP_OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"\nSaved sweep results ({len(points)} measured points) -> {SWEEP_OUT}")
    return payload


if __name__ == "__main__":
    run_sweep()
