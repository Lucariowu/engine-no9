"""Zero-dependency offline Romanian BM25 retriever (RAG) for RO-Quant.

Indexes clean local Moldovan reference files (default: ``corpus/kb_moldova_official.txt``)
with Romanian diacritic-aware tokenization so 3B/7B quantized models answer legal,
fiscal, and civic questions accurately without relying on memorized weights.
"""

from __future__ import annotations

import math
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path
from typing import Any

from forge.device import REPO_ROOT

DEFAULT_KB_PATHS = [
    REPO_ROOT / "corpus" / "kb_moldova_official.txt",
]

_RO_STOPWORDS = {
    "a", "ai", "al", "ale", "am", "ar", "are", "as", "au", "ca", "care", "ce",
    "cea", "cei", "cel", "cele", "cu", "da", "dar", "de", "din", "dupa", "ea",
    "ei", "el", "ele", "este", "eu", "fi", "fost", "i", "ii", "il", "in", "intru",
    "isi", "la", "le", "li", "lor", "lui", "ma", "mai", "mi", "ne", "ni", "nu",
    "o", "or", "ori", "pe", "pentru", "pin", "prin", "sa", "sale", "sau", "se",
    "si", "sunt", "ta", "te", "ti", "tot", "tu", "un", "una", "unei", "unui",
    "va", "voi", "vom", "vor", "cati", "cate", "cand", "unde", "cum", "cat",
    "numiti", "stabilita", "potrivit", "conform", "in", "vigoare", "este", "fost",
}

_TOKEN_RE = re.compile(r"[a-z0-9ăîâșț%]+", re.IGNORECASE)


def _strip_diacritics(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text.lower())
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")


def _tokenize_ro(text: str) -> list[str]:
    norm = _strip_diacritics(text)
    tokens: list[str] = []
    for tok in _TOKEN_RE.findall(norm):
        if len(tok) < 2 and not tok.isdigit():
            continue
        if tok in _RO_STOPWORDS:
            continue
        tokens.append(tok)
    return tokens


def _stem_prefix(tok: str) -> str:
    """Lightweight Romanian suffix trim for better recall on inflected nouns."""
    if len(tok) <= 5:
        return tok
    for suf in ("ului", "ilor", "elor", "ului", "ției", "țiu", "ate", "are", "ire", "ului", "ea", "ia", "ul", "ii", "ei", "le", "i", "a", "e"):
        if tok.endswith(suf) and len(tok) - len(suf) >= 4:
            return tok[: -len(suf)]
    return tok


class BM25Index:
    """Pure-Python BM25 index over local Romanian reference paragraphs."""

    def __init__(self, paths: list[Path] | None = None, k1: float = 1.5, b: float = 0.75) -> None:
        self.k1 = k1
        self.b = b
        self.docs: list[dict[str, str]] = []
        self.doc_tfs: list[Counter[str]] = []
        self.doc_lens: list[int] = []
        self.df: Counter[str] = Counter()
        self.avgdl: float = 0.0
        self._load_paths(paths if paths is not None else DEFAULT_KB_PATHS)

    def _expand_tokens(self, text: str) -> list[str]:
        base = _tokenize_ro(text)
        expanded: list[str] = []
        for tok in base:
            expanded.append(tok)
            st = _stem_prefix(tok)
            if st != tok:
                expanded.append(st)
        return expanded

    def _load_paths(self, paths: list[Path]) -> None:
        for path in paths:
            p = Path(path)
            if not p.is_file():
                continue
            raw = p.read_text(encoding="utf-8")
            for para in raw.split("\n\n"):
                clean = para.strip()
                if len(clean) < 25:
                    continue
                toks = self._expand_tokens(clean)
                if not toks:
                    continue
                tf = Counter(toks)
                self.docs.append({"source": p.name, "text": clean})
                self.doc_tfs.append(tf)
                self.doc_lens.append(len(toks))
                for term in tf:
                    self.df[term] += 1
        if self.doc_lens:
            self.avgdl = sum(self.doc_lens) / len(self.doc_lens)

    def retrieve(self, query: str, top_k: int = 3) -> list[dict[str, Any]]:
        if not self.docs:
            return []
        q_tokens = self._expand_tokens(query)
        if not q_tokens:
            return []

        n_docs = len(self.docs)
        scores: list[tuple[float, int]] = []
        for idx, tf in enumerate(self.doc_tfs):
            dl = self.doc_lens[idx]
            score = 0.0
            for term in set(q_tokens):
                freq = tf.get(term, 0)
                if freq == 0:
                    continue
                df = self.df[term]
                idf = math.log((n_docs - df + 0.5) / (df + 0.5) + 1.0)
                denom = freq + self.k1 * (1.0 - self.b + self.b * dl / max(self.avgdl, 1.0))
                score += idf * (freq * (self.k1 + 1.0)) / denom
            if score > 0.0:
                scores.append((score, idx))

        scores.sort(key=lambda item: item[0], reverse=True)
        return [
            {
                "source": self.docs[idx]["source"],
                "score": round(score, 4),
                "text": self.docs[idx]["text"],
            }
            for score, idx in scores[:top_k]
        ]


_DEFAULT_INDEX: BM25Index | None = None


def get_default_index() -> BM25Index:
    global _DEFAULT_INDEX
    if _DEFAULT_INDEX is None:
        _DEFAULT_INDEX = BM25Index(DEFAULT_KB_PATHS)
    return _DEFAULT_INDEX


def retrieve(query: str, top_k: int = 3, paths: list[Path] | None = None) -> list[dict[str, Any]]:
    """Retrieve the top-k Moldovan reference passages matching ``query``."""
    index = BM25Index(paths) if paths is not None else get_default_index()
    return index.retrieve(query, top_k=top_k)


def build_rag_prompt(
    query: str,
    top_k: int = 3,
    paths: list[Path] | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    """Build a grounded Romanian prompt citing retrieved local references."""
    refs = retrieve(query, top_k=top_k, paths=paths)
    if not refs:
        return query, []
    ref_block = "\n".join(
        f"[Referință {i} — {r['source']}]: {r['text']}"
        for i, r in enumerate(refs, start=1)
    )
    prompt = (
        "Răspunde scurt, precis și corect în limba română (cu diacritice ș, ț, ă, î, â) "
        "folosind EXCLUSIV referințele oficiale de mai jos:\n\n"
        f"{ref_block}\n\n"
        f"Întrebare: {query}"
    )
    return prompt, refs


def main() -> None:
    import json

    if len(sys.argv) < 2:
        print('Usage: python -m forge.rag "<query>"', file=sys.stderr)
        sys.exit(2)
    prompt, refs = build_rag_prompt(" ".join(sys.argv[1:]))
    print(json.dumps({"references": refs, "prompt": prompt}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
