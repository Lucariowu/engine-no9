# RO-Quant Benchmark & Statistical Report

Hardware: `AMD Ryzen 7 6800HS with Radeon Graphics | 14.84 GiB RAM | AMD Radeon RX 6800S (RADV NAVI23)` (`llama.cpp` Vulkan `Vulkan1`, discrete RX 6800S)

## 1. Multi-Level Quantization Sweep (`Qwen/Qwen2.5-3B-Instruct`, Byte-Matched)

![Pareto Quantization Sweep](charts/01_pareto_quant_sweep.png)

| Tier | Size (MiB) | Approx BPW | Uncalibrated Avg KLD | EN-Baseline Avg KLD | **RO-Quant Avg KLD** | **KLD Drop vs EN** | **Legal KLD Drop vs EN** | **KLD Drop vs Uncal** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `IQ2_XXS` | 1080.00 | 2.93 | — | 0.6618 | **0.5512** | **-16.7%** | **-18.0%** | — |
| `IQ2_M` | 1314.34 | 3.57 | 9.2184 | 0.2595 | **0.2337** | **-9.9%** | **-15.4%** | **-97.5%** |
| `IQ3_XXS` | 1439.74 | 3.91 | 2.3937 | 0.1716 | **0.1413** | **-17.7%** | **-19.4%** | **-94.1%** |
| `IQ3_M` | 1619.99 | 4.40 | — | 0.0972 | **0.0862** | **-11.4%** | **-10.0%** | — |
| `Q4_K_M` | 1850.00 | 5.02 | — | 0.0547 | **0.0392** | **-28.3%** | **-26.6%** | — |

## 2. Cross-Task Calibration & Allocator Ablation

![Cross-Task Ablation](charts/02_cross_task_ablation.png)

- **Manual heuristic pinning** (top 15% tensors forced to `q5_k`/`q6_k` via `--tensor-type`): `ppl_ro=10.5433`, `kl_div_ro=0.2499` (worse — starved remaining 85% of layers).
- **Optimal `--target-size` guided by `ro_full.imatrix`** at the **exact same `1439.74 MiB`**: `ppl_ro=9.8192`, `kl_div_ro=0.1413` (**-17.7% vs EN baseline**, **-19.4% on Moldovan legal text**).

## 3. Per-Tensor Layer Sensitivity (`Qwen2.5-3B`: 252 Real Tensors)

![Layer Sensitivity Heatmap](charts/03_layer_sensitivity_heatmap.png)

## 4. The Romanian Token Tax (Offline, 4 Open Tokenizers)

![Romanian Token Tax](charts/04_romanian_token_tax.png)

| Tokenizer | RO Tokens | EN Tokens | Fertility (tok/word) | Inflation (%) |
| --- | ---: | ---: | ---: | ---: |
| `Qwen2.5` | 99 | 47 | 2.61 | +110.6% |
| `SmolLM2` | 129 | 47 | 3.39 | +174.5% |
| `Mistral` | 104 | 52 | 2.74 | +100.0% |
| `Gemma-2` | 73 | 47 | 1.92 | +55.3% |

## 5. Scaling to 8 GB School-PC Office Worker (`Qwen2.5-7B-Instruct` Apache-2.0 + Offline RAG + Tools)

![Scaling and RAG Tools](charts/05_scaling_and_rag_tools.png)

| Model | Size (MiB) | Avg PPL (RO) | Moldovan QA (22) | Real DOCX/XLSX/JSON Tools (8) | Speed (w/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `qwen25-3b-ro-dyn-iq3xxs` | 1439.74 | 9.82 | 27.3% | 75.0% | 37.38 |
| `qwen25-3b-en-iq3xxs` | 1439.74 | 10.05 | 22.7% | 75.0% | 35.29 |
| `qwen25-3b-ro-general-iq3xxs` | 1439.72 | 9.82 | 36.4% | 75.0% | 37.12 |
| `qwen25-3b-ro-legal-iq3xxs` | 1439.72 | 9.91 | 27.3% | 100.0% | 35.72 |
| `qwen25-3b-ro-dyn-iq2m` | 1314.34 | 10.53 | 27.3% | 75.0% | 35.88 |
| `qwen25-3b-en-iq2m` | 1314.34 | 10.73 | 40.9% | 75.0% | 36.21 |
| `qwen25-7b-ro-dyn-iq3xxs` | 3072.00 | 7.28 | 45.5% | 100.0% | 19.84 |
| `qwen25-7b-en-iq3xxs` | 3071.97 | 7.33 | 36.4% | 100.0% | 20.33 |
| `qwen25-7b-ro-q4km` | 4466.13 | 6.63 | 59.1% | 62.5% | 16.35 |
| **`qwen25-7b-ro-dyn-iq3xxs + Offline RAG`** | **3072.00** | **7.28** | **100.0% (22/22)** | **100.0% (8/8)** | **19.84** |
