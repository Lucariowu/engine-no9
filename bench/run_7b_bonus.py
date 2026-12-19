"""Milestone 6 (Bonus): Sovereign Qwen2.5-7B-Instruct RO-Quant scaling benchmark.

Compiles 3 Apache-2.0 Qwen2.5-7B-Instruct variants from Q8_0 source:
  1. qwen25-7b-ro-dyn-iq3xxs.gguf (3.00 GiB exact byte-matched, ro_full imatrix)
  2. qwen25-7b-en-iq3xxs.gguf     (3.00 GiB exact byte-matched, en_baseline imatrix)
  3. qwen25-7b-ro-q4km.gguf       (flagship Q4_K_M demo model, ro_full imatrix)

Evaluates all 3 with real llama-perplexity KL-divergence (vs Q8_0 reference logits)
and the exact same 30-item Moldovan QA + legal + tool-calling suite as Qwen2.5-3B,
then idempotently appends them to ``bench/results.json``.
"""

from __future__ import annotations

import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bench.run_benchmarks import (
    ARTIFACTS_DIR,
    RESULTS_OUT,
    _eval_qa_and_speed,
    _run_ppl_kld,
)
from forge.corpus_builder import CORPUS_DIR
from forge.device import REPO_ROOT, detect_gpu_device, find_llama_bin, get_llama_device_args
from forge.quantizer import compute_imatrix, quantize_model

BASE_MODEL_7B = "Qwen/Qwen2.5-7B-Instruct"
WORK_DIR = REPO_ROOT / "work"
SRC_Q8_GGUF = WORK_DIR / "qwen25-7b-q8_0.gguf"

# 8.1 GB Q8_0 source uses partial offload (-ngl 22) to stay safely inside 8 GB RX 6800S VRAM
SRC_NGL = 22
# Compiled IQ3_XXS (~3.0 GiB) & Q4_K_M (~4.4 GiB) fit 100% inside 8 GB RX 6800S VRAM
EVAL_NGL = 99

IMATRIX_CHUNKS = 45
PPL_CHUNKS = 12
CTX_SIZE = 512
TARGET_3G_BYTES = "3221225472"  # Exact 3.00 GiB (3072.0 MiB) school-PC budget


def _ensure_imatrix(
    label: str,
    corpus_path: Path,
    out_path: Path,
    parse_special: bool = False,
) -> Path:
    if out_path.is_file() and out_path.stat().st_size > 100_000:
        print(f"[skip] Reusing 7B imatrix for {label}: {out_path}")
        return out_path
    print(f"[7b-imatrix] Computing {label} ({IMATRIX_CHUNKS} chunks, -ngl {SRC_NGL})...")
    t0 = time.monotonic()
    compute_imatrix(
        SRC_Q8_GGUF,
        corpus_path,
        out_path,
        chunks=IMATRIX_CHUNKS,
        ctx_size=CTX_SIZE,
        ngl=SRC_NGL,
        process_output=True,
        parse_special=parse_special,
        log_cb=print,
    )
    print(f"[7b-imatrix] {label} done in {time.monotonic() - t0:.1f}s")
    return out_path


def _ensure_q8_kld_base(corpus_path: Path, out_kld: Path, dev_args: list[str]) -> None:
    if out_kld.is_file() and out_kld.stat().st_size > 1_000_000:
        print(f"[skip] Reusing 7B Q8 KLD base: {out_kld} ({out_kld.stat().st_size / (1024**2):.1f} MiB)")
        return
    ppl_bin = find_llama_bin("llama-perplexity")
    if ppl_bin is None:
        raise FileNotFoundError("llama-perplexity not found")
    cmd = [
        str(ppl_bin),
        "-m",
        str(SRC_Q8_GGUF),
        "-f",
        str(corpus_path),
        "--kl-divergence-base",
        str(out_kld),
        "--chunks",
        str(PPL_CHUNKS),
        "--ctx-size",
        str(CTX_SIZE),
        *dev_args,
    ]
    print(f"[7b-kld-base] Computing Q8_0 reference logits for {corpus_path.name} ({PPL_CHUNKS} chunks)...")
    t0 = time.monotonic()
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800, check=False)
    if proc.returncode != 0 or not out_kld.is_file():
        tail = (proc.stderr or proc.stdout or "")[-2000:]
        raise RuntimeError(f"7B Q8_0 KLD base failed (exit {proc.returncode}):\n{tail}")
    print(f"[7b-kld-base] {out_kld.name} done in {time.monotonic() - t0:.1f}s")


def _compile_variant(
    model_id: str,
    imatrix_path: Path,
    quant_type: str,
    target_size: str | None = None,
) -> Path:
    out_gguf = ARTIFACTS_DIR / f"{model_id}.gguf"
    if out_gguf.is_file() and out_gguf.stat().st_size > 500_000_000:
        print(f"[skip] Reusing existing 7B artifact: {out_gguf} ({out_gguf.stat().st_size / (1024**2):.1f} MiB)")
        return out_gguf
    print(f"[7b-quantize] Compiling {out_gguf.name} ({quant_type}, target_size={target_size})...")
    t0 = time.monotonic()
    quantize_model(
        SRC_Q8_GGUF,
        out_gguf,
        imatrix_path=imatrix_path,
        quant_type=quant_type,
        target_size=target_size,
        allow_requantize=True,
        write_modelfile=True,
        log_cb=print,
    )
    print(f"[7b-quantize] {out_gguf.name} done in {time.monotonic() - t0:.1f}s")
    return out_gguf


def _run_ppl_kld_chunks(gguf_path: Path, corpus_path: Path, base_kld: Path, dev_args: list[str]) -> tuple[float, float]:
    # Reuse bench.run_benchmarks parser with PPL_CHUNKS=12 matching the Q8_0 reference base
    import bench.run_benchmarks as rb

    orig_chunks = rb.PPL_CHUNKS
    rb.PPL_CHUNKS = PPL_CHUNKS
    try:
        return _run_ppl_kld(gguf_path, corpus_path, base_kld, dev_args)
    finally:
        rb.PPL_CHUNKS = orig_chunks


def run_7b_bonus() -> dict[str, Any]:
    if not SRC_Q8_GGUF.is_file() or SRC_Q8_GGUF.stat().st_size < 7_000_000_000:
        raise FileNotFoundError(f"Expected 7B Q8_0 GGUF at {SRC_Q8_GGUF}")

    device = detect_gpu_device()
    src_dev_args = get_llama_device_args(device, ngl=SRC_NGL)
    eval_dev_args = get_llama_device_args(device, ngl=EVAL_NGL)
    print(f"7B Source device args: {src_dev_args} | Eval device args: {eval_dev_args}")

    # 1. Importance matrices
    en_imat = _ensure_imatrix("en_baseline", CORPUS_DIR / "cal_en.txt", WORK_DIR / "qwen25_7b_en.imatrix")
    ro_imat = _ensure_imatrix(
        "ro_full", CORPUS_DIR / "cal_ro_full.txt", WORK_DIR / "qwen25_7b_ro_full.imatrix", parse_special=True
    )

    # 2. Compile 3 variants
    specs = [
        (
            "qwen25-7b-ro-dyn-iq3xxs",
            "Qwen2.5-7B RO-Full Dynamic IQ3_XXS (3.0 GB)",
            "ro_full",
            "IQ3_XXS-RO-Dyn",
            ro_imat,
            "IQ3_XXS",
            TARGET_3G_BYTES,
        ),
        (
            "qwen25-7b-en-iq3xxs",
            "Qwen2.5-7B EN Baseline IQ3_XXS (3.0 GB Matched)",
            "en_baseline",
            "IQ3_XXS-EN-Matched",
            en_imat,
            "IQ3_XXS",
            TARGET_3G_BYTES,
        ),
        (
            "qwen25-7b-ro-q4km",
            "Qwen2.5-7B RO-Full Q4_K_M (Demo Flagship)",
            "ro_full",
            "Q4_K_M-RO-Cal",
            ro_imat,
            "Q4_K_M",
            None,
        ),
    ]
    compiled: list[tuple[tuple[Any, ...], Path]] = []
    for spec in specs:
        mid, _, _, _, imat, qtype, tsize = spec
        path = _compile_variant(mid, imat, qtype, target_size=tsize)
        compiled.append((spec, path))

    # 3. Reference logits
    kld_gen = WORK_DIR / "q8_7b_ro_general.kld"
    kld_leg = WORK_DIR / "q8_7b_ro_legal.kld"
    _ensure_q8_kld_base(CORPUS_DIR / "eval_ro_general.txt", kld_gen, src_dev_args)
    _ensure_q8_kld_base(CORPUS_DIR / "eval_ro_legal.txt", kld_leg, src_dev_args)

    # 4. Evaluate all 3
    qa_items = json.loads((CORPUS_DIR / "eval_qa_md_30.json").read_text(encoding="utf-8"))
    new_rows: list[dict[str, Any]] = []
    for (mid, name, cal, qlabel, _, _, _), gguf_path in compiled:
        size_mb = round(gguf_path.stat().st_size / (1024**2), 2)
        print(f"\n=== Evaluating 7B {mid} ({size_mb:.2f} MiB) ===")
        gen_ppl, gen_kld = _run_ppl_kld_chunks(gguf_path, CORPUS_DIR / "eval_ro_general.txt", kld_gen, eval_dev_args)
        leg_ppl, leg_kld = _run_ppl_kld_chunks(gguf_path, CORPUS_DIR / "eval_ro_legal.txt", kld_leg, eval_dev_args)
        eval_stats = _eval_qa_and_speed(gguf_path, qa_items, eval_dev_args)
        row = {
            "id": mid,
            "name": name,
            "base_model": BASE_MODEL_7B,
            "calibration": cal,
            "quant_type": qlabel,
            "file_path": f"artifacts/{gguf_path.name}",
            "size_mb": size_mb,
            "ram_mb": eval_stats["ram_mb"],
            "ppl_ro": round((gen_ppl + leg_ppl) / 2.0, 4),
            "kl_div_ro": round((gen_kld + leg_kld) / 2.0, 6),
            "ro_words_per_sec": eval_stats["ro_words_per_sec"],
            "qa_accuracy_pct": eval_stats["qa_accuracy_pct"],
            "tool_accuracy_pct": eval_stats["tool_accuracy_pct"],
        }
        new_rows.append(row)

    # 5. Merge idempotently into bench/results.json
    results = json.loads(RESULTS_OUT.read_text(encoding="utf-8"))
    new_ids = {r["id"] for r in new_rows}
    kept = [m for m in results["models"] if m["id"] not in new_ids]
    results["models"] = kept + new_rows
    results["generated_at"] = datetime.now(timezone.utc).isoformat()
    RESULTS_OUT.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(f"\nAppended {len(new_rows)} 7B results into {RESULTS_OUT} (total models: {len(results['models'])})")
    return results


if __name__ == "__main__":
    run_7b_bonus()
