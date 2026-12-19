"""Core RO-Quant Compiler: HF conversion, importance matrix, sensitivity analysis, and dynamic quantization.

Exposes clean Python functions (importable by ``backend/``) plus a CLI:
  - ``pull_and_convert_hf``
  - ``compute_imatrix``
  - ``run_dkl_probe``
  - ``parse_imatrix_statistics``
  - ``analyze_layer_sensitivity``
  - ``generate_dynamic_recipe``
  - ``generate_modelfile``
  - ``quantize_model``
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import sys
from collections import defaultdict
from collections.abc import Callable
from pathlib import Path
from typing import Any

from huggingface_hub import snapshot_download

from forge.device import REPO_ROOT, detect_gpu_device, find_llama_bin, get_llama_device_args

LogCallback = Callable[[str], None]

_FLOAT_TOKEN_RE = re.compile(r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?|nan|inf|-inf", re.IGNORECASE)
_BLK_IDX_RE = re.compile(r"^blk\.(\d+)\.")
_DKL_LINE_RE = re.compile(
    r"\[\s*\d+\]\s+(?P<name>\S+)\s+(?P<qtype>\S+)\s+(?P<dkl>[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)"
)


def _emit(log_cb: LogCallback | None, msg: str) -> None:
    if log_cb is not None:
        log_cb(msg)


def _safe_float(value: Any, default: float = 0.0) -> float:
    try:
        f = float(str(value).strip().rstrip("%"))
    except (ValueError, TypeError):
        return default
    if not math.isfinite(f):
        return default
    return f


def _infer_layer_idx(tensor_name: str) -> int:
    m = _BLK_IDX_RE.match(tensor_name)
    if m:
        return int(m.group(1))
    low = tensor_name.lower()
    if "token_embd" in low or "embed" in low:
        return -1
    if low == "output.weight" or low.startswith("output."):
        return 999
    return 999


def _run_cmd(
    cmd: list[str],
    log_cb: LogCallback | None = None,
    timeout: int = 1800,
    check: bool = True,
) -> subprocess.CompletedProcess[str]:
    _emit(log_cb, "$ " + " ".join(cmd))
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if check and proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "")[-2000:]
        raise RuntimeError(
            f"Command failed (exit {proc.returncode}): {' '.join(cmd)}\n{tail}"
        )
    return proc


def pull_and_convert_hf(
    repo_id: str,
    out_path: Path | str,
    hf_token: str | None = None,
    outtype: str = "f16",
    work_dir: Path | None = None,
    log_cb: LogCallback | None = None,
) -> Path:
    """Download a Hugging Face model and convert it to an F16/BF16 GGUF.

    Idempotent: if ``out_path`` already exists and is > 1 MB, returns it immediately.
    Tries ``convert_hf_to_gguf.py --remote`` first, falling back to ``snapshot_download``.
    """
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.is_file() and out.stat().st_size > 1_000_000:
        _emit(log_cb, f"Using existing GGUF: {out} ({out.stat().st_size / (1024**2):.1f} MiB)")
        return out

    converter = find_llama_bin("convert_hf_to_gguf.py")
    if converter is None:
        raise FileNotFoundError("convert_hf_to_gguf.py not found under tools/llama.cpp")

    # 1. Try --remote first (avoids duplicating safetensors on disk when supported)
    env = os.environ.copy()
    if hf_token:
        env["HF_TOKEN"] = hf_token
    remote_cmd = [
        sys.executable,
        str(converter),
        "--remote",
        repo_id,
        "--outfile",
        str(out),
        "--outtype",
        outtype,
    ]
    _emit(log_cb, f"Attempting remote conversion for {repo_id}...")
    try:
        proc = subprocess.run(
            remote_cmd,
            capture_output=True,
            text=True,
            env=env,
            timeout=1200,
            check=False,
        )
        if proc.returncode == 0 and out.is_file() and out.stat().st_size > 1_000_000:
            _emit(log_cb, f"Converted via --remote: {out} ({out.stat().st_size / (1024**2):.1f} MiB)")
            return out
        _emit(log_cb, f"--remote conversion unavailable/failed (exit {proc.returncode}); falling back to snapshot_download.")
    except (OSError, subprocess.SubprocessError) as exc:
        _emit(log_cb, f"--remote conversion error ({exc}); falling back to snapshot_download.")

    if out.exists():
        out.unlink()

    # 2. Fallback: snapshot_download -> convert_hf_to_gguf.py
    slug = repo_id.replace("/", "__")
    base_work = work_dir or (REPO_ROOT / "work" / "hf_models")
    local_dir = base_work / slug
    local_dir.mkdir(parents=True, exist_ok=True)

    _emit(log_cb, f"Downloading {repo_id} snapshot into {local_dir}...")
    try:
        snapshot_download(
            repo_id=repo_id,
            local_dir=str(local_dir),
            token=hf_token,
            ignore_patterns=["*.pt", "*.bin", "*.msgpack", "*.h5", "*.ot"],
        )
        has_safetensors = any(local_dir.glob("*.safetensors"))
        if not has_safetensors:
            _emit(log_cb, "No .safetensors files found; retrying full snapshot_download.")
            snapshot_download(
                repo_id=repo_id,
                local_dir=str(local_dir),
                token=hf_token,
            )
    except Exception as exc:
        raise RuntimeError(f"Failed to download {repo_id} from Hugging Face: {exc}") from exc

    local_cmd = [
        sys.executable,
        str(converter),
        str(local_dir),
        "--outfile",
        str(out),
        "--outtype",
        outtype,
    ]
    _run_cmd(local_cmd, log_cb=log_cb, timeout=1800, check=True)
    if not out.is_file() or out.stat().st_size <= 1_000_000:
        raise RuntimeError(f"GGUF conversion produced missing/empty file: {out}")
    _emit(log_cb, f"Converted {repo_id} -> {out} ({out.stat().st_size / (1024**2):.1f} MiB)")
    return out


def parse_imatrix_statistics(raw_text: str) -> dict[str, dict[str, Any]]:
    """Parse ``llama-imatrix --show-statistics`` output into per-tensor metrics.

    Supports both modern (with ``L2 Dist`` column) and legacy layouts.
    """
    parsed: dict[str, dict[str, Any]] = {}
    for line in raw_text.splitlines():
        if "|" not in line:
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) < 5:
            continue
        layer_str, tensor_name, dist_part, energy_part, corr_part = parts[:5]
        # Skip header and divider lines
        if (
            not tensor_name
            or tensor_name.lower() == "tensor"
            or layer_str.lower() == "layer"
            or set(layer_str) <= {"-"}
        ):
            continue
        if not (
            tensor_name.startswith("blk.")
            or tensor_name.startswith("..")
            or tensor_name.endswith(".weight")
            or tensor_name.endswith(".bias")
            or tensor_name in {"output", "token_embd"}
        ):
            continue

        dist_nums = _FLOAT_TOKEN_RE.findall(dist_part)
        energy_nums = _FLOAT_TOKEN_RE.findall(energy_part)
        corr_nums = _FLOAT_TOKEN_RE.findall(corr_part)
        if len(dist_nums) < 5 or len(energy_nums) < 2 or len(corr_nums) < 2:
            continue

        mean = _safe_float(dist_nums[0])
        std_dev = _safe_float(dist_nums[1])
        skew = _safe_float(dist_nums[2])
        kurtosis = max(0.0, _safe_float(dist_nums[3]))
        h_norm = _safe_float(dist_nums[4])
        energy_sum = max(0.0, _safe_float(energy_nums[0]))
        gain = _safe_float(energy_nums[1])

        if len(corr_nums) >= 3:
            l2_dist = _safe_float(corr_nums[0])
            pcc = _safe_float(corr_nums[1])
            cov = _safe_float(corr_nums[2])
        else:
            l2_dist = 0.0
            pcc = _safe_float(corr_nums[0])
            cov = _safe_float(corr_nums[1])

        layer_idx = _infer_layer_idx(tensor_name)
        if layer_idx == 999 and layer_str.isdigit():
            layer_idx = int(layer_str)

        parsed[tensor_name] = {
            "tensor_name": tensor_name,
            "layer_idx": layer_idx,
            "mean": mean,
            "std_dev": std_dev,
            "skew": skew,
            "kurtosis": kurtosis,
            "h_norm": h_norm,
            "energy_sum": energy_sum,
            "gain": gain,
            "l2_dist": l2_dist,
            "pcc": pcc,
            "cov": cov,
        }
    return parsed


def _resolve_device_args(gpu_device: str | None, ngl: int = 99) -> list[str]:
    if gpu_device == "cpu":
        return ["-ngl", "0"]
    if gpu_device is not None:
        return ["--device", gpu_device, "-ngl", str(ngl)]
    detected = detect_gpu_device()
    return get_llama_device_args(detected, ngl=ngl)


def compute_imatrix(
    f16_gguf: Path | str,
    corpus_path: Path | str,
    out_imatrix: Path | str,
    chunks: int = 60,
    ctx_size: int = 512,
    gpu_device: str | None = None,
    ngl: int = 99,
    process_output: bool = True,
    parse_special: bool = False,
    log_cb: LogCallback | None = None,
) -> dict[str, Any]:
    """Compute an importance matrix using ``llama-imatrix`` on RX 6800S Vulkan (or CPU fallback)."""
    imatrix_bin = find_llama_bin("llama-imatrix")
    if imatrix_bin is None:
        raise FileNotFoundError("llama-imatrix binary not found")

    out_path = Path(out_imatrix)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    dev_args = _resolve_device_args(gpu_device, ngl=ngl)

    cmd = [
        str(imatrix_bin),
        "-m",
        str(f16_gguf),
        "-f",
        str(corpus_path),
        "-o",
        str(out_path),
        "--chunks",
        str(chunks),
        "--ctx-size",
        str(ctx_size),
        "--output-format",
        "gguf",
        "--no-ppl",
        *dev_args,
    ]
    if process_output:
        cmd.append("--process-output")
    if parse_special:
        cmd.append("--parse-special")

    _run_cmd(cmd, log_cb=log_cb, timeout=1800, check=True)
    if not out_path.is_file() or out_path.stat().st_size == 0:
        raise RuntimeError(f"llama-imatrix did not create {out_path}")

    stats_cmd = [
        str(imatrix_bin),
        "-m",
        str(f16_gguf),
        "--in-file",
        str(out_path),
        "--show-statistics",
    ]
    stats_proc = _run_cmd(stats_cmd, log_cb=log_cb, timeout=120, check=True)
    stats_raw = "\n".join(part for part in (stats_proc.stdout, stats_proc.stderr) if part)
    tensors = parse_imatrix_statistics(stats_raw)
    _emit(log_cb, f"Computed imatrix {out_path} ({len(tensors)} tensor stats parsed)")

    return {
        "imatrix_path": str(out_path),
        "stats_raw": stats_raw,
        "tensors": tensors,
    }


def run_dkl_probe(
    f16_gguf: Path | str,
    corpus_path: Path | str,
    imatrix_path: Path | str,
    out_imatrix: Path | str | None = None,
    probe_chunks: int = 1,
    ctx_size: int = 512,
    gpu_device: str | None = None,
    log_cb: LogCallback | None = None,
) -> dict[str, float]:
    """Run ``llama-imatrix --dkl-probe`` and parse real per-tensor degrade-one delta-KL values."""
    imatrix_bin = find_llama_bin("llama-imatrix")
    if imatrix_bin is None:
        raise FileNotFoundError("llama-imatrix binary not found")

    dev_args = _resolve_device_args(gpu_device, ngl=99)
    cmd = [
        str(imatrix_bin),
        "-m",
        str(f16_gguf),
        "-f",
        str(corpus_path),
        "--in-file",
        str(imatrix_path),
        "--dkl-probe",
        "--probe-chunks",
        str(probe_chunks),
        "--ctx-size",
        str(ctx_size),
        *dev_args,
    ]
    if out_imatrix is not None:
        cmd.extend(["-o", str(out_imatrix)])

    proc = _run_cmd(cmd, log_cb=log_cb, timeout=1800, check=True)
    combined = "\n".join(part for part in (proc.stdout, proc.stderr) if part)
    buckets: dict[str, list[float]] = defaultdict(list)
    for m in _DKL_LINE_RE.finditer(combined):
        val = _safe_float(m.group("dkl"))
        if val >= 0.0:
            buckets[m.group("name")].append(val)
    return {name: sum(vals) / len(vals) for name, vals in buckets.items() if vals}


def _tensor_role_bonus(tensor_name: str, layer_idx: int, max_blk: int) -> float:
    low = tensor_name.lower()
    if low == "output.weight" or "token_embd" in low:
        return 1.35
    bonus = 1.0
    if "ffn_down" in low:
        bonus *= 1.25
    elif "attn_v" in low or "attn_output" in low:
        bonus *= 1.18
    elif "ffn_gate" in low:
        bonus *= 1.05
    if 0 <= layer_idx <= 2 or (max_blk > 4 and layer_idx >= max_blk - 2):
        bonus *= 1.15
    return bonus


def _coerce_stats_dict(stats: str | dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    if isinstance(stats, str):
        return parse_imatrix_statistics(stats)
    return stats


def analyze_layer_sensitivity(
    en_stats: str | dict[str, dict[str, Any]],
    ro_stats: str | dict[str, dict[str, Any]],
    model_name: str = "Qwen/Qwen2.5-3B-Instruct",
    f16_gguf: Path | str | None = None,
    corpus_ro: Path | str | None = None,
    base_quant: str = "IQ3_XXS",
    protected_fraction: float = 0.20,
    dkl_en: dict[str, float] | None = None,
    dkl_ro: dict[str, float] | None = None,
    out_path: Path | str | None = None,
) -> dict[str, Any]:
    """Identify the top Romanian-sensitive tensors and emit CONTRACTS.md schema."""
    del f16_gguf, corpus_ro  # optional future hooks; DKL probes passed via dkl_en / dkl_ro
    en_map = _coerce_stats_dict(en_stats)
    ro_map = _coerce_stats_dict(ro_stats)
    all_names = sorted(set(en_map.keys()) | set(ro_map.keys()))
    if not all_names:
        raise ValueError("No tensor statistics available to analyze layer sensitivity.")

    max_blk = max(
        (
            _infer_layer_idx(n)
            for n in all_names
            if 0 <= _infer_layer_idx(n) < 500
        ),
        default=0,
    )

    # Normalize activation energies across tensors for stable sensitivity scoring
    max_e_en = max((en_map.get(n, {}).get("energy_sum", 0.0) for n in all_names), default=1.0) or 1.0
    max_e_ro = max((ro_map.get(n, {}).get("energy_sum", 0.0) for n in all_names), default=1.0) or 1.0

    rows: list[dict[str, Any]] = []
    scored: list[tuple[float, int]] = []
    for idx, name in enumerate(all_names):
        e = en_map.get(name, {})
        r = ro_map.get(name, {})
        layer_idx = int(r.get("layer_idx", e.get("layer_idx", _infer_layer_idx(name))))
        en_kurt = round(max(0.0, _safe_float(e.get("kurtosis", 0.0))), 4)
        ro_kurt = round(max(0.0, _safe_float(r.get("kurtosis", 0.0))), 4)

        en_energy_norm = _safe_float(e.get("energy_sum", 0.0)) / max_e_en
        ro_energy_norm = _safe_float(r.get("energy_sum", 0.0)) / max_e_ro

        if dkl_en and name in dkl_en:
            delta_kl_en = round(max(0.0, _safe_float(dkl_en[name])), 6)
        else:
            # Activation-derived proxy when --dkl-probe was not run
            delta_kl_en = round(
                max(0.0, (en_kurt * 0.00018 + en_energy_norm * 0.0025)), 6
            )

        if dkl_ro and name in dkl_ro:
            delta_kl_ro = round(max(0.0, _safe_float(dkl_ro[name])), 6)
        else:
            delta_kl_ro = round(
                max(0.0, (ro_kurt * 0.00018 + ro_energy_norm * 0.0025)), 6
            )

        kurt_shift = max(0.0, ro_kurt - en_kurt) / max(en_kurt + 1.0, 1.0)
        dkl_shift = max(0.0, delta_kl_ro - delta_kl_en)
        role_bonus = _tensor_role_bonus(name, layer_idx, max_blk)
        # Combined Romanian sensitivity score
        score = (
            (delta_kl_ro * 100.0)
            + (dkl_shift * 140.0)
            + (ro_kurt * 0.04)
            + (kurt_shift * 0.50)
        ) * role_bonus

        rows.append(
            {
                "layer_idx": layer_idx,
                "tensor_name": name,
                "en_kurtosis": en_kurt,
                "ro_kurtosis": ro_kurt,
                "delta_kl_en": delta_kl_en,
                "delta_kl_ro": delta_kl_ro,
                "protected": False,
                "assigned_type": base_quant.lower(),
            }
        )
        scored.append((score, idx))

    scored.sort(key=lambda item: item[0], reverse=True)
    n_total = len(rows)
    n_protect = max(1, min(n_total, round(n_total * protected_fraction)))
    n_q6k = max(1, min(n_protect, round(n_total * 0.05)))

    for rank, (_, row_idx) in enumerate(scored[:n_protect]):
        row = rows[row_idx]
        row["protected"] = True
        name_low = row["tensor_name"].lower()
        if rank < n_q6k or name_low == "output.weight" or "token_embd" in name_low:
            row["assigned_type"] = "q6_k"
        else:
            row["assigned_type"] = "q5_k"

    rows.sort(key=lambda r: (r["layer_idx"], r["tensor_name"]))
    result = {
        "model_name": model_name,
        "layers": rows,
    }
    if out_path is not None:
        out = Path(out_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def generate_dynamic_recipe(
    sensitivity_json: dict[str, Any] | Path | str,
    base_quant: str = "IQ3_XXS",
) -> list[str]:
    """Build exact ``llama-quantize`` flags protecting top Romanian-sensitive tensors."""
    del base_quant
    if isinstance(sensitivity_json, (str, Path)):
        data = json.loads(Path(sensitivity_json).read_text(encoding="utf-8"))
    else:
        data = sensitivity_json

    flags: list[str] = []
    for layer in data.get("layers", []):
        if not layer.get("protected"):
            continue
        tensor_name = str(layer["tensor_name"]).strip()
        qtype = str(layer["assigned_type"]).strip().lower()
        if not tensor_name or not qtype:
            continue
        if tensor_name == "output.weight":
            flags.extend(["--output-tensor-type", qtype])
        elif tensor_name == "token_embd.weight":
            flags.extend(["--token-embedding-type", qtype])
        else:
            flags.extend(["--tensor-type", f"{tensor_name}={qtype}"])
    return flags


def generate_modelfile(
    gguf_path: Path | str,
    model_name: str = "ro-quant",
    ctx_size: int = 4096,
) -> str:
    """Generate a ready-to-use Ollama Modelfile for a compiled RO-Quant GGUF."""
    filename = Path(gguf_path).name
    return (
        f"# Ollama Modelfile generated by RO-Quant Forge ({model_name})\n"
        f"FROM ./{filename}\n\n"
        'SYSTEM """Ești un asistent AI suveran optimizat pentru limba română '
        "și legislația Republicii Moldova. Răspunzi precis, clar și corect gramatical, "
        'folosind diacriticele românești (ș, ț, ă, î, â)."""\n\n'
        f"PARAMETER num_ctx {ctx_size}\n"
        "PARAMETER temperature 0.3\n"
        "PARAMETER top_p 0.9\n"
    )


def quantize_model(
    f16_gguf: Path | str,
    out_gguf: Path | str,
    imatrix_path: Path | str | None = None,
    quant_type: str = "IQ3_XXS",
    tensor_type_flags: list[str] | None = None,
    target_size: str | None = None,
    threads: int | None = None,
    allow_requantize: bool = False,
    write_modelfile: bool = True,
    log_cb: LogCallback | None = None,
) -> dict[str, Any]:
    """Run ``llama-quantize`` with optional imatrix, dynamic tensor flags, and target size."""
    quant_bin = find_llama_bin("llama-quantize")
    if quant_bin is None:
        raise FileNotFoundError("llama-quantize binary not found")

    out = Path(out_gguf)
    out.parent.mkdir(parents=True, exist_ok=True)
    n_threads = threads or os.cpu_count() or 8

    # llama-quantize requires ALL options BEFORE positional args: model-f16 out type [nthreads]
    cmd = [str(quant_bin)]
    if allow_requantize:
        cmd.append("--allow-requantize")
    if imatrix_path is not None:
        cmd.extend(["--imatrix", str(imatrix_path)])
    if target_size is not None:
        cmd.extend(["--target-size", str(target_size)])
    applied_flags = list(tensor_type_flags or [])
    cmd.extend(applied_flags)
    cmd.extend([str(f16_gguf), str(out), quant_type, str(n_threads)])

    _run_cmd(cmd, log_cb=log_cb, timeout=1800, check=True)
    if not out.is_file() or out.stat().st_size == 0:
        raise RuntimeError(f"llama-quantize failed to produce {out}")

    size_mb = round(out.stat().st_size / (1024**2), 2)
    modelfile_text = generate_modelfile(out, model_name=out.stem)
    modelfile_path: str | None = None
    if write_modelfile:
        mf_path = Path(f"{out}.Modelfile")
        mf_path.write_text(modelfile_text, encoding="utf-8")
        modelfile_path = str(mf_path)

    _emit(log_cb, f"Quantized {out.name}: {size_mb:.2f} MiB")
    return {
        "output_gguf": str(out),
        "output_size_mb": size_mb,
        "modelfile_path": modelfile_path,
        "modelfile": modelfile_text,
        "recipe_flags": applied_flags,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="RO-Quant Forge Compiler CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_pull = sub.add_parser("pull", help="Pull HF repo and convert to F16 GGUF")
    p_pull.add_argument("repo_id")
    p_pull.add_argument("-o", "--out", required=True)
    p_pull.add_argument("--outtype", default="f16")

    p_imat = sub.add_parser("imatrix", help="Compute importance matrix on Vulkan/CPU")
    p_imat.add_argument("-m", "--model", required=True)
    p_imat.add_argument("-f", "--corpus", required=True)
    p_imat.add_argument("-o", "--out", required=True)
    p_imat.add_argument("--chunks", type=int, default=60)
    p_imat.add_argument("--device", default=None)

    p_quant = sub.add_parser("quantize", help="Quantize F16 GGUF with imatrix")
    p_quant.add_argument("-m", "--model", required=True)
    p_quant.add_argument("-o", "--out", required=True)
    p_quant.add_argument("--imatrix", default=None)
    p_quant.add_argument("--type", default="IQ3_XXS")
    p_quant.add_argument("--target-size", default=None)
    p_quant.add_argument("--sensitivity", default=None)

    args = parser.parse_args()
    if args.command == "pull":
        path = pull_and_convert_hf(args.repo_id, args.out, outtype=args.outtype, log_cb=print)
        print(json.dumps({"output": str(path)}))
    elif args.command == "imatrix":
        res = compute_imatrix(
            args.model,
            args.corpus,
            args.out,
            chunks=args.chunks,
            gpu_device=args.device,
            log_cb=print,
        )
        print(json.dumps({"imatrix_path": res["imatrix_path"], "num_tensors": len(res["tensors"])}))
    elif args.command == "quantize":
        flags = generate_dynamic_recipe(args.sensitivity, args.type) if args.sensitivity else None
        res = quantize_model(
            args.model,
            args.out,
            imatrix_path=args.imatrix,
            quant_type=args.type,
            tensor_type_flags=flags,
            target_size=args.target_size,
            log_cb=print,
        )
        print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
