#!/usr/bin/env python3
"""
Construye un registro ligero (solo metadatos + URLs originales de imágenes, sin
descargar fotos a disco) con TODAS las colecciones de Bratz y Monster High:

  - Bratz:
      * Lookin' Bratz Database (2001–2026): lee `lookinbratz_images/manifest.json`
        en modo solo lectura si existe, o consulta `lookinbratz.com` con --refresh-lookinbratz.
      * Bratz.com oficial (Shopify /products.json): galerías multi-foto en alta resolución.
  - Monster High:
      * Archivo histórico mh-merch.com (G1, G2, G3 y Collector, 2010–presente):
        metadatos de personaje, serie, generación, año y URLs originales (/s0/).
      * Mattel Creations & Mattel Shop (Skullector, Collector y G3 actuales).

Salidas generadas (sin tocar ni borrar `mis_bratz/` ni `lookinbratz_images/`):
  - `catalogo_colecciones.json`: registro maestro estructurado con URLs originales.
  - `catalogo_colecciones.html`: visor React interactivo listo para abrir con doble clic.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import threading
import time
import unicodedata
import webbrowser
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import requests

import download_bratz
import download_lookinbratz
import download_monster_high
import organize_bratz
import preview_bratz

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_JSON_OUT = SCRIPT_DIR / "catalogo_colecciones.json"
DEFAULT_HTML_OUT = SCRIPT_DIR / "catalogo_colecciones.html"
DEFAULT_CACHE_DIR = SCRIPT_DIR / "registry_cache"
DEFAULT_LB_MANIFEST = SCRIPT_DIR / "lookinbratz_images" / "manifest.json"

# Categorías de Lookin' Bratz centradas en colecciones de muñecas y accesorios de muñeca
LOOKINBRATZ_DOLL_CATEGORIES = {
    "dolls",
    "big-bratz",
    "playsets",
    "fashion-packs",
    "ffm-heads",
    "shoe-packs",
    "fan-club-exclusives",
}

LOOKINBRATZ_CATEGORY_LABELS = {
    "dolls": "Doll",
    "big-bratz": "Big Bratz",
    "playsets": "Playset",
    "fashion-packs": "Fashion Pack",
    "ffm-heads": "Styling Head",
    "shoe-packs": "Shoe Pack",
    "fan-club-exclusives": "Fan Club Exclusive",
    "collectibles": "Collectible",
    "doll-organizers": "Organizer",
}

MH_KNOWN_CHARACTERS: tuple[str, ...] = (
    "Draculaura",
    "Frankie Stein",
    "Clawdeen Wolf",
    "Lagoona Blue",
    "Cleo de Nile",
    "Ghoulia Yelps",
    "Abbey Bominable",
    "Spectra Vondergeist",
    "Twyla",
    "Toralei Stripe",
    "Operetta",
    "Rochelle Goyle",
    "Venus McFlytrap",
    "Deuce Gorgon",
    "Catty Noir",
    "Skelita Calaveras",
    "Jinafire Long",
    "Robecca Steam",
    "Nefera de Nile",
    "Howleen Wolf",
    "Elissabat",
    "Clawd Wolf",
    "Heath Burns",
    "Jackson Jekyll",
    "Holt Hyde",
    "Robecca",
    "Scarah Screams",
    "Wydowna Spider",
    "Iris Clops",
    "Manny Taur",
    "Catrine DeMew",
    "Honey Swamp",
    "Viperine Gorgon",
    "Clawdia Wolf",
    "Gigi Grant",
    "Sirena Von Boo",
    "Bonita Femur",
    "Avea Trotter",
    "Vandala Doubloons",
    "Kiyomi Haunterly",
    "River Styxx",
    "Porter Geiss",
    "Elle Eedee",
    "Mouscedes King",
    "Luna Mothews",
    "Astranova",
    "Peri & Pearl Serpentine",
    "Kala Mer'ri",
    "Posea Reef",
    "Ari Hauntington",
    "Moanica D'Kay",
    "Silvi Timberwolf",
    "Meowlody",
    "Purrsephone",
    "Toralei",
    "Lagoona",
    "Frankie",
    "Clawdeen",
    "Cleo",
    "Ghoulia",
    "Abbey",
    "Spectra",
    "Rochelle",
    "Venus",
    "Deuce",
    "Cupid",
    "C.A. Cupid",
    "Wednesday",
    "Enid",
    "Morticia",
    "Beetlejuice",
    "Lydia",
    "Elvira",
    "Chucky",
    "Tiffany",
    "Annabelle",
    "Jack Skellington",
    "Sally",
    "Pennywise",
    "Greta Gremlin",
    "Creature from the Black Lagoon",
    "Megan",
    "M3GAN",
    "Corpse Bride",
    "Emily",
    "Grady Twins",
    "Bride of Frankenstein",
    "Xenomorph",
    "RuPaul",
    "Harris Reed",
    "Off-White",
)

MH_SHORT_TO_FULL: dict[str, str] = {
    "Frankie": "Frankie Stein",
    "Clawdeen": "Clawdeen Wolf",
    "Lagoona": "Lagoona Blue",
    "Cleo": "Cleo de Nile",
    "Ghoulia": "Ghoulia Yelps",
    "Abbey": "Abbey Bominable",
    "Spectra": "Spectra Vondergeist",
    "Toralei": "Toralei Stripe",
    "Rochelle": "Rochelle Goyle",
    "Venus": "Venus McFlytrap",
    "Deuce": "Deuce Gorgon",
    "Robecca": "Robecca Steam",
    "Cupid": "C.A. Cupid",
    "Megan": "M3GAN",
}

CORE_CHARACTERS = [
    "Cloe",
    "Jade",
    "Sasha",
    "Yasmin",
    "Draculaura",
    "Frankie Stein",
    "Clawdeen Wolf",
    "Lagoona Blue",
    "Cleo de Nile",
]

_thread_local = threading.local()


def get_html_session() -> requests.Session:
    session = getattr(_thread_local, "html_session", None)
    if session is None:
        session = requests.Session()
        session.headers.update(download_monster_high.HTML_HEADERS)
        _thread_local.html_session = session
    return session


def norm_key(text: str) -> str:
    s = unicodedata.normalize("NFKD", text or "")
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()
    return s


def make_id(prefix: str, key: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", norm_key(key)).strip("-")[:48]
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:8]
    return f"{prefix}-{slug}-{digest}" if slug else f"{prefix}-{digest}"


def to_cdn_thumb_url(url: str, size: int = 500) -> str:
    """Devuelve una URL de miniatura ligera soportada nativamente por el CDN original."""
    if not url:
        return url
    parsed = urlparse(url)
    host = parsed.netloc.lower()

    # Squarespace CDN (Lookin' Bratz)
    if "squarespace-cdn.com" in host or "squarespace.com" in host:
        params = [(k, v) for k, v in parse_qsl(parsed.query) if k.lower() != "format"]
        params.append(("format", f"{size}w"))
        return urlunparse(parsed._replace(query=urlencode(params)))

    # Shopify CDN (Bratz.com, Mattel Creations, Mattel Shop)
    if "shopify.com" in host or "/cdn/shop/" in parsed.path.lower():
        params = [(k, v) for k, v in parse_qsl(parsed.query) if k.lower() != "width"]
        params.append(("width", str(size)))
        return urlunparse(parsed._replace(query=urlencode(params)))

    # Blogger / Googleusercontent CDN (mh-merch.com)
    if "blogspot.com" in host or "googleusercontent.com" in host:
        new_path = re.sub(r"/s0(?=/[^/]+$)", f"/s{size}", parsed.path)
        if new_path != parsed.path:
            return urlunparse(parsed._replace(path=new_path))

    return url


def infer_filename_from_url(url: str, fallback: str) -> str:
    path = urlparse(url).path
    name = Path(path).name
    return name or fallback


def bratz_era_for_year(year: int | None) -> str:
    if year is None:
        return "Bratz (2021–2026)"
    if year <= 2009:
        return "Bratz (2001–2009)"
    if year <= 2018:
        return "Bratz (2010–2016)"
    return "Bratz (2021–2026)"


def extract_year_from_product(product: dict[str, Any]) -> int | None:
    title = str(product.get("title") or "")
    m = re.search(r"\b(20\d{2})\b", title)
    if m:
        yr = int(m.group(1))
        if 2000 <= yr <= 2030:
            return yr
    for field in ("published_at", "created_at"):
        val = str(product.get(field) or "")
        m2 = re.match(r"^(20\d{2})-", val)
        if m2:
            yr = int(m2.group(1))
            if 2000 <= yr <= 2030:
                return yr
    return None


def detect_mh_character(title: str, tags: list[str]) -> str:
    hay = f"{title} {' '.join(tags)}"
    low = hay.lower()

    if re.search(r"\b(?:\d+-pack|2-pack|3-pack|4-pack|5-pack|multipack|bundle|set of)\b", low):
        # Si menciona claramente un dúo/pack famoso, clasificar como Packs y Bundles
        return "Packs y Bundles"

    matched: list[str] = []
    for ch in MH_KNOWN_CHARACTERS:
        if re.search(rf"\b{re.escape(ch.lower())}\b", low):
            canonical = MH_SHORT_TO_FULL.get(ch, ch)
            if canonical not in matched:
                matched.append(canonical)

    if len(matched) == 1:
        return matched[0]
    if len(matched) > 1:
        return "Packs y Bundles"
    if "skullector" in low:
        return "Skullector"
    if any(w in low for w in ("playset", "car", "ghoul mobile", "bedroom", "closet", "locker", "furniture", "pet")):
        return "Playsets y Accesorios"
    return "Otros"


def detect_mh_line(title: str, source_label: str) -> str:
    clean = organize_bratz.normalize_text(title)
    low = clean.lower()

    known_lines = (
        ("Skullector", "Monster High Skullector"),
        ("Haunt Couture", "Haunt Couture"),
        ("Fang Vote", "Fang Vote"),
        ("Fang Club", "Fang Club"),
        ("Reel Drama", "Reel Drama"),
        ("Creeproduction", "Boo-riginal Creeproduction"),
        ("Boo-riginal", "Boo-riginal Creeproduction"),
        ("Howliday", "Howliday"),
        ("Skulltimate Secrets", "Skulltimate Secrets"),
        ("Monster Ball", "Monster Ball"),
        ("Monster Fest", "Monster Fest"),
        ("Scary Sweet Birthday", "Scary Sweet Birthday"),
        ("Fearbook", "Fearbook"),
        ("Garden Mysteries", "Garden Mysteries"),
        ("Buried Secrets", "Buried Secrets"),
        ("Core Refresh", "Core Refresh"),
        ("Creepover", "Creepover Party"),
        ("Scare-adise", "Scare-adise Island"),
        ("Neon Frights", "Skulltimate Secrets: Neon Frights"),
        ("Fearidescent", "Skulltimate Secrets: Fearidescent"),
        ("Gore-ganizer", "Gore-ganizer"),
        ("Amped Up", "Amped Up"),
        ("Off-White", "Monster High x Off-White"),
        ("Wednesday", "Monster High x Wednesday"),
        ("RuPaul", "Monster High x RuPaul"),
        ("Harris Reed", "Monster High x Harris Reed"),
        ("Booriginal", "Boo-riginal Creeproduction"),
        ("Sweet 1600", "Sweet 1600"),
        ("Freak du Chic", "Freak du Chic"),
        ("Midnight Runway", "Haunt Couture: Midnight Runway"),
        ("Vampire Heart", "Collector: Vampire Heart"),
        ("Stitched in Style", "Collector: Stitched in Style"),
        ("Self-Scare", "Self-Scare Secrets"),
    )
    for needle, canonical in known_lines:
        if needle.lower() in low:
            return canonical

    if source_label == "creations":
        return "Mattel Creations Collector"
    return "Monster High G3 / Mattel Shop"


def detect_mh_generation(title: str, line: str, source_label: str, year: int | None) -> str:
    low = f"{title} {line}".lower()
    if source_label == "creations" or any(
        k in low
        for k in (
            "skullector",
            "collector",
            "haunt couture",
            "fang vote",
            "fang club",
            "howliday",
            "off-white",
            "reel drama",
            "creeproduction",
            "boo-riginal",
            "sdcc",
            "comic-con",
            "wednesday",
            "rupaul",
            "harris reed",
        )
    ):
        return "Collector"
    if year and year <= 2015:
        return "G1"
    if year and 2016 <= year <= 2018:
        return "G2"
    return "G3"


# ---------------------------------------------------------------------------
# 1. BRATZ: Lookin' Bratz (2001–2026)
# ---------------------------------------------------------------------------

def load_lookinbratz_entries(
    manifest_path: Path,
    *,
    refresh: bool = False,
    include_merch: bool = False,
    cache_dir: Path,
) -> list[dict[str, Any]]:
    raw_items: list[dict[str, Any]] = []

    if not refresh and manifest_path.is_file():
        print(f"Leyendo registro local de Lookin' Bratz (solo lectura): {manifest_path}")
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        raw_items = data.get("items", [])
    else:
        cache_file = cache_dir / "lookinbratz_online.json"
        if not refresh and cache_file.is_file():
            print(f"Leyendo caché de Lookin' Bratz: {cache_file}")
            raw_items = json.loads(cache_file.read_text(encoding="utf-8"))
        else:
            print("Consultando sitemap y páginas de Lookin' Bratz (sin descargar imágenes)...")
            pages = download_lookinbratz.discover_database_pages()
            if not include_merch:
                pages = [p for p in pages if p["category"] in LOOKINBRATZ_DOLL_CATEGORIES]
            print(f"  {len(pages)} páginas de base de datos por analizar...")

            def _fetch_page(p: dict[str, Any]) -> list[dict[str, Any]]:
                try:
                    return download_lookinbratz.parse_lookinbratz_page(p)
                except Exception as exc:
                    print(f"  [aviso] Lookin' Bratz {p['url']}: {exc}", file=sys.stderr)
                    return []

            with ThreadPoolExecutor(max_workers=6) as pool:
                for chunk in pool.map(_fetch_page, pages):
                    raw_items.extend(chunk)
            cache_dir.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(raw_items, ensure_ascii=False), encoding="utf-8")

    entries: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    for raw in raw_items:
        category = str(raw.get("category") or "dolls").strip().lower()
        if not include_merch and category not in LOOKINBRATZ_DOLL_CATEGORIES:
            continue

        image_url = str(raw.get("image_url") or "").strip()
        if not image_url or image_url in seen_urls:
            continue
        seen_urls.add(image_url)

        year = raw.get("year")
        year_int = int(year) if isinstance(year, int) or (isinstance(year, str) and year.isdigit()) else None
        title = organize_bratz.normalize_text(str(raw.get("title") or "Sin título"))
        raw_line = str(raw.get("line") or category).strip()
        line = organize_bratz.canonicalize_lookinbratz_line(raw_line, year=year_int, category=category)

        meta = {
            "title": title,
            "category": category,
            "product_type": LOOKINBRATZ_CATEGORY_LABELS.get(category, organize_bratz.smart_title_case(category.replace("-", " "))),
        }
        character = organize_bratz.detect_character(title, meta)

        badges: list[str] = []
        low_all = f"{title} {line}".lower()
        if any(k in low_all for k in ("collector", "special edition", "anniversary", "birthday edition")):
            badges.append("Collector")
        if "reproduction" in low_all or "re-release" in low_all:
            badges.append("Reproduction")
        if category == "fan-club-exclusives":
            badges.append("Collector")

        thumb_url = to_cdn_thumb_url(image_url, size=500)
        page_url = str(raw.get("page_url") or "")
        item_id = make_id("bratz-lb", f"{year_int}-{category}-{line}-{title}-{image_url}")

        entries.append(
            {
                "id": item_id,
                "title": title,
                "brand": "Bratz",
                "character": character,
                "line": line,
                "type": meta["product_type"],
                "year": year_int,
                "generation": bratz_era_for_year(year_int),
                "source": "Lookin' Bratz",
                "badges": badges,
                "tags": [category] + ([str(year_int)] if year_int else []),
                "url": page_url,
                "folder": "",
                "cover": thumb_url,
                "hover": "",
                "count": 1,
                "images": [
                    {
                        "src": image_url,
                        "thumb": thumb_url,
                        "name": infer_filename_from_url(image_url, f"{title}.jpg"),
                    }
                ],
            }
        )

    print(f"  [Bratz · Lookin' Bratz] {len(entries)} elementos listos.")
    return entries


# ---------------------------------------------------------------------------
# 2. BRATZ: Bratz.com oficial (Shopify /products.json)
# ---------------------------------------------------------------------------

def load_bratz_shop_entries(
    *,
    refresh: bool = False,
    cache_dir: Path,
) -> list[dict[str, Any]]:
    cache_file = cache_dir / "bratz_shop.json"
    products: list[dict[str, Any]] = []

    if not refresh and cache_file.is_file():
        print(f"Leyendo caché de Bratz.com: {cache_file}")
        products = json.loads(cache_file.read_text(encoding="utf-8"))
    else:
        print("Consultando catálogo oficial de Bratz.com (/products.json, sin descargar imágenes)...")
        try:
            products = download_bratz.fetch_collection_products(
                download_bratz.DEFAULT_COLLECTION_URL, delay=0.35
            )
            cache_dir.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")
        except Exception as exc:
            print(f"  [aviso] No se pudo consultar bratz.com: {exc}", file=sys.stderr)
            return []

    entries: list[dict[str, Any]] = []
    for p in products:
        if not download_bratz.is_doll_product(p):
            continue
        img_urls = download_bratz.extract_product_images(p)
        if not img_urls:
            continue

        title = organize_bratz.normalize_text(str(p.get("title") or p.get("handle") or "Bratz"))
        handle = str(p.get("handle") or "")
        year_int = extract_year_from_product(p)
        raw_tags = p.get("tags") or []
        tags = raw_tags if isinstance(raw_tags, list) else [t.strip() for t in str(raw_tags).split(",") if t.strip()]

        meta = {
            "title": title,
            "product_type": str(p.get("product_type") or "Fashion Doll"),
            "tags": tags,
        }
        character = organize_bratz.detect_character(title, meta)
        line = organize_bratz.detect_line(title, meta)
        prod_type = preview_bratz.normalize_product_type(meta["product_type"], title)

        badges: list[str] = []
        low_all = f"{title} {' '.join(tags)} {prod_type}".lower()
        if any(k in low_all for k in ("collector", "special edition", "limited edition")):
            badges.append("Collector")

        images = [
            {
                "src": u,
                "thumb": to_cdn_thumb_url(u, size=500),
                "name": infer_filename_from_url(u, f"{idx:02d}.jpg"),
            }
            for idx, u in enumerate(img_urls, start=1)
        ]

        entries.append(
            {
                "id": make_id("bratz-shop", handle or title),
                "title": title,
                "brand": "Bratz",
                "character": character,
                "line": line,
                "type": prod_type,
                "year": year_int,
                "generation": bratz_era_for_year(year_int),
                "source": "Bratz.com",
                "badges": badges,
                "tags": [t for t in tags if t.lower() not in preview_bratz.HIDDEN_INTERNAL_TAGS][:10],
                "url": f"https://www.bratz.com/products/{handle}" if handle else "https://www.bratz.com",
                "folder": "",
                "cover": images[0]["thumb"],
                "hover": images[1]["thumb"] if len(images) > 1 else "",
                "count": len(images),
                "images": images,
            }
        )

    print(f"  [Bratz · Bratz.com] {len(entries)} productos multi-foto listos.")
    return entries


# ---------------------------------------------------------------------------
# 3. MONSTER HIGH: Archivo histórico mh-merch.com (G1, G2, G3, Collector)
# ---------------------------------------------------------------------------

def load_mh_archive_entries(
    *,
    refresh: bool = False,
    workers: int = 8,
    cache_dir: Path,
) -> list[dict[str, Any]]:
    cache_file = cache_dir / "mh_merch_archive.json"
    cached_by_slug: dict[str, dict[str, Any]] = {}

    if cache_file.is_file():
        try:
            loaded = json.loads(cache_file.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                for row in loaded:
                    if isinstance(row, dict) and row.get("slug"):
                        cached_by_slug[str(row["slug"])] = row
        except (OSError, json.JSONDecodeError):
            cached_by_slug = {}

    if not refresh and len(cached_by_slug) >= 900:
        print(f"Leyendo caché de Monster High (mh-merch.com): {len(cached_by_slug)} muñecas.")
        records = list(cached_by_slug.values())
    else:
        print("Consultando índice histórico de Monster High (mh-merch.com: G1, G2, G3, Collector)...")
        try:
            dolls = download_monster_high.fetch_archive_index(
                list(download_monster_high.ARCHIVE_BRAND_URLS.keys()),
                delay=0.35,
            )
        except Exception as exc:
            print(f"  [aviso] No se pudo consultar mh-merch.com: {exc}", file=sys.stderr)
            records = list(cached_by_slug.values())
        else:
            to_fetch = [
                d
                for d in dolls
                if refresh or d["slug"] not in cached_by_slug or not cached_by_slug[d["slug"]].get("images")
            ]
            print(
                f"  Total en índice: {len(dolls)} · En caché: {len(dolls) - len(to_fetch)} · "
                f"Fichas por leer URLs: {len(to_fetch)}"
            )

            if to_fetch:
                done = 0
                lock = threading.Lock()
                cache_dir.mkdir(parents=True, exist_ok=True)

                def _fetch_one(doll: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
                    session = get_html_session()
                    try:
                        urls = download_monster_high.fetch_archive_detail_images(session, doll["url"])
                        return doll, urls
                    except Exception:
                        return doll, []

                with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
                    futures = [pool.submit(_fetch_one, d) for d in to_fetch]
                    for fut in as_completed(futures):
                        doll, urls = fut.result()
                        rec = dict(doll)
                        rec["images"] = urls
                        with lock:
                            cached_by_slug[doll["slug"]] = rec
                            done += 1
                            if done % 100 == 0 or done == len(to_fetch):
                                print(f"  [mh-merch] {done}/{len(to_fetch)} fichas procesadas...")
                                cache_file.write_text(
                                    json.dumps(list(cached_by_slug.values()), ensure_ascii=False),
                                    encoding="utf-8",
                                )

            # Asegurar orden del índice y guardar caché final
            records = []
            for d in dolls:
                rec = cached_by_slug.get(d["slug"])
                if rec:
                    records.append(rec)
            cache_dir.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")

    entries: list[dict[str, Any]] = []
    for rec in records:
        img_urls = [u for u in (rec.get("images") or []) if isinstance(u, str) and u.startswith("http")]
        if not img_urls:
            continue

        slug = str(rec.get("slug") or "")
        character = str(rec.get("character") or "Otros").strip()
        series = str(rec.get("series") or "Monster High").strip()
        generation = str(rec.get("generation") or "G1").strip()
        year_raw = str(rec.get("year") or "").strip()
        year_int = int(year_raw) if year_raw.isdigit() else None
        title = str(rec.get("title") or f"{character} - {series}").strip()

        badges: list[str] = []
        low_all = f"{title} {series} {generation}".lower()
        if generation.lower() == "collector" or "skullector" in low_all or "collector" in low_all or "sdcc" in low_all:
            badges.append("Collector")
        if "skullector" in low_all:
            badges.append("Skullector")

        images = [
            {
                "src": u,
                "thumb": to_cdn_thumb_url(u, size=420),
                "name": infer_filename_from_url(u, f"{idx:02d}.jpg"),
            }
            for idx, u in enumerate(img_urls, start=1)
        ]

        entries.append(
            {
                "id": make_id("mh-arch", slug or title),
                "title": title,
                "brand": "Monster High",
                "character": character,
                "line": series,
                "type": "Collector Doll" if "Collector" in badges else "Fashion Doll",
                "year": year_int,
                "generation": generation,
                "source": "MH-Merch Archive",
                "badges": badges,
                "tags": [generation] + ([str(year_int)] if year_int else []),
                "url": str(rec.get("url") or "https://mh-merch.com"),
                "folder": "",
                "cover": images[0]["thumb"],
                "hover": images[1]["thumb"] if len(images) > 1 else "",
                "count": len(images),
                "images": images,
            }
        )

    print(f"  [Monster High · MH-Merch] {len(entries)} muñecas históricas listas.")
    return entries


# ---------------------------------------------------------------------------
# 4. MONSTER HIGH: Mattel Creations + Mattel Shop (Shopify /products.json)
# ---------------------------------------------------------------------------

def load_mh_mattel_entries(
    *,
    refresh: bool = False,
    cache_dir: Path,
) -> list[dict[str, Any]]:
    cache_file = cache_dir / "mh_mattel.json"
    products: list[dict[str, Any]] = []

    if not refresh and cache_file.is_file():
        print(f"Leyendo caché de Mattel (Monster High): {cache_file}")
        products = json.loads(cache_file.read_text(encoding="utf-8"))
    else:
        print("Consultando Mattel Creations y Mattel Shop (Monster High, sin descargar imágenes)...")
        raw_all: list[dict[str, Any]] = []
        sources = [
            ("creations", download_monster_high.CREATIONS_COLLECTION_URL),
            ("shop", download_monster_high.SHOP_COLLECTION_URL),
            ("shop-collectors", download_monster_high.SHOP_COLLECTORS_URL),
        ]
        for label, url in sources:
            try:
                batch = download_monster_high.fetch_collection_products(
                    url, source_label=label, delay=0.6
                )
                raw_all.extend(batch)
            except Exception as exc:
                print(f"  [aviso] Error consultando {url}: {exc}", file=sys.stderr)

        filtered = [
            p
            for p in raw_all
            if not download_monster_high.is_merch_product(p)
            and download_monster_high.is_doll_product(p)
        ]
        products = download_monster_high.deduplicate_products(filtered, preferred_lang="en")
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps(products, ensure_ascii=False), encoding="utf-8")

    entries: list[dict[str, Any]] = []
    for p in products:
        img_urls = download_monster_high.extract_product_images(p)
        if not img_urls:
            continue

        title = organize_bratz.normalize_text(str(p.get("title") or p.get("handle") or "Monster High"))
        handle = str(p.get("handle") or "")
        source_label = str(p.get("_source") or "shop")
        base_url = str(p.get("_base_url") or "https://shop.mattel.com").rstrip("/")
        raw_tags = p.get("tags") or []
        tags = raw_tags if isinstance(raw_tags, list) else [t.strip() for t in str(raw_tags).split(",") if t.strip()]

        year_int = extract_year_from_product(p)
        character = detect_mh_character(title, tags)
        line = detect_mh_line(title, source_label)
        generation = detect_mh_generation(title, line, source_label, year_int)

        badges: list[str] = []
        low_all = f"{title} {line} {' '.join(tags)}".lower()
        if generation == "Collector" or "collector" in low_all:
            badges.append("Collector")
        if "skullector" in low_all:
            badges.append("Skullector")

        images = [
            {
                "src": u,
                "thumb": to_cdn_thumb_url(u, size=500),
                "name": infer_filename_from_url(u, f"{idx:02d}.jpg"),
            }
            for idx, u in enumerate(img_urls, start=1)
        ]

        source_name = "Mattel Creations" if "creations" in source_label else "Mattel Shop"

        entries.append(
            {
                "id": make_id("mh-mattel", f"{source_label}-{handle or title}"),
                "title": title,
                "brand": "Monster High",
                "character": character,
                "line": line,
                "type": "Collector Doll" if "Collector" in badges else "Fashion Doll",
                "year": year_int,
                "generation": generation,
                "source": source_name,
                "badges": badges,
                "tags": [generation] + ([str(year_int)] if year_int else []),
                "url": f"{base_url}/products/{handle}" if handle else base_url,
                "folder": "",
                "cover": images[0]["thumb"],
                "hover": images[1]["thumb"] if len(images) > 1 else "",
                "count": len(images),
                "images": images,
            }
        )

    print(f"  [Monster High · Mattel Oficial] {len(entries)} productos multi-foto listos.")
    return entries


# ---------------------------------------------------------------------------
# Unificación y generación final
# ---------------------------------------------------------------------------

def merge_catalog_items(
    bratz_shop: list[dict[str, Any]],
    bratz_lb: list[dict[str, Any]],
    mh_archive: list[dict[str, Any]],
    mh_mattel: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Combina todas las fuentes evitando duplicados obvios y manteniendo siempre
    el máximo número de fotos oficiales por muñeca.
    """
    combined: list[dict[str, Any]] = []

    # 1. Bratz: incluir primero Bratz.com (galerías multi-foto) y luego Lookin' Bratz
    #    Si una entrada de Lookin' Bratz coincide exactamente en personaje+línea+año reciente
    #    no la eliminamos salvo coincidencia exacta de título normalizado (en cuyo caso fusionamos fotos).
    by_brand_title: dict[tuple[str, str], dict[str, Any]] = {}

    def _add_or_merge(item: dict[str, Any]) -> None:
        key = (item["brand"], norm_key(item["title"]))
        existing = by_brand_title.get(key)
        # Solo fusionar cuando provienen de fuentes distintas (ej. Bratz.com + Lookin' Bratz),
        # para no mezclar variantes/packs distintos que comparten título dentro del mismo archivo.
        if existing is None or existing.get("source") == item.get("source"):
            if existing is None:
                by_brand_title[key] = item
            combined.append(item)
            return

        # Fusionar imágenes nuevas sin duplicar URL
        existing_srcs = {img["src"] for img in existing["images"]}
        added = 0
        for img in item["images"]:
            if img["src"] not in existing_srcs:
                existing["images"].append(img)
                existing_srcs.add(img["src"])
                added += 1
        if added:
            existing["count"] = len(existing["images"])
            if not existing.get("hover") and len(existing["images"]) > 1:
                existing["hover"] = existing["images"][1].get("thumb") or existing["images"][1]["src"]
        if not existing.get("year") and item.get("year"):
            existing["year"] = item["year"]
        if item.get("source") and item["source"] not in existing.get("source", ""):
            existing["source"] = f"{existing['source']} + {item['source']}"

    for group in (bratz_shop, bratz_lb, mh_archive, mh_mattel):
        for item in group:
            _add_or_merge(item)

    # Ordenar por franquicia, año descendente y título
    combined.sort(
        key=lambda x: (
            x.get("brand") or "",
            -(x.get("year") or 0),
            (x.get("line") or "").lower(),
            (x.get("title") or "").lower(),
        )
    )
    return combined


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Genera un registro ligero (JSON + visor HTML) de todas las colecciones "
            "de Bratz y Monster High usando directamente las URLs originales de las imágenes."
        )
    )
    parser.add_argument(
        "--json-out",
        type=Path,
        default=DEFAULT_JSON_OUT,
        help=f"Ruta del registro JSON de salida (por defecto: {DEFAULT_JSON_OUT.name})",
    )
    parser.add_argument(
        "--html-out",
        type=Path,
        default=DEFAULT_HTML_OUT,
        help=f"Ruta del visor HTML de salida (por defecto: {DEFAULT_HTML_OUT.name})",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=DEFAULT_CACHE_DIR,
        help=f"Carpeta de caché de metadatos JSON (por defecto: {DEFAULT_CACHE_DIR.name})",
    )
    parser.add_argument(
        "--lookinbratz-manifest",
        type=Path,
        default=DEFAULT_LB_MANIFEST,
        help="Ruta al manifest.json de Lookin' Bratz para leerlo sin volver a raspar",
    )
    parser.add_argument(
        "--include-all-lookinbratz",
        action="store_true",
        help="Incluir también merchandising de Lookin' Bratz (ropa, cosméticos, papelería, etc.)",
    )
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="Ignorar la caché y volver a consultar todas las fuentes online",
    )
    parser.add_argument(
        "--refresh-lookinbratz",
        action="store_true",
        help="Volver a consultar lookinbratz.com aunque exista manifest.json local",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=8,
        help="Hilos simultáneos para leer fichas de mh-merch.com (por defecto: 8)",
    )
    parser.add_argument(
        "--skip-bratz-shop",
        action="store_true",
        help="Omitir consulta a bratz.com",
    )
    parser.add_argument(
        "--skip-mh-archive",
        action="store_true",
        help="Omitir consulta a mh-merch.com",
    )
    parser.add_argument(
        "--skip-mh-mattel",
        action="store_true",
        help="Omitir consulta a Mattel Creations / Mattel Shop",
    )
    parser.add_argument(
        "--rebuild",
        action="store_true",
        help="Recompilar la app React (`viewer/`) antes de generar el HTML",
    )
    parser.add_argument(
        "--title",
        default="BRATZ & MONSTER HIGH ARCHIVE",
        help="Título principal mostrado en la galería",
    )
    parser.add_argument(
        "--open",
        action="store_true",
        help="Abrir el HTML generado en el navegador al finalizar",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv or sys.argv[1:])
    t0 = time.time()

    bratz_lb = load_lookinbratz_entries(
        args.lookinbratz_manifest,
        refresh=args.refresh_lookinbratz,
        include_merch=args.include_all_lookinbratz,
        cache_dir=args.cache_dir,
    )
    bratz_shop = (
        []
        if args.skip_bratz_shop
        else load_bratz_shop_entries(refresh=args.refresh, cache_dir=args.cache_dir)
    )
    mh_archive = (
        []
        if args.skip_mh_archive
        else load_mh_archive_entries(
            refresh=args.refresh,
            workers=args.workers,
            cache_dir=args.cache_dir,
        )
    )
    mh_mattel = (
        []
        if args.skip_mh_mattel
        else load_mh_mattel_entries(refresh=args.refresh, cache_dir=args.cache_dir)
    )

    items = merge_catalog_items(bratz_shop, bratz_lb, mh_archive, mh_mattel)
    if not items:
        print("Error: no se obtuvieron elementos de ninguna fuente.", file=sys.stderr)
        return 1

    total_images = sum(item["count"] for item in items)
    brands_present = [
        b for b in ("Bratz", "Monster High") if any(i.get("brand") == b for i in items)
    ]

    payload: dict[str, Any] = {
        "title": args.title,
        "eyebrow": "✦ REGISTRO DE COLECCIONES · URLS ORIGINALES",
        "mode": "remote",
        "storageKey": "dolls_registry_bratz_mh_v1",
        "generatedAt": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "brands": brands_present,
        "coreCharacters": CORE_CHARACTERS,
        "totalDolls": len(items),
        "totalImages": total_images,
        "items": items,
    }

    json_out = args.json_out.resolve()
    json_out.parent.mkdir(parents=True, exist_ok=True)
    json_out.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    template_html = preview_bratz.load_compiled_template(force_rebuild=args.rebuild)
    html_out = args.html_out.resolve()
    html_out.parent.mkdir(parents=True, exist_ok=True)
    html_out.write_text(
        preview_bratz.render_html(payload, template_html),
        encoding="utf-8",
    )

    bratz_count = sum(1 for i in items if i.get("brand") == "Bratz")
    mh_count = sum(1 for i in items if i.get("brand") == "Monster High")
    lines_count = len({(i.get("brand"), i.get("line")) for i in items})
    chars_count = len({i.get("character") for i in items})
    elapsed = time.time() - t0

    print("\n" + "=" * 64)
    print(f"✓ Registro JSON generado : {json_out} ({json_out.stat().st_size / 1024 / 1024:.2f} MB)")
    print(f"✓ Visor HTML generado    : {html_out} ({html_out.stat().st_size / 1024 / 1024:.2f} MB)")
    print(
        f"  Total: {len(items)} productos · {total_images} URLs de imágenes · "
        f"{lines_count} colecciones/líneas · {chars_count} personajes"
    )
    print(f"  Bratz: {bratz_count} · Monster High: {mh_count} · Tiempo: {elapsed:.1f}s")
    print("=" * 64)

    if args.open:
        webbrowser.open(html_out.as_uri())

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
