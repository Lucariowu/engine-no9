# RO-Quant Compiled Artifacts

Large `.gguf` model weights are **intentionally excluded from git** via `.gitignore` (share over LAN/USB during the hackathon).

To reproduce all compiled variants on AMD Radeon RX 6800S (Vulkan):

```bash
# Qwen2.5-3B-Instruct (6 byte-matched variants)
.venv/bin/python -m bench.run_benchmarks

# Qwen2.5-7B-Instruct Apache-2.0 sovereign (3 variants: 3.00 GiB school-PC + Q4_K_M flagship)
.venv/bin/python -m bench.run_7b_bonus
```

## Compiled Variants

All variants within each tier are **exact byte-matched** using `llama-quantize --target-size` (optimal dynamic mixed-precision allocation guided by each calibration's importance matrix).

### `Qwen/Qwen2.5-3B-Instruct` (Small-Tier Ablation)

| File | Calibration | Quantization Tier | Size | Notes |
| --- | --- | --- | ---: | --- |
| `qwen25-3b-ro-dyn-iq3xxs.gguf` | `ro_full` (45/35/20) | `IQ3_XXS-RO-Dyn` | `1439.74 MiB` | Optimal `--target-size` guided by `ro_full.imatrix` |
| `qwen25-3b-en-iq3xxs.gguf` | `en_baseline` | `IQ3_XXS-EN-Matched` | `1439.74 MiB` | Byte-matched English baseline |
| `qwen25-3b-ro-general-iq3xxs.gguf` | `ro_general` | `IQ3_XXS-RO-Gen` | `1439.72 MiB` | Byte-matched general Romanian prose calibration |
| `qwen25-3b-ro-legal-iq3xxs.gguf` | `ro_legal` | `IQ3_XXS-RO-Legal` | `1439.72 MiB` | Byte-matched Moldovan legislation calibration |
| `qwen25-3b-ro-dyn-iq2m.gguf` | `ro_full` (45/35/20) | `IQ2_M-RO-Dyn` | `1314.34 MiB` | Ultra-compact tier (`ro_full.imatrix`) |
| `qwen25-3b-en-iq2m.gguf` | `en_baseline` | `IQ2_M-EN-Matched` | `1314.34 MiB` | Byte-matched ultra-compact English baseline |

### `Qwen/Qwen2.5-7B-Instruct` (Apache-2.0 Sovereign Scaling — Recommended)

| File | Calibration | Quantization Tier | Size | Target Hardware |
| --- | --- | --- | ---: | --- |
| `qwen25-7b-ro-dyn-iq3xxs.gguf` | `ro_full` (45/35/20) | `IQ3_XXS-RO-Dyn` | `3072.00 MiB` | **8 GB school/office PC** (fits RAM comfortably, 100% tool accuracy) |
| `qwen25-7b-en-iq3xxs.gguf` | `en_baseline` | `IQ3_XXS-EN-Matched` | `3071.97 MiB` | Exact byte-matched 3.00 GiB English baseline |
| `qwen25-7b-ro-q4km.gguf` | `ro_full` (45/35/20) | `Q4_K_M-RO-Cal` | `4466.13 MiB` | **Live demo flagship** (KLD `0.032` vs `Q8_0`, 59.1% Moldovan QA) |

### Interactive Chat Commands

```bash
# Flagship high-quality demo model (4.4 GB, fits 8 GB VRAM)
./tools/llama.cpp/build/bin/llama-cli \
  -m artifacts/qwen25-7b-ro-q4km.gguf \
  --device Vulkan1 -ngl 99 --ctx-size 4096 \
  -sys "Ești un asistent AI suveran pentru Republica Moldova. Răspunzi clar, precis și corect în limba română (cu diacritice ș, ț, ă, î, â)."

# 8 GB school-PC model (3.00 GiB, 100% tool-calling accuracy)
./tools/llama.cpp/build/bin/llama-cli \
  -m artifacts/qwen25-7b-ro-dyn-iq3xxs.gguf \
  --device Vulkan1 -ngl 99 --ctx-size 4096 \
  -sys "Ești un asistent AI suveran pentru Republica Moldova. Răspunzi clar, precis și corect în limba română (cu diacritice ș, ț, ă, î, â)."
```

## Ablation Note: Manual Heuristic Pinning vs. Optimal `--target-size` Allocation

In our initial 3B run, manually pinning the top 15% (IQ3_XXS) / 10% (IQ2_M) highest-kurtosis tensors (including large early `ffn_gate`/`ffn_up` weights) to `q5_k`/`q6_k` via `--tensor-type` **hurt** held-out Romanian quality (`IQ3_XXS`: `ppl_ro=10.5433`, `kl_div_ro=0.2499`; `IQ2_M`: `ppl_ro=13.0538`, `kl_div_ro=0.4943`) because it starved the remaining 85–90% of tensors of bit budget.

Switching to `llama-quantize --target-size` (exact same byte budget, letting the dynamic allocator assign per-tensor bit-widths guided by the Romanian importance matrix) significantly outperforms both the manual heuristic and the byte-matched English baseline across perplexity, KL-divergence, and QA accuracy.

Each `.gguf` has a companion `.Modelfile` ready for `ollama create`.
All measured metrics are committed in [`bench/results.json`](../bench/results.json), [`bench/layer_sensitivity.json`](../bench/layer_sensitivity.json), and [`bench/token_tax.json`](../bench/token_tax.json).
