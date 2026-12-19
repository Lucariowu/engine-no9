"""Offline Romanian Token Tax Lab for RO-Quant.

Caches 4 open, ungated tokenizers locally under ``work/tokenizers/`` (downloading ONLY
``tokenizer.json``, never model weights) so token-tax analysis runs 100% offline.
Generates ``bench/token_tax.json`` matching CONTRACTS.md verbatim.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer

REPO_ROOT = Path(__file__).resolve().parent.parent
TOKENIZER_CACHE_DIR = REPO_ROOT / "work" / "tokenizers"
DEFAULT_BENCH_PATH = REPO_ROOT / "bench" / "token_tax.json"

# Canonical parallel Moldovan-Romanian / English legal-civic sample
SAMPLE_RO = (
    "Constituția Republicii Moldova garantează dreptul cetățenilor la educație, "
    "sănătate și administrare publică transparentă. Fiecare primărie și instituție "
    "de învățământ trebuie să asigure protecția datelor personale, accesul echitabil "
    "la servicii digitale și respectarea strictă a legislației fiscale în vigoare."
)

SAMPLE_EN = (
    "The Constitution of the Republic of Moldova guarantees citizens the right to "
    "education, healthcare, and transparent public administration. Every municipality "
    "and educational institution must ensure personal data protection, equitable access "
    "to digital services, and strict compliance with applicable tax legislation."
)

# Ungated open tokenizer candidates with fallbacks (no HF token required)
TOKENIZER_SPECS: list[dict[str, Any]] = [
    {
        "name": "Qwen2.5",
        "slug": "qwen25",
        "repos": ["Qwen/Qwen2.5-3B-Instruct"],
    },
    {
        "name": "SmolLM2",
        "slug": "smollm2",
        "repos": ["HuggingFaceTB/SmolLM2-1.7B-Instruct"],
    },
    {
        "name": "Mistral",
        "slug": "mistral",
        "repos": [
            "mistralai/Mistral-7B-Instruct-v0.1",
            "unsloth/mistral-7b-instruct-v0.3",
        ],
    },
    {
        "name": "Gemma-2",
        "slug": "gemma2",
        "repos": [
            "unsloth/gemma-2-2b-it",
            "NousResearch/Meta-Llama-3-8B-Instruct",
            "TinyLlama/TinyLlama-1.1B-Chat-v1.0",
        ],
    },
]


def download_tokenizer_cache(
    cache_dir: Path = TOKENIZER_CACHE_DIR,
    force: bool = False,
) -> dict[str, Path]:
    """Download ONLY ``tokenizer.json`` for the 4 ungated open tokenizers."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    cached: dict[str, Path] = {}
    for spec in TOKENIZER_SPECS:
        name = spec["name"]
        slug = spec["slug"]
        target = cache_dir / slug / "tokenizer.json"
        if target.is_file() and not force:
            cached[name] = target
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        last_err: Exception | None = None
        for repo_id in spec["repos"]:
            try:
                downloaded = hf_hub_download(
                    repo_id=repo_id,
                    filename="tokenizer.json",
                )
                shutil.copy2(downloaded, target)
                # Persist minimal metadata for transparency
                (target.parent / "meta.json").write_text(
                    json.dumps({"name": name, "repo_id": repo_id}, indent=2) + "\n",
                    encoding="utf-8",
                )
                cached[name] = target
                print(f"[tokenizer cache] {name} <- {repo_id}")
                last_err = None
                break
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                print(f"[warn] Could not fetch tokenizer.json for {name} from {repo_id}: {exc}")
        if last_err is not None:
            print(f"[warn] Skipped {name}: all candidate repos failed ({last_err})")
    return cached


def load_cached_tokenizers(cache_dir: Path = TOKENIZER_CACHE_DIR) -> dict[str, Tokenizer]:
    """Load cached tokenizers 100% offline from ``work/tokenizers/*/tokenizer.json``."""
    loaded: dict[str, Tokenizer] = {}
    for spec in TOKENIZER_SPECS:
        name = spec["name"]
        path = cache_dir / spec["slug"] / "tokenizer.json"
        if path.is_file():
            loaded[name] = Tokenizer.from_file(str(path))
    return loaded


def rate_token_tax(inflation_pct: float | None, fertility_ratio: float) -> str:
    """Classify Romanian Token Tax rating matching CONTRACTS.md enum."""
    if inflation_pct is not None:
        if inflation_pct <= 35.0 and fertility_ratio <= 1.65:
            return "good"
        if inflation_pct <= 70.0 and fertility_ratio <= 2.1:
            return "moderate"
        return "poor"
    if fertility_ratio <= 1.65:
        return "good"
    if fertility_ratio <= 2.1:
        return "moderate"
    return "poor"


def compute_token_tax_for_tokenizer(
    tokenizer: Tokenizer,
    text_ro: str,
    text_en: str | None = None,
) -> dict[str, Any]:
    """Compute token counts, fertility, and inflation percentage for one tokenizer."""
    ro_tokens = len(tokenizer.encode(text_ro).ids)
    ro_words = len(text_ro.split())
    ro_fertility = round(ro_tokens / max(ro_words, 1), 2)

    en_tokens: int | None = None
    inflation_pct: float | None = None
    if text_en is not None and text_en.strip():
        en_tokens = len(tokenizer.encode(text_en).ids)
        inflation_pct = round((ro_tokens - en_tokens) / max(en_tokens, 1) * 100.0, 1)

    return {
        "ro_tokens": ro_tokens,
        "en_tokens": en_tokens,
        "ro_words": ro_words,
        "ro_fertility": ro_fertility,
        "inflation_pct": inflation_pct,
    }


def analyze_token_tax(
    text_ro: str,
    text_en: str | None = None,
    cache_dir: Path = TOKENIZER_CACHE_DIR,
) -> list[dict[str, Any]]:
    """Run offline Romanian Token Tax analysis matching ``POST /api/tokenizer-lab``."""
    tokenizers = load_cached_tokenizers(cache_dir)
    if not tokenizers:
        raise RuntimeError(
            f"No cached tokenizers found in {cache_dir}. Run `python -m forge.tokenizer_lab` first."
        )
    results: list[dict[str, Any]] = []
    for name, tok in tokenizers.items():
        stats = compute_token_tax_for_tokenizer(tok, text_ro, text_en)
        results.append({"name": name, **stats})
    return results


def generate_token_tax_benchmark(
    out_path: Path = DEFAULT_BENCH_PATH,
    cache_dir: Path = TOKENIZER_CACHE_DIR,
    download_if_missing: bool = True,
) -> dict[str, Any]:
    """Generate ``bench/token_tax.json`` matching CONTRACTS.md verbatim."""
    if download_if_missing and not load_cached_tokenizers(cache_dir):
        download_tokenizer_cache(cache_dir)
    results = analyze_token_tax(SAMPLE_RO, SAMPLE_EN, cache_dir=cache_dir)
    payload: dict[str, Any] = {
        "sample_ro": SAMPLE_RO,
        "sample_en": SAMPLE_EN,
        "tokenizers": results,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    download_tokenizer_cache()
    payload = generate_token_tax_benchmark(download_if_missing=False)
    print(json.dumps(payload, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
