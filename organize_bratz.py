#!/usr/bin/env python3
"""
Organiza carpetas de muñecas Bratz por personaje (Cloe, Jade, Sasha, Yasmin, ...)
y crea una estructura paralela por línea usando accesos directos compatibles con
Windows (.lnk portables con rutas relativas, sin duplicar imágenes en disco).

Soporta además:
- Separación explícita entre líneas originales de los 2000 y sus reproducciones
  modernas (ej. 'Bratz Pretty 'N' Punk' vs 'Bratz Pretty 'N' Punk (Reproduction)',
  'Bratz Slumber Party' vs 'Bratz Slumber Party (Reproduction)', etc.).
- Importación opcional desde `lookinbratz_images/` (--import-lookinbratz),
  integrando fotos nuevas/distintas dentro de la misma edición si ya existe
  en `mis_bratz/` (omitiendo duplicados visuales) o creando su propia carpeta
  para muñecas/ediciones que no estaban en `bratz.com`.

Estructura resultante:
    <destino>/
    ├── Por Personaje/
    │   ├── Cloe/
    │   │   └── Bratz Charmz Doll - Cloe/
    │   ├── Jade/
    │   │   ├── Bratz Pretty 'N' Punk (2005) - Jade/
    │   │   └── Bratz Pretty 'N' Punk Fashion Doll - Jade/
    │   ├── ...
    │   ├── Packs y Bundles/
    │   ├── Blind Box/
    │   └── Accesorios y Mini/
    └── Por Linea/
        ├── Bratz Pretty 'N' Punk/
        │   └── Bratz Pretty 'N' Punk (2005) - Jade.lnk
        ├── Bratz Pretty 'N' Punk (Reproduction)/
        │   └── Bratz Pretty 'N' Punk Fashion Doll - Jade.lnk
        └── ...
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path
from typing import Any

try:
    import dedupe_bratz  # type: ignore[import-not-found]
except ImportError:
    dedupe_bratz = None

DEFAULT_SOURCE_DIR = Path("mis_bratz")
CHARACTERS_ROOT_NAME = "Por Personaje"
LINES_ROOT_NAME = "Por Linea"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}

CORE_CHARACTERS = ("Cloe", "Jade", "Sasha", "Yasmin")

# Personajes conocidos de Bratz (clásicos 2001–2018 + modernos + colaboraciones)
KNOWN_CHARACTERS: tuple[str, ...] = (
    # Core 4
    "Cloe",
    "Jade",
    "Sasha",
    "Yasmin",
    # Otros personajes del universo Bratz
    "Aubrey",
    "Breeana",
    "Bryce",
    "Burdine",
    "Cade",
    "Cameron",
    "Ciara",
    "Cymbeline",
    "Dana",
    "Dee",
    "Destiny",
    "Diona",
    "Dresden",
    "Dylan",
    "Eitan",
    "Felicia",
    "Fianna",
    "Gaia",
    "Gina",
    "Iden",
    "Katia",
    "Kaycee",
    "Kiana",
    "Kina",
    "Kirstee",
    "Kobe",
    "Koby",
    "Kumi",
    "Lela",
    "Leora",
    "Lilee",
    "Lina",
    "Maribel",
    "May Lin",
    "Meygan",
    "Nevaeh",
    "Nevra",
    "Nita",
    "Nona",
    "Nora",
    "Oriana",
    "Peyton",
    "Phoebe",
    "Raya",
    "Roxxi",
    "Sabina",
    "Sharidan",
    "Siernna",
    "Tess",
    "Tiana",
    "Valentina",
    "Vinessa",
    "Zachary",
    # Personajes de colaboraciones / películas / artistas
    "Alysa Liu",
    "Karol G",
    "Kylie Jenner",
    "Lola Indigo",
    "GÆNNA",
    "Amber",
    "Cady",
    "Cher",
    "Dionne",
    "Gretchen",
    "Janis",
    "Karen",
    "Lisa",
    "Nancy",
    "Regina",
    "Tyla",
)

# Muñecas oficiales cuyo título no incluye el nombre del personaje
EXPLICIT_CHARACTER_OVERRIDES: tuple[tuple[str, str], ...] = (
    ("frosty nightz", "Cloe"),
    ("jean paul gaultier", "Sasha"),
    ("what'z in my closet", "Dana"),
    ("kylie jenner", "Kylie Jenner"),
)

# Sufijos después de "-" que NO son nombres de personaje
NON_CHARACTER_SUFFIXES = {
    "tennis",
    "basketball",
    "soccer",
    "cheerleading",
    "gymnastics",
    "2-pack",
    "3-pack",
    "4-pack",
    "bundle",
    "playset",
    "blind box",
    "day",
    "night",
    "all",
    "group",
    "promo",
}

SMALL_TITLE_WORDS = {
    "a",
    "an",
    "and",
    "at",
    "by",
    "for",
    "in",
    "of",
    "on",
    "or",
    "the",
    "to",
    "with",
    "x",
}

# Categorías de Lookin' Bratz que no representan muñecas individuales por personaje
LOOKINBRATZ_ACCESSORY_CATEGORIES = {
    "playsets",
    "fashion-packs",
    "shoe-packs",
    "doll-organizers",
    "apparel",
    "cosmetics",
    "decor",
    "supplies",
    "media",
    "sports-equipment",
    "party-supplies",
    "appliances",
    "food-items",
    "electronics",
    "games",
    "seasonal-items",
    "misc",
    "miscellaneous",
    "other-appearances",
}

FLAT_LB_FILENAME_RE = re.compile(r"^(\d{4})__([^_][^/]*?)__(.+)$")


def normalize_text(text: str) -> str:
    """Normaliza comillas tipográficas, guiones y espacios."""
    s = unicodedata.normalize("NFKC", text)
    s = s.replace("\u2019", "'").replace("\u2018", "'")
    s = s.replace("\u2013", "-").replace("\u2014", "-")
    s = s.replace("®", "").replace("™", "")
    s = re.sub(r"\bTM\b", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def sanitize_folder_name(name: str) -> str:
    """Limpia un nombre de carpeta para que sea seguro multiplataforma."""
    cleaned = normalize_text(name)
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ._-")
    return cleaned or "Sin Clasificar"


def smart_title_case(text: str) -> str:
    """Normaliza encabezados en MAYÚSCULAS o minúsculas irregulares conservando siglas."""
    s = normalize_text(text)
    if not s:
        return s
    # Solo aplicar capitalización si todo está en mayúsculas o tiene capitalización rota (ej. 'CRUISERs', 'Karol g')
    letters = [c for c in s if c.isalpha()]
    all_upper = bool(letters) and all(c.isupper() for c in letters)
    all_lower = bool(letters) and all(c.islower() for c in letters)
    weird_caps = bool(re.search(r"[A-Z]{3,}[a-z]", s)) or bool(re.search(r"\b(?:first|second|third|fourth|fifth|tenth)\s+edition\b", s))
    if not all_upper and not all_lower and not weird_caps:
        # Solo corregir ' x ' minúscula y "'N'"
        s = re.sub(r"\bX\b", "x", s)
        s = re.sub(r"'n'", "'N'", s, flags=re.IGNORECASE)
        return s

    words = s.split(" ")
    out: list[str] = []
    for idx, word in enumerate(words):
        if word.upper() in {"F.M.", "LUAR", "VIP", "TV", "CD", "DVD", "USA", "UK", "V1", "V2", "V3", "V4"}:
            out.append(word.upper())
        elif word.lower() == "'n'":
            out.append("'N'")
        elif word.lower() == "x" and 0 < idx < len(words) - 1:
            out.append("x")
        elif idx > 0 and word.lower() in SMALL_TITLE_WORDS:
            out.append(word.lower())
        else:
            # Respetar paréntesis inicial como '(Reproduction)'
            if word.startswith("(") and len(word) > 1:
                out.append("(" + word[1].upper() + word[2:].lower())
            else:
                out.append(word[0].upper() + word[1:].lower())
    return " ".join(out)


def load_product_metadata(product_dir: Path) -> dict[str, Any]:
    """Lee info.json dentro de la carpeta del producto si existe."""
    info_path = product_dir / "info.json"
    if info_path.is_file():
        try:
            data = json.loads(info_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except (OSError, json.JSONDecodeError):
            pass
    return {}


def is_product_dir(path: Path) -> bool:
    """Determina si una carpeta corresponde a un producto descargado (tiene info.json o imágenes)."""
    if not path.is_dir() or path.is_symlink():
        return False
    if path.name.startswith(".") or path.name in {CHARACTERS_ROOT_NAME, LINES_ROOT_NAME, "descatalogados"}:
        return False
    if (path / "info.json").is_file():
        return True
    try:
        for entry in path.iterdir():
            if entry.is_file() and entry.suffix.lower() in IMAGE_EXTENSIONS:
                return True
    except OSError:
        return False
    return False


def detect_character(folder_name: str, meta: dict[str, Any]) -> str:
    """Detecta el personaje (o categoría especial) de una carpeta de producto."""
    if meta.get("character") and isinstance(meta["character"], str):
        return sanitize_folder_name(meta["character"])

    title = normalize_text(str(meta.get("title") or folder_name))
    lower = title.lower()
    product_type = str(meta.get("product_type") or "").strip().lower()
    lb_category = str(meta.get("category") or "").strip().lower()

    # 1. Overrides explícitos de muñecas coleccionables sin nombre en el título
    for needle, character in EXPLICIT_CHARACTER_OVERRIDES:
        if needle in lower:
            return character

    # 2. Packs múltiples y bundles
    if re.search(r"\b(?:\d+-pack|bundle|multipack|mulitpack|twiins|twins)\b", lower):
        return "Packs y Bundles"

    # 3. Blind Box
    if "blind box" in lower:
        for solo_artist in ("Alysa Liu", "Lisa", "Karol G", "Tyla"):
            if re.search(rf"\b{re.escape(solo_artist.lower())}\b", lower):
                return solo_artist
        return "Blind Box"

    # 4. Accesorios / muebles / mini / categorías no-muñeca de Lookin' Bratz
    if product_type in {"doll accessory", "mini"}:
        return "Accesorios y Mini"
    if lb_category and lb_category in LOOKINBRATZ_ACCESSORY_CATEGORIES:
        return "Accesorios y Mini"
    if "mini bratz" in lower or "furniture" in lower or "lip couch" in lower:
        return "Accesorios y Mini"

    # 5. Buscar personaje explícito después del último guion ("... Doll - Cloe" o "Doll-Lina")
    dash_match = re.search(r"(?:doll|seriez|series)\s*-\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s&'.-]+)$", title, re.IGNORECASE)
    if dash_match:
        candidate = dash_match.group(1).strip()
        cand_lower = candidate.lower()
        if "&" in candidate or " and " in cand_lower:
            return "Packs y Bundles"
        if cand_lower not in NON_CHARACTER_SUFFIXES:
            for known in KNOWN_CHARACTERS:
                if known.lower() == cand_lower:
                    return known
            if len(candidate.split()) <= 3:
                return sanitize_folder_name(candidate)

    # 6. Buscar cualquier personaje conocido en el título (límite de palabra)
    matched: list[str] = []
    for known in KNOWN_CHARACTERS:
        if re.search(rf"\b{re.escape(known.lower())}\b", lower):
            matched.append(known)
    if len(matched) == 1:
        return matched[0]
    if len(matched) > 1:
        return "Packs y Bundles"

    return "Sin Clasificar"


def canonicalize_lookinbratz_line(raw_line: str, year: int | None = None, category: str = "") -> str:
    """
    Normaliza un nombre de línea de Lookin' Bratz asegurando:
    - Originales (ej. Pretty 'N' Punk 2005) y Reproducciones (Pretty 'N' Punk (Reproduction) 2023)
      siempre quedan como SERIES DISTINTAS.
    - Las líneas modernas 2022–2026 que coinciden con bratz.com usan el mismo nombre canónico
      para unificar sus fotos con mis_bratz/.
    """
    line = smart_title_case(raw_line)
    low = line.lower()

    # Corregir variantes comunes
    low_clean = re.sub(r"['’`]", "'", low)

    # Categorías no-muñeca que no tienen línea propia
    if category and category in LOOKINBRATZ_ACCESSORY_CATEGORIES and low_clean == category.replace("-", " "):
        return f"Accesorios - {smart_title_case(category.replace('-', ' '))}"

    is_repro = any(
        tok in low_clean
        for tok in ("reproduction", "re-release", "rerelease", "20th anniversary", "21st birthday")
    )

    # Pretty 'N' Punk: dos series estrictamente separadas
    if "pretty" in low_clean and "punk" in low_clean:
        if is_repro or (year is not None and year >= 2020):
            return "Bratz Pretty 'N' Punk (Reproduction)"
        return "Bratz Pretty 'N' Punk"

    # Slumber Party: dos series estrictamente separadas
    if "slumber party" in low_clean:
        if is_repro or (year is not None and year >= 2020):
            return "Bratz Slumber Party (Reproduction)"
        return "Bratz Slumber Party"

    # Rock Angelz: original vs 20th Anniversary
    if "rock angelz" in low_clean:
        if is_repro or (year is not None and year >= 2020):
            return "Bratz Rock Angelz (20th Anniversary)"
        return "Bratz Rock Angelz"

    # Girls Nite Out: original vs 21st Birthday Edition
    if "girls nite out" in low_clean or "girlz nite out" in low_clean:
        if is_repro or (year is not None and year >= 2020):
            return "Bratz Girls Nite Out (21st Birthday Edition)"
        return "Bratz Girls Nite Out"

    # Play Sportz: clásico (2005-2008) vs moderno (2025 Tenth Edition)
    if "play sportz" in low_clean:
        if (year is not None and year >= 2020) or "tenth edition" in low_clean:
            return "Bratz Play Sportz (2025)"
        return "Bratz Play Sportz"

    # First Edition vs Reimagined / 20th Anniversary
    if "first edition" in low_clean:
        if "reimagined" in low_clean:
            return "Bratz First Edition Reimagined"
        if is_repro or (year is not None and year >= 2020):
            return "Bratz First Edition (Reproduction)"
        return "Bratz First Edition"

    # Fashion Pixiez vs Reimagined
    if "fashion pixiez" in low_clean:
        if "reimagined" in low_clean:
            return "Bratz Fashion Pixiez Reimagined"
        return "Bratz Fashion Pixiez"

    # Series modernas 2022–2026 que también existen en bratz.com
    if "alwayz bratz" in low_clean:
        return "Alwayz Bratz"
    if "goin' out" in low_clean or "goin out" in low_clean:
        return "Bratz Goin' Out!"
    if "scorchin" in low_clean:
        return "Bratz Scorchin'"
    if "stylin'" in low_clean and "birthdayz" in low_clean:
        return "Bratz Stylin' Birthdayz"
    if low_clean in {"stylin'", "stylin", "bratz stylin'", "bratz stylin"}:
        return "Bratz Stylin'"
    if "bratzaversary" in low_clean:
        return "Bratzaversary"
    if "holidayz" in low_clean:
        return "Bratz Holidayz"
    if "charmz" in low_clean:
        return "Bratz Charmz"
    if "pop starz" in low_clean:
        return "Bratz Pop Starz"
    if "sassy stampede" in low_clean:
        return "Bratz Sassy Stampede"
    if "it girlz" in low_clean:
        return "Bratz It Girlz"

    # Colaboraciones estilo "<Marca> x Bratz" -> "Bratz x <Marca>" para empatar con bratz.com
    collab_rev = re.match(r"^(.+?)\s+x\s+Bratz(?:\s+.*)?$", line, flags=re.IGNORECASE)
    if collab_rev:
        brand = collab_rev.group(1).strip()
        brand_low = brand.lower()
        if "mean girls" in brand_low:
            return "Bratz x Mean Girls"
        if "hello kitty" in brand_low:
            return "Bratz x Hello Kitty"
        if "clueless" in brand_low:
            return "Bratz x Clueless"
        if "karol g" in brand_low:
            return "Bratz x Karol G"
        if "jean paul gaultier" in brand_low:
            return "Bratz x Jean Paul Gaultier"
        if "rodarte" in brand_low:
            return "Bratz x Rodarte"
        if "kylie" in brand_low:
            return "Bratz x Kylie Jenner"
        if "gentle monster" in brand_low:
            return "Bratz x Gentle Monster"
        if "lola indigo" in brand_low:
            return "Bratz x Lola Indigo"
        return sanitize_folder_name(f"Bratz x {smart_title_case(brand)}")

    # Resto de líneas clásicas de Lookin' Bratz: mantener nombre limpio y legible
    cleaned = sanitize_folder_name(line)
    if not cleaned.lower().startswith("bratz"):
        cleaned = f"Bratz {cleaned}"
    return cleaned


def detect_line(folder_name: str, meta: dict[str, Any]) -> str:
    """Detecta la línea o colección a la que pertenece el producto."""
    # Si viene de Lookin' Bratz con línea explícita en info.json
    if meta.get("source") == "lookinbratz" and meta.get("line"):
        year_val = meta.get("year")
        year_int = int(year_val) if isinstance(year_val, int) or (isinstance(year_val, str) and year_val.isdigit()) else None
        return canonicalize_lookinbratz_line(
            str(meta["line"]),
            year=year_int,
            category=str(meta.get("category") or ""),
        )

    title = normalize_text(str(meta.get("title") or folder_name))
    lower = title.lower()
    product_type = str(meta.get("product_type") or "").strip().lower()

    # Corregir typo oficial de bratz.com ("Means Girls" -> "Mean Girls")
    title = re.sub(r"\bMeans\s+Girls\b", "Mean Girls", title, flags=re.IGNORECASE)
    lower = title.lower()

    # Determinar si es una carpeta de bratz.com (tienda moderna 2022–2026)
    source = str(meta.get("source") or "").lower()
    is_modern_store = source in {"", "live", "wayback_html", "wayback_sitemap"}

    # 1. Líneas especiales reconocidas
    if "bratziez" in lower:
        return "Bratz Bratziez"
    if "bratzaversary" in lower:
        return "Bratzaversary"
    if "mini bratz" in lower or product_type == "mini":
        return "Mini Bratz"
    if (
        "what'z in my closet" in lower
        or "furniture" in lower
        or "all dolled up" in lower
        or product_type == "doll accessory"
    ):
        return "Accesorios y Playsets"
    if "the craft" in lower:
        return "Bratz x The Craft"

    # 2. Líneas clásicas reeditadas en bratz.com (separar Original vs Reproduction)
    if "pretty" in lower and "punk" in lower:
        if "2005" in lower and "reproduction" not in lower:
            return "Bratz Pretty 'N' Punk"
        if is_modern_store or "reproduction" in lower or "2023" in lower:
            return "Bratz Pretty 'N' Punk (Reproduction)"
        return "Bratz Pretty 'N' Punk"

    if "slumber party" in lower:
        if "2003" in lower and "reproduction" not in lower:
            return "Bratz Slumber Party"
        if is_modern_store or "reproduction" in lower or "2024" in lower:
            return "Bratz Slumber Party (Reproduction)"
        return "Bratz Slumber Party"

    if "rock angelz" in lower:
        if is_modern_store or "anniversary" in lower or "reproduction" in lower:
            return "Bratz Rock Angelz (20th Anniversary)"
        return "Bratz Rock Angelz"

    if "girls nite out" in lower or "girlz nite out" in lower:
        if is_modern_store or "birthday" in lower or "reproduction" in lower:
            return "Bratz Girls Nite Out (21st Birthday Edition)"
        return "Bratz Girls Nite Out"

    # 3. Colaboraciones ("Bratz x ...")
    collab_match = re.match(r"^Bratz\s+x\s+(.+)$", title, flags=re.IGNORECASE)
    if collab_match:
        rest = collab_match.group(1).strip()
        rest_lower = rest.lower()
        if rest_lower.startswith("hello kitty"):
            return "Bratz x Hello Kitty"
        if rest_lower.startswith("mean girls"):
            return "Bratz x Mean Girls"
        if rest_lower.startswith("clueless"):
            return "Bratz x Clueless"
        if rest_lower.startswith("rodarte"):
            return "Bratz x Rodarte"
        if rest_lower.startswith("jean paul gaultier"):
            return "Bratz x Jean Paul Gaultier"
        cleaned_collab = re.split(
            r"\s+(?:Collector|Fashion|Special\s+Edition|Dolls?)\b|\s*-\s*",
            rest,
            maxsplit=1,
            flags=re.IGNORECASE,
        )[0].strip()
        if cleaned_collab:
            return sanitize_folder_name(f"Bratz x {cleaned_collab}")

    # 4. Líneas modernas / recurrentes con variantes de nombre
    if "goin' out" in lower or "goin out" in lower:
        return "Bratz Goin' Out!"
    if "holidayz" in lower:
        return "Bratz Holidayz"
    if "babyz" in lower:
        if "runwayz" in lower:
            return "Bratz Babyz Runwayz"
        if "big babyz" in lower:
            return "Bratz Big Babyz (Reproduction)" if is_modern_store else "Bratz Big Babyz"
        return "Bratz Babyz (Reproduction)" if is_modern_store else "Bratz Babyz"
    if "alwayz bratz" in lower:
        return "Alwayz Bratz"
    if "play sportz" in lower:
        return "Bratz Play Sportz (2025)" if is_modern_store else "Bratz Play Sportz"
    if "original fashion doll" in lower:
        return "Bratz Original"

    # 5. Regla general para líneas estándar: "Bratz <Línea> [Fashion|Collector] Doll - <Personaje>"
    generic_match = re.match(
        r"^(Bratz\s+.+?)\s+(?:Fashion\s+|Collector\s+)?Dolls?(?:\s*-|\s|$)",
        title,
        flags=re.IGNORECASE,
    )
    if generic_match:
        return sanitize_folder_name(generic_match.group(1))

    return "Otras Lineas"


def parse_years_spec(spec: str | None) -> set[int] | None:
    if not spec:
        return None
    years: set[int] = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            y1, y2 = int(a.strip()), int(b.strip())
            if y1 > y2:
                y1, y2 = y2, y1
            years.update(range(y1, y2 + 1))
        else:
            years.add(int(part))
    return years


def load_lookinbratz_items(lb_dir: Path) -> list[dict[str, Any]]:
    """
    Lee los archivos de `lookinbratz_images/` desde manifest.json si existe,
    o parseando los nombres planos `YYYY__categoria__linea__titulo.ext` como fallback.
    """
    manifest_path = lb_dir / "manifest.json"
    items: list[dict[str, Any]] = []
    seen_files: set[Path] = set()

    if manifest_path.is_file():
        try:
            raw = json.loads(manifest_path.read_text(encoding="utf-8"))
            entries = raw.get("items", []) if isinstance(raw, dict) else raw
            for entry in entries:
                if not isinstance(entry, dict) or not entry.get("current_path"):
                    continue
                fpath = lb_dir / entry["current_path"]
                if not fpath.is_file() or fpath.suffix.lower() not in IMAGE_EXTENSIONS:
                    continue
                seen_files.add(fpath.resolve())
                items.append(
                    {
                        "file": fpath,
                        "year": int(entry.get("year") or 0),
                        "category": str(entry.get("category") or "misc").lower(),
                        "line": str(entry.get("line") or ""),
                        "title": str(entry.get("title") or fpath.stem),
                        "page_url": entry.get("page_url"),
                        "image_url": entry.get("image_url"),
                    }
                )
        except Exception as exc:
            print(f"[aviso] Error leyendo {manifest_path}: {exc}", file=sys.stderr)

    # Fallback / complemento: escanear archivos planos aún no presentes en manifest.json
    for dirpath, dirnames, filenames in os.walk(lb_dir):
        dirnames[:] = [d for d in dirnames if not d.startswith(".")]
        for fname in sorted(filenames):
            if fname.startswith("."):
                continue
            fpath = Path(dirpath) / fname
            if fpath.suffix.lower() not in IMAGE_EXTENSIONS:
                continue
            if fpath.resolve() in seen_files:
                continue
            stem = fpath.stem
            m = FLAT_LB_FILENAME_RE.match(stem)
            if not m:
                continue
            year = int(m.group(1))
            category = m.group(2).lower()
            rest = m.group(3)
            # Quitar sufijo numérico de desempate (__02) si existe
            rest = re.sub(r"__\d{2}$", "", rest)
            if "__" in rest:
                raw_line, raw_title = rest.split("__", 1)
            else:
                raw_title = rest
                # Inferir línea quitando el nombre del personaje/versión del título
                raw_line = re.sub(r"\s+V\d+$", "", raw_title, flags=re.IGNORECASE).strip()
            items.append(
                {
                    "file": fpath,
                    "year": year,
                    "category": category,
                    "line": raw_line,
                    "title": raw_title,
                    "page_url": None,
                    "image_url": None,
                }
            )
            seen_files.add(fpath.resolve())

    items.sort(key=lambda e: (e["year"], e["category"], e["line"].lower(), e["title"].lower()))
    return items


def is_visual_duplicate_of_folder(candidate_file: Path, target_folder: Path, cache: dict[Path, list[Any]]) -> bool:
    """Comprueba si candidate_file es duplicado exacto o visual de alguna imagen ya en target_folder."""
    if dedupe_bratz is None:
        return False
    existing_fps = cache.get(target_folder)
    if existing_fps is None:
        existing_fps = []
        if target_folder.is_dir():
            for entry in sorted(target_folder.iterdir()):
                if entry.is_file() and entry.suffix.lower() in IMAGE_EXTENSIONS:
                    fp, _ = dedupe_bratz.fingerprint_image(entry, target_folder, 0, "existing")
                    if fp is not None:
                        existing_fps.append(fp)
        cache[target_folder] = existing_fps

    if not existing_fps:
        return False

    cand_fp, _ = dedupe_bratz.fingerprint_image(candidate_file, candidate_file.parent, 1, "lookinbratz")
    if cand_fp is None:
        return False

    for ex_fp in existing_fps:
        if cand_fp.sha256 == ex_fp.sha256:
            return True
        if dedupe_bratz.hamming_distance(cand_fp.dhash128, ex_fp.dhash128) <= 12:
            if dedupe_bratz.aspect_ratio_diff(cand_fp, ex_fp) <= 0.08:
                if dedupe_bratz.rgb16_mean_diff(cand_fp.rgb16, ex_fp.rgb16) <= 14.0:
                    return True
    return False


def discover_products(source_dir: Path, dest_dir: Path) -> list[tuple[Path, str]]:
    """
    Encuentra todas las carpetas de productos a organizar.
    Devuelve lista de (ruta_actual, nombre_carpeta_producto).
    También detecta productos ya movidos dentro de dest_dir/Por Personaje y en descatalogados/.
    """
    found: dict[str, Path] = {}

    # 1. Productos ya organizados en dest/Por Personaje/<grupo>/<producto>
    char_root = dest_dir / CHARACTERS_ROOT_NAME
    if char_root.is_dir():
        for root_entry in sorted(char_root.iterdir()):
            if not root_entry.is_dir() or root_entry.is_symlink():
                continue
            for sub in sorted(root_entry.iterdir()):
                if is_product_dir(sub):
                    found[sub.name] = sub
                elif sub.is_dir() and not sub.is_symlink():
                    for nested in sorted(sub.iterdir()):
                        if is_product_dir(nested):
                            found[nested.name] = nested

    # 2. Productos nuevos o sin organizar en source_dir (y en source_dir/descatalogados)
    scan_roots = [source_dir]
    if (source_dir / "descatalogados").is_dir():
        scan_roots.append(source_dir / "descatalogados")

    for scan_root in scan_roots:
        if scan_root.is_dir():
            for entry in sorted(scan_root.iterdir()):
                if is_product_dir(entry):
                    found.setdefault(entry.name, entry)

    return [(path, name) for name, path in sorted(found.items(), key=lambda x: x[0].lower())]


LNK_HEADER_SIZE = 0x4C
LNK_CLSID = b"\x01\x14\x02\x00\x00\x00\x00\x00\xc0\x00\x00\x00\x00\x00\x00\x46"
MY_COMPUTER_CLSID = b"\xe0\x4f\xd0\x20\xea\x3a\x69\x10\xa2\xd8\x08\x00\x2b\x30\x30\x9d"

# LinkFlags según [MS-SHLLINK]
LNK_FLAG_HAS_ID_LIST = 0x00000001
LNK_FLAG_HAS_ARGUMENTS = 0x00000020
LNK_FLAG_HAS_ICON_LOCATION = 0x00000040
LNK_FLAG_IS_UNICODE = 0x00000080
LNK_FLAG_HAS_EXP_STRING = 0x00000200
LNK_FLAG_HAS_EXP_ICON = 0x00004000
LNK_FLAG_PREFER_ENV_PATH = 0x02000000

LNK_EXTRA_ENV_TARGET_SIG = 0xA0000001
LNK_EXTRA_ICON_ENV_SIG = 0xA0000007


def _encode_lnk_string(text: str) -> bytes:
    """Codifica una cadena StringData UTF-16LE con prefijo de longitud de 2 bytes."""
    encoded = text.encode("utf-16le")
    return struct.pack("<H", len(encoded) // 2) + encoded


def _build_env_extra_block(signature: int, env_path: str) -> bytes:
    """Construye un bloque EnvironmentVariableDataBlock / IconEnvironmentDataBlock (788 bytes)."""
    ansi = env_path.encode("ascii")[:259].ljust(260, b"\x00")
    uni = env_path.encode("utf-16le")[:518].ljust(520, b"\x00")
    return struct.pack("<II260s520s", 0x00000314, signature, ansi, uni)


def _build_explorer_id_list() -> bytes:
    """Construye el LinkTargetIDList para C:\\Windows\\explorer.exe."""
    item_my_computer = struct.pack("<HBB16s", 20, 0x1F, 0x50, MY_COMPUTER_CLSID)
    item_drive_c = struct.pack("<HB22s", 25, 0x2F, b"C:\\".ljust(22, b"\x00"))

    win_name = b"Windows\x00"
    win_body = struct.pack("<BBIHHH", 0x31, 0x00, 0, 0, 0, 0x0010) + win_name
    item_windows = struct.pack("<H", len(win_body) + 2) + win_body

    exp_name = b"explorer.exe\x00\x00"
    exp_body = struct.pack("<BBIHHH", 0x32, 0x00, 0, 0, 0, 0x0020) + exp_name
    item_explorer = struct.pack("<H", len(exp_body) + 2) + exp_body

    id_list = item_my_computer + item_drive_c + item_windows + item_explorer + b"\x00\x00"
    return struct.pack("<H", len(id_list)) + id_list


def create_windows_lnk(target: Path, link_path: Path) -> Path:
    """
    Crea un acceso directo nativo de Windows (.lnk) portable con ruta relativa
    (especificación [MS-SHLLINK]).
    """
    lnk_path = link_path if link_path.suffix.lower() == ".lnk" else link_path.with_name(f"{link_path.name}.lnk")
    lnk_path.parent.mkdir(parents=True, exist_ok=True)

    rel_path = os.path.relpath(target.resolve(), start=lnk_path.parent.resolve())
    win_rel_path = rel_path.replace("/", "\\")
    if not win_rel_path.startswith((".", "\\")):
        win_rel_path = f".\\{win_rel_path}"

    target_env = r"%SystemRoot%\explorer.exe"
    icon_env = r"%SystemRoot%\System32\shell32.dll"
    arguments = f'"{win_rel_path}"'

    flags = (
        LNK_FLAG_HAS_ID_LIST
        | LNK_FLAG_HAS_ARGUMENTS
        | LNK_FLAG_HAS_ICON_LOCATION
        | LNK_FLAG_IS_UNICODE
        | LNK_FLAG_HAS_EXP_STRING
        | LNK_FLAG_HAS_EXP_ICON
        | LNK_FLAG_PREFER_ENV_PATH
    )

    header = struct.pack(
        "<I16sIIQQQIiIHHII",
        LNK_HEADER_SIZE,
        LNK_CLSID,
        flags,
        0x00000020,
        0,
        0,
        0,
        0,
        3,
        1,
        0,
        0,
        0,
        0,
    )

    id_list = _build_explorer_id_list()
    string_data = _encode_lnk_string(arguments) + _encode_lnk_string(icon_env)
    extra_data = (
        _build_env_extra_block(LNK_EXTRA_ENV_TARGET_SIG, target_env)
        + _build_env_extra_block(LNK_EXTRA_ICON_ENV_SIG, icon_env)
        + b"\x00\x00\x00\x00"
    )

    lnk_path.write_bytes(header + id_list + string_data + extra_data)
    return lnk_path


def create_windows_junction(target: Path, link_path: Path) -> Path:
    """Crea un punto de unión NTFS nativo de Windows (`mklink /J`, sin permisos admin)."""
    if os.name != "nt":
        raise RuntimeError(
            "El tipo 'junction' solo se puede crear ejecutando el script directamente en Windows "
            "(sobre NTFS). Desde Linux/WSL usa --link-type lnk."
        )
    link_path.parent.mkdir(parents=True, exist_ok=True)
    if link_path.exists() or link_path.is_symlink():
        link_path.unlink()
    subprocess.run(
        ["cmd", "/c", "mklink", "/J", str(link_path), str(target.resolve())],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    return link_path


def create_relative_symlink(target: Path, link_path: Path) -> Path:
    """Crea o actualiza un enlace simbólico relativo POSIX apuntando a target."""
    link_path.parent.mkdir(parents=True, exist_ok=True)
    rel_target = os.path.relpath(target.resolve(), start=link_path.parent.resolve())
    if link_path.is_symlink() or link_path.exists():
        if link_path.is_symlink():
            link_path.unlink()
        else:
            raise FileExistsError(f"Ya existe un archivo o carpeta real en {link_path}")
    os.symlink(rel_target, link_path, target_is_directory=True)
    return link_path


def create_shortcut(target: Path, link_path: Path, link_type: str) -> Path:
    """Crea el acceso directo según el formato elegido ('lnk', 'junction' o 'symlink')."""
    if link_type == "lnk":
        return create_windows_lnk(target, link_path)
    if link_type == "junction":
        return create_windows_junction(target, link_path)
    if link_type == "symlink":
        return create_relative_symlink(target, link_path)
    raise ValueError(f"Tipo de enlace no soportado: {link_type}")


def cleanup_empty_dirs(root: Path) -> None:
    """Elimina subcarpetas vacías dejadas atrás tras mover carpetas."""
    if not root.is_dir():
        return
    for dirpath, _, _ in os.walk(root, topdown=False):
        p = Path(dirpath)
        if p == root:
            continue
        try:
            if not any(p.iterdir()):
                p.rmdir()
        except OSError:
            pass


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Organiza las carpetas de muñecas Bratz por personaje y crea una vista paralela "
            "por línea con accesos directos compatibles con Windows (.lnk). Soporta separación "
            "Original vs Reproduction e importación desde lookinbratz_images/."
        )
    )
    parser.add_argument(
        "-s",
        "--source",
        type=Path,
        default=DEFAULT_SOURCE_DIR,
        help=f"Carpeta origen con las muñecas descargadas (por defecto: {DEFAULT_SOURCE_DIR})",
    )
    parser.add_argument(
        "-d",
        "--dest",
        type=Path,
        default=None,
        help=(
            "Carpeta destino donde crear 'Por Personaje' y 'Por Linea'. "
            "Si se omite: en modo 'move' organiza dentro de --source; "
            "en modo 'symlink' o 'copy' usa '<source>_organizado'."
        ),
    )
    parser.add_argument(
        "-m",
        "--mode",
        choices=("move", "symlink", "copy"),
        default="move",
        help=(
            "Cómo colocar las carpetas en 'Por Personaje': "
            "'move' mueve las carpetas reales (sin duplicar, por defecto), "
            "'symlink' deja --source intacta y usa accesos directos en ambas vistas, "
            "'copy' copia las carpetas reales a destino. "
            "En todos los modos 'Por Linea' siempre usa accesos directos."
        ),
    )
    parser.add_argument(
        "--link-type",
        choices=("lnk", "junction", "symlink"),
        default="lnk",
        help=(
            "Tipo de acceso directo a crear: 'lnk' (Windows portable, por defecto), "
            "'junction' (NTFS en Windows) o 'symlink' (Linux/macOS)."
        ),
    )
    parser.add_argument(
        "--import-lookinbratz",
        type=Path,
        default=None,
        help=(
            "Importar también imágenes desde una carpeta de Lookin' Bratz (ej: lookinbratz_images), "
            "manteniendo originales y reproducciones como series distintas."
        ),
    )
    parser.add_argument(
        "--lookinbratz-mode",
        choices=("copy", "move"),
        default="copy",
        help="Al importar desde Lookin' Bratz, copiar archivos (por defecto, seguro) o moverlos.",
    )
    parser.add_argument(
        "--lookinbratz-years",
        default=None,
        help="Filtrar años al importar de Lookin' Bratz (ej: '2001-2006,2023').",
    )
    parser.add_argument(
        "--lookinbratz-categories",
        default=None,
        help="Filtrar categorías al importar de Lookin' Bratz (ej: 'dolls,playsets').",
    )
    parser.add_argument(
        "--no-merge-matching",
        action="store_true",
        help=(
            "No fusionar fotos de Lookin' Bratz dentro de carpetas existentes de bratz.com "
            "aunque sean la misma edición/serie y personaje (crea carpetas separadas)."
        ),
    )
    parser.add_argument(
        "--no-visual-dedupe",
        action="store_true",
        help="Al fusionar fotos de Lookin' Bratz en carpetas existentes, no omitir duplicados visuales.",
    )
    parser.add_argument(
        "--group-other-characters",
        action="store_true",
        help=(
            "Agrupar personajes fuera de Cloe/Jade/Sasha/Yasmin dentro de "
            "'Por Personaje/Otros Personajes/<Personaje>/'."
        ),
    )
    parser.add_argument(
        "--only-dolls",
        action="store_true",
        help="Organizar solo productos tipo 'fashion doll' o 'doll' (y categoría 'dolls' en Lookin' Bratz).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Muestra cómo se clasificarían todas las muñecas sin mover ni crear archivos.",
    )
    return parser.parse_args()


def _character_subpath(character: str, group_other: bool) -> Path:
    if group_other and character not in (
        *CORE_CHARACTERS,
        "Packs y Bundles",
        "Blind Box",
        "Accesorios y Mini",
        "Sin Clasificar",
    ):
        return Path("Otros Personajes") / character
    return Path(character)


def main() -> int:
    args = parse_args()
    source_dir: Path = args.source

    if not source_dir.is_dir():
        print(f"Error: no existe la carpeta origen '{source_dir}'.", file=sys.stderr)
        return 1

    if args.import_lookinbratz is not None and not args.import_lookinbratz.is_dir():
        print(f"Error: no existe la carpeta de Lookin' Bratz '{args.import_lookinbratz}'.", file=sys.stderr)
        return 1

    if args.dest is not None:
        dest_dir = args.dest
    elif args.mode == "move":
        dest_dir = source_dir
    else:
        dest_dir = source_dir.with_name(f"{source_dir.name}_organizado")

    if args.mode == "symlink" and source_dir.resolve() == dest_dir.resolve():
        print(
            "Error: en modo 'symlink', --dest debe ser una carpeta distinta de --source.",
            file=sys.stderr,
        )
        return 1

    if args.link_type == "junction" and os.name != "nt" and not args.dry_run:
        print(
            "Error: --link-type junction solo se puede ejecutar directamente en Windows (NTFS). "
            "Desde Linux/WSL usa --link-type lnk (por defecto).",
            file=sys.stderr,
        )
        return 1

    products = discover_products(source_dir, dest_dir)
    if not products and args.import_lookinbratz is None:
        print(f"No se encontraron carpetas de productos en '{source_dir}'.")
        return 0

    plan: list[dict[str, Any]] = []
    skipped_non_dolls = 0

    # Índice (line_lower, character_lower) -> plan entry existente (para fusionar fotos nuevas de la misma edición)
    existing_by_key: dict[tuple[str, str], dict[str, Any]] = {}

    for current_path, folder_name in products:
        meta = load_product_metadata(current_path)
        if args.only_dolls:
            ptype = str(meta.get("product_type") or "").strip().lower()
            if ptype and ptype not in {"fashion doll", "doll"}:
                skipped_non_dolls += 1
                continue

        character = detect_character(folder_name, meta)
        line = detect_line(folder_name, meta)
        char_subpath = _character_subpath(character, args.group_other_characters)

        char_target = dest_dir / CHARACTERS_ROOT_NAME / char_subpath / folder_name
        line_link = dest_dir / LINES_ROOT_NAME / line / folder_name

        entry = {
            "kind": "existing",
            "folder_name": folder_name,
            "current_path": current_path,
            "character": str(char_subpath),
            "character_base": character,
            "line": line,
            "char_target": char_target,
            "line_link": line_link,
            "merge_files": [],
        }
        plan.append(entry)
        key = (line.lower(), character.lower())
        existing_by_key.setdefault(key, entry)

    # Planificar importación de Lookin' Bratz si se indicó --import-lookinbratz
    lb_new_groups: dict[tuple[int, str, str, str], dict[str, Any]] = {}
    lb_merged_planned = 0
    lb_total_files = 0

    if args.import_lookinbratz is not None:
        try:
            lb_years = parse_years_spec(args.lookinbratz_years)
        except ValueError as exc:
            print(f"Error en --lookinbratz-years: {exc}", file=sys.stderr)
            return 2

        lb_cats: set[str] | None = None
        if args.only_dolls:
            lb_cats = {"dolls"}
        elif args.lookinbratz_categories:
            lb_cats = {c.strip().lower() for c in args.lookinbratz_categories.split(",") if c.strip()}

        lb_items = load_lookinbratz_items(args.import_lookinbratz)
        for it in lb_items:
            if lb_years is not None and it["year"] not in lb_years:
                continue
            if lb_cats is not None and it["category"] not in lb_cats:
                continue
            lb_total_files += 1

            canon_line = canonicalize_lookinbratz_line(it["line"], year=it["year"], category=it["category"])
            lb_meta = {
                "title": it["title"],
                "line": it["line"],
                "year": it["year"],
                "category": it["category"],
                "source": "lookinbratz",
            }
            character = detect_character(it["title"], lb_meta)
            merge_key = (canon_line.lower(), character.lower())

            # Si coincide EXACTAMENTE la serie/edición y el personaje con una carpeta existente de bratz.com,
            # añadir las fotos nuevas dentro de esa carpeta (ej. Pretty 'N' Punk (Reproduction) 2023 + Jade).
            # Si es otra serie (ej. Pretty 'N' Punk 2005 original), NO coincide y crea su propia carpeta y serie.
            if (
                not args.no_merge_matching
                and character not in {"Packs y Bundles", "Accesorios y Mini", "Sin Clasificar"}
                and merge_key in existing_by_key
            ):
                existing_by_key[merge_key]["merge_files"].append(it)
                lb_merged_planned += 1
                continue

            # Crear/agrupar carpeta nueva para esta edición + personaje (o ítem en categorías no-muñeca)
            if character in {"Accesorios y Mini", "Sin Clasificar"}:
                group_label = sanitize_folder_name(it["title"])
            else:
                group_label = character

            group_key = (it["year"], it["category"], canon_line.lower(), group_label.lower())
            if group_key not in lb_new_groups:
                year_tag = f" ({it['year']})" if it["year"] else ""
                if character in {"Accesorios y Mini", "Sin Clasificar"}:
                    folder_name = sanitize_folder_name(f"{canon_line}{year_tag} - {group_label}")
                else:
                    folder_name = sanitize_folder_name(f"{canon_line}{year_tag} - {character}")

                char_subpath = _character_subpath(character, args.group_other_characters)
                lb_new_groups[group_key] = {
                    "kind": "lookinbratz_new",
                    "folder_name": folder_name,
                    "year": it["year"],
                    "category": it["category"],
                    "raw_line": it["line"],
                    "character": str(char_subpath),
                    "character_base": character,
                    "line": canon_line,
                    "char_target": dest_dir / CHARACTERS_ROOT_NAME / char_subpath / folder_name,
                    "line_link": dest_dir / LINES_ROOT_NAME / canon_line / folder_name,
                    "files": [],
                }
            lb_new_groups[group_key]["files"].append(it)

        plan.extend(
            sorted(
                lb_new_groups.values(),
                key=lambda g: (g["line"].lower(), g["year"], g["folder_name"].lower()),
            )
        )

    by_char: dict[str, list[str]] = defaultdict(list)
    by_line: dict[str, list[str]] = defaultdict(list)
    for item in plan:
        by_char[item["character"]].append(item["folder_name"])
        by_line[item["line"]].append(item["folder_name"])

    if args.dry_run:
        print(f"[DRY-RUN] Origen    : {source_dir.resolve()}")
        print(f"[DRY-RUN] Destino   : {dest_dir.resolve()}")
        print(f"[DRY-RUN] Modo      : {args.mode}")
        print(f"[DRY-RUN] Enlaces   : {args.link_type}")
        print(f"[DRY-RUN] Productos : {len(plan)} (omitidos por filtro: {skipped_non_dolls})")
        if args.import_lookinbratz is not None:
            print(
                f"[DRY-RUN] Lookin' Bratz: {lb_total_files} imágenes -> "
                f"{len(lb_new_groups)} carpetas nuevas, {lb_merged_planned} candidatas a fusionar en carpetas existentes"
            )
        print()

        print("=== POR LINEA (muestra de series) ===")
        suffix = ".lnk" if args.link_type == "lnk" else ""
        for line in sorted(by_line.keys(), key=str.lower):
            items = by_line[line]
            print(f"\n  [{line}] ({len(items)})")
            for name in items[:20]:
                print(f"    -> {name}{suffix}")
            if len(items) > 20:
                print(f"    ... y {len(items) - 20} más")

        if lb_merged_planned:
            print("\n=== FUSIONES DE LOOKIN' BRATZ EN CARPETAS EXISTENTES (misma edición) ===")
            for item in plan:
                if item.get("merge_files"):
                    print(f"  [{item['line']}] {item['folder_name']} (+{len(item['merge_files'])} fotos candidatas)")
        return 0

    # Ejecutar organización
    char_root = dest_dir / CHARACTERS_ROOT_NAME
    lines_root = dest_dir / LINES_ROOT_NAME
    char_root.mkdir(parents=True, exist_ok=True)

    if lines_root.is_dir():
        shutil.rmtree(lines_root)
    lines_root.mkdir(parents=True, exist_ok=True)

    if args.mode == "symlink":
        shutil.rmtree(char_root)
        char_root.mkdir(parents=True, exist_ok=True)

    moved_count = 0
    copied_count = 0
    kept_count = 0
    lb_created_folders = 0
    lb_copied_imgs = 0
    lb_merged_imgs = 0
    lb_skipped_dups = 0
    shortcuts_created = 0
    fp_cache: dict[Path, list[Any]] = {}

    for item in plan:
        char_target: Path = item["char_target"]
        line_link: Path = item["line_link"]
        char_target.parent.mkdir(parents=True, exist_ok=True)

        if item["kind"] == "existing":
            src: Path = item["current_path"]
            if args.mode == "move":
                if src.resolve() == char_target.resolve():
                    kept_count += 1
                else:
                    if char_target.exists() or char_target.is_symlink():
                        print(
                            f"  [aviso] Ya existe destino, omitiendo movimiento: {char_target}",
                            file=sys.stderr,
                        )
                    else:
                        shutil.move(str(src), str(char_target))
                        moved_count += 1
                real_target = char_target
            elif args.mode == "copy":
                if char_target.exists():
                    kept_count += 1
                else:
                    shutil.copytree(src, char_target)
                    copied_count += 1
                real_target = char_target
            else:
                create_shortcut(src, char_target, args.link_type)
                shortcuts_created += 1
                real_target = src

            # Fusionar fotos nuevas/distintas de Lookin' Bratz de la MISMA edición
            for lb_it in item.get("merge_files", []):
                lb_file: Path = lb_it["file"]
                if not lb_file.exists():
                    continue
                if not args.no_visual_dedupe and is_visual_duplicate_of_folder(lb_file, real_target, fp_cache):
                    lb_skipped_dups += 1
                    continue
                safe_title = sanitize_folder_name(lb_it["title"])
                dest_img = real_target / f"lb_{lb_it['year']}_{safe_title}{lb_file.suffix.lower()}"
                if dest_img.exists():
                    continue
                if args.lookinbratz_mode == "move":
                    shutil.move(str(lb_file), str(dest_img))
                else:
                    shutil.copy2(lb_file, dest_img)
                lb_merged_imgs += 1
                fp_cache.pop(real_target, None)

        else:  # lookinbratz_new
            char_target.mkdir(parents=True, exist_ok=True)
            files_list = item["files"]
            for idx_f, lb_it in enumerate(files_list, 1):
                lb_file = lb_it["file"]
                if not lb_file.exists():
                    continue
                safe_title = sanitize_folder_name(lb_it["title"])
                dest_img = char_target / f"{idx_f:02d}_{safe_title}{lb_file.suffix.lower()}"
                if not dest_img.exists():
                    if args.lookinbratz_mode == "move":
                        shutil.move(str(lb_file), str(dest_img))
                    else:
                        shutil.copy2(lb_file, dest_img)
                    lb_copied_imgs += 1

            meta_out = {
                "title": item["folder_name"],
                "line": item["raw_line"] or item["line"],
                "canonical_line": item["line"],
                "character": item["character_base"],
                "year": item["year"],
                "category": item["category"],
                "product_type": "fashion doll" if item["category"] == "dolls" else item["category"],
                "source": "lookinbratz",
                "status": "database",
                "url": files_list[0].get("page_url") if files_list else None,
                "images_count": len(files_list),
            }
            (char_target / "info.json").write_text(
                json.dumps(meta_out, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            lb_created_folders += 1
            real_target = char_target

        create_shortcut(real_target, line_link, args.link_type)
        shortcuts_created += 1

    if args.mode == "move":
        cleanup_empty_dirs(char_root)

    print("--- Organización completada ---")
    print(f"Carpeta destino    : {dest_dir.resolve()}")
    print(f"Modo               : {args.mode}")
    print(f"Tipo acceso directo: {args.link_type}")
    print(f"Productos totales  : {len(plan)}")
    if args.mode == "move":
        print(f"Carpetas movidas   : {moved_count}")
        if kept_count:
            print(f"Ya en su sitio     : {kept_count}")
    elif args.mode == "copy":
        print(f"Carpetas copiadas  : {copied_count}")
    if args.import_lookinbratz is not None:
        print(f"Lookin' Bratz nuevo: {lb_created_folders} carpetas ({lb_copied_imgs} imágenes)")
        print(f"Lookin' Bratz merge: {lb_merged_imgs} imágenes nuevas añadidas ({lb_skipped_dups} duplicados omitidos)")
    print(f"Accesos directos   : {shortcuts_created}")
    print(f"Carpetas personaje : {len(by_char)} (en {char_root})")
    print(f"Carpetas línea     : {len(by_line)} (en {lines_root})")

    print("\nResumen rápido por personaje principal:")
    for core in CORE_CHARACTERS:
        print(f"  - {core:<8}: {len(by_char.get(core, []))}")
    other_total = sum(len(v) for k, v in by_char.items() if k not in CORE_CHARACTERS)
    print(f"  - Resto   : {other_total}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
