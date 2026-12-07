#!/usr/bin/env python3
"""
Enriquece los metadatos (info.json) de todas las colecciones de muñecas con su
fecha de publicación (`release_date`, `year`, `published_at`, `created_at`,
`release_date_precision`, `release_date_source`):

  1. Monster High — Mattel Creations (`mis_monster_high/mattel/`):
     - Fuente principal: API oficial de Shopify (`creations.mattel.com/collections/monster-high/products.json`)
     - Cruce opcional con Monster High Wiki (`Dolls/YYYY`) para detectar lanzamientos originales vs restocks.

  2. Monster High — Archivo histórico (`mis_monster_high/archive/`):
     - Cruce con Mattel Creations (para fechas exactas YYYY-MM-DD en Skullector/Collector/Creeproductions).
     - Cruce con Monster High Wiki (`monsterhigh.fandom.com`, páginas `Dolls/2010`..`Dolls/2026`)
       para obtener mes/día exacto (`YYYY-MM-DD` o `YYYY-MM`).
     - Fallback garantizado al año verificado de `mh-merch.com` (`YYYY`).

  3. Bratz (`mis_bratz/`):
     - Fuente principal: API oficial de Shopify (`www.bratz.com/products.json`).
     - Cruce con Bratz Wiki (`bratz.fandom.com/api.php`) por línea y por muñeca para
       lanzamientos descatalogados/archivados o fecha oficial de estreno de la línea.
     - Cruce con `lookinbratz_images/manifest.json` (archivo local de 8.377 entradas con año).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import unicodedata
from datetime import datetime
from pathlib import Path
from typing import Any

import requests

CREATIONS_COLLECTION_URL = "https://creations.mattel.com/collections/monster-high/products.json"
BRATZ_PRODUCTS_URL = "https://www.bratz.com/products.json"
MH_WIKI_API = "https://monsterhigh.fandom.com/api.php"
BRATZ_WIKI_API = "https://bratz.fandom.com/api.php"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}

MONTH_MAP = {
    "january": 1, "jan": 1,
    "february": 2, "feb": 2,
    "march": 3, "mar": 3,
    "april": 4, "apr": 4,
    "may": 5,
    "june": 6, "jun": 6,
    "july": 7, "jul": 7,
    "august": 8, "aug": 8,
    "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10,
    "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}

SEASON_MONTH = {
    "spring": 4,
    "summer": 7,
    "fall": 10,
    "autumn": 10,
    "winter": 12,
}

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}


def norm_text(text: str) -> str:
    s = unicodedata.normalize("NFKD", str(text or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return s


def token_set(text: str) -> set[str]:
    stop = {
        "monster", "high", "doll", "dolls", "set", "pack", "2", "3", "the",
        "and", "of", "in", "with", "edition", "series", "fashion", "bratz",
        "collector", "skullector", "g1", "g2", "g3", "mattel", "creations",
        "exclusive", "original", "special", "figure",
    }
    return {t for t in norm_text(text).split() if len(t) > 1 and t not in stop}


def parse_iso_date(raw: str | None) -> datetime | None:
    if not raw:
        return None
    s = str(raw).strip()
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        try:
            return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            return None
    return None


def parse_english_date(raw: str, default_year: int | None = None) -> tuple[str | None, str | None, int | None]:
    """
    Parsea fechas de wikis en inglés como:
      - "January 1, [[2024]]" -> ("2024-01-01", "day", 2024)
      - "July 22-25" (con default_year=2010) -> ("2010-07-22", "day", 2010)
      - "Early July, 2010" -> ("2010-07", "month", 2010)
      - "Mid October" (con default_year=2010) -> ("2010-10", "month", 2010)
      - "2024" -> ("2024", "year", 2024)
    """
    if not raw:
        return None, None, None
    # Limpiar markup wiki
    clean = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", raw)
    clean = re.sub(r"\{\{[^}]+\}\}", " ", clean)
    clean = re.sub(r"<ref[^>]*>.*?</ref>", " ", clean, flags=re.DOTALL | re.IGNORECASE)
    clean = re.sub(r"<[^>]+>", " ", clean)
    clean = clean.replace("'''", "").replace("''", "").replace("&nbsp;", " ")
    clean = re.sub(r"\s+", " ", clean).strip()

    year_m = re.search(r"\b((?:19|20)\d{2})\b", clean)
    year = int(year_m.group(1)) if year_m else default_year

    # 1. Month Day, Year (or Month Day-Day, Year or Month Day without year if default_year)
    # Importante: (?!\d) impide que "August 2023" capture "20" como día.
    m = re.search(
        r"\b(january|february|march|april|may|june|july|august|september|october|november|december|"
        r"jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s+(\d{1,2})(?!\d)(?:st|nd|rd|th)?(?:\s*[-–]\s*\d{1,2}(?!\d))?(?:,?\s*((?:19|20)\d{2}))?",
        clean,
        re.IGNORECASE,
    )
    if m:
        month = MONTH_MAP[m.group(1).lower()]
        day = int(m.group(2))
        y = int(m.group(3)) if m.group(3) else year
        if y and 1 <= day <= 31:
            return f"{y:04d}-{month:02d}-{day:02d}", "day", y

    # 2. Day Month Year (e.g. "14 October 2024")
    m = re.search(
        r"\b(\d{1,2})(?!\d)(?:st|nd|rd|th)?\s+"
        r"(january|february|march|april|may|june|july|august|september|october|november|december|"
        r"jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?,?\s*((?:19|20)\d{2})?",
        clean,
        re.IGNORECASE,
    )
    if m:
        day = int(m.group(1))
        month = MONTH_MAP[m.group(2).lower()]
        y = int(m.group(3)) if m.group(3) else year
        if y and 1 <= day <= 31:
            return f"{y:04d}-{month:02d}-{day:02d}", "day", y

    # 3. Month Year (or Early/Mid/Late Month)
    m = re.search(
        r"\b(january|february|march|april|may|june|july|august|september|october|november|december|"
        r"jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?(?:\s*,?\s*((?:19|20)\d{2}))?",
        clean,
        re.IGNORECASE,
    )
    if m:
        month = MONTH_MAP[m.group(1).lower()]
        y = int(m.group(2)) if m.group(2) else year
        if y:
            return f"{y:04d}-{month:02d}", "month", y

    # 4. ISO YYYY-MM-DD inside text
    m = re.search(r"\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b", clean)
    if m:
        y = int(m.group(1))
        return f"{y:04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}", "day", y

    # 5. Year only
    if year:
        return f"{year:04d}", "year", year

    return None, None, None


def date_precision_rank(precision: str | None) -> int:
    return {"day": 3, "month": 2, "year": 1}.get(precision or "", 0)


def fetch_shopify_all(session: requests.Session, base_url: str) -> list[dict[str, Any]]:
    products: list[dict[str, Any]] = []
    seen: set[int] = set()
    page = 1
    while True:
        url = f"{base_url}?limit=250&page={page}"
        resp = session.get(url, timeout=30)
        resp.raise_for_status()
        batch = resp.json().get("products", [])
        if not batch:
            break
        new_n = 0
        for p in batch:
            pid = p.get("id")
            if pid not in seen:
                seen.add(pid)
                products.append(p)
                new_n += 1
        if len(batch) < 250 or new_n == 0:
            break
        page += 1
        time.sleep(0.5)
    return products


def choose_shopify_release_date(product: dict[str, Any]) -> tuple[str | None, int | None, str | None, str | None]:
    """
    Elige la mejor fecha de lanzamiento a partir de published_at y created_at de Shopify.
    Si published_at es un restock (>180 días posterior a created_at), usa created_at como
    fecha original de publicación; en caso contrario usa published_at (fecha oficial de drop).
    """
    pub_raw = product.get("published_at")
    cre_raw = product.get("created_at")
    pub_dt = parse_iso_date(pub_raw)
    cre_dt = parse_iso_date(cre_raw)

    chosen_dt = pub_dt or cre_dt
    if pub_dt and cre_dt:
        gap_days = (pub_dt - cre_dt).days
        if gap_days > 180:
            chosen_dt = cre_dt
        else:
            chosen_dt = pub_dt

    if chosen_dt is None:
        return None, None, pub_raw, cre_raw

    return chosen_dt.strftime("%Y-%m-%d"), chosen_dt.year, pub_raw, cre_raw


def load_json_safe(path: Path) -> dict[str, Any]:
    if path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except (OSError, json.JSONDecodeError):
            pass
    return {}


def save_json(path: Path, data: dict[str, Any]) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


# ---------------------------------------------------------------------------
# 1. Monster High — Mattel Creations
# ---------------------------------------------------------------------------

def enrich_mattel_creations(
    session: requests.Session,
    mattel_dir: Path,
    dry_run: bool = False,
) -> dict[str, dict[str, Any]]:
    """Enriquece mis_monster_high/mattel/*/info.json y devuelve índice para cruzar con archive."""
    print("\n=== 1. Enriqueciendo Monster High (Mattel Creations) ===")
    products = fetch_shopify_all(session, CREATIONS_COLLECTION_URL)
    print(f"  Catálogo Mattel Creations obtenido: {len(products)} productos.")

    by_id: dict[str, dict[str, Any]] = {}
    by_handle: dict[str, dict[str, Any]] = {}
    by_sku: dict[str, dict[str, Any]] = {}
    by_title: dict[str, dict[str, Any]] = {}

    for p in products:
        if p.get("id") is not None:
            by_id[str(p["id"])] = p
        if p.get("handle"):
            by_handle[str(p["handle"]).strip().lower()] = p
        for v in p.get("variants", []):
            sku = str(v.get("sku") or "").strip().upper()
            if sku:
                by_sku[sku] = p
        if p.get("title"):
            by_title[norm_text(p["title"])] = p

    updated = 0
    unmatched: list[str] = []
    enriched_index: dict[str, dict[str, Any]] = {}

    if not mattel_dir.is_dir():
        print(f"  [aviso] No existe {mattel_dir}")
        return enriched_index

    for d in sorted(mattel_dir.iterdir(), key=lambda p: p.name.lower()):
        if not d.is_dir() or d.name.startswith("."):
            continue
        info_path = d / "info.json"
        meta = load_json_safe(info_path)

        matched = None
        if meta.get("id") is not None:
            matched = by_id.get(str(meta["id"]))
        if not matched and meta.get("handle"):
            matched = by_handle.get(str(meta["handle"]).strip().lower())
        if not matched and meta.get("sku"):
            matched = by_sku.get(str(meta["sku"]).strip().upper())
        if not matched:
            matched = by_title.get(norm_text(meta.get("title") or d.name))

        if matched:
            rel_date, year, pub_raw, cre_raw = choose_shopify_release_date(matched)
            # Verificar si el título indica explícitamente un año (ej. "2024 Fang Vote", "2026 Fang Vote")
            title_str = str(meta.get("title") or matched.get("title") or d.name)
            m_title_year = re.search(r"\b(202[0-9])\b", title_str)
            if m_title_year and year and abs(int(m_title_year.group(1)) - year) >= 1:
                # Si Shopify published_at coincide con el año del título, preferirlo
                pub_dt = parse_iso_date(pub_raw)
                if pub_dt and pub_dt.year == int(m_title_year.group(1)):
                    rel_date = pub_dt.strftime("%Y-%m-%d")
                    year = pub_dt.year

            if rel_date:
                meta["year"] = year
                meta["release_date"] = rel_date
                meta["release_date_precision"] = "day"
                meta["release_date_source"] = "creations.mattel.com"
                if pub_raw:
                    meta["published_at"] = pub_raw
                if cre_raw:
                    meta["created_at"] = cre_raw
                if not dry_run:
                    save_json(info_path, meta)
                updated += 1
                enriched_index[norm_text(title_str)] = {
                    "title": title_str,
                    "release_date": rel_date,
                    "year": year,
                    "tokens": token_set(title_str),
                }
        else:
            unmatched.append(d.name)

    print(f"  Mattel Creations actualizados: {updated} | Sin coincidencia: {len(unmatched)}")
    if unmatched:
        print("  Sin coincidencia:", unmatched[:10])
    return enriched_index


# ---------------------------------------------------------------------------
# 2. Monster High — Archivo histórico (Monster High Wiki + Mattel Creations)
# ---------------------------------------------------------------------------

def parse_mh_wiki_year_page(wikitext: str, year: int) -> list[dict[str, Any]]:
    """
    Extrae entradas {{dollbox ...}} de las páginas Dolls/YYYY de monsterhigh.fandom.com.
    Devuelve una lista de dicts con line, heading, items (lista de nombres) y dates (lista).
    """
    entries: list[dict[str, Any]] = []
    # Rastrear el último encabezado === ... ===
    heading_positions: list[tuple[int, str]] = []
    for hm in re.finditer(r"^={2,4}\s*([^=\n]+?)\s*={2,4}\s*$", wikitext, re.MULTILINE):
        heading_positions.append((hm.start(), hm.group(1).strip()))

    def current_heading(pos: int) -> str:
        last = ""
        for hpos, htext in heading_positions:
            if hpos <= pos:
                last = htext
            else:
                break
        return last

    # Encontrar cada {{dollbox ... }}
    idx = 0
    low = wikitext.lower()
    while True:
        start = low.find("{{dollbox", idx)
        if start == -1:
            break
        # Balancear llaves {{ ... }}
        depth = 0
        pos = start
        end = len(wikitext)
        while pos < len(wikitext) - 1:
            two = wikitext[pos : pos + 2]
            if two == "{{":
                depth += 1
                pos += 2
            elif two == "}}":
                depth -= 1
                pos += 2
                if depth == 0:
                    end = pos
                    break
            else:
                pos += 1
        block = wikitext[start:end]
        idx = end

        def extract_param(name: str) -> str:
            # Extraer valor de |name=... hasta el siguiente |\w+= en nivel 1 o final
            m = re.search(rf"\|\s*{name}\s*=\s*", block, re.IGNORECASE)
            if not m:
                return ""
            p = m.end()
            d_brace = 0
            d_brack = 0
            out_chars: list[str] = []
            while p < len(block):
                if block[p : p + 2] == "{{":
                    d_brace += 1
                    out_chars.append("{{")
                    p += 2
                    continue
                if block[p : p + 2] == "}}":
                    if d_brace == 0:
                        break
                    d_brace -= 1
                    out_chars.append("}}")
                    p += 2
                    continue
                if block[p : p + 2] == "[[":
                    d_brack += 1
                    out_chars.append("[[")
                    p += 2
                    continue
                if block[p : p + 2] == "]]":
                    d_brack = max(0, d_brack - 1)
                    out_chars.append("]]")
                    p += 2
                    continue
                if block[p] == "|" and d_brace == 0 and d_brack == 0:
                    # Comprobar si inicia otro parámetro |foo=
                    if re.match(r"\|\s*[a-zA-Z0-9_ -]+\s*=", block[p:]):
                        break
                out_chars.append(block[p])
                p += 1
            return "".join(out_chars).strip()

        raw_line = extract_param("line")
        raw_date = extract_param("date")
        raw_item = extract_param("item")
        heading = current_heading(start)

        # Limpiar nombres de línea
        line_clean = re.sub(r"\[\[File:[^\]]+\]\]", "", raw_line, flags=re.IGNORECASE)
        line_clean = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", line_clean)
        line_clean = re.sub(r"\{\{'\|([^}]+)\}\}", r"\1", line_clean)
        line_clean = re.sub(r"\{\{[^}]+\}\}", " ", line_clean)
        line_clean = re.sub(r"<[^>]+>", " ", line_clean)
        line_clean = line_clean.replace("'''", "").replace("''", "")
        line_clean = re.sub(r"\s+", " ", line_clean).strip()

        # Separar fechas por <br> o saltos de línea
        date_parts = [
            p.strip()
            for p in re.split(r"<br\s*/?>|\n", raw_date, flags=re.IGNORECASE)
            if p.strip()
        ]
        parsed_dates: list[tuple[str, str, int]] = []
        for dp in date_parts:
            rd, prec, ry = parse_english_date(dp, default_year=year)
            if rd and prec and ry:
                parsed_dates.append((rd, prec, ry))

        # Separar items por <br> o saltos de línea
        item_parts = [
            p.strip()
            for p in re.split(r"<br\s*/?>|\n", raw_item, flags=re.IGNORECASE)
            if p.strip()
        ]
        clean_items: list[str] = []
        for ip in item_parts:
            ic = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]", r"\1", ip)
            ic = re.sub(r"<[^>]+>", " ", ic)
            ic = ic.replace("'''", "").replace("''", "")
            ic = re.sub(r"\s+", " ", ic).strip(" *•-")
            if ic:
                clean_items.append(ic)

        if not parsed_dates:
            continue

        # Asociar fecha a cada item:
        # Si hay tantas fechas como items (>1), parear 1 a 1; si no, usar la primera fecha (lanzamiento de la línea).
        if len(parsed_dates) == len(clean_items) and len(clean_items) > 1:
            for item_name, d_tuple in zip(clean_items, parsed_dates):
                entries.append(
                    {
                        "year": year,
                        "heading": heading,
                        "line": line_clean,
                        "item": item_name,
                        "release_date": d_tuple[0],
                        "precision": d_tuple[1],
                    }
                )
        else:
            d_tuple = parsed_dates[0]
            if clean_items:
                for item_name in clean_items:
                    entries.append(
                        {
                            "year": year,
                            "heading": heading,
                            "line": line_clean,
                            "item": item_name,
                            "release_date": d_tuple[0],
                            "precision": d_tuple[1],
                        }
                    )
            else:
                entries.append(
                    {
                        "year": year,
                        "heading": heading,
                        "line": line_clean,
                        "item": "",
                        "release_date": d_tuple[0],
                        "precision": d_tuple[1],
                    }
                )

    return entries


def fetch_mh_wiki_index(session: requests.Session) -> dict[int, list[dict[str, Any]]]:
    by_year: dict[int, list[dict[str, Any]]] = {}
    for yr in range(2010, 2027):
        try:
            r = session.get(
                MH_WIKI_API,
                params={
                    "action": "parse",
                    "page": f"Dolls/{yr}",
                    "prop": "wikitext",
                    "format": "json",
                },
                timeout=20,
            )
            r.raise_for_status()
            data = r.json()
            wt = data.get("parse", {}).get("wikitext", {}).get("*", "")
            if wt:
                parsed = parse_mh_wiki_year_page(wt, yr)
                by_year[yr] = parsed
                print(f"  [MH Wiki] Dolls/{yr}: {len(parsed)} registros con fecha.")
            else:
                by_year[yr] = []
        except Exception as exc:
            print(f"  [aviso] MH Wiki Dolls/{yr} falló: {exc}", file=sys.stderr)
            by_year[yr] = []
        time.sleep(0.15)
    return by_year


def match_archive_to_creations(
    meta: dict[str, Any],
    creations_index: dict[str, dict[str, Any]],
) -> dict[str, Any] | None:
    """Busca coincidencia muy precisa entre una muñeca del archivo y Mattel Creations."""
    if not creations_index:
        return None
    arch_year = int(meta["year"]) if str(meta.get("year", "")).isdigit() else None
    char_norm = norm_text(meta.get("character", ""))
    series_norm = norm_text(meta.get("series", ""))
    gen_low = str(meta.get("generation", "")).lower()

    generic_series = {
        "collectors edition",
        "horror movie dolls",
        "g1 miscellaneous",
        "g3 miscellaneous",
        "g1 multi packs",
        "g3 multi packs",
    }
    is_generic_series = series_norm in generic_series
    char_toks = token_set(char_norm)
    series_toks = set() if is_generic_series else token_set(series_norm)
    # Normalizar sinónimos frecuentes entre mh-merch y Mattel Creations
    if "creeproduction" in series_norm or "reproduction" in series_norm:
        series_toks |= {"creeproduction", "creeproductions", "reproduction"}
    if "wednesday" in series_norm:
        series_toks |= {"wednesday"}
    if "universal monsters" in series_norm:
        series_toks |= {"universal", "monsters"}
    if "beetlejuice" in char_norm:
        char_toks |= {"betelgeuse", "beetlejuice"}
    if "franktenstein" in char_norm:
        char_toks |= {"frankenstein"}

    if not char_toks:
        return None

    best: tuple[float, dict[str, Any]] | None = None
    for _, cinfo in creations_index.items():
        if arch_year and cinfo["year"] and abs(arch_year - cinfo["year"]) > 1:
            continue
        ctok = cinfo["tokens"]
        if not ctok:
            continue

        # Coincidencia de personaje
        char_overlap = char_toks & ctok
        if not char_overlap:
            continue
        char_ratio = len(char_overlap) / len(char_toks)
        if char_ratio < 0.5:
            continue

        # Coincidencia de serie cuando la serie no es genérica
        series_ratio = 0.0
        if series_toks:
            s_overlap = series_toks & ctok
            if not s_overlap:
                continue
            series_ratio = len(s_overlap) / len(series_toks)
        elif gen_low != "collector":
            # Si la serie es genérica y NO es Collector, no cruzar con Mattel Creations
            continue

        # Evitar falsos positivos de personajes principales (Draculaura, Frankie, etc.) con series genéricas
        main_chars = {"draculaura", "frankie", "stein", "clawdeen", "wolf", "lagoona", "blue", "cleo", "nile", "ghoulia", "yelps"}
        if is_generic_series and (char_toks <= main_chars):
            continue

        score = char_ratio * 1.2 + series_ratio * 1.0
        if arch_year and cinfo["year"] == arch_year:
            score += 0.35

        if score >= 1.35 and (best is None or score > best[0]):
            best = (score, cinfo)

    return best[1] if best else None


def match_archive_to_wiki(
    meta: dict[str, Any],
    wiki_by_year: dict[int, list[dict[str, Any]]],
) -> dict[str, Any] | None:
    """Empareja una muñeca de mh-merch.com con su entrada correspondiente en MH Wiki Dolls/YYYY."""
    raw_year = str(meta.get("year") or "").strip()
    if not raw_year.isdigit():
        return None
    year = int(raw_year)

    char_norm = norm_text(meta.get("character", ""))
    series_norm = norm_text(meta.get("series", ""))
    char_toks = token_set(char_norm)
    series_toks = token_set(series_norm)

    # Alias frecuentes entre mh-merch y MH Wiki
    series_aliases = {
        "san diego comic con": {"sdcc", "comic", "con", "sdcci"},
        "basic": {"basic", "signature", "core"},
        "core dolls": {"core", "signature", "basic"},
        "collectors edition": {"collector", "skullector", "fang", "club", "haunt", "couture", "howliday"},
        "horror movie dolls": {"skullector", "collector"},
        "g1 fashion packs": {"fashion", "pack", "packs"},
        "g1 playsets": {"playset", "playsets"},
        "g3 playsets": {"playset", "playsets"},
        "g1 multi packs": {"pack", "2-pack", "3-pack", "multi"},
        "g3 multi packs": {"pack", "2-pack", "3-pack", "multi"},
        "g1 miscellaneous": {"exclusive", "miscellaneous"},
        "g3 miscellaneous": {"exclusive", "miscellaneous"},
        "create a monster": {"create", "monster", "cam"},
    }
    extra_series_toks: set[str] = set()
    for k, vals in series_aliases.items():
        if k in series_norm:
            extra_series_toks |= vals

    all_series_toks = series_toks | extra_series_toks

    def score_candidates(candidates: list[dict[str, Any]], year_bonus: float) -> tuple[float, dict[str, Any]] | None:
        best_local: tuple[float, dict[str, Any]] | None = None
        for entry in candidates:
            eline_norm = norm_text(f"{entry['heading']} {entry['line']}")
            eitem_norm = norm_text(entry["item"])
            eline_toks = token_set(eline_norm)
            eitem_toks = token_set(eitem_norm)

            # Coincidencia de serie/línea
            line_score = 0.0
            if series_norm and (series_norm in eline_norm or eline_norm in series_norm):
                line_score = 1.0
            elif all_series_toks and eline_toks:
                inter = all_series_toks & eline_toks
                if inter:
                    line_score = len(inter) / max(len(series_toks or all_series_toks), 1)
                    if len(inter) >= 2:
                        line_score = max(line_score, 0.85)

            # Coincidencia de personaje
            char_score = 0.0
            if char_norm and (char_norm in eitem_norm or eitem_norm in char_norm or char_norm in eline_norm):
                char_score = 1.0
            elif char_toks and (char_toks & (eitem_toks | eline_toks)):
                inter_c = char_toks & (eitem_toks | eline_toks)
                char_score = len(inter_c) / max(len(char_toks), 1)

            # Necesitamos buena señal de línea + personaje, o coincidencia exacta de línea
            total = 0.0
            if line_score >= 0.5 and char_score >= 0.5:
                total = line_score * 1.4 + char_score * 1.2 + year_bonus
            elif line_score >= 0.85 and not char_score:
                # Misma línea exacta en el mismo año (ej. playset o pack sin nombre de personaje exacto)
                total = line_score * 1.1 + year_bonus
            elif char_score >= 0.9 and series_norm in {"collectors edition", "horror movie dolls", "san diego comic con", "fang vote"}:
                total = char_score * 1.3 + year_bonus
            else:
                continue

            # Bonus por mayor precisión (day > month > year)
            total += date_precision_rank(entry["precision"]) * 0.05
            if best_local is None or total > best_local[0]:
                best_local = (total, entry)
        return best_local

    # 1. Buscar primero en el año exacto
    best = score_candidates(wiki_by_year.get(year, []), year_bonus=0.5)
    if best and best[0] >= 1.4:
        return best[1]

    # 2. Si no hubo match en el año exacto, probar año-1 y año+1 (exigiendo coincidencia de línea Y personaje)
    neighbor_cands = wiki_by_year.get(year - 1, []) + wiki_by_year.get(year + 1, [])
    best_nb = score_candidates(neighbor_cands, year_bonus=0.0)
    if best_nb and best_nb[0] >= 1.9:
        return best_nb[1]

    return None


def enrich_mh_archive(
    session: requests.Session,
    archive_dir: Path,
    creations_index: dict[str, dict[str, Any]],
    dry_run: bool = False,
) -> None:
    print("\n=== 2. Enriqueciendo Monster High (Archivo histórico) ===")
    if not archive_dir.is_dir():
        print(f"  [aviso] No existe {archive_dir}")
        return

    wiki_by_year = fetch_mh_wiki_index(session)
    total_wiki = sum(len(v) for v in wiki_by_year.values())
    print(f"  Total registros cargados desde Monster High Wiki: {total_wiki}")

    counts = {"day": 0, "month": 0, "year": 0}
    sources: dict[str, int] = {}

    for d in sorted(archive_dir.iterdir(), key=lambda p: p.name.lower()):
        if not d.is_dir() or d.name.startswith("."):
            continue
        info_path = d / "info.json"
        meta = load_json_safe(info_path)
        if not meta:
            continue

        raw_year = str(meta.get("year") or "").strip()
        year_int = int(raw_year) if raw_year.isdigit() else None

        best_date: str | None = f"{year_int:04d}" if year_int else None
        best_prec = "year" if year_int else None
        best_src = "mh-merch.com" if year_int else None

        # 1. Intentar match con Monster High Wiki (mes o día exacto)
        wmatch = match_archive_to_wiki(meta, wiki_by_year)
        if wmatch and date_precision_rank(wmatch["precision"]) > date_precision_rank(best_prec):
            best_date = wmatch["release_date"]
            best_prec = wmatch["precision"]
            best_src = "monsterhigh.fandom.com"

        # 2. Intentar match con Mattel Creations (día exacto YYYY-MM-DD)
        cmatch = match_archive_to_creations(meta, creations_index)
        if cmatch and date_precision_rank("day") > date_precision_rank(best_prec):
            best_date = cmatch["release_date"]
            best_prec = "day"
            best_src = "creations.mattel.com"

        if year_int:
            meta["year"] = year_int
        if best_date:
            meta["release_date"] = best_date
            meta["release_date_precision"] = best_prec
            meta["release_date_source"] = best_src
            counts[best_prec or "year"] = counts.get(best_prec or "year", 0) + 1
            sources[best_src or "unknown"] = sources.get(best_src or "unknown", 0) + 1
            if not dry_run:
                save_json(info_path, meta)

    print(
        f"  Archivo histórico enriquecido: "
        f"día exacto={counts['day']}, mes+año={counts['month']}, solo año={counts['year']}"
    )
    print(f"  Fuentes usadas: {sources}")


# ---------------------------------------------------------------------------
# 3. Bratz (`mis_bratz/`)
# ---------------------------------------------------------------------------

def discover_bratz_folders(bratz_dir: Path) -> list[Path]:
    """Encuentra todas las carpetas de muñecas reales en mis_bratz/."""
    found: dict[str, Path] = {}
    pp = bratz_dir / "Por Personaje"
    if pp.is_dir():
        for char_dir in sorted(pp.iterdir(), key=lambda p: p.name.lower()):
            if not char_dir.is_dir() or char_dir.is_symlink() or char_dir.name.startswith("."):
                continue
            for entry in sorted(char_dir.iterdir(), key=lambda p: p.name.lower()):
                if not entry.is_dir() or entry.is_symlink() or entry.name.startswith("."):
                    continue
                has_imgs = any(f.is_file() and f.suffix.lower() in IMAGE_EXTS for f in entry.iterdir())
                if has_imgs or (entry / "info.json").is_file():
                    found[str(entry.resolve())] = entry

    for entry in sorted(bratz_dir.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_dir() or entry.is_symlink() or entry.name.startswith("."):
            continue
        if entry.name in {"Por Personaje", "Por Linea", "descatalogados"}:
            continue
        has_imgs = any(f.is_file() and f.suffix.lower() in IMAGE_EXTS for f in entry.iterdir())
        if has_imgs or (entry / "info.json").is_file():
            found[str(entry.resolve())] = entry

    return list(found.values())


def query_bratz_wiki_date(
    session: requests.Session,
    query: str,
    cache: dict[str, tuple[str | None, str | None, int | None]],
    *,
    min_year: int = 2018,
    max_year: int = 2027,
) -> tuple[str | None, str | None, int | None]:
    qkey = f"{norm_text(query)}::{min_year}::{max_year}"
    if qkey in cache:
        return cache[qkey]

    def search_once(q_str: str) -> list[tuple[str, str, int]]:
        results: list[tuple[str, str, int]] = []
        try:
            r = session.get(
                BRATZ_WIKI_API,
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": q_str,
                    "srlimit": 5,
                    "format": "json",
                },
                timeout=15,
            )
            r.raise_for_status()
            hits = r.json().get("query", {}).get("search", [])
            qtoks = token_set(q_str)
            for hit in hits:
                page_title = hit.get("title", "")
                ptoks = token_set(page_title)
                if qtoks and ptoks and not (qtoks & ptoks):
                    continue
                pr = session.get(
                    BRATZ_WIKI_API,
                    params={
                        "action": "parse",
                        "page": page_title,
                        "prop": "wikitext",
                        "format": "json",
                    },
                    timeout=15,
                )
                pr.raise_for_status()
                wt = pr.json().get("parse", {}).get("wikitext", {}).get("*", "")
                if not wt:
                    continue
                # Buscar TODOS los campos de fecha (muchas páginas tienen Release Date original y Rerelease)
                for m in re.finditer(
                    r"\|\s*(?:Rerelease(?:\s*Date)?|Re-?release|Release\s*Date|Released|Release|Date)\s*=\s*([^\n|]+)",
                    wt,
                    re.IGNORECASE,
                ):
                    rd, prec, yr = parse_english_date(m.group(1))
                    if rd and prec and yr and min_year <= yr <= max_year:
                        results.append((rd, prec, yr))
                # Buscar menciones "re-released / rereleased / released on/in <date>"
                for m2 in re.finditer(
                    r"(?:re-?released|reproduction[^.\n]{0,30}released|released)\s+(?:on|in)?\s*([^.\n]{4,55})",
                    wt[:3000],
                    re.IGNORECASE,
                ):
                    rd, prec, yr = parse_english_date(m2.group(1))
                    if rd and prec and yr and min_year <= yr <= max_year:
                        results.append((rd, prec, yr))
                if results:
                    break
                time.sleep(0.1)
        except Exception:
            pass
        return results

    found = search_once(query)
    if not found:
        # Probar explícitamente con Rerelease / Reproduction para líneas clásicas reeditadas en bratz.com
        for suffix in ("Rerelease", "Reproduction"):
            found = search_once(f"{query} {suffix}")
            if found:
                break

    if found:
        # Preferir mayor precisión (day > month > year) y dentro de la misma precisión la primera encontrada
        found.sort(key=lambda t: date_precision_rank(t[1]), reverse=True)
        cache[qkey] = found[0]
        return found[0]

    cache[qkey] = (None, None, None)
    return None, None, None


def extract_bratz_line_query(title: str) -> str:
    """Extrae el nombre de la línea o edición desde el título de un producto Bratz."""
    t = re.sub(r"\s*[-–]\s*[^-–]+$", "", title).strip()
    t = re.sub(
        r"\b(fashion doll|special edition doll|doll|plush|mini|bundle|pack|2-pack|4-pack|5-pack|multicolor)\b",
        "",
        t,
        flags=re.IGNORECASE,
    )
    t = re.sub(r"\s+", " ", t).strip(" -–,")
    if norm_text(t) in {"", "bratz", "bratz collector"}:
        return ""
    return t


def load_lookinbratz_years(manifest_path: Path) -> list[dict[str, Any]]:
    if not manifest_path.is_file():
        return []
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        items = data.get("items", []) if isinstance(data, dict) else []
        out = []
        for it in items:
            yr = it.get("year")
            if isinstance(yr, int) and 2001 <= yr <= 2027:
                out.append(
                    {
                        "year": yr,
                        "line": str(it.get("line") or ""),
                        "title": str(it.get("title") or ""),
                        "tokens": token_set(f"{it.get('line', '')} {it.get('title', '')}"),
                    }
                )
        return out
    except Exception:
        return []


def match_lookinbratz_year(title: str, lb_items: list[dict[str, Any]]) -> int | None:
    if not lb_items:
        return None
    ttoks = token_set(title)
    if not ttoks:
        return None
    best: tuple[float, int] | None = None
    for it in lb_items:
        # Las muñecas en mis_bratz (bratz.com) son lanzamientos modernos (>= 2021)
        if it["year"] < 2021:
            continue
        inter = ttoks & it["tokens"]
        if len(inter) < 2:
            continue
        score = len(inter) / max(len(ttoks), len(it["tokens"]))
        if best is None or score > best[0]:
            best = (score, it["year"])
    if best and best[0] >= 0.55:
        return best[1]
    return None


def enrich_bratz(
    session: requests.Session,
    bratz_dir: Path,
    manifest_path: Path,
    dry_run: bool = False,
) -> None:
    print("\n=== 3. Enriqueciendo Bratz (mis_bratz/) ===")
    if not bratz_dir.is_dir():
        print(f"  [aviso] No existe {bratz_dir}")
        return

    folders = discover_bratz_folders(bratz_dir)
    print(f"  Carpetas encontradas en {bratz_dir}: {len(folders)}")

    shopify_products = fetch_shopify_all(session, BRATZ_PRODUCTS_URL)
    print(f"  Catálogo bratz.com/products.json obtenido: {len(shopify_products)} productos.")

    by_handle: dict[str, dict[str, Any]] = {}
    by_title: dict[str, dict[str, Any]] = {}
    for p in shopify_products:
        if p.get("handle"):
            by_handle[str(p["handle"]).strip().lower()] = p
        if p.get("title"):
            by_title[norm_text(p["title"])] = p

    lb_items = load_lookinbratz_years(manifest_path)
    wiki_cache: dict[str, tuple[str | None, str | None, int | None]] = {}

    stats = {"bratz.com": 0, "bratz.fandom.com": 0, "lookinbratz": 0, "wayback": 0, "missing": 0}
    missing_list: list[str] = []

    for d in folders:
        info_path = d / "info.json"
        meta = load_json_safe(info_path)
        title = str(meta.get("title") or d.name).strip()

        matched = None
        if meta.get("handle"):
            matched = by_handle.get(str(meta["handle"]).strip().lower())
        if not matched:
            matched = by_title.get(norm_text(title))
        if not matched:
            matched = by_title.get(norm_text(d.name))

        rel_date: str | None = None
        prec: str | None = None
        year_int: int | None = None
        src: str | None = None

        if matched:
            rel_date, year_int, pub_raw, cre_raw = choose_shopify_release_date(matched)
            if rel_date:
                prec = "day"
                src = "bratz.com"
                if pub_raw:
                    meta["published_at"] = pub_raw
                if cre_raw:
                    meta["created_at"] = cre_raw
            # Rellenar metadatos básicos si info.json no existía
            meta.setdefault("id", matched.get("id"))
            meta.setdefault("title", matched.get("title") or title)
            meta.setdefault("handle", matched.get("handle"))
            meta.setdefault("product_type", matched.get("product_type") or "")
            meta.setdefault("tags", matched.get("tags") or [])
            if matched.get("handle"):
                meta.setdefault("url", f"https://www.bratz.com/products/{matched['handle']}")
        else:
            meta.setdefault("title", title)

        # Si no estaba en bratz.com/products.json, probar Bratz Wiki (primero por línea para consistencia en reediciones, luego título completo)
        if not rel_date:
            # Si hay snapshot de Wayback, el lanzamiento no puede ser posterior al año del snapshot
            wb_max_year = 2027
            if meta.get("wayback_url"):
                wm_lim = re.search(r"/web/(\d{4})", str(meta["wayback_url"]))
                if wm_lim:
                    wb_max_year = int(wm_lim.group(1))
            line_q = extract_bratz_line_query(title)
            rd, p_prec, yr = (None, None, None)
            # Para líneas de reedición/serie (ej. Slumber Party, Pretty 'N' Punk, Bratz Babyz, Series 3),
            # consultar primero la línea completa para que todos los personajes tengan la misma fecha moderna.
            if line_q and norm_text(line_q) != norm_text(title) and "bratz x" not in norm_text(title):
                rd, p_prec, yr = query_bratz_wiki_date(
                    session, line_q, wiki_cache, min_year=2018, max_year=wb_max_year
                )
            if not rd:
                rd, p_prec, yr = query_bratz_wiki_date(
                    session, title, wiki_cache, min_year=2018, max_year=wb_max_year
                )
            if not rd and line_q and norm_text(line_q) != norm_text(title):
                rd, p_prec, yr = query_bratz_wiki_date(
                    session, line_q, wiki_cache, min_year=2018, max_year=wb_max_year
                )
            if rd and yr:
                rel_date, prec, year_int, src = rd, p_prec, yr, "bratz.fandom.com"

        # Fallback: índice local de Lookin' Bratz
        if not rel_date:
            lb_yr = match_lookinbratz_year(title, lb_items)
            if lb_yr:
                rel_date, prec, year_int, src = f"{lb_yr:04d}", "year", lb_yr, "lookinbratz"

        # Último fallback: fecha del snapshot de Wayback si existe en info.json
        if not rel_date and meta.get("wayback_url"):
            wm = re.search(r"/web/(\d{4})(\d{2})(\d{2})", str(meta["wayback_url"]))
            if wm:
                y, mo, da = int(wm.group(1)), int(wm.group(2)), int(wm.group(3))
                rel_date = f"{y:04d}-{mo:02d}-{da:02d}"
                prec = "day"
                year_int = y
                src = "wayback"

        if rel_date and year_int:
            meta["year"] = year_int
            meta["release_date"] = rel_date
            meta["release_date_precision"] = prec
            meta["release_date_source"] = src
            stats[src or "missing"] = stats.get(src or "missing", 0) + 1
            if not dry_run:
                save_json(info_path, meta)
        else:
            stats["missing"] += 1
            missing_list.append(d.name)

    print(f"  Bratz resultados: {stats}")
    if missing_list:
        print(f"  Sin fecha ({len(missing_list)}):", missing_list[:15])


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Busca y guarda fechas de publicación para Monster High y Bratz."
    )
    parser.add_argument(
        "--target",
        choices=("all", "mattel", "archive", "bratz"),
        default="all",
        help="Qué colección enriquecer (por defecto: all)",
    )
    parser.add_argument("--mattel-dir", type=Path, default=Path("mis_monster_high/mattel"))
    parser.add_argument("--archive-dir", type=Path, default=Path("mis_monster_high/archive"))
    parser.add_argument("--bratz-dir", type=Path, default=Path("mis_bratz"))
    parser.add_argument("--lookinbratz-manifest", type=Path, default=Path("lookinbratz_images/manifest.json"))
    parser.add_argument("--dry-run", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    session = requests.Session()
    session.headers.update(HEADERS)

    creations_index: dict[str, dict[str, Any]] = {}
    if args.target in ("all", "mattel", "archive"):
        creations_index = enrich_mattel_creations(
            session,
            args.mattel_dir,
            dry_run=(args.dry_run or args.target == "archive"),
        )
    if args.target in ("all", "archive"):
        enrich_mh_archive(session, args.archive_dir, creations_index, dry_run=args.dry_run)
    if args.target in ("all", "bratz"):
        enrich_bratz(session, args.bratz_dir, args.lookinbratz_manifest, dry_run=args.dry_run)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
