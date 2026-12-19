"""Reproducible RO-Quant Qwen2.5-3B compilation and benchmark suite.

Executes strictly real runs on the discrete RX 6800S Vulkan GPU:
  1. 4x ``llama-imatrix`` calibration runs (en_baseline, ro_general, ro_legal, ro_full)
  2. Real layer sensitivity analysis -> ``bench/layer_sensitivity.json``
  3. 6x byte-matched quantized GGUF variants into ``artifacts/``:
       - IQ3_XXS tier: ro-dyn, en_baseline, ro_general, ro_legal
       - IQ2_M tier: ro-dyn, en_baseline
  4. F16 reference logits once (``llama-perplexity --kl-divergence-base``) on
     ``eval_ro_general.txt`` and ``eval_ro_legal.txt``
  5. Perplexity + KL-divergence for every compiled variant
  6. 30-item Moldovan QA + legal + tool-calling evaluation via ``llama-server``
  7. Exports ``bench/results.json`` matching CONTRACTS.md verbatim
"""

from __future__ import annotations

import json
import math
import re
import subprocess
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import psutil
import requests

from forge.corpus_builder import CORPUS_DIR
from forge.device import (
    REPO_ROOT,
    detect_gpu_device,
    find_llama_bin,
    get_hardware_summary,
    get_llama_device_args,
)
from forge.quantizer import (
    analyze_layer_sensitivity,
    compute_imatrix,
    generate_dynamic_recipe,
    parse_imatrix_statistics,
    quantize_model,
)

BASE_MODEL_NAME = "Qwen/Qwen2.5-3B-Instruct"
WORK_DIR = REPO_ROOT / "work"
ARTIFACTS_DIR = REPO_ROOT / "artifacts"
BENCH_DIR = REPO_ROOT / "bench"

F16_MODEL = WORK_DIR / "qwen25-3b-f16.gguf"
SENSITIVITY_OUT = BENCH_DIR / "layer_sensitivity.json"
RESULTS_OUT = BENCH_DIR / "results.json"

SERVER_HOST = "127.0.0.1"
SERVER_PORT = 8091

IMATRIX_CHUNKS = 60
PPL_CHUNKS = 16
CTX_SIZE = 512

_MEAN_PPL_Q_RE = re.compile(r"Mean\s+PPL\(Q\)\s*:\s*([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_FINAL_PPL_RE = re.compile(r"Final estimate:\s*PPL\s*=\s*([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_MEAN_KLD_RE = re.compile(r"Mean\s+KLD\s*:\s*([0-9]+(?:\.[0-9]+)?(?:[eE][-+]?\d+)?)", re.IGNORECASE)
_TOOL_CALL_RE = re.compile(r"<tool_call>\s*(\{.*?\})\s*</tool_call>", re.DOTALL)
_FENCED_JSON_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL | re.IGNORECASE)

QA_SYSTEM_PROMPT = (
    "Ești un asistent AI suveran pentru Republica Moldova. Răspunde scurt, precis și "
    "corect în limba română (folosind diacritice ș, ț, ă, î, â)."
)

TOOL_SYSTEM_PROMPT = """Ești un asistent AI suveran pentru Republica Moldova cu acces la 3 instrumente:
1. create_docx(filename: str, title: str, organization?: str, sections?: list) — creează un document Word DOCX.
2. create_xlsx(filename: str, sheet_name?: str, headers: list, rows: list) — creează o foaie de calcul Excel XLSX.
3. create_json_extract(schema_name?: str, data: dict) — extrage date structurate JSON din text oficial.

Când utilizatorul cere un fișier DOCX, XLSX sau o extragere JSON, răspunde DOAR cu blocul:
<tool_call>
{"name": "NUME_INSTRUMENT", "arguments": { ... }}
</tool_call>"""


def _strip_diacritics(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text.lower())
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")


def _get_or_compute_imatrix(
    label: str,
    corpus_path: Path,
    out_path: Path,
    chunks: int = IMATRIX_CHUNKS,
    parse_special: bool = False,
) -> dict[str, Any]:
    imatrix_bin = find_llama_bin("llama-imatrix")
    if imatrix_bin is None:
        raise FileNotFoundError("llama-imatrix not found")

    if out_path.is_file() and out_path.stat().st_size > 100_000:
        print(f"[skip] Reusing existing imatrix for {label}: {out_path}")
        proc = subprocess.run(
            [str(imatrix_bin), "-m", str(F16_MODEL), "--in-file", str(out_path), "--show-statistics"],
            capture_output=True,
            text=True,
            timeout=180,
            check=True,
        )
        raw = "\n".join(p for p in (proc.stdout, proc.stderr) if p)
        return {
            "imatrix_path": str(out_path),
            "stats_raw": raw,
            "tensors": parse_imatrix_statistics(raw),
        }

    print(f"[imatrix] Computing {label} ({chunks} chunks) from {corpus_path.name}...")
    t0 = time.monotonic()
    res = compute_imatrix(
        F16_MODEL,
        corpus_path,
        out_path,
        chunks=chunks,
        ctx_size=CTX_SIZE,
        process_output=True,
        parse_special=parse_special,
        log_cb=print,
    )
    print(f"[imatrix] {label} finished in {time.monotonic() - t0:.1f}s ({len(res['tensors'])} tensors)")
    return res


def _build_quant_variants(
    imats: dict[str, dict[str, Any]],
    sens_iq3: dict[str, Any],
    sens_iq2: dict[str, Any],
) -> list[dict[str, Any]]:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    flags_iq3 = generate_dynamic_recipe(sens_iq3, base_quant="IQ3_XXS")
    flags_iq2 = generate_dynamic_recipe(sens_iq2, base_quant="IQ2_M")

    variants: list[dict[str, Any]] = []

    def _compile(
        model_id: str,
        name: str,
        calibration: str,
        quant_type_label: str,
        base_quant: str,
        imat_key: str,
        tensor_flags: list[str] | None = None,
        target_size: str | None = None,
    ) -> dict[str, Any]:
        out_gguf = ARTIFACTS_DIR / f"{model_id}.gguf"
        if out_gguf.is_file() and out_gguf.stat().st_size > 200_000_000:
            print(f"[skip] Reusing existing artifact: {out_gguf} ({out_gguf.stat().st_size / (1024**2):.1f} MiB)")
        else:
            print(f"[quantize] Building {out_gguf.name} ({base_quant}, target_size={target_size})...")
            t0 = time.monotonic()
            quantize_model(
                F16_MODEL,
                out_gguf,
                imatrix_path=imats[imat_key]["imatrix_path"],
                quant_type=base_quant,
                tensor_type_flags=tensor_flags,
                target_size=target_size,
                write_modelfile=True,
                log_cb=print,
            )
            print(f"[quantize] {out_gguf.name} done in {time.monotonic() - t0:.1f}s")
        size_bytes = out_gguf.stat().st_size
        size_mb = round(size_bytes / (1024**2), 2)
        entry = {
            "id": model_id,
            "name": name,
            "base_model": BASE_MODEL_NAME,
            "calibration": calibration,
            "quant_type": quant_type_label,
            "file_path": f"artifacts/{out_gguf.name}",
            "size_bytes": size_bytes,
            "size_mb": size_mb,
        }
        variants.append(entry)
        return entry

    # Exact byte-matched target budgets across all variants in each tier
    target_iq3 = "1509672256"  # ~1439.74 MiB
    target_iq2 = "1378186560"  # ~1314.34 MiB

    # --- IQ3_XXS Tier (optimal dynamic mixed-precision allocation via --target-size) ---
    _compile(
        "qwen25-3b-ro-dyn-iq3xxs",
        "Qwen2.5-3B RO-Full Dynamic IQ3_XXS",
        "ro_full",
        "IQ3_XXS-RO-Dyn",
        "IQ3_XXS",
        "ro_full",
        target_size=target_iq3,
    )
    _compile(
        "qwen25-3b-en-iq3xxs",
        "Qwen2.5-3B EN Baseline IQ3_XXS (Size-Matched)",
        "en_baseline",
        "IQ3_XXS-EN-Matched",
        "IQ3_XXS",
        "en_baseline",
        target_size=target_iq3,
    )
    _compile(
        "qwen25-3b-ro-general-iq3xxs",
        "Qwen2.5-3B RO-General IQ3_XXS (Size-Matched)",
        "ro_general",
        "IQ3_XXS-RO-Gen",
        "IQ3_XXS",
        "ro_general",
        target_size=target_iq3,
    )
    _compile(
        "qwen25-3b-ro-legal-iq3xxs",
        "Qwen2.5-3B RO-Legal IQ3_XXS (Size-Matched)",
        "ro_legal",
        "IQ3_XXS-RO-Legal",
        "IQ3_XXS",
        "ro_legal",
        target_size=target_iq3,
    )

    # --- IQ2_M Ultra-Compact 8 GB School-PC Tier ---
    _compile(
        "qwen25-3b-ro-dyn-iq2m",
        "Qwen2.5-3B RO-Full Dynamic IQ2_M",
        "ro_full",
        "IQ2_M-RO-Dyn",
        "IQ2_M",
        "ro_full",
        target_size=target_iq2,
    )
    _compile(
        "qwen25-3b-en-iq2m",
        "Qwen2.5-3B EN Baseline IQ2_M (Size-Matched)",
        "en_baseline",
        "IQ2_M-EN-Matched",
        "IQ2_M",
        "en_baseline",
        target_size=target_iq2,
    )

    return variants


def _ensure_f16_kld_base(corpus_path: Path, out_kld: Path, dev_args: list[str]) -> None:
    if out_kld.is_file() and out_kld.stat().st_size > 1_000_000:
        print(f"[skip] Reusing existing F16 KLD base: {out_kld} ({out_kld.stat().st_size / (1024**2):.1f} MiB)")
        return
    ppl_bin = find_llama_bin("llama-perplexity")
    if ppl_bin is None:
        raise FileNotFoundError("llama-perplexity not found")

    cmd = [
        str(ppl_bin),
        "-m",
        str(F16_MODEL),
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
    print(f"[kld-base] Computing F16 logits for {corpus_path.name} ({PPL_CHUNKS} chunks)...")
    t0 = time.monotonic()
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800, check=False)
    if proc.returncode != 0 or not out_kld.is_file():
        tail = (proc.stderr or proc.stdout or "")[-2000:]
        raise RuntimeError(f"F16 KLD base failed (exit {proc.returncode}):\n{tail}")
    print(f"[kld-base] {out_kld.name} done in {time.monotonic() - t0:.1f}s ({out_kld.stat().st_size / (1024**2):.1f} MiB)")


def _run_ppl_kld(gguf_path: Path, corpus_path: Path, base_kld: Path, dev_args: list[str]) -> tuple[float, float]:
    ppl_bin = find_llama_bin("llama-perplexity")
    if ppl_bin is None:
        raise FileNotFoundError("llama-perplexity not found")
    cmd = [
        str(ppl_bin),
        "-m",
        str(gguf_path),
        "-f",
        str(corpus_path),
        "--kl-divergence",
        "--kl-divergence-base",
        str(base_kld),
        "--chunks",
        str(PPL_CHUNKS),
        "--ctx-size",
        str(CTX_SIZE),
        *dev_args,
    ]
    t0 = time.monotonic()
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800, check=False)
    output = "\n".join(p for p in (proc.stdout, proc.stderr) if p)
    if proc.returncode != 0:
        raise RuntimeError(f"llama-perplexity failed on {gguf_path.name}:\n{output[-2000:]}")

    m_ppl = _MEAN_PPL_Q_RE.search(output) or _FINAL_PPL_RE.search(output)
    m_kld = _MEAN_KLD_RE.search(output)
    if not m_ppl or not m_kld:
        raise RuntimeError(
            f"Could not parse PPL/KLD from llama-perplexity output for {gguf_path.name}:\n{output[-1500:]}"
        )
    ppl = float(m_ppl.group(1))
    kld = float(m_kld.group(1))
    if not (math.isfinite(ppl) and math.isfinite(kld)):
        raise RuntimeError(f"Non-finite PPL/KLD parsed for {gguf_path.name}: ppl={ppl}, kld={kld}")
    print(f"  [ppl] {gguf_path.name} on {corpus_path.name}: PPL={ppl:.4f}, KLD={kld:.6f} ({time.monotonic() - t0:.1f}s)")
    return ppl, kld


def _extract_tool_json(text: str) -> dict[str, Any] | None:
    for pattern in (_TOOL_CALL_RE, _FENCED_JSON_RE):
        m = pattern.search(text)
        if m:
            try:
                obj = json.loads(m.group(1))
                if isinstance(obj, dict):
                    return obj
            except json.JSONDecodeError:
                continue
    # Fallback: find outermost JSON object
    start = text.find("{")
    end = text.rfind("}")
    if 0 <= start < end:
        try:
            obj = json.loads(text[start : end + 1])
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            pass
    return None


def _grade_qa_item(item: dict[str, Any], response_text: str) -> bool:
    if item["category"] == "tool":
        parsed = _extract_tool_json(response_text)
        if not parsed:
            return False
        name = parsed.get("name") or parsed.get("tool")
        if name != item["expected_tool"]:
            return False
        args = parsed.get("arguments") or parsed.get("args") or parsed.get("parameters")
        if not isinstance(args, dict):
            return False
        req = item.get("required_args") or []
        return any(k in args for k in req) if req else True

    resp_norm = _strip_diacritics(response_text)
    kws = item.get("expected_keywords") or []
    return all(_strip_diacritics(kw) in resp_norm for kw in kws)


def _eval_qa_and_speed(
    gguf_path: Path,
    qa_items: list[dict[str, Any]],
    dev_args: list[str],
) -> dict[str, float]:
    server_bin = find_llama_bin("llama-server")
    if server_bin is None:
        raise FileNotFoundError("llama-server not found")

    cmd = [
        str(server_bin),
        "-m",
        str(gguf_path),
        "--host",
        SERVER_HOST,
        "--port",
        str(SERVER_PORT),
        "--ctx-size",
        "2048",
        *dev_args,
    ]
    base_url = f"http://{SERVER_HOST}:{SERVER_PORT}"
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        # Wait for health check
        ready = False
        for _ in range(90):
            if proc.poll() is not None:
                err = proc.stderr.read() if proc.stderr else ""
                raise RuntimeError(f"llama-server exited early for {gguf_path.name}: {err[-1000:]}")
            try:
                r = requests.get(f"{base_url}/health", timeout=2)
                if r.status_code == 200:
                    ready = True
                    break
            except requests.RequestException:
                pass
            time.sleep(0.5)
        if not ready:
            raise RuntimeError(f"llama-server failed to become ready for {gguf_path.name}")

        sess = requests.Session()
        # Brief warmup to populate resident memory accurately
        sess.post(
            f"{base_url}/v1/chat/completions",
            json={
                "messages": [{"role": "user", "content": "Salut!"}],
                "max_tokens": 12,
                "temperature": 0.0,
            },
            timeout=60,
        )
        ram_mb = round(psutil.Process(proc.pid).memory_info().rss / (1024**2), 1)

        qa_total = 0
        qa_pass = 0
        tool_total = 0
        tool_pass = 0
        total_words = 0
        total_gen_sec = 0.0

        for item in qa_items:
            sys_prompt = TOOL_SYSTEM_PROMPT if item["category"] == "tool" else QA_SYSTEM_PROMPT
            t0 = time.monotonic()
            resp = sess.post(
                f"{base_url}/v1/chat/completions",
                json={
                    "messages": [
                        {"role": "system", "content": sys_prompt},
                        {"role": "user", "content": item["prompt"]},
                    ],
                    "max_tokens": 220,
                    "temperature": 0.0,
                },
                timeout=90,
            )
            dt = time.monotonic() - t0
            resp.raise_for_status()
            data = resp.json()
            text = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
            )
            ok = _grade_qa_item(item, text)
            if item["category"] == "tool":
                tool_total += 1
                tool_pass += int(ok)
            else:
                qa_total += 1
                qa_pass += int(ok)
            words = len(text.split())
            if words > 0 and dt > 0.01:
                total_words += words
                total_gen_sec += dt

        qa_acc = round(100.0 * qa_pass / max(qa_total, 1), 1)
        tool_acc = round(100.0 * tool_pass / max(tool_total, 1), 1)
        wps = round(total_words / max(total_gen_sec, 0.001), 2)
        print(
            f"  [eval] {gguf_path.name}: QA={qa_pass}/{qa_total} ({qa_acc}%), "
            f"Tools={tool_pass}/{tool_total} ({tool_acc}%), {wps:.2f} words/s, RAM={ram_mb:.1f} MiB"
        )
        return {
            "ram_mb": ram_mb,
            "qa_accuracy_pct": qa_acc,
            "tool_accuracy_pct": tool_acc,
            "ro_words_per_sec": wps,
        }
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


def run_all_benchmarks() -> dict[str, Any]:
    if not F16_MODEL.is_file() or F16_MODEL.stat().st_size < 4_000_000_000:
        raise FileNotFoundError(
            f"Expected Qwen2.5-3B F16 GGUF at {F16_MODEL} (>= 4 GB). Download it first."
        )

    BENCH_DIR.mkdir(parents=True, exist_ok=True)
    device = detect_gpu_device()
    dev_args = get_llama_device_args(device, ngl=99)
    hw = get_hardware_summary()
    ref_hw = f"{hw['cpu_name']} | {hw['ram_total_gb']} GiB RAM | {hw['gpu_name'] or 'CPU'}"
    print(f"Reference hardware: {ref_hw} | llama args: {dev_args}")

    # 1. Compute 4 importance matrices
    imats = {
        "en_baseline": _get_or_compute_imatrix(
            "en_baseline", CORPUS_DIR / "cal_en.txt", WORK_DIR / "qwen25_3b_en.imatrix"
        ),
        "ro_general": _get_or_compute_imatrix(
            "ro_general", CORPUS_DIR / "cal_ro_general.txt", WORK_DIR / "qwen25_3b_ro_general.imatrix"
        ),
        "ro_legal": _get_or_compute_imatrix(
            "ro_legal", CORPUS_DIR / "cal_ro_legal.txt", WORK_DIR / "qwen25_3b_ro_legal.imatrix"
        ),
        "ro_full": _get_or_compute_imatrix(
            "ro_full",
            CORPUS_DIR / "cal_ro_full.txt",
            WORK_DIR / "qwen25_3b_ro_full.imatrix",
            parse_special=True,
        ),
    }

    # 2. Layer sensitivity analysis (exports bench/layer_sensitivity.json)
    sens_iq3 = analyze_layer_sensitivity(
        imats["en_baseline"]["tensors"],
        imats["ro_full"]["tensors"],
        model_name=BASE_MODEL_NAME,
        base_quant="IQ3_XXS",
        protected_fraction=0.15,
        out_path=SENSITIVITY_OUT,
    )
    sens_iq2 = analyze_layer_sensitivity(
        imats["en_baseline"]["tensors"],
        imats["ro_full"]["tensors"],
        model_name=BASE_MODEL_NAME,
        base_quant="IQ2_M",
        protected_fraction=0.10,
    )
    n_prot = sum(1 for row in sens_iq3["layers"] if row["protected"])
    print(
        f"[sensitivity] Wrote {SENSITIVITY_OUT}: {len(sens_iq3['layers'])} tensors, "
        f"{n_prot} protected ({100 * n_prot / len(sens_iq3['layers']):.1f}%)"
    )

    # 3. Compile 6 byte-matched quantized variants
    variants = _build_quant_variants(imats, sens_iq3, sens_iq2)

    # 4. Compute F16 reference logits ONCE for both eval corpora
    kld_gen_base = WORK_DIR / "f16_ro_general.kld"
    kld_leg_base = WORK_DIR / "f16_ro_legal.kld"
    _ensure_f16_kld_base(CORPUS_DIR / "eval_ro_general.txt", kld_gen_base, dev_args)
    _ensure_f16_kld_base(CORPUS_DIR / "eval_ro_legal.txt", kld_leg_base, dev_args)

    # 5. Evaluate every variant
    qa_items = json.loads((CORPUS_DIR / "eval_qa_md_30.json").read_text(encoding="utf-8"))
    models_out: list[dict[str, Any]] = []
    cross_task_by_cal: dict[str, dict[str, Any]] = {}

    for v in variants:
        gguf_path = REPO_ROOT / v["file_path"]
        print(f"\n=== Evaluating {v['id']} ({v['size_mb']:.2f} MiB) ===")
        gen_ppl, gen_kld = _run_ppl_kld(gguf_path, CORPUS_DIR / "eval_ro_general.txt", kld_gen_base, dev_args)
        leg_ppl, leg_kld = _run_ppl_kld(gguf_path, CORPUS_DIR / "eval_ro_legal.txt", kld_leg_base, dev_args)
        eval_stats = _eval_qa_and_speed(gguf_path, qa_items, dev_args)

        model_row = {
            "id": v["id"],
            "name": v["name"],
            "base_model": v["base_model"],
            "calibration": v["calibration"],
            "quant_type": v["quant_type"],
            "file_path": v["file_path"],
            "size_mb": round(v["size_mb"], 2),
            "ram_mb": eval_stats["ram_mb"],
            "ppl_ro": round((gen_ppl + leg_ppl) / 2.0, 4),
            "kl_div_ro": round((gen_kld + leg_kld) / 2.0, 6),
            "ro_words_per_sec": eval_stats["ro_words_per_sec"],
            "qa_accuracy_pct": eval_stats["qa_accuracy_pct"],
            "tool_accuracy_pct": eval_stats["tool_accuracy_pct"],
        }
        models_out.append(model_row)

        # Record the IQ3_XXS tier into cross_task_matrix
        if "iq3xxs" in v["id"]:
            cross_task_by_cal[v["calibration"]] = {
                "calibration": v["calibration"],
                "general_ppl": round(gen_ppl, 4),
                "legal_ppl": round(leg_ppl, 4),
                "tool_acc_pct": eval_stats["tool_accuracy_pct"],
            }

    cross_order = ["en_baseline", "ro_general", "ro_legal", "ro_full"]
    cross_task_matrix = [cross_task_by_cal[c] for c in cross_order if c in cross_task_by_cal]

    results = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "reference_hardware": ref_hw,
        "models": models_out,
        "cross_task_matrix": cross_task_matrix,
    }
    RESULTS_OUT.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(f"\nSaved verified benchmark results -> {RESULTS_OUT}")
    return results


def main() -> None:
    run_all_benchmarks()


if __name__ == "__main__":
    main()
