"""Moldovan-Romanian & English corpus builder for RO-Quant calibration and evaluation.

Builds strictly separated calibration and held-out evaluation corpora under ``corpus/``:
  - ``cal_en.txt``: English Wikipedia baseline (~60-80+ chunks at 512 tokens)
  - ``cal_ro_general.txt``: Clean Moldovan-Romanian Wikipedia prose
  - ``cal_ro_legal.txt``: Authentic Moldovan legislation (Constituția RM, Codul penal RM,
    Legea cetățeniei RM, Legea 344/1994, Declarația de independență) from ro.wikisource.org
  - ``cal_ro_tools.txt``: Moldovan-Romanian ChatML function-calling traces
    (create_docx, create_xlsx, create_json_extract)
  - ``cal_ro_full.txt``: Balanced interleaved mix (45% general RO / 35% legal / 20% tools)
  - ``eval_ro_general.txt``: Held-out Moldovan-Romanian Wikipedia (disjoint titles & 0% overlap)
  - ``eval_ro_legal.txt``: Held-out Moldovan legislation (disjoint laws & 0% overlap)
  - ``eval_qa_md_30.json``: 30 deterministic Moldovan QA + legal + tool-calling test cases
"""

from __future__ import annotations

import html
import json
import re
import time
import unicodedata
from pathlib import Path
from typing import Any

import requests
from bs4 import BeautifulSoup

REPO_ROOT = Path(__file__).resolve().parent.parent
CORPUS_DIR = REPO_ROOT / "corpus"

USER_AGENT = "RO-Quant-Forge/1.0 (Moldova Hackathon; research@ro-quant.local)"
REQUEST_TIMEOUT = 25

# Strictly disjoint Wikipedia article sets
EN_CAL_TITLES = [
    "Moldova",
    "Chișinău",
    "History of Moldova",
    "Economy of Moldova",
    "Geography of Moldova",
    "European Union",
    "Natural language processing",
    "Machine learning",
    "Quantization (signal processing)",
    "Computer science",
    "Agriculture",
    "Renewable energy",
    "Constitutional law",
    "Public administration",
    "Education",
    "Medicine",
    "Economics",
    "Central bank",
    "Rule of law",
    "Romania",
    "Danube",
    "Viticulture",
    "Climate change",
    "Cybersecurity",
]

RO_CAL_TITLES = [
    "Republica Moldova",
    "Chișinău",
    "Istoria Republicii Moldova",
    "Economia Republicii Moldova",
    "Geografia Republicii Moldova",
    "Bălți",
    "Cahul",
    "Orhei",
    "Soroca",
    "Găgăuzia",
    "Parlamentul Republicii Moldova",
    "Guvernul Republicii Moldova",
    "Banca Națională a Moldovei",
    "Limba română",
    "Mihai Eminescu",
    "Ion Creangă",
    "Grigore Vieru",
    "Ștefan cel Mare",
    "Uniunea Europeană",
    "Agricultură",
    "Informatică",
    "Medicină",
    "Educație",
    "Energie regenerabilă",
    "Cultura Republicii Moldova",
    "Nistru",
    "Prut",
    "Cricova",
    "Vin",
    "Drept constituțional",
]

RO_EVAL_TITLES = [
    "Tiraspol",
    "Ungheni",
    "Strășeni",
    "Codrii",
    "Universitatea Tehnică a Moldovei",
    "Universitatea de Stat din Moldova",
    "Academia de Științe a Moldovei",
    "Vinificația în Republica Moldova",
    "Transportul în Republica Moldova",
    "Sănătatea în Republica Moldova",
    "Cetatea Soroca",
    "Orheiul Vechi",
    "Mănăstirea Căpriana",
    "Bender",
    "Iași",
    "București",
    "Cluj-Napoca",
    "Delta Dunării",
    "Marea Neagră",
    "Carpații",
    "Inteligență artificială",
    "Biologie",
    "Astronomie",
    "Chimie",
]

# Strictly disjoint Moldovan laws from ro.wikisource.org (official public texts;
# legis.md is behind a Cloudflare challenge so we use open Wikisource mirrors).
LEGAL_CAL_PAGES = [
    "Constituția Republicii Moldova",
    "Declarația de independență a Republicii Moldova",
    "LEGE Nr. 344 din 23-12-1994",
    "Legea cetățeniei Republicii Moldova",
    "Codul penal al Republicii Moldova",
]

LEGAL_EVAL_PAGES = [
    "Legea nr. 190-XV din 08.05.2003",
    "Legea Nr. 191 din 12 noiembrie 1998",
    "Legea nr. 764-XV/2001",
    "Legea nr. 8 din 14 martie 1996 privind dreptul de autor și drepturile conexe",
]

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_WIKI_CITATION_RE = re.compile(
    r"\[(?:\d+|necesită citare|edit|modificare|surse|a|b|c|d|e|f|note\s*\d*|clarificare necesară)\]",
    re.IGNORECASE,
)
_MASKED_TOKEN_RE = re.compile(r"(?:<NE>|\[NE\]|__NE__|\[MASK\]|<mask>|<MASK>)", re.IGNORECASE)
_CEDILLA_MAP = str.maketrans(
    {
        "\u015f": "\u0219",  # ş -> ș
        "\u015e": "\u0218",  # Ş -> Ș
        "\u0163": "\u021b",  # ţ -> ț
        "\u0162": "\u021a",  # Ţ -> Ț
    }
)
_BOILERPLATE_PREFIXES = (
    "vezi și",
    "referințe",
    "bibliografie",
    "legături externe",
    "note și referințe",
    "see also",
    "references",
    "external links",
    "further reading",
)


def normalize_ro_text(text: str, min_paragraph_len: int = 40) -> str:
    """Normalize Romanian/English prose: NFC, legacy cedillas -> comma-below, clean HTML/masks."""
    if not text:
        return ""
    cleaned = html.unescape(text)
    cleaned = _HTML_TAG_RE.sub(" ", cleaned)
    cleaned = _MASKED_TOKEN_RE.sub(" ", cleaned)
    # Normalize Unicode to NFC first, then fix legacy cedillas, then re-NFC
    cleaned = unicodedata.normalize("NFC", cleaned)
    cleaned = cleaned.translate(_CEDILLA_MAP)
    cleaned = unicodedata.normalize("NFC", cleaned)
    cleaned = _WIKI_CITATION_RE.sub("", cleaned)
    # Remove MediaWiki section markers like "== Heading =="
    cleaned = re.sub(r"^\s*=+\s*.*?\s*=+\s*$", "", cleaned, flags=re.MULTILINE)
    # Collapse inline whitespace per line while keeping paragraph breaks
    raw_paragraphs = re.split(r"\n\s*\n+", cleaned.replace("\r\n", "\n").replace("\r", "\n"))
    kept: list[str] = []
    for para in raw_paragraphs:
        lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in para.splitlines()]
        joined = " ".join(ln for ln in lines if ln)
        joined = re.sub(r"\s+([,.;:!?])", r"\1", joined)
        joined = re.sub(r" {2,}", " ", joined).strip()
        if len(joined) < min_paragraph_len:
            continue
        low = joined.lower()
        if any(low.startswith(bp) and len(joined) < 120 for bp in _BOILERPLATE_PREFIXES):
            continue
        kept.append(joined)
    return "\n\n".join(kept)


def _session() -> requests.Session:
    sess = requests.Session()
    sess.headers.update({"User-Agent": USER_AGENT})
    return sess


def fetch_wikipedia_articles(titles: list[str], lang: str = "ro") -> dict[str, str]:
    """Fetch plain-text extracts from Wikipedia API in batches of 5."""
    sess = _session()
    url = f"https://{lang}.wikipedia.org/w/api.php"
    results: dict[str, str] = {}
    for i in range(0, len(titles), 5):
        batch = titles[i : i + 5]
        params = {
            "action": "query",
            "prop": "extracts",
            "explaintext": "1",
            "redirects": "1",
            "format": "json",
            "titles": "|".join(batch),
        }
        try:
            resp = sess.get(url, params=params, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            pages = resp.json().get("query", {}).get("pages", {})
            for page in pages.values():
                title = page.get("title", "")
                extract = page.get("extract", "")
                if extract:
                    norm = normalize_ro_text(extract)
                    if norm:
                        results[title] = norm
        except (requests.RequestException, ValueError) as exc:
            print(f"[warn] Wikipedia ({lang}) batch {batch} failed: {exc}")
        time.sleep(0.15)
    return results


def fetch_wikisource_page(title: str) -> str:
    """Fetch rendered HTML from ro.wikisource.org and extract clean normalized legal text."""
    sess = _session()
    url = "https://ro.wikisource.org/w/api.php"
    params = {
        "action": "parse",
        "page": title,
        "prop": "text",
        "redirects": "1",
        "format": "json",
    }
    resp = sess.get(url, params=params, timeout=REQUEST_TIMEOUT)
    resp.raise_for_status()
    data = resp.json()
    raw_html = data.get("parse", {}).get("text", {}).get("*", "")
    if not raw_html:
        return ""
    soup = BeautifulSoup(raw_html, "html.parser")
    # Drop navigation boxes, edit links, TOC, scripts, styles, headers
    for tag in soup.select(
        "script, style, sup.reference, span.mw-editsection, div.toc, "
        "table.navbox, div.ws-noexport, div.headertemplate, div.footertemplate, "
        "div.licenseContainer, table.metadata, div.noprint"
    ):
        tag.decompose()
    blocks: list[str] = []
    for elem in soup.find_all(["p", "li", "dd", "h2", "h3", "h4"]):
        if elem.find_parent("table", class_="navbox"):
            continue
        txt = elem.get_text(" ", strip=True)
        if txt:
            blocks.append(txt)
    return normalize_ro_text("\n\n".join(blocks), min_paragraph_len=40)


def fetch_moldovan_legal(
    cal_pages: list[str] = LEGAL_CAL_PAGES,
    eval_pages: list[str] = LEGAL_EVAL_PAGES,
    max_cal_chars_per_doc: int = 160_000,
    max_eval_chars_per_doc: int = 80_000,
) -> tuple[str, str]:
    """Fetch strictly disjoint Moldovan legal corpora from public ro.wikisource.org."""
    cal_parts: list[str] = []
    for title in cal_pages:
        try:
            text = fetch_wikisource_page(title)
            if text:
                if len(text) > max_cal_chars_per_doc:
                    cut = text.rfind("\n\n", 0, max_cal_chars_per_doc)
                    text = text[: cut if cut > 0 else max_cal_chars_per_doc]
                print(f"[legal cal] {title}: {len(text):,} chars")
                cal_parts.append(text)
        except (requests.RequestException, ValueError) as exc:
            print(f"[warn] Wikisource cal page '{title}' failed: {exc}")
        time.sleep(0.2)

    eval_parts: list[str] = []
    for title in eval_pages:
        try:
            text = fetch_wikisource_page(title)
            if text:
                if len(text) > max_eval_chars_per_doc:
                    cut = text.rfind("\n\n", 0, max_eval_chars_per_doc)
                    text = text[: cut if cut > 0 else max_eval_chars_per_doc]
                print(f"[legal eval] {title}: {len(text):,} chars")
                eval_parts.append(text)
        except (requests.RequestException, ValueError) as exc:
            print(f"[warn] Wikisource eval page '{title}' failed: {exc}")
        time.sleep(0.2)

    return "\n\n".join(cal_parts), "\n\n".join(eval_parts)


def _para_key(para: str) -> str:
    return re.sub(r"\s+", " ", para.lower()).strip()


def deduplicate_eval_against_cal(cal_texts: list[str], eval_text: str) -> tuple[str, int]:
    """Remove from ``eval_text`` any paragraph appearing in any calibration corpus."""
    cal_keys: set[str] = set()
    for text in cal_texts:
        for para in text.split("\n\n"):
            p = _para_key(para)
            if len(p) >= 40:
                cal_keys.add(p)

    kept: list[str] = []
    seen_eval: set[str] = set()
    removed = 0
    for para in eval_text.split("\n\n"):
        p = _para_key(para)
        if len(p) < 40:
            continue
        if p in cal_keys or p in seen_eval:
            removed += 1
            continue
        seen_eval.add(p)
        kept.append(para)
    return "\n\n".join(kept), removed


def build_ro_tools_corpus() -> str:
    """Generate ~90 clean Moldovan-Romanian ChatML function-calling traces.

    Uses ``create_docx``, ``create_xlsx``, and ``create_json_extract``.
    Strictly disjoint from ``eval_qa_md_30.json`` prompts.
    """
    system_msg = (
        "Ești un asistent AI suveran pentru instituțiile și cetățenii din Republica Moldova. "
        "Răspunzi clar în limba română corectă (cu diacritice ș, ț, ă, î, â) și apelezi "
        "instrumentele disponibile în format JSON valid atunci când utilizatorul solicită "
        "generarea unui document DOCX, a unui registru XLSX sau extragerea structurată JSON."
    )

    docx_scenarios = [
        ("Chișinău", "Primăria Municipiului Chișinău", "reparația iluminatului stradal pe bd. Ștefan cel Mare", "Iurie Cebanu", "450000"),
        ("Bălți", "Primăria Municipiului Bălți", "modernizarea terenului de sport al Liceului Teoretic Mihai Eminescu", "Elena Rusu", "280000"),
        ("Cahul", "Consiliul Raional Cahul", "achiziția de calculatoare pentru biblioteca publică raională", "Vasile Munteanu", "165000"),
        ("Orhei", "Primăria Orașului Orhei", "reabilitarea trotuarelor din sectorul Nordic", "Ana Moraru", "320000"),
        ("Soroca", "Spitalul Raional Soroca", "procurarea echipamentelor de diagnostic ecografic", "Dr. Mihai Rotaru", "790000"),
        ("Ungheni", "Primăria Municipiului Ungheni", "instalarea panourilor fotovoltaice pe clădirea grădiniței nr. 5", "Olga Cojocaru", "510000"),
        ("Strășeni", "Liceul Teoretic Strășeni", "organizarea olimpiadei raionale de informatică și matematică", "Prof. Ion Lungu", "42000"),
        ("Hîncești", "Primăria Orașului Hîncești", "extinderea rețelei de apă potabilă în sectorul de vest", "Sergiu Ciobanu", "640000"),
        ("Comrat", "Direcția Educație UTA Găgăuzia", "tipărirea ghidurilor metodice bilingve pentru școlile primare", "Maria Tănase", "125000"),
        ("Edineț", "Primăria Orașului Edineț", "amenajarea parcului central și plantarea a 200 de arbori", "Gheorghe Ursu", "195000"),
        ("Căușeni", "Consiliul Raional Căușeni", "îmbunătățirea izolației termice a centrului medical comunitar", "Natalia Sandu", "410000"),
        ("Florești", "Primăria Orașului Florești", "reparația acoperișului casei de cultură", "Victor Popa", "375000"),
        ("Drochia", "Asociația Fermierilor din Drochia", "programul de irigare prin picurare pentru livezile de măr", "Andrei Bălan", "530000"),
        ("Anenii Noi", "Primăria Anenii Noi", "crearea unui centru de zi pentru persoane vârstnice", "Ludmila Grosu", "290000"),
        ("Călărași", "Primăria Orașului Călărași", "promovarea traseului turistic vitivinicol Codrii", "Cristian Sîrbu", "110000"),
        ("Nisporeni", "Primăria Orașului Nisporeni", "digitalizarea arhivei stării civile și scanarea registrelor", "Diana Bejan", "145000"),
        ("Ialoveni", "Primăria Orașului Ialoveni", "construcția unei piste de biciclete între cartierul Centru și parc", "Petru Cazacu", "260000"),
        ("Fălești", "Gimnaziul Fălești", "dotarea laboratorului de fizică și chimie cu truse experimentale", "Svetlana Dima", "98000"),
        ("Rezina", "Primăria Orașului Rezina", "consolidarea zidului de sprijin din zona riverană Nistrului", "Radu Țurcanu", "480000"),
        ("Sîngerei", "Primăria Sîngerei", "instalarea stațiilor de colectare selectivă a deșeurilor", "Tatiana Chiriac", "175000"),
        ("Glodeni", "Casa de Cultură Glodeni", "organizarea festivalului folcloric de primăvară", "Alexandru Josan", "65000"),
        ("Rîșcani", "Consiliul Raional Rîșcani", "modernizarea stației de epurare a apelor uzate", "Dumitru Scutaru", "920000"),
        ("Telenești", "Primăria Telenești", "reparația sălii festive a centrului pentru tineret", "Irina Plăcintă", "155000"),
        ("Leova", "Primăria Orașului Leova", "reabilitarea drumului de acces spre piața agroalimentară", "Nicolae Vrabie", "340000"),
        ("Cimișlia", "Primăria Cimișlia", "extinderea sistemului de supraveghere video în zonele pietonale", "Ecaterina Roșca", "130000"),
        ("Criuleni", "Consiliul Raional Criuleni", "organizarea cursurilor de alfabetizare digitală pentru seniori", "Oleg Macovei", "54000"),
        ("Cantemir", "Primăria Cantemir", "dotarea serviciului local de pompieri cu echipament de protecție", "Marin Spînu", "215000"),
        ("Basarabeasca", "Primăria Basarabeasca", "schimbarea tâmplăriei la școala primară nr. 2", "Larisa Gogu", "185000"),
        ("Ștefan Vodă", "Primăria Ștefan Vodă", "modernizarea iluminatului în curțile blocurilor locative", "Vitalie Negru", "235000"),
        ("Ocnița", "Consiliul Raional Ocnița", "construcția unei rampe de acces pentru persoane cu dizabilități", "Angela Bostan", "88000"),
    ]

    xlsx_scenarios = [
        ("Buget_Trim1_Chisinau.xlsx", "Buget Local", ["Categorie", "Planificat (MDL)", "Executat (MDL)", "Diferență (MDL)"], [["Educație", "1250000", "1190000", "-60000"], ["Infrastructură", "980000", "1020000", "40000"], ["Sănătate", "640000", "635000", "-5000"]]),
        ("Recolta_Livezi_Orhei.xlsx", "Recoltă 2026", ["Cultură", "Suprafață (ha)", "Cantitate (tone)", "Preț mediu (MDL/kg)"], [["Mere Gala", "45", "1120", "11.5"], ["Prune Stanley", "32", "680", "9.8"], ["Nuci", "18", "42", "58.0"]]),
        ("Cheltuieli_IT_Liceu.xlsx", "Achiziții IT", ["Articol", "Cantitate", "Preț unitar (MDL)", "Total (MDL)"], [["Laptop educațional", "25", "11500", "287500"], ["Proiector HD", "6", "9800", "58800"], ["Router Wi-Fi 6", "10", "2400", "24000"]]),
        ("Facturi_Energie_Balti.xlsx", "Energie", ["Lună", "Consum (kWh)", "Tarif (MDL)", "Cost (MDL)"], [["Ianuarie", "18400", "2.64", "48576"], ["Februarie", "16900", "2.64", "44616"], ["Martie", "14200", "2.64", "37488"]]),
        ("Registru_Granturi_Cahul.xlsx", "Granturi", ["Beneficiar", "Localitate", "Domeniu", "Sumă (MDL)"], [["SRL Vinuri Sud", "Cahul", "Viticultură", "250000"], ["GT Poiana Verde", "Crihana Veche", "Ecologie", "140000"], ["AO Tinerii Activi", "Giurgiulești", "Educație", "85000"]]),
        ("Stoc_Medicamente_Soroca.xlsx", "Farmacie", ["Denumire", "Lot", "Cantitate", "Termen expirare"], [["Paracetamol 500mg", "LT-2026-01", "420", "2028-04-30"], ["Ibuprofen 400mg", "LT-2026-04", "310", "2027-11-15"], ["Vitamina C 1000mg", "LT-2026-07", "550", "2028-08-20"]]),
        ("Note_Olimpiada_Informatica.xlsx", "Clasament", ["Elev", "Clasă", "Punctaj", "Mențiune"], [["Andrei Cojocaru", "XII-A", "97", "Premiul I"], ["Sofia Moraru", "XI-B", "92", "Premiul II"], ["Vladislav Rusu", "XII-C", "88", "Premiul III"]]),
        ("Flota_Transport_Ungheni.xlsx", "Autobuze", ["Număr înmatriculare", "Rută", "Kilometri/lună", "Consum (L/100km)"], [["UN-AB-104", "Centru - Dănuțeni", "4850", "21.4"], ["UN-AB-208", "Gară - Tineretului", "5120", "19.8"], ["UN-AB-315", "Zăgărencea - Piață", "4390", "20.2"]]),
        ("Salarii_Departament_IT.xlsx", "State plată", ["Angajat", "Funcție", "Salariu brut (MDL)", "Impozit venit 12%"], [["Radu Ciobanu", "Inginer ML", "42000", "5040"], ["Elena Sîrbu", "Analist date", "34000", "4080"], ["Mihai Popescu", "Administrator Linux", "31000", "3720"]]),
        ("Vanzari_Paine_Straseni.xlsx", "Vânzări", ["Produs", "Unități", "Preț (MDL)", "Venit (MDL)"], [["Pâine integrală", "1240", "14.5", "17980"], ["Franzelă tradițională", "2100", "9.0", "18900"], ["Colac împletit", "380", "28.0", "10640"]]),
        ("Export_Vinuri_Cricova.xlsx", "Exporturi", ["Țară destinație", "Volum (litri)", "Valoare (EUR)", "Tip vin"], [["România", "85000", "425000", "Spumant brut"], ["Polonia", "42000", "198000", "Fetească Neagră"], ["Germania", "31000", "172000", "Rara Neagră"]]),
        ("Investitii_Solar_Hincesti.xlsx", "Fotovoltaic", ["Obiectiv", "Putere (kW)", "Economie anuală (MDL)", "Amortizare (ani)"], [["Școala nr. 1", "45", "132000", "4.8"], ["Primărie", "30", "89000", "5.1"], ["Grădinița Ghiocel", "20", "58000", "5.3"]]),
        ("Cursuri_Formare_BNM.xlsx", "Participanți", ["Modul", "Nr. cursanți", "Ore academice", "Absolvire (%)"], [["Securitate cibernetică", "64", "24", "96.9"], ["Raportare IFRS", "48", "32", "93.8"], ["Analiză financiară", "52", "16", "98.1"]]),
        ("Proiecte_Apa_Canal_Causeni.xlsx", "Lucrări", ["Stradă", "Lungime (m)", "Cost estimat (MDL)", "Stadiu"], [["str. Păcii", "1200", "840000", "Finalizat"], ["str. Independenței", "850", "595000", "În execuție"], ["str. Tineretului", "640", "448000", "Proiectare"]]),
        ("Inventar_Biblioteca_USM.xlsx", "Cărți", ["Domeniu", "Exemplare totale", "Împrumutate", "Disponibile"], [["Informatică", "3420", "680", "2740"], ["Drept", "5180", "1120", "4060"], ["Matematică", "2890", "410", "2480"]]),
        ("Taxa_Locala_Floresti.xlsx", "Încasări", ["Tip taxă", "Contribuabili", "Suma datorată (MDL)", "Colectat (%)"], [["Impozit imobiliar", "4250", "1450000", "89.4"], ["Taxa de salubrizare", "5100", "612000", "82.1"], ["Taxa comercială", "320", "768000", "94.7"]]),
        ("Culturi_Cereale_Drochia.xlsx", "Producție", ["Cultură", "Hectare", "Randament (t/ha)", "Total (tone)"], [["Grâu de toamnă", "310", "4.8", "1488"], ["Porumb boabe", "240", "6.2", "1488"], ["Floarea-soarelui", "195", "2.7", "526.5"]]),
        ("Program_Vaccinare_Ialoveni.xlsx", "Statistici", ["Centru medical", "Doze planificate", "Doze administrate", "Acoperire (%)"], [["CM Ialoveni", "900", "846", "94.0"], ["CM Costești", "550", "495", "90.0"], ["CM Bardar", "420", "391", "93.1"]]),
        ("Cheltuieli_Reparatii_Calarasi.xlsx", "Deviz", ["Material", "Unitate", "Cantitate", "Cost (MDL)"], [["Ciment M400", "sac 40kg", "180", "21600"], ["Nisip spălat", "m³", "28", "14000"], ["Pietriș granit", "m³", "22", "15400"]]),
        ("Indicatori_SME_Nisporeni.xlsx", "Companii", ["Sector", "Nr. firme active", "Angajați", "Cifră afaceri (mil. MDL)"], [["Agroalimentar", "42", "380", "118.4"], ["Comerț cu amănuntul", "95", "410", "94.2"], ["Servicii IT", "11", "68", "24.6"]]),
        ("Registru_Avarii_Rezina.xlsx", "Intervenții", ["Data", "Zonă", "Tip avarie", "Durată remediere (ore)"], [["2026-10-03", "Sector Centru", "Avarie apă potabilă", "4.5"], ["2026-10-12", "Str. 27 August", "Pană iluminat stradal", "2.0"], ["2026-10-19", "Cartier Gară", "Conductă termică", "6.0"]]),
        ("Bilant_Turism_OrheiulVechi.xlsx", "Vizitatori", ["Trimestru", "Turiști locali", "Turiști străini", "Venit bilete (MDL)"], [["T1", "11200", "2400", "272000"], ["T2", "24800", "8900", "674000"], ["T3", "31500", "12600", "882000"]]),
        ("Evaluare_Scoala_Singerei.xlsx", "Rezultate", ["Disciplină", "Media generală", "Rata promovare (%)", "Note de 10"], [["Matematică", "7.84", "94.2", "14"], ["Limba română", "8.31", "98.5", "23"], ["Informatică", "8.65", "99.1", "29"]]),
        ("Contracte_Furnizori_AneniiNoi.xlsx", "Furnizori", ["Companie", "Cod fiscal (IDNO)", "Obiect", "Valoare (MDL)"], [["SRL TermoNord", "1012600018421", "Încălzire centralizată", "640000"], ["SRL AgroPiese", "1015600029140", "Utilaje comunale", "295000"], ["SRL ElectroLine", "1018600044312", "Cabluri și corpuri LED", "184000"]]),
        ("Plan_Impadurire_Codrii.xlsx", "Silvicultură", ["Specie", "Puieți plantați", "Suprafață (ha)", "Rata prindere (%)"], [["Stejar pedunculat", "18000", "6.5", "91.2"], ["Salcâm alb", "24000", "8.0", "94.5"], ["Frasin", "12000", "4.0", "89.8"]]),
        ("Consum_Apa_Telenesti.xlsx", "Hidro", ["Localitate", "Abonați", "Volum (m³)", "Pierderi (%)"], [["Telenești", "2480", "18400", "14.2"], ["Mîndrești", "690", "4920", "18.5"], ["Sărătenii Vechi", "540", "3780", "16.1"]]),
        ("Bilete_Tren_CFM.xlsx", "Cale ferată", ["Rută", "Călători/lună", "Tarif (MDL)", "Venit (MDL)"], [["Chișinău - Iași", "8420", "130", "1094600"], ["Chișinău - Ungheni", "6150", "45", "276750"], ["Chișinău - Bălți", "4880", "65", "317200"]]),
        ("Subventii_AIPA_Leova.xlsx", "Subvenții", ["Dosar", "Solicitant", "Măsură", "Sumă aprobată (MDL)"], [["AIPA-2026-112", "GT Valea Prutului", "Mecanizare", "312000"], ["AIPA-2026-148", "SRL Vița Aurie", "Sere moderne", "468000"], ["AIPA-2026-201", "ÎI Stupina Sud", "Apicultură", "95000"]]),
        ("Audit_Energetic_Cimislia.xlsx", "Eficiență", ["Clădire", "Clasă curentă", "Clasă țintă", "Reducere CO2 (t/an)"], [["Primărie", "D", "B", "18.4"], ["Liceul Mihai Eminescu", "E", "B", "41.2"], ["Spitalul raional", "E", "C", "63.8"]]),
        ("Program_Cultural_Comrat.xlsx", "Evenimente", ["Eveniment", "Dată", "Buget (MDL)", "Participanți estimați"], [["Ziua Vinului Găgăuz", "2026-11-08", "180000", "4500"], ["Târgul Meșterilor", "2026-12-06", "75000", "1800"], ["Concert de Crăciun", "2026-12-24", "95000", "2200"]]),
    ]

    extract_scenarios = [
        ("Factura nr. F-2026/0841 din 14.11.2026 emisă de SRL MoldTech Solutions (IDNO 1019600048215) către Primăria Orhei. Total fără TVA: 50.000,00 MDL. TVA 20%: 10.000,00 MDL. Total de plată: 60.000,00 MDL. Termen scadent: 30.11.2026.",
         {"numar_factura": "F-2026/0841", "data": "2026-11-14", "furnizor": "SRL MoldTech Solutions", "idno": "1019600048215", "beneficiar": "Primăria Orhei", "total_fara_tva": 50000.0, "tva_mdl": 10000.0, "total_mdl": 60000.0, "scadenta": "2026-11-30"}),
        ("Contract de prestări servicii nr. 142/CS încheiat la Chișinău pe 03.09.2026 între Universitatea Tehnică a Moldovei și SRL CyberGuard MD (IDNO 1020600033912). Valoare: 185.000 MDL cu TVA inclus. Durata: 12 luni.",
         {"numar_contract": "142/CS", "data": "2026-09-03", "loc": "Chișinău", "beneficiar": "Universitatea Tehnică a Moldovei", "prestator": "SRL CyberGuard MD", "idno": "1020600033912", "valoare_mdl": 185000.0, "durata_luni": 12}),
        ("Certificat de înregistrare fiscală: ÎI Agro-Sud Cahul, administrator Ion Bejan, adresa str. Ștefan cel Mare 24, mun. Cahul, cod poștal MD-3909, IDNO 1014603009128, activitate principală: cultivarea strugurilor.",
         {"entitate": "ÎI Agro-Sud Cahul", "administrator": "Ion Bejan", "adresa": "str. Ștefan cel Mare 24, mun. Cahul", "cod_postal": "MD-3909", "idno": "1014603009128", "activitate": "cultivarea strugurilor"}),
        ("Dispoziție a Primăriei mun. Bălți nr. 88 din 22.10.2026 privind alocarea a 72.500 MDL din fondul de rezervă pentru reparația centralei termice de la Grădinița nr. 12. Responsabil: viceprimarul Andrei Rusu.",
         {"numar_act": "88", "data": "2026-10-22", "institutie": "Primăria mun. Bălți", "suma_mdl": 72500.0, "scop": "reparația centralei termice de la Grădinița nr. 12", "responsabil": "Andrei Rusu"}),
        ("Cerere de rambursare TVA depusă de SRL Vinăria Codrilor (IDNO 1007600051290) pentru perioada august 2026. Suma solicitată: 143.200 MDL. Cont IBAN: MD24AG000000022512345678 la BC Moldova Agroindbank SA.",
         {"companie": "SRL Vinăria Codrilor", "idno": "1007600051290", "perioada": "august 2026", "suma_rambursare_mdl": 143200.0, "iban": "MD24AG000000022512345678", "banca": "BC Moldova Agroindbank SA"}),
        ("Proces-verbal de recepție nr. 19 din 05.12.2026: SRL SolarMD Construct a predat instalația fotovoltaică de 60 kW la Spitalul Raional Ungheni. Cost final: 710.000 MDL. Perioada de garanție: 10 ani.",
         {"numar_pv": "19", "data": "2026-12-05", "contractor": "SRL SolarMD Construct", "beneficiar": "Spitalul Raional Ungheni", "putere_kw": 60, "cost_mdl": 710000.0, "garantie_ani": 10}),
        ("Adeverință salarială pentru cetățeanul Victor Munteanu, angajat ca inginer software la SRL CodeMoldova (IDNO 1021600011204). Salariul lunar brut: 38.000 MDL. Rețineri CAS/CNAM și impozit pe venit 12% aplicate conform Codului Fiscal.",
         {"nume": "Victor Munteanu", "functie": "inginer software", "angajator": "SRL CodeMoldova", "idno": "1021600011204", "salariu_brut_mdl": 38000.0}),
        ("Anunț de licitație publică MTender ID ocds-b3wdp1-MD-17319002: Primăria Strășeni achiziționează lucrări de iluminat LED în valoare estimată de 390.000 MDL fără TVA. Termen limită de depunere a ofertelor: 28.12.2026 ora 14:00.",
         {"mtender_id": "ocds-b3wdp1-MD-17319002", "autoritate": "Primăria Strășeni", "obiect": "lucrări de iluminat LED", "valoare_estimata_mdl": 390000.0, "termen_limita": "2026-12-28T14:00"}),
        ("Bon fiscal nr. 004192 eliberat de Farmacia Orient Chișinău la data de 17.11.2026. Produse: Amoxicilină 500mg (95 MDL), Termometru digital (145 MDL). Total achitat cu cardul: 240,00 MDL. TVA inclus: 17,78 MDL.",
         {"numar_bon": "004192", "comerciant": "Farmacia Orient Chișinău", "data": "2026-11-17", "total_mdl": 240.0, "tva_mdl": 17.78, "metoda_plata": "card"}),
        ("Notificare oficială de la Inspectoratul Fiscal de Stat: SRL Nord Logistic (IDNO 1011602007741, mun. Bălți) este obligată să prezinte darea de seamă IPC21 până la 25.12.2026. Contact inspector: e.moraru@sfs.md.",
         {"emitent": "Inspectoratul Fiscal de Stat", "contribuabil": "SRL Nord Logistic", "idno": "1011602007741", "localitate": "mun. Bălți", "formular": "IPC21", "termen": "2026-12-25", "contact": "e.moraru@sfs.md"}),
    ]

    # Add 20 more varied extraction traces by templated Moldovan municipal notices
    extra_extract_cities = [
        ("Soroca", "1013607004411", "reparația bibliotecii", 128000, "SRL EdilNord"),
        ("Edineț", "1016604008812", "pavarea trotuarului", 214000, "SRL DrumBun"),
        ("Căușeni", "1012608005523", "instalarea camerelor video", 94000, "SRL SecuMD"),
        ("Florești", "1017607009134", "dotarea sălii de sport", 162000, "SRL SportPlus"),
        ("Drochia", "1018604003345", "extinderea apeductului", 345000, "SRL HidroVest"),
        ("Ialoveni", "1015600066456", "reabilitarea iluminatului", 275000, "SRL LuxVolt"),
        ("Hîncești", "1014605002267", "modernizarea parcului", 198000, "SRL VerdeParc"),
        ("Călărași", "1016609007778", "achiziția de manuale", 82000, "SRL TiparCodru"),
        ("Nisporeni", "1019609001189", "izolare termică școală", 420000, "SRL TermoCodru"),
        ("Rezina", "1013606008890", "reparație acoperiș", 289000, "SRL AcoperisMD"),
        ("Sîngerei", "1017602006601", "stație de autobuz", 115000, "SRL TransStruct"),
        ("Fălești", "1011602004412", "laborator informatică", 230000, "SRL EduTechMD"),
        ("Glodeni", "1015602003323", "sală de lectură", 96000, "SRL MobilaNord"),
        ("Rîșcani", "1018602007734", "canalizare pluvială", 365000, "SRL AquaConstruct"),
        ("Telenești", "1012606001145", "teren de joacă", 134000, "SRL PlayMoldova"),
        ("Leova", "1014605009956", "împrejmuire cimitir", 88000, "SRL ConstructSud"),
        ("Cimișlia", "1016605005567", "echipament medical", 310000, "SRL MedEquipMD"),
        ("Criuleni", "1019600008878", "panouri solare liceu", 455000, "SRL EcoSunMD"),
        ("Cantemir", "1013603002289", "digitalizare arhivă", 74000, "SRL ArhivaSoft"),
        ("Ștefan Vodă", "1017608004490", "piață agroalimentară", 268000, "SRL AgroStruct"),
    ]
    for idx, (city, idno, desc, val, vendor) in enumerate(extra_extract_cities, start=11):
        txt = (
            f"Raport de achiziție publică nr. AP-2026-{idx:03d} al Primăriei {city}. "
            f"Furnizor desemnat: {vendor} (IDNO {idno}). Obiectul achiziției: {desc}. "
            f"Valoare contractuală: {val:,}.00 MDL (inclusiv TVA 20%: {round(val / 6, 2):.2f} MDL).".replace(",", " ")
        )
        obj = {
            "numar_raport": f"AP-2026-{idx:03d}",
            "autoritate": f"Primăria {city}",
            "furnizor": vendor,
            "idno": idno,
            "obiect": desc,
            "valoare_mdl": float(val),
            "tva_mdl": round(val / 6, 2),
        }
        extract_scenarios.append((txt, obj))

    traces: list[str] = []

    for i, (city, org, topic, author, budget) in enumerate(docx_scenarios, start=1):
        user_prompt = (
            f"Redactează o notă informativă în format Word (DOCX) pentru {org} din {city} "
            f"privind {topic}, cu un buget estimat de {int(budget):,} MDL. "
            f"Autorul documentului este {author}.".replace(",", " ")
        )
        call_args = {
            "filename": f"nota_{city.lower().replace(' ', '_').replace('ș', 's').replace('ț', 't').replace('ă', 'a').replace('î', 'i').replace('â', 'a')}_{i:02d}.docx",
            "title": f"Notă informativă: {topic.capitalize()}",
            "organization": org,
            "author": author,
            "budget_mdl": int(budget),
            "sections": [
                {"heading": "Context și justificare", "body": f"Prezenta notă fundamentează necesitatea proiectului privind {topic} în beneficiul comunității din {city}."},
                {"heading": "Estimare bugetară", "body": f"Costul total estimat al lucrărilor și serviciilor constituie {budget} MDL, conform ofertelor de piață și normelor contabile ale Republicii Moldova."},
                {"heading": "Concluzii și pași următori", "body": "Se propune aprobarea documentației de achiziție și inițierea procedurii prin platforma MTender."},
            ],
        }
        assistant_msg = (
            "<tool_call>\n"
            + json.dumps({"name": "create_docx", "arguments": call_args}, ensure_ascii=False)
            + "\n</tool_call>"
        )
        traces.append(
            f"<|im_start|>system\n{system_msg}<|im_end|>\n"
            f"<|im_start|>user\n{user_prompt}<|im_end|>\n"
            f"<|im_start|>assistant\n{assistant_msg}<|im_end|>"
        )

    for filename, sheet, headers, rows in xlsx_scenarios:
        user_prompt = (
            f"Generează un tabel Excel (XLSX) denumit {filename} cu foaia „{sheet}” "
            f"și coloanele {', '.join(headers)}, completat cu următoarele înregistrări: "
            + "; ".join(", ".join(str(x) for x in r) for r in rows)
            + "."
        )
        call_args = {
            "filename": filename,
            "sheet_name": sheet,
            "headers": headers,
            "rows": rows,
        }
        assistant_msg = (
            "<tool_call>\n"
            + json.dumps({"name": "create_xlsx", "arguments": call_args}, ensure_ascii=False)
            + "\n</tool_call>"
        )
        traces.append(
            f"<|im_start|>system\n{system_msg}<|im_end|>\n"
            f"<|im_start|>user\n{user_prompt}<|im_end|>\n"
            f"<|im_start|>assistant\n{assistant_msg}<|im_end|>"
        )

    for raw_text, extracted in extract_scenarios:
        user_prompt = f"Extrage datele structurate în format JSON din următorul document oficial moldovenesc:\n{raw_text}"
        call_args = {
            "schema_name": "document_oficial_md",
            "source_summary": f"Extragere structurată din text administrativ/fiscal ({len(extracted)} câmpuri)",
            "data": extracted,
        }
        assistant_msg = (
            "<tool_call>\n"
            + json.dumps({"name": "create_json_extract", "arguments": call_args}, ensure_ascii=False)
            + "\n</tool_call>"
        )
        traces.append(
            f"<|im_start|>system\n{system_msg}<|im_end|>\n"
            f"<|im_start|>user\n{user_prompt}<|im_end|>\n"
            f"<|im_start|>assistant\n{assistant_msg}<|im_end|>"
        )

    return normalize_ro_text("\n\n".join(traces), min_paragraph_len=20)


def _split_blocks(text: str, target_chars: int = 600) -> list[str]:
    """Split text into ~target_chars chunks along paragraph boundaries."""
    paras = [p.strip() for p in text.split("\n\n") if p.strip()]
    blocks: list[str] = []
    cur: list[str] = []
    cur_len = 0
    for p in paras:
        if cur and cur_len + len(p) > target_chars:
            blocks.append("\n\n".join(cur))
            cur = [p]
            cur_len = len(p)
        else:
            cur.append(p)
            cur_len += len(p)
    if cur:
        blocks.append("\n\n".join(cur))
    return blocks


def build_balanced_full_corpus(general_text: str, legal_text: str, tools_text: str) -> str:
    """Interleave blocks in a 9 : 7 : 4 ratio (45% general / 35% legal / 20% tools).

    Interleaving ensures any prefix consumed by ``llama-imatrix --chunks 60`` keeps
    the exact 45/35/20 distribution.
    """
    gen_blocks = _split_blocks(general_text, 600)
    leg_blocks = _split_blocks(legal_text, 600)
    tool_blocks = _split_blocks(tools_text, 600)

    gi = li = ti = 0
    mixed: list[str] = []
    pattern = ["G"] * 9 + ["L"] * 7 + ["T"] * 4  # 20 slots -> 45% / 35% / 20%
    max_rounds = 18  # 18 * 20 = 360 blocks (~215-260 KB)
    for _ in range(max_rounds):
        for slot in pattern:
            if slot == "G" and gen_blocks:
                mixed.append(gen_blocks[gi % len(gen_blocks)])
                gi += 1
            elif slot == "L" and leg_blocks:
                mixed.append(leg_blocks[li % len(leg_blocks)])
                li += 1
            elif slot == "T" and tool_blocks:
                mixed.append(tool_blocks[ti % len(tool_blocks)])
                ti += 1
    return "\n\n".join(mixed)


def build_eval_qa_md_30() -> list[dict[str, Any]]:
    """Build 30 deterministic Moldovan-Romanian QA + legal + tool-calling eval items."""
    raw_items: list[dict[str, Any]] = [
        # 12 General Moldovan-Romanian QA
        {
            "id": "qa_01",
            "category": "general",
            "prompt": "Care este capitala Republicii Moldova și care este moneda națională oficială?",
            "expected_keywords": ["Chișinău", "leu"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_02",
            "category": "general",
            "prompt": "Numiți cele două râuri principale care formează granițele naturale ale Republicii Moldova la est și la vest.",
            "expected_keywords": ["Nistru", "Prut"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_03",
            "category": "general",
            "prompt": "Ce instituție emite bancnotele și monedele naționale în Republica Moldova?",
            "expected_keywords": ["Banca Națională"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_04",
            "category": "general",
            "prompt": "Când și-a proclamat Republica Moldova independența?",
            "expected_keywords": ["27 august 1991"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_05",
            "category": "general",
            "prompt": "Care este cel mai mare oraș din nordul Republicii Moldova?",
            "expected_keywords": ["Bălți"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_06",
            "category": "general",
            "prompt": "Care este limba oficială a Republicii Moldova conform legislației în vigoare?",
            "expected_keywords": ["română"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_07",
            "category": "general",
            "prompt": "Numiți renumita vinărie subterană situată la nord de Chișinău, cunoscută pentru galerii întinse în calcar.",
            "expected_keywords": ["Cricova"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_08",
            "category": "general",
            "prompt": "Care este principalul poet național celebrat atât în România, cât și în Republica Moldova, autorul poemului „Luceafărul”?",
            "expected_keywords": ["Mihai Eminescu"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_09",
            "category": "general",
            "prompt": "În ce regiune geografică a Europei se află Republica Moldova și care sunt cele două țări vecine ale sale?",
            "expected_keywords": ["România", "Ucraina"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_10",
            "category": "general",
            "prompt": "Ce reprezintă abrevierea UTM în învățământul superior din Republica Moldova?",
            "expected_keywords": ["Universitatea Tehnică"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_11",
            "category": "general",
            "prompt": "Cum se numește autoritatea autonomă teritorială din sudul Republicii Moldova cu centrul administrativ la Comrat?",
            "expected_keywords": ["Găgăuzia"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_12",
            "category": "general",
            "prompt": "Numiți cetatea medievală de pe malul Nistrului asociată cu domnia lui Ștefan cel Mare și situată în nord-estul țării.",
            "expected_keywords": ["Soroca"],
            "expected_tool": None,
            "required_args": [],
        },
        # 10 Moldovan Legal / Fiscal / Labor QA
        {
            "id": "qa_13",
            "category": "legal",
            "prompt": "Care este organul reprezentativ suprem al poporului Republicii Moldova și unica autoritate legislativă a statului?",
            "expected_keywords": ["Parlament"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_14",
            "category": "legal",
            "prompt": "Câți deputați fac parte din Parlamentul Republicii Moldova și pentru ce durată este mandatul lor?",
            "expected_keywords": ["101", "4 ani"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_15",
            "category": "legal",
            "prompt": "Care este cota standard a Taxei pe Valoarea Adăugată (TVA) în Republica Moldova conform Codului Fiscal?",
            "expected_keywords": ["20%"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_16",
            "category": "legal",
            "prompt": "Care este cota unică a impozitului pe venit pentru persoanele fizice în Republica Moldova?",
            "expected_keywords": ["12%"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_17",
            "category": "legal",
            "prompt": "Care este durata normală a timpului de muncă săptămânal stabilită de Codul Muncii al Republicii Moldova?",
            "expected_keywords": ["40"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_18",
            "category": "legal",
            "prompt": "Câte zile calendaristice constituie durata minimă a concediului de odihnă anual plătit în Republica Moldova?",
            "expected_keywords": ["28"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_19",
            "category": "legal",
            "prompt": "Pe ce perioadă este ales Președintele Republicii Moldova conform Constituției?",
            "expected_keywords": ["4 ani"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_20",
            "category": "legal",
            "prompt": "Ce instanță este unica autoritate de jurisdicție constituțională în Republica Moldova?",
            "expected_keywords": ["Curtea Constituțională"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_21",
            "category": "legal",
            "prompt": "La ce dată a fost adoptată Constituția Republicii Moldova?",
            "expected_keywords": ["29 iulie 1994"],
            "expected_tool": None,
            "required_args": [],
        },
        {
            "id": "qa_22",
            "category": "legal",
            "prompt": "Ce formă de guvernământ are Republica Moldova potrivit Constituției sale?",
            "expected_keywords": ["republică"],
            "expected_tool": None,
            "required_args": [],
        },
        # 8 Tool-Calling Eval Cases (strictly disjoint from cal_ro_tools.txt)
        {
            "id": "qa_23",
            "category": "tool",
            "prompt": "Creează un raport oficial în format DOCX pentru Ministerul Educației privind lansarea programului național de laboratoare AI în licee, cu bugetul de 1200000 MDL.",
            "expected_keywords": ["create_docx"],
            "expected_tool": "create_docx",
            "required_args": ["filename", "title"],
        },
        {
            "id": "qa_24",
            "category": "tool",
            "prompt": "Întocmește o cerere formală Word (DOCX) către Agenția Servicii Publice pentru înregistrarea unei asociații obștești din Bălți numită „Codul Comunitar”.",
            "expected_keywords": ["create_docx"],
            "expected_tool": "create_docx",
            "required_args": ["filename", "title"],
        },
        {
            "id": "qa_25",
            "category": "tool",
            "prompt": "Redactează un proces-verbal DOCX al ședinței Consiliului Local Taraclia despre instalarea stațiilor meteo agricole inteligente.",
            "expected_keywords": ["create_docx"],
            "expected_tool": "create_docx",
            "required_args": ["filename", "title"],
        },
        {
            "id": "qa_26",
            "category": "tool",
            "prompt": "Generează un fișier Excel XLSX cu bugetul anual al unui startup IT din Chișinău: venituri 1800000 MDL, salarii 1100000 MDL, infrastructură cloud 140000 MDL.",
            "expected_keywords": ["create_xlsx"],
            "expected_tool": "create_xlsx",
            "required_args": ["filename", "headers", "rows"],
        },
        {
            "id": "qa_27",
            "category": "tool",
            "prompt": "Creează o foaie de calcul XLSX pentru evidența recoltei de struguri Fetească Neagră și Merlot pe trei parcele din raionul Ștefan Vodă.",
            "expected_keywords": ["create_xlsx"],
            "expected_tool": "create_xlsx",
            "required_args": ["filename", "headers", "rows"],
        },
        {
            "id": "qa_28",
            "category": "tool",
            "prompt": "Extrage în format JSON câmpurile cheie din factura fiscală nr. MD-9042 emisă de SRL Energia Sud (IDNO 1022600099114) către Spitalul din Cahul pentru suma totală de 84500 MDL cu TVA 20%.",
            "expected_keywords": ["create_json_extract"],
            "expected_tool": "create_json_extract",
            "required_args": ["data"],
        },
        {
            "id": "qa_29",
            "category": "tool",
            "prompt": "Parsează structurat în JSON următorul extras de contract: Contract nr. 55/A între Primăria Briceni și SRL Drumuri Nord (IDNO 1019604002218), valoare 415000 MDL, termen 6 luni.",
            "expected_keywords": ["create_json_extract"],
            "expected_tool": "create_json_extract",
            "required_args": ["data"],
        },
        {
            "id": "qa_30",
            "category": "tool",
            "prompt": "Transformă în JSON structurat această adeverință: Angajatul Gheorghe Cebanu activează ca inginer telecomunicații la ÎS Moldtelecom, salariu brut 29500 MDL.",
            "expected_keywords": ["create_json_extract"],
            "expected_tool": "create_json_extract",
            "required_args": ["data"],
        },
    ]

    for item in raw_items:
        item["prompt"] = normalize_ro_text(item["prompt"], min_paragraph_len=1)
        item["expected_keywords"] = [
            normalize_ro_text(kw, min_paragraph_len=1) for kw in item["expected_keywords"]
        ]
    return raw_items


def build_all_corpora(out_dir: Path = CORPUS_DIR) -> dict[str, int]:
    """Fetch, normalize, deduplicate, and write all 8 RO-Quant corpus & eval files."""
    out_dir.mkdir(parents=True, exist_ok=True)

    print("Fetching English Wikipedia calibration baseline...")
    en_articles = fetch_wikipedia_articles(EN_CAL_TITLES, lang="en")
    cal_en = "\n\n".join(en_articles.values())

    print("Fetching Romanian Wikipedia calibration set...")
    ro_cal_articles = fetch_wikipedia_articles(RO_CAL_TITLES, lang="ro")
    cal_ro_general = "\n\n".join(ro_cal_articles.values())

    print("Fetching Romanian Wikipedia held-out eval set...")
    ro_eval_articles = fetch_wikipedia_articles(RO_EVAL_TITLES, lang="ro")
    eval_ro_general_raw = "\n\n".join(ro_eval_articles.values())

    print("Fetching authentic Moldovan legislation from ro.wikisource.org...")
    cal_ro_legal, eval_ro_legal_raw = fetch_moldovan_legal()

    print("Building Moldovan-Romanian tool-calling corpus...")
    cal_ro_tools = build_ro_tools_corpus()

    print("Building balanced 45/35/20 full Romanian calibration corpus...")
    cal_ro_full = build_balanced_full_corpus(cal_ro_general, cal_ro_legal, cal_ro_tools)

    print("Building 30-item Moldovan QA + legal + tool eval set...")
    eval_qa_30 = build_eval_qa_md_30()

    # Global strict paragraph-level deduplication between ALL cal and eval files
    all_cal_texts = [cal_en, cal_ro_general, cal_ro_legal, cal_ro_tools, cal_ro_full]
    eval_ro_general, rm_gen = deduplicate_eval_against_cal(all_cal_texts, eval_ro_general_raw)
    eval_ro_legal, rm_leg = deduplicate_eval_against_cal(all_cal_texts, eval_ro_legal_raw)
    print(f"Deduplicated eval paragraphs removed -> general: {rm_gen}, legal: {rm_leg}")

    files_to_write: dict[str, str] = {
        "cal_en.txt": cal_en + "\n",
        "cal_ro_general.txt": cal_ro_general + "\n",
        "cal_ro_legal.txt": cal_ro_legal + "\n",
        "cal_ro_tools.txt": cal_ro_tools + "\n",
        "cal_ro_full.txt": cal_ro_full + "\n",
        "eval_ro_general.txt": eval_ro_general + "\n",
        "eval_ro_legal.txt": eval_ro_legal + "\n",
        "eval_qa_md_30.json": json.dumps(eval_qa_30, ensure_ascii=False, indent=2) + "\n",
    }

    sizes: dict[str, int] = {}
    for filename, content in files_to_write.items():
        path = out_dir / filename
        path.write_text(content, encoding="utf-8")
        sizes[filename] = len(content)
        print(f"Wrote {path.relative_to(REPO_ROOT)}: {len(content):,} chars")

    return sizes


def main() -> None:
    sizes = build_all_corpora()
    print("\nSummary:")
    for name, size in sizes.items():
        print(f"  {name}: {size:,} chars (~{size // 2048} chunks @ 512 tok)")


if __name__ == "__main__":
    main()
