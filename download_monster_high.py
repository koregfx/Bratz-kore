#!/usr/bin/env python3
"""
Descarga todas las imágenes en máxima calidad de las muñecas de Monster High:
  - Tiendas oficiales de Mattel (--source all / creations / shop): galerías
    completas de Mattel Creations (Skullector/Collector) y Mattel Shop (G3/actuales),
    deduplicadas por SKU regional y sin merchandising Printful.
  - Archivo histórico completo (--source archive, vía mh-merch.com): más de 1.060
    muñecas desde 2010 hasta hoy, incluyendo TODAS las descatalogadas (G1, G2, G3
    y Collector) con metadatos de personaje, serie, generación y año.
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import sys
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import requests

CREATIONS_COLLECTION_URL = "https://creations.mattel.com/collections/monster-high"
SHOP_COLLECTION_URL = "https://shop.mattel.com/collections/monster-high"
SHOP_COLLECTORS_URL = "https://shop.mattel.com/collections/collectors-monster-high"

ARCHIVE_BASE_URL = "https://mh-merch.com"
ARCHIVE_BRAND_URLS: dict[str, tuple[str, str]] = {
    "g1": ("G1", f"{ARCHIVE_BASE_URL}/dolls/brand/monster-high/"),
    "g2": ("G2", f"{ARCHIVE_BASE_URL}/dolls/brand/monster-high-g2/"),
    "g3": ("G3", f"{ARCHIVE_BASE_URL}/dolls/brand/monster-high-g3/"),
    "collector": ("Collector", f"{ARCHIVE_BASE_URL}/dolls/brand/monster-high-collector-dolls/"),
}

DEFAULT_OUTPUT_DIR = Path("mis_monster_high")

JSON_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}

HTML_HEADERS = {
    "User-Agent": JSON_HEADERS["User-Agent"],
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

# No enviar image/webp ni image/avif para que Shopify/Blogspot CDN devuelva
# el archivo original sin recompresión (JPG/PNG en calidad original).
IMAGE_HEADERS = {
    "User-Agent": JSON_HEADERS["User-Agent"],
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
}

SHOPIFY_SIZE_SUFFIX_RE = re.compile(
    r"_(?:pico|icon|thumb|small|compact|medium|large|grande|master|\d*x\d*(?:_crop_[a-z]+)?)(?=\.[a-zA-Z0-9]+$)",
    re.IGNORECASE,
)

BLOGSPOT_SIZE_RE = re.compile(r"/(?:s\d+(?:-[a-z0-9]+)*|w\d+-h\d+(?:-[a-z0-9]+)*)(?=/[^/]+$)", re.IGNORECASE)

CONTENT_TYPE_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
}

# Tipos de producto de merchandising bajo demanda / membresías en Mattel Creations
MERCH_PRODUCT_TYPES = {
    "printful",
    "apliiq",
    "harper scott",
    "digital membership",
}

NON_DOLL_TITLE_KEYWORDS = (
    "enamel pin",
    "pin set",
    "membership",
    "t-shirt",
    "tee ",
    "hoodie",
    "sweatshirt",
    "mug",
    "tumbler",
    "tote bag",
    "backpack",
    "beanie",
    "bucket hat",
    "baseball cap",
    "poster",
    "sticker",
    "keychain",
    "pillow",
    "blanket",
    "phone case",
    "toy car",
    "ghoul mobile",
    "goule mobile",
    "playset only",
    "doll not included",
)

_thread_local = threading.local()


def get_image_session() -> requests.Session:
    session = getattr(_thread_local, "session", None)
    if session is None:
        session = requests.Session()
        session.headers.update(IMAGE_HEADERS)
        _thread_local.session = session
    return session


def request_with_retry(
    session: requests.Session,
    url: str,
    *,
    timeout: int = 30,
    max_retries: int = 5,
    stream: bool = False,
) -> requests.Response:
    """Ejecuta una petición GET con reintentos y respeto a Retry-After (429)."""
    last_exc: Exception | None = None
    for attempt in range(1, max_retries + 1):
        try:
            resp = session.get(url, timeout=timeout, stream=stream)
            if resp.status_code == 200:
                return resp

            if resp.status_code in (429, 500, 502, 503, 504):
                retry_after = resp.headers.get("Retry-After")
                if retry_after and retry_after.isdigit():
                    wait_s = min(int(retry_after), 90)
                else:
                    wait_s = min(2**attempt, 30)
                resp.close()
                if attempt < max_retries:
                    print(
                        f"  [aviso] HTTP {resp.status_code} en {url} — reintentando en {wait_s}s "
                        f"({attempt}/{max_retries})...",
                        file=sys.stderr,
                    )
                    time.sleep(wait_s)
                    continue
                resp.raise_for_status()

            resp.raise_for_status()
        except requests.RequestException as exc:
            last_exc = exc
            if attempt < max_retries:
                wait_s = min(2**attempt, 20)
                time.sleep(wait_s)
            else:
                raise
    assert last_exc is not None
    raise last_exc


def sanitize_name(name: str, max_length: int = 120) -> str:
    """Convierte un título en un nombre de carpeta o archivo seguro multiplataforma."""
    cleaned = unicodedata.normalize("NFKC", name)
    cleaned = cleaned.replace("®", "").replace("™", "")
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ._-")
    if not cleaned:
        cleaned = "sin_nombre"
    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length].rstrip(" ._-")
    return cleaned


def to_highest_quality_url(raw_url: str) -> str:
    """Asegura que la URL de Shopify CDN apunte a la imagen original sin redimensionar."""
    if raw_url.startswith("//"):
        raw_url = "https:" + raw_url

    parsed = urlparse(raw_url)
    clean_path = SHOPIFY_SIZE_SUFFIX_RE.sub("", parsed.path)

    kept_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() == "v"
    ]
    return urlunparse(parsed._replace(path=clean_path, query=urlencode(kept_params)))


def get_product_sku(product: dict[str, Any]) -> str | None:
    """Extrae el SKU de Mattel (ej. HNF64, HGK10) de las variantes del producto."""
    for variant in product.get("variants", []):
        sku = str(variant.get("sku") or "").strip().upper()
        if sku:
            return sku
    return None


def get_product_language(product: dict[str, Any]) -> str:
    """Detecta el idioma/región del producto a partir de sus etiquetas o handle."""
    tags = product.get("tags") or []
    for tag in tags:
        if isinstance(tag, str) and tag.startswith("Filter-Language:"):
            return tag.split(":", 1)[1].strip()

    handle = str(product.get("handle") or "").lower()
    for suffix, lang in (
        ("-en-us", "en-US"),
        ("-en-ca", "en-CA"),
        ("-fr-ca", "fr-CA"),
        ("-es-mx", "es-MX"),
        ("-pt-br", "pt-BR"),
        ("-de-de", "de-DE"),
        ("-es-es", "es-ES"),
    ):
        if handle.endswith(suffix):
            return lang

    if product.get("_source") == "creations":
        return "en-US"
    return "unknown"


def is_merch_product(product: dict[str, Any]) -> bool:
    """Detecta merchandising Printful/ropa/membresías digitales."""
    ptype = str(product.get("product_type") or "").strip().lower()
    if ptype in MERCH_PRODUCT_TYPES:
        return True
    tags_lower = {str(t).strip().lower() for t in (product.get("tags") or [])}
    if "printful" in tags_lower or "digital membership" in tags_lower:
        return True
    return False


def is_doll_product(product: dict[str, Any]) -> bool:
    """Determina si el producto es una muñeca (o pack de muñecas) y no un pin/coche/accesorio."""
    if is_merch_product(product):
        return False

    ptype = str(product.get("product_type") or "").strip().lower()
    title_lower = str(product.get("title") or "").lower()

    if ptype == "mga" and "pin" in title_lower:
        return False

    for kw in NON_DOLL_TITLE_KEYWORDS:
        if kw in title_lower:
            # Permitir playsets que explicitan incluir muñeca ("Doll And Playset", "With Doll")
            if "with doll" in title_lower or "doll and playset" in title_lower:
                continue
            return False

    return True


def fetch_collection_products(
    collection_url: str,
    *,
    source_label: str,
    delay: float = 1.5,
) -> list[dict[str, Any]]:
    """Obtiene todos los productos de una colección Shopify mediante products.json."""
    base_url = collection_url.rstrip("/")
    parsed = urlparse(base_url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    endpoint = base_url if base_url.endswith("/products.json") else f"{base_url}/products.json"

    session = requests.Session()
    session.headers.update(JSON_HEADERS)

    all_products: list[dict[str, Any]] = []
    seen_ids: set[int] = set()
    page = 1

    while True:
        url = f"{endpoint}?limit=250&page={page}"
        resp = request_with_retry(session, url, timeout=30)
        data = resp.json()
        products = data.get("products", [])
        if not products:
            break

        new_count = 0
        for product in products:
            pid = product.get("id")
            if pid not in seen_ids:
                seen_ids.add(pid)
                product["_source"] = source_label
                product["_origin"] = origin
                all_products.append(product)
                new_count += 1

        print(f"  [{source_label}] página {page}: {len(products)} productos encontrados.")

        if len(products) < 250 or new_count == 0:
            break

        page += 1
        time.sleep(delay)

    return all_products


def _dedup_priority_key(product: dict[str, Any], preferred_lang: str) -> tuple[int, int, int, int]:
    """
    Devuelve una tupla de prioridad (mayor = mejor) para elegir el mejor registro
    cuando un mismo SKU de Mattel aparece en varias regiones/tiendas.
    """
    lang = get_product_language(product).lower()
    source = product.get("_source", "")
    img_count = len(extract_product_images(product))

    if preferred_lang == "es":
        lang_ranks = {
            "es-es": 60,
            "es-mx": 55,
            "en-us": 45,
            "en-ca": 40,
            "unknown": 35,
            "pt-br": 20,
            "fr-ca": 10,
        }
    else:
        lang_ranks = {
            "en-us": 60,
            "en-ca": 50,
            "unknown": 40,
            "es-es": 30,
            "es-mx": 25,
            "pt-br": 15,
            "fr-ca": 10,
        }

    lang_score = lang_ranks.get(lang, 5)
    # Mattel Creations suele tener la galería más completa para muñecas Collector/Skullector
    source_score = 10 if source == "creations" else 5
    has_multiple_imgs = 1 if img_count > 1 else 0
    return (has_multiple_imgs, lang_score, source_score, img_count)


def deduplicate_products(
    products: list[dict[str, Any]],
    *,
    preferred_lang: str = "en",
) -> list[dict[str, Any]]:
    """
    Deduplica productos por SKU de Mattel eligiendo el idioma/tienda preferido
    y conservando las imágenes del registro más completo.
    """
    by_key: dict[str, list[dict[str, Any]]] = {}
    order: list[str] = []

    for product in products:
        sku = get_product_sku(product)
        key = f"sku:{sku}" if sku else f"id:{product.get('_source')}:{product.get('id')}"
        if key not in by_key:
            by_key[key] = []
            order.append(key)
        by_key[key].append(product)

    result: list[dict[str, Any]] = []
    for key in order:
        candidates = by_key[key]
        best = max(candidates, key=lambda p: _dedup_priority_key(p, preferred_lang))
        # Si otro registro del mismo SKU (ej. Creations) tiene más imágenes que el elegido por idioma,
        # usar sus imágenes para no perder fotos oficiales de galería.
        richest = max(candidates, key=lambda p: len(extract_product_images(p)))
        if len(extract_product_images(richest)) > len(extract_product_images(best)):
            best = dict(best)
            best["images"] = richest.get("images", [])
        result.append(best)

    return result


def extract_product_images(product: dict[str, Any]) -> list[str]:
    """Extrae todas las URLs de imágenes únicas de un producto en orden de galería."""
    urls: list[str] = []
    seen: set[str] = set()

    def add_src(src: str | None) -> None:
        if not src:
            return
        hq_url = to_highest_quality_url(src)
        dedup_key = urlparse(hq_url).path
        if dedup_key not in seen:
            seen.add(dedup_key)
            urls.append(hq_url)

    images = sorted(
        product.get("images", []),
        key=lambda img: (img.get("position") is None, img.get("position", 0)),
    )
    for img in images:
        add_src(img.get("src"))

    for variant in product.get("variants", []):
        feat = variant.get("featured_image")
        if isinstance(feat, dict):
            add_src(feat.get("src"))

    return urls


def build_image_filename(index: int, url: str, fallback_ext: str = ".jpg") -> str:
    """Construye un nombre ordenado tipo '01_nombre_original.jpg'."""
    path = urlparse(url).path
    original_name = Path(path).name
    stem = sanitize_name(Path(original_name).stem, max_length=90) if original_name else f"imagen_{index:02d}"
    ext = Path(original_name).suffix.lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}:
        ext = fallback_ext
    return f"{index:02d}_{stem}{ext}"


def download_single_image(
    url: str,
    dest_dir: Path,
    index: int,
    *,
    overwrite: bool = False,
) -> tuple[str, Path | None, str | None]:
    """Descarga una imagen en dest_dir. Devuelve (estado, ruta, error)."""
    filename = build_image_filename(index, url)
    dest_path = dest_dir / filename

    if not overwrite and dest_path.exists() and dest_path.stat().st_size > 0:
        return ("skipped", dest_path, None)

    session = get_image_session()
    tmp_path = dest_dir / f".{filename}.part"
    try:
        with request_with_retry(session, url, timeout=45, stream=True) as resp:
            content_type = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            real_ext = CONTENT_TYPE_TO_EXT.get(content_type)
            if real_ext and dest_path.suffix.lower() != real_ext:
                if not (dest_path.suffix.lower() == ".jpeg" and real_ext == ".jpg"):
                    dest_path = dest_path.with_suffix(real_ext)
                    tmp_path = dest_dir / f".{dest_path.name}.part"
                    if not overwrite and dest_path.exists() and dest_path.stat().st_size > 0:
                        return ("skipped", dest_path, None)

            with open(tmp_path, "wb") as f:
                for chunk in resp.iter_content(chunk_size=65536):
                    if chunk:
                        f.write(chunk)

        os.replace(tmp_path, dest_path)
        return ("downloaded", dest_path, None)
    except Exception as exc:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass
        return ("error", None, f"{url} -> {exc}")


def to_highest_quality_archive_url(raw_url: str) -> str:
    """Convierte URLs de Blogspot/Blogger (/s1600/, /s270/, etc.) a /s0/ (resolución original)."""
    if raw_url.startswith("//"):
        raw_url = "https:" + raw_url
    parsed = urlparse(raw_url)
    clean_path = BLOGSPOT_SIZE_RE.sub("/s0", parsed.path)
    return urlunparse(parsed._replace(path=clean_path, query=""))


def fetch_archive_index(generations: list[str], *, delay: float = 0.5) -> list[dict[str, Any]]:
    """
    Descarga los índices de mh-merch.com para las generaciones pedidas (g1, g2, g3, collector).
    Solo hace 1 petición HTTP por generación y devuelve todas las fichas con personaje,
    serie, generación, año y URL de detalle.
    """
    session = requests.Session()
    session.headers.update(HTML_HEADERS)

    dolls: list[dict[str, Any]] = []
    seen_slugs: set[str] = set()

    for idx, gen_key in enumerate(generations):
        gen_label, brand_url = ARCHIVE_BRAND_URLS[gen_key]
        if idx > 0 and delay > 0:
            time.sleep(delay)

        resp = request_with_retry(session, brand_url, timeout=30)
        blocks = re.findall(r"<div class='data-bottom'>(.*?)</div>", resp.text, flags=re.DOTALL)
        gen_count = 0

        for block in blocks:
            m_detail = re.search(r"href='(/dolls/details/([^'/]+)/)'[^>]*>([^<]+)</a>", block)
            if not m_detail:
                continue
            detail_path, slug, raw_name = m_detail.group(1), m_detail.group(2), m_detail.group(3)
            if slug in seen_slugs:
                continue
            seen_slugs.add(slug)

            m_series = re.search(r"href='/dolls/series/[^']+'[^>]*>([^<]+)</a>", block)
            m_year = re.search(r"\((\d{4})\)", block)

            character = html_lib.unescape(raw_name).strip()
            series = html_lib.unescape(m_series.group(1)).strip() if m_series else "Unknown Series"
            year = m_year.group(1) if m_year else ""

            dolls.append(
                {
                    "slug": slug,
                    "character": character,
                    "series": series,
                    "generation": gen_label,
                    "year": year,
                    "title": f"{character} - {series} ({year})" if year else f"{character} - {series}",
                    "url": f"{ARCHIVE_BASE_URL}{detail_path}",
                }
            )
            gen_count += 1

        print(f"  [archive:{gen_label}] {gen_count} muñecas encontradas.")

    return dolls


def fetch_archive_detail_images(session: requests.Session, detail_url: str) -> list[str]:
    """Obtiene todas las URLs de fotos de galería en máxima calidad (/s0/) de una ficha de mh-merch.com."""
    resp = request_with_retry(session, detail_url, timeout=30)
    page_html = resp.text

    m_top = re.search(r"<div class='details-top'>(.*?)</div>", page_html, flags=re.DOTALL)
    if not m_top:
        return []

    top_html = m_top.group(1)
    urls: list[str] = []
    seen: set[str] = set()

    # Preferir el enlace grande <a href='...'> de cada imagen
    hrefs = re.findall(r"<a\s+[^>]*href=['\"]([^'\"]+)['\"][^>]*>", top_html, flags=re.IGNORECASE)
    if not hrefs:
        hrefs = re.findall(r"<img\s+[^>]*src=['\"]([^'\"]+)['\"][^>]*>", top_html, flags=re.IGNORECASE)

    for raw in hrefs:
        if not re.search(r"\.(?:jpg|jpeg|png|webp|gif)(?:\?|$)", raw, flags=re.IGNORECASE):
            continue
        hq = to_highest_quality_archive_url(raw)
        key = urlparse(hq).path
        if key not in seen:
            seen.add(key)
            urls.append(hq)

    return urls


def resolve_archive_folder_names(dolls: list[dict[str, Any]]) -> dict[int, str]:
    """Asigna nombres de carpeta únicos para el archivo histórico (ej. 'Clawdeen Wolf - Basic (2010)')."""
    base_names: dict[int, str] = {}
    counts: dict[str, int] = {}

    for idx, d in enumerate(dolls):
        name = sanitize_name(d["title"])
        base_names[idx] = name
        key = name.lower()
        counts[key] = counts.get(key, 0) + 1

    resolved: dict[int, str] = {}
    for idx, d in enumerate(dolls):
        name = base_names[idx]
        if counts[name.lower()] > 1:
            name = f"{name} ({d['slug']})"
        resolved[idx] = name
    return resolved


def run_archive_mode(args: argparse.Namespace) -> int:
    """Flujo de descarga desde el archivo histórico completo (mh-merch.com, 2010–presente)."""
    generations = list(ARCHIVE_BRAND_URLS.keys()) if args.gen == "all" else [args.gen]

    print("Obteniendo archivo histórico de Monster High (mh-merch.com) ...")
    try:
        dolls = fetch_archive_index(generations)
    except Exception as exc:
        print(f"Error al obtener el archivo histórico: {exc}", file=sys.stderr)
        return 1

    if args.character:
        needle = args.character.lower()
        dolls = [d for d in dolls if needle in d["character"].lower()]

    if args.series:
        needle = args.series.lower()
        dolls = [d for d in dolls if needle in d["series"].lower()]

    if args.year:
        target_year = str(args.year).strip()
        dolls = [d for d in dolls if d["year"] == target_year]

    if args.title_filter:
        needle = args.title_filter.lower()
        dolls = [
            d
            for d in dolls
            if needle in d["title"].lower()
            or needle in d["character"].lower()
            or needle in d["series"].lower()
        ]

    dolls.sort(key=lambda d: (d["year"] or "9999", d["series"].lower(), d["character"].lower(), d["slug"]))

    if args.limit is not None:
        dolls = dolls[: max(0, args.limit)]

    if not dolls:
        print("No se encontraron muñecas en el archivo con los filtros indicados.")
        return 0

    folder_names = resolve_archive_folder_names(dolls)
    print(f"\nTotal a procesar: {len(dolls)} muñecas del archivo histórico.")

    if args.dry_run:
        for idx, d in enumerate(dolls):
            print(f"[{idx + 1:04d}/{len(dolls):04d}] [{d['generation']:<9}] {folder_names[idx]}  ({d['url']})")
        return 0

    args.output.mkdir(parents=True, exist_ok=True)
    detail_session = requests.Session()
    detail_session.headers.update(HTML_HEADERS)

    downloaded_total = 0
    skipped_total = 0
    resumed_folders = 0
    errors: list[str] = []

    image_exts = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
        for idx, doll in enumerate(dolls):
            folder_name = folder_names[idx]
            product_dir = args.output / folder_name
            product_dir.mkdir(parents=True, exist_ok=True)

            # Si ya fue descargada previamente (tiene info.json y al menos una imagen) y no se pide --overwrite,
            # saltar directamente sin volver a consultar la página de detalle.
            if not args.overwrite and (product_dir / "info.json").is_file():
                existing_imgs = [
                    f for f in product_dir.iterdir()
                    if f.is_file() and f.suffix.lower() in image_exts and f.stat().st_size > 0
                ]
                if existing_imgs:
                    resumed_folders += 1
                    skipped_total += len(existing_imgs)
                    print(
                        f"[{idx + 1:04d}/{len(dolls):04d}] {folder_name} -> "
                        f"ya descargada ({len(existing_imgs)} imgs omitidas)"
                    )
                    continue

            if idx > 0 and args.page_delay > 0:
                time.sleep(args.page_delay)

            try:
                img_urls = fetch_archive_detail_images(detail_session, doll["url"])
            except Exception as exc:
                errors.append(f"[{folder_name}] Error leyendo ficha {doll['url']}: {exc}")
                print(f"[{idx + 1:04d}/{len(dolls):04d}] {folder_name} -> ERROR leyendo ficha: {exc}", file=sys.stderr)
                continue

            if args.save_metadata:
                meta = {
                    "id": doll["slug"],
                    "slug": doll["slug"],
                    "source": "archive:mh-merch",
                    "title": doll["title"],
                    "character": doll["character"],
                    "series": doll["series"],
                    "generation": doll["generation"],
                    "year": doll["year"],
                    "url": doll["url"],
                    "images_count": len(img_urls),
                }
                (product_dir / "info.json").write_text(
                    json.dumps(meta, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )

            futures = [
                executor.submit(
                    download_single_image,
                    url,
                    product_dir,
                    img_idx,
                    overwrite=args.overwrite,
                )
                for img_idx, url in enumerate(img_urls, 1)
            ]

            prod_dl = 0
            prod_skip = 0
            prod_err = 0
            for fut in as_completed(futures):
                status, _, err_msg = fut.result()
                if status == "downloaded":
                    prod_dl += 1
                    downloaded_total += 1
                elif status == "skipped":
                    prod_skip += 1
                    skipped_total += 1
                else:
                    prod_err += 1
                    if err_msg:
                        errors.append(f"[{folder_name}] {err_msg}")

            print(
                f"[{idx + 1:04d}/{len(dolls):04d}] {folder_name} -> "
                f"{prod_dl} descargadas, {prod_skip} omitidas, {prod_err} errores"
            )

    print("\n--- Resumen (Archivo histórico) ---")
    print(f"Carpeta destino    : {args.output.resolve()}")
    print(f"Muñecas procesadas : {len(dolls)}")
    if resumed_folders:
        print(f"Carpetas omitidas  : {resumed_folders} (ya descargadas)")
    print(f"Imágenes bajadas   : {downloaded_total}")
    print(f"Imágenes omitidas  : {skipped_total}")
    print(f"Errores            : {len(errors)}")

    if errors:
        print("\nDetalle de errores:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    return 0


def resolve_folder_names(products: list[dict[str, Any]]) -> dict[int, str]:
    """Asigna nombres de carpeta únicos y limpios para cada producto."""
    base_names: dict[int, str] = {}
    counts: dict[str, int] = {}

    for idx, p in enumerate(products):
        name = sanitize_name(p.get("title") or p.get("handle") or str(p.get("id")))
        base_names[idx] = name
        key = name.lower()
        counts[key] = counts.get(key, 0) + 1

    resolved: dict[int, str] = {}
    for idx, p in enumerate(products):
        name = base_names[idx]
        if counts[name.lower()] > 1:
            suffix = get_product_sku(p) or sanitize_name(p.get("handle") or str(p.get("id")), max_length=40)
            name = f"{name} ({suffix})"
        resolved[idx] = name
    return resolved


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Descarga imágenes en máxima calidad de Monster High desde Mattel Creations, "
            "Mattel Shop o el archivo histórico completo (incluyendo G1/G2 descatalogadas)."
        )
    )
    parser.add_argument(
        "--source",
        choices=("all", "creations", "shop", "archive"),
        default="all",
        help=(
            "Fuente de datos a descargar: "
            "'all' combina Mattel Creations + Mattel Shop deduplicados por SKU (por defecto), "
            "'creations' solo Collector/Skullector (creations.mattel.com), "
            "'shop' solo Mattel Shop (shop.mattel.com), "
            "'archive' usa el archivo histórico completo de mh-merch.com (1.069 muñecas desde 2010: G1, G2, G3 y Collector)."
        ),
    )
    parser.add_argument(
        "--gen",
        choices=("all", "g1", "g2", "g3", "collector"),
        default="all",
        help=(
            "Solo para --source archive: generación a descargar "
            "('all' = las 1.069, 'g1' = 2010-2016 clásicas descatalogadas, "
            "'g2' = 2016-2018 reboot, 'g3' = 2022+, 'collector' = Skullector/SDCC/Collector)."
        ),
    )
    parser.add_argument(
        "--character",
        default=None,
        help="Solo para --source archive: filtrar por nombre de personaje (ej. 'Draculaura', 'Clawdeen Wolf').",
    )
    parser.add_argument(
        "--series",
        default=None,
        help="Solo para --source archive: filtrar por línea/serie (ej. 'Basic', 'Sweet 1600', 'Dawn of the Dance').",
    )
    parser.add_argument(
        "--year",
        default=None,
        help="Solo para --source archive: filtrar por año de lanzamiento (ej. '2010', '2012').",
    )
    parser.add_argument(
        "--page-delay",
        type=float,
        default=0.25,
        help="Solo para --source archive: pausa en segundos entre fichas de detalle (por defecto: 0.25).",
    )
    parser.add_argument(
        "-u",
        "--collection-url",
        default=None,
        help="URL personalizada de una colección Shopify (ignora --source si se indica).",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help=f"Carpeta raíz de salida (por defecto: {DEFAULT_OUTPUT_DIR})",
    )
    parser.add_argument(
        "-w",
        "--workers",
        type=int,
        default=6,
        help="Número de descargas simultáneas de imágenes (por defecto: 6)",
    )
    parser.add_argument(
        "--lang",
        choices=("en", "es"),
        default="en",
        help=(
            "Idioma preferido al deduplicar SKUs regionales de Mattel Shop: "
            "'en' (por defecto, títulos oficiales en inglés) o 'es' (títulos en español cuando existan)."
        ),
    )
    parser.add_argument(
        "--include-merch",
        action="store_true",
        help="Incluir también merchandising Printful (camisetas, sudaderas, tazas, pósters, membresía).",
    )
    parser.add_argument(
        "--only-dolls",
        action="store_true",
        help="Descargar solo muñecas/packs (excluye pins, coches o accesorios sin muñeca).",
    )
    parser.add_argument(
        "--no-dedup",
        action="store_true",
        help="No deduplicar por SKU regional (descarga todas las variantes regionales por separado).",
    )
    parser.add_argument(
        "--filter",
        dest="title_filter",
        default=None,
        help="Filtrar productos cuyo título contenga este texto (ej. 'Draculaura', 'Skullector').",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limitar el número de productos a procesar (útil para probar).",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Sobrescribir imágenes ya descargadas.",
    )
    parser.add_argument(
        "--save-metadata",
        action="store_true",
        default=True,
        help="Guardar info.json en cada carpeta (activado por defecto).",
    )
    parser.add_argument(
        "--no-metadata",
        dest="save_metadata",
        action="store_false",
        help="No guardar archivo info.json en cada carpeta.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Mostrar qué productos e imágenes se descargarían sin descargar archivos.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    if args.source == "archive" and not args.collection_url:
        return run_archive_mode(args)

    sources: list[tuple[str, str]]
    if args.collection_url:
        sources = [("custom", args.collection_url)]
    elif args.source == "creations":
        sources = [("creations", CREATIONS_COLLECTION_URL)]
    elif args.source == "shop":
        sources = [("shop", SHOP_COLLECTION_URL), ("shop-collectors", SHOP_COLLECTORS_URL)]
    else:
        sources = [
            ("creations", CREATIONS_COLLECTION_URL),
            ("shop", SHOP_COLLECTION_URL),
            ("shop-collectors", SHOP_COLLECTORS_URL),
        ]

    print("Obteniendo catálogo oficial de Monster High ...")
    raw_products: list[dict[str, Any]] = []
    for idx_src, (label, url) in enumerate(sources):
        if idx_src > 0:
            time.sleep(1.5)
        try:
            raw_products.extend(fetch_collection_products(url, source_label=label))
        except Exception as exc:
            print(f"Error al obtener '{label}' ({url}): {exc}", file=sys.stderr)
            return 1

    products = raw_products

    if not args.include_merch:
        before = len(products)
        products = [p for p in products if not is_merch_product(p)]
        removed_merch = before - len(products)
        if removed_merch:
            print(f"Merchandising/membresías excluidos: {removed_merch} (usa --include-merch para incluirlos).")

    if not args.no_dedup:
        before = len(products)
        products = deduplicate_products(products, preferred_lang=args.lang)
        removed_dups = before - len(products)
        if removed_dups:
            print(f"Duplicados regionales/SKU unificados: {removed_dups} registros repetidos.")

    if args.only_dolls:
        products = [p for p in products if is_doll_product(p)]

    if args.title_filter:
        needle = args.title_filter.lower()
        products = [p for p in products if needle in (p.get("title") or "").lower()]

    # Ordenar alfabéticamente por título para salida limpia y predecible
    products.sort(key=lambda p: (p.get("title") or "").lower())

    if args.limit is not None:
        products = products[: max(0, args.limit)]

    if not products:
        print("No se encontraron productos con los filtros indicados.")
        return 0

    folder_names = resolve_folder_names(products)
    total_images = sum(len(extract_product_images(p)) for p in products)
    print(f"\nTotal a procesar: {len(products)} productos, {total_images} imágenes.")

    if args.dry_run:
        for idx, p in enumerate(products):
            imgs = extract_product_images(p)
            sku = get_product_sku(p) or "-"
            src = p.get("_source", "")
            print(f"[{idx + 1:03d}/{len(products):03d}] {folder_names[idx]} ({len(imgs)} imgs) [SKU:{sku} | {src}]")
        return 0

    args.output.mkdir(parents=True, exist_ok=True)

    downloaded_total = 0
    skipped_total = 0
    errors: list[str] = []

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
        for idx, product in enumerate(products):
            folder_name = folder_names[idx]
            product_dir = args.output / folder_name
            product_dir.mkdir(parents=True, exist_ok=True)

            img_urls = extract_product_images(product)

            if args.save_metadata:
                origin = product.get("_origin", "https://creations.mattel.com")
                pub_raw = product.get("published_at")
                cre_raw = product.get("created_at")
                rel_date = (str(pub_raw)[:10] if pub_raw else (str(cre_raw)[:10] if cre_raw else None))
                rel_year = int(rel_date[:4]) if rel_date and rel_date[:4].isdigit() else None
                meta = {
                    "id": product.get("id"),
                    "sku": get_product_sku(product),
                    "source": product.get("_source"),
                    "language": get_product_language(product),
                    "title": product.get("title"),
                    "handle": product.get("handle"),
                    "product_type": product.get("product_type"),
                    "tags": product.get("tags", []),
                    "url": f"{origin}/products/{product.get('handle', '')}",
                    "published_at": pub_raw,
                    "created_at": cre_raw,
                    "release_date": rel_date,
                    "year": rel_year,
                    "images_count": len(img_urls),
                }
                (product_dir / "info.json").write_text(
                    json.dumps(meta, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )

            futures = [
                executor.submit(
                    download_single_image,
                    url,
                    product_dir,
                    img_idx,
                    overwrite=args.overwrite,
                )
                for img_idx, url in enumerate(img_urls, 1)
            ]

            prod_dl = 0
            prod_skip = 0
            prod_err = 0
            for fut in as_completed(futures):
                status, _, err_msg = fut.result()
                if status == "downloaded":
                    prod_dl += 1
                    downloaded_total += 1
                elif status == "skipped":
                    prod_skip += 1
                    skipped_total += 1
                else:
                    prod_err += 1
                    if err_msg:
                        errors.append(f"[{folder_name}] {err_msg}")

            print(
                f"[{idx + 1:03d}/{len(products):03d}] {folder_name} -> "
                f"{prod_dl} descargadas, {prod_skip} omitidas, {prod_err} errores"
            )

    print("\n--- Resumen ---")
    print(f"Carpeta destino : {args.output.resolve()}")
    print(f"Productos       : {len(products)}")
    print(f"Descargadas     : {downloaded_total}")
    print(f"Omitidas        : {skipped_total}")
    print(f"Errores         : {len(errors)}")

    if errors:
        print("\nDetalle de errores:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
