#!/usr/bin/env python3
"""
Descarga todas las imágenes en máxima calidad de los productos/muñecas de
https://www.bratz.com organizadas en una carpeta por producto.

Soporta:
- Catálogo completo de Shopify (/products.json), incluyendo productos agotados y ocultos
  que ya no aparecen en /collections/all.
- Recuperación opcional de productos descatalogados/borrados (HTTP 404) mediante
  Wayback Machine (web.archive.org), extrayendo la galería completa desde las páginas
  archivadas y descargando las imágenes originales desde el CDN de Shopify.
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

DEFAULT_COLLECTION_URL = "https://www.bratz.com"
DEFAULT_OUTPUT_DIR = Path("bratz_images")
DEFAULT_ARCHIVED_FROM = "20220101"

WAYBACK_CDX_URL = "https://web.archive.org/cdx/search/cdx"

JSON_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}

# Importante: no enviar image/webp ni image/avif para que Shopify CDN devuelva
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

PRODUCT_HANDLE_RE = re.compile(r"^/products/([a-z0-9][a-z0-9-]*)/?$", re.IGNORECASE)
URL_BLOCK_RE = re.compile(r"<url>(.*?)</url>", re.DOTALL | re.IGNORECASE)
LOC_RE = re.compile(r"<loc>(.*?)</loc>", re.DOTALL | re.IGNORECASE)
IMAGE_LOC_RE = re.compile(r"<image:loc>(.*?)</image:loc>", re.DOTALL | re.IGNORECASE)
IMAGE_TITLE_RE = re.compile(r"<image:title>(.*?)</image:title>", re.DOTALL | re.IGNORECASE)
SCRIPT_APP_JSON_RE = re.compile(
    r"<script([^>]*type=[\"']application/json[\"'][^>]*)>(.*?)</script>",
    re.DOTALL | re.IGNORECASE,
)
SCRIPT_LD_JSON_RE = re.compile(
    r"<script[^>]*type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>",
    re.DOTALL | re.IGNORECASE,
)
OG_IMAGE_RE = re.compile(
    r"<meta[^>]+property=[\"']og:image(?::secure_url)?[\"'][^>]+content=[\"']([^\"']+)[\"']",
    re.IGNORECASE,
)
OG_TITLE_RE = re.compile(
    r"<meta[^>]+property=[\"']og:title[\"'][^>]+content=[\"']([^\"']+)[\"']",
    re.IGNORECASE,
)
HTML_TITLE_RE = re.compile(r"<title>(.*?)</title>", re.DOTALL | re.IGNORECASE)

CONTENT_TYPE_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
}

_thread_local = threading.local()
_wayback_lock = threading.Lock()
_wayback_last_req = 0.0
_wayback_min_interval = 1.2


def wait_wayback_slot() -> None:
    """Espacia las peticiones a web.archive.org para evitar errores HTTP 429."""
    global _wayback_last_req
    with _wayback_lock:
        now = time.monotonic()
        wait = _wayback_min_interval - (now - _wayback_last_req)
        if wait > 0:
            time.sleep(wait)
        _wayback_last_req = time.monotonic()


def get_image_session() -> requests.Session:
    session = getattr(_thread_local, "session", None)
    if session is None:
        session = requests.Session()
        session.headers.update(IMAGE_HEADERS)
        _thread_local.session = session
    return session


def get_text_session() -> requests.Session:
    session = getattr(_thread_local, "text_session", None)
    if session is None:
        session = requests.Session()
        session.headers.update(JSON_HEADERS)
        _thread_local.text_session = session
    return session


def request_with_retry(
    session: requests.Session,
    url: str,
    *,
    params: dict[str, Any] | None = None,
    timeout: int = 30,
    max_retries: int = 5,
    stream: bool = False,
) -> requests.Response:
    """Ejecuta una petición GET con reintentos y respeto a Retry-After (429)."""
    last_exc: Exception | None = None
    is_wayback = "web.archive.org" in url
    for attempt in range(1, max_retries + 1):
        try:
            if is_wayback:
                wait_wayback_slot()
            resp = session.get(url, params=params, timeout=timeout, stream=stream)
            if resp.status_code == 200:
                return resp

            if resp.status_code in (429, 500, 502, 503, 504):
                retry_after = resp.headers.get("Retry-After")
                if retry_after and retry_after.isdigit():
                    wait_s = min(int(retry_after), 90)
                elif is_wayback and resp.status_code == 429:
                    wait_s = min(5 * attempt, 30)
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
        except requests.HTTPError:
            raise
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
    """
    Asegura que la URL de Shopify CDN apunte a la imagen original sin redimensionar
    ni recortar.
    """
    raw_url = html_lib.unescape(raw_url).strip()
    if raw_url.startswith("//"):
        raw_url = "https:" + raw_url
    elif raw_url.startswith("http://"):
        raw_url = "https://" + raw_url[len("http://") :]

    parsed = urlparse(raw_url)
    clean_path = SHOPIFY_SIZE_SUFFIX_RE.sub("", parsed.path)

    # Conservar únicamente 'v' (versión/cache-buster) y eliminar width/height/crop/format
    kept_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() == "v"
    ]
    return urlunparse(parsed._replace(path=clean_path, query=urlencode(kept_params)))


def product_is_available(product: dict[str, Any]) -> bool:
    """Indica si el producto tiene alguna variante disponible para la venta."""
    variants = product.get("variants")
    if isinstance(variants, list) and variants:
        return any(bool(v.get("available")) for v in variants if isinstance(v, dict))
    return bool(product.get("available", False))


def fetch_collection_products(
    collection_url: str,
    delay: float = 0.5,
    *,
    allow_fallback: bool = True,
) -> list[dict[str, Any]]:
    """Obtiene todos los productos de una tienda o colección Shopify mediante products.json."""
    base_url = collection_url.rstrip("/")
    is_root_store = base_url.count("/") == 2  # ej: https://www.bratz.com
    if not base_url.endswith("/products.json"):
        endpoint = f"{base_url}/products.json"
    else:
        endpoint = base_url

    session = requests.Session()
    session.headers.update(JSON_HEADERS)

    all_products: list[dict[str, Any]] = []
    seen_ids: set[Any] = set()
    page = 1

    while True:
        url = f"{endpoint}?limit=250&page={page}"
        # Shopify limita agresivamente /products.json raíz con HTTP 429; si ocurre en la
        # primera página, hacemos fallback inmediato a /collections/all/products.json.
        retries = 1 if (allow_fallback and is_root_store and page == 1) else 5
        try:
            resp = request_with_retry(session, url, timeout=30, max_retries=retries)
        except requests.HTTPError as exc:
            status = exc.response.status_code if exc.response is not None else None
            if allow_fallback and is_root_store and page == 1 and status == 429:
                fallback_url = f"{base_url}/collections/all"
                print(
                    f"  [aviso] {endpoint} devolvió HTTP 429 (límite de Shopify); "
                    f"usando {fallback_url}/products.json como alternativa...",
                    file=sys.stderr,
                )
                return fetch_collection_products(fallback_url, delay=delay, allow_fallback=False)
            raise

        data = resp.json()
        products = data.get("products", [])
        if not products:
            break

        new_count = 0
        for product in products:
            pid = product.get("id") or product.get("handle")
            if pid not in seen_ids:
                seen_ids.add(pid)
                product["_source"] = "live"
                product["_status"] = "available" if product_is_available(product) else "sold_out"
                all_products.append(product)
                new_count += 1

        print(f"Catálogo página {page}: {len(products)} productos encontrados.")

        if len(products) < 250 or new_count == 0:
            break

        page += 1
        time.sleep(delay)

    return all_products


def extract_product_images(product: dict[str, Any]) -> list[str]:
    """Extrae todas las URLs de imágenes únicas de un producto en orden de galería."""
    urls: list[str] = []
    seen: set[str] = set()

    def add_src(src: str | None) -> None:
        if not src or not isinstance(src, str):
            return
        hq_url = to_highest_quality_url(src)
        parsed = urlparse(hq_url)
        if not parsed.scheme or not parsed.netloc or not parsed.path:
            return
        # Deduplicar ignorando query params (?v=...) y normalizando dominio CDN
        # (cdn.shopify.com vs www.bratz.com/cdn/shop apuntan al mismo archivo)
        filename_part = parsed.path.split("/files/")[-1] if "/files/" in parsed.path else parsed.path
        dedup_key = filename_part.lower()
        if dedup_key not in seen:
            seen.add(dedup_key)
            urls.append(hq_url)

    raw_images = product.get("images", [])
    if raw_images and isinstance(raw_images[0], dict):
        images = sorted(
            raw_images,
            key=lambda img: (img.get("position") is None, img.get("position", 0)),
        )
        for img in images:
            add_src(img.get("src"))
    else:
        for img in raw_images:
            if isinstance(img, str):
                add_src(img)
            elif isinstance(img, dict):
                add_src(img.get("src"))

    # Revisar también 'media' (presente en data-product-json de páginas HTML Shopify)
    media_items = product.get("media", [])
    if isinstance(media_items, list):
        sorted_media = sorted(
            [m for m in media_items if isinstance(m, dict)],
            key=lambda m: (m.get("position") is None, m.get("position", 0)),
        )
        for item in sorted_media:
            if item.get("media_type") in (None, "image"):
                add_src(item.get("src"))
                preview = item.get("preview_image")
                if isinstance(preview, dict):
                    add_src(preview.get("src"))

    # Por seguridad, revisar también featured_image de variantes por si hubiera alguna extra
    for variant in product.get("variants", []):
        if not isinstance(variant, dict):
            continue
        feat = variant.get("featured_image")
        if isinstance(feat, dict):
            add_src(feat.get("src"))
        elif isinstance(feat, str):
            add_src(feat)

    return urls


def extract_handle_from_url(url: str) -> str | None:
    """Extrae el handle limpio de una URL de producto de bratz.com."""
    parsed = urlparse(html_lib.unescape(url).strip())
    match = PRODUCT_HANDLE_RE.match(parsed.path)
    if not match:
        return None
    handle = match.group(1).lower()
    if handle in {"all", "index"}:
        return None
    return handle


def parse_archived_product_html(
    html_text: str,
    handle: str,
    *,
    fallback_title: str | None = None,
    fallback_images: list[str] | None = None,
) -> dict[str, Any] | None:
    """
    Extrae los datos y la galería completa de un producto Shopify desde
    una página HTML archivada en Wayback Machine.
    """
    # 1. Prioridad máxima: <script type="application/json" data-product-json>
    product_data: dict[str, Any] | None = None
    for attrs, body in SCRIPT_APP_JSON_RE.findall(html_text):
        body_str = body.strip()
        if not body_str or ("images" not in body_str and "media" not in body_str):
            continue
        is_explicit = "data-product-json" in attrs.lower() or "productjson" in attrs.lower()
        try:
            obj = json.loads(body_str)
        except json.JSONDecodeError:
            continue
        if isinstance(obj, dict):
            candidate = obj.get("product") if isinstance(obj.get("product"), dict) else obj
            if isinstance(candidate, dict) and (
                is_explicit or (candidate.get("handle") == handle and ("images" in candidate or "media" in candidate))
            ):
                product_data = candidate
                break

    if product_data is not None:
        imgs: list[dict[str, Any]] = []
        raw_imgs = product_data.get("images") or []
        for idx, item in enumerate(raw_imgs, 1):
            if isinstance(item, str):
                imgs.append({"position": idx, "src": item})
            elif isinstance(item, dict) and item.get("src"):
                imgs.append({"position": item.get("position", idx), "src": item["src"]})

        result: dict[str, Any] = {
            "id": product_data.get("id") or f"wb:{handle}",
            "title": html_lib.unescape(str(product_data.get("title") or fallback_title or handle)),
            "handle": product_data.get("handle") or handle,
            "product_type": product_data.get("type") or product_data.get("product_type") or "",
            "tags": product_data.get("tags") or [],
            "images": imgs,
            "media": product_data.get("media") or [],
            "variants": product_data.get("variants") or [],
        }
        if extract_product_images(result):
            return result
        if fallback_images:
            for fimg in fallback_images:
                result["images"].append({"position": len(result["images"]) + 1, "src": fimg})
            if extract_product_images(result):
                return result

    # 2. Fallback: <script type="application/ld+json"> (@type: Product) + og:image
    title = fallback_title
    extracted_urls: list[str] = []

    for ld_body in SCRIPT_LD_JSON_RE.findall(html_text):
        try:
            obj = json.loads(ld_body.strip())
        except json.JSONDecodeError:
            continue
        objs = obj if isinstance(obj, list) else [obj]
        for item in objs:
            if isinstance(item, dict) and item.get("@type") == "Product":
                if not title and item.get("name"):
                    title = html_lib.unescape(str(item["name"]))
                ld_img = item.get("image")
                if isinstance(ld_img, str):
                    extracted_urls.append(ld_img)
                elif isinstance(ld_img, list):
                    for u in ld_img:
                        if isinstance(u, str):
                            extracted_urls.append(u)
                        elif isinstance(u, dict) and u.get("url"):
                            extracted_urls.append(str(u["url"]))
                elif isinstance(ld_img, dict) and ld_img.get("url"):
                    extracted_urls.append(str(ld_img["url"]))

    for og_img in OG_IMAGE_RE.findall(html_text):
        extracted_urls.append(og_img)

    if not title:
        og_t = OG_TITLE_RE.search(html_text)
        if og_t:
            title = html_lib.unescape(og_t.group(1)).strip()
        else:
            ht = HTML_TITLE_RE.search(html_text)
            if ht:
                title = html_lib.unescape(ht.group(1)).strip()
                title = re.sub(r"\s*[|–-]\s*Bratz.*$", "", title, flags=re.IGNORECASE).strip()

    if not extracted_urls and fallback_images:
        extracted_urls.extend(fallback_images)

    if not extracted_urls:
        return None

    return {
        "id": f"wb:{handle}",
        "title": title or handle.replace("-", " ").title(),
        "handle": handle,
        "product_type": "",
        "tags": [],
        "images": [{"position": i, "src": u} for i, u in enumerate(extracted_urls, 1)],
        "variants": [],
    }


def _fetch_wayback_sitemap(snapshot: tuple[str, str]) -> dict[str, dict[str, Any]]:
    """Descarga y parsea una captura histórica de sitemap_products_1.xml en Wayback Machine."""
    ts, orig = snapshot
    wb_url = f"https://web.archive.org/web/{ts}id_/{orig}"
    session = get_text_session()
    found: dict[str, dict[str, Any]] = {}
    try:
        resp = request_with_retry(session, wb_url, timeout=30, max_retries=3)
    except Exception as exc:
        print(f"  [aviso] No se pudo leer sitemap archivado ({ts}): {exc}", file=sys.stderr)
        return found

    for block in URL_BLOCK_RE.findall(resp.text):
        loc_m = LOC_RE.search(block)
        if not loc_m:
            continue
        handle = extract_handle_from_url(loc_m.group(1))
        if not handle:
            continue
        imgs = [html_lib.unescape(u).strip() for u in IMAGE_LOC_RE.findall(block) if u.strip()]
        title_m = IMAGE_TITLE_RE.search(block)
        title = html_lib.unescape(title_m.group(1)).strip() if title_m else ""
        found[handle] = {
            "timestamp": ts,
            "title": title,
            "images": imgs,
            "wayback_url": wb_url,
        }
    return found


def fetch_archived_products(
    live_handles: set[str],
    *,
    archived_from: str = DEFAULT_ARCHIVED_FROM,
    fast_mode: bool = False,
    title_filter: str | None = None,
    workers: int = 3,
) -> list[dict[str, Any]]:
    """
    Descubre productos descatalogados/borrados de bratz.com usando Wayback Machine:
    1. Consulta CDX para sitemaps mensuales históricos (sitemap_products_1.xml).
    2. Consulta CDX para páginas de producto (/products/*) archivadas.
    3. Salvo en fast_mode, descarga el HTML archivado de cada producto para extraer
       la galería completa y metadatos (título, tipo, etiquetas).
    """
    session = requests.Session()
    session.headers.update(JSON_HEADERS)

    print(f"Consultando Wayback Machine (desde {archived_from}) para productos descatalogados...")

    # 1. Sitemaps mensuales históricos
    sitemap_snapshots: list[tuple[str, str]] = []
    try:
        r_sm = request_with_retry(
            session,
            WAYBACK_CDX_URL,
            params={
                "url": "www.bratz.com/sitemap_products_1.xml*",
                "from": archived_from,
                "output": "json",
                "fl": "timestamp,original",
                "filter": "statuscode:200",
                "collapse": "timestamp:6",
            },
            timeout=35,
            max_retries=4,
        )
        rows = r_sm.json()
        if isinstance(rows, list) and len(rows) > 1:
            # Deduplicar por rango (from, to) normalizado para no repetir meses sin cambios
            by_range: dict[str, tuple[str, str]] = {}
            for ts, orig in rows[1:]:
                norm_orig = html_lib.unescape(orig).strip()
                prev = by_range.get(norm_orig)
                if prev is None or ts > prev[0]:
                    by_range[norm_orig] = (ts, orig)
            sitemap_snapshots = sorted(by_range.values(), key=lambda x: x[0])
    except Exception as exc:
        print(f"  [aviso] Error consultando sitemaps en Wayback Machine: {exc}", file=sys.stderr)

    print(f"  Sitemaps históricos únicos encontrados: {len(sitemap_snapshots)}")

    # 2. Páginas HTML de producto en CDX (una sola consulta para todos los handles)
    html_snapshots: dict[str, tuple[str, str]] = {}
    if not fast_mode:
        try:
            r_pages = request_with_retry(
                session,
                WAYBACK_CDX_URL,
                params={
                    "url": "www.bratz.com/products/*",
                    "from": archived_from,
                    "output": "json",
                    "fl": "timestamp,original",
                    "filter": ["statuscode:200", "mimetype:text/html"],
                },
                timeout=45,
                max_retries=4,
            )
            rows = r_pages.json()
            if isinstance(rows, list) and len(rows) > 1:
                for ts, orig in rows[1:]:
                    handle = extract_handle_from_url(orig)
                    if not handle or handle in live_handles:
                        continue
                    prev = html_snapshots.get(handle)
                    if prev is None or ts > prev[0]:
                        html_snapshots[handle] = (ts, orig)
        except Exception as exc:
            print(f"  [aviso] Error consultando páginas de producto en Wayback Machine: {exc}", file=sys.stderr)

        print(f"  Páginas de producto descatalogadas en Wayback: {len(html_snapshots)}")

    # 3. Parsear sitemaps históricos (para descubrir handles sin página HTML y tener fallback)
    sitemap_entries: dict[str, dict[str, Any]] = {}
    if sitemap_snapshots:
        with ThreadPoolExecutor(max_workers=max(1, min(workers, 4))) as ex:
            futures = [ex.submit(_fetch_wayback_sitemap, snap) for snap in sitemap_snapshots]
            for fut in as_completed(futures):
                chunk = fut.result()
                for handle, info in chunk.items():
                    if handle in live_handles:
                        continue
                    prev = sitemap_entries.get(handle)
                    if prev is None:
                        sitemap_entries[handle] = {
                            "timestamp": info["timestamp"],
                            "title": info["title"],
                            "images": list(info["images"]),
                            "wayback_url": info["wayback_url"],
                        }
                    else:
                        if info["timestamp"] > prev["timestamp"]:
                            prev["timestamp"] = info["timestamp"]
                            prev["wayback_url"] = info["wayback_url"]
                            if info["title"]:
                                prev["title"] = info["title"]
                        for img in info["images"]:
                            if img not in prev["images"]:
                                prev["images"].append(img)

    all_archived_handles = sorted(set(sitemap_entries.keys()) | set(html_snapshots.keys()))
    print(f"  Total de productos descatalogados únicos detectados: {len(all_archived_handles)}")

    if not all_archived_handles:
        return []

    needle = title_filter.lower() if title_filter else None
    if needle:
        filtered_handles: list[str] = []
        for h in all_archived_handles:
            sm = sitemap_entries.get(h)
            sm_title = (sm.get("title") or "").lower() if sm else ""
            if needle in h or needle in h.replace("-", " ") or (sm_title and needle in sm_title):
                filtered_handles.append(h)
        all_archived_handles = filtered_handles
        print(f"  Tras prefiltro '{title_filter}': {len(all_archived_handles)} productos archivados candidatos.")
        if not all_archived_handles:
            return []

    def build_archived_product(handle: str) -> dict[str, Any] | None:
        sm = sitemap_entries.get(handle)
        snap = html_snapshots.get(handle)

        fallback_title = sm["title"] if sm and sm.get("title") else None
        fallback_images = sm["images"] if sm else []

        if fast_mode or snap is None:
            if not fallback_images:
                return None
            title = fallback_title or handle.replace("-", " ").title()
            if needle and needle not in title.lower() and needle not in handle.lower():
                return None
            return {
                "id": f"wb:{handle}",
                "title": title,
                "handle": handle,
                "product_type": "",
                "tags": [],
                "images": [{"position": i, "src": u} for i, u in enumerate(fallback_images, 1)],
                "variants": [],
                "_source": "wayback_sitemap",
                "_status": "archived",
                "_wayback_ts": sm["timestamp"] if sm else "",
                "_wayback_url": sm["wayback_url"] if sm else "",
            }

        ts, orig = snap
        wb_url = f"https://web.archive.org/web/{ts}id_/{orig}"
        text_session = get_text_session()
        parsed_product: dict[str, Any] | None = None
        try:
            resp = request_with_retry(text_session, wb_url, timeout=35, max_retries=3)
            parsed_product = parse_archived_product_html(
                resp.text,
                handle,
                fallback_title=fallback_title,
                fallback_images=fallback_images,
            )
        except Exception as exc:
            print(f"  [aviso] Error leyendo página archivada '{handle}': {exc}", file=sys.stderr)

        if parsed_product is None:
            if not fallback_images:
                return None
            parsed_product = {
                "id": f"wb:{handle}",
                "title": fallback_title or handle.replace("-", " ").title(),
                "handle": handle,
                "product_type": "",
                "tags": [],
                "images": [{"position": i, "src": u} for i, u in enumerate(fallback_images, 1)],
                "variants": [],
            }
            parsed_product["_source"] = "wayback_sitemap"
        else:
            parsed_product["_source"] = "wayback_html"

        parsed_product["_status"] = "archived"
        parsed_product["_wayback_ts"] = ts
        parsed_product["_wayback_url"] = wb_url
        return parsed_product

    archived_products: list[dict[str, Any]] = []
    if fast_mode:
        for h in all_archived_handles:
            prod = build_archived_product(h)
            if prod is not None:
                archived_products.append(prod)
    else:
        print(
            f"  Extrayendo galerías completas de {len(all_archived_handles)} productos archivados "
            f"(puede tardar un poco por los límites de Wayback Machine)..."
        )
        done = 0
        # Concurrencia moderada (máx 3) para no disparar 429 en web.archive.org
        with ThreadPoolExecutor(max_workers=max(1, min(workers, 3))) as ex:
            future_map = {ex.submit(build_archived_product, h): h for h in all_archived_handles}
            for fut in as_completed(future_map):
                done += 1
                prod = fut.result()
                if prod is not None:
                    archived_products.append(prod)
                if done % 15 == 0 or done == len(all_archived_handles):
                    print(f"  Progreso archivo Wayback: {done}/{len(all_archived_handles)} procesados...")

    archived_products.sort(key=lambda p: (p.get("title") or p.get("handle") or "").lower())
    return archived_products


def is_doll_product(product: dict[str, Any]) -> bool:
    """Determina si un producto es una muñeca (compatible también con productos archivados)."""
    ptype = (product.get("product_type") or "").strip().lower()
    if ptype in {"fashion doll", "doll"}:
        return True
    if ptype:
        return False
    # Fallback para productos archivados provenientes solo de sitemap sin product_type
    title = (product.get("title") or "").lower()
    if "doll" not in title:
        return False
    non_doll_words = ("shirt", "hoodie", "tee", "apparel", "keychain", "plush", "mini", "blind box", "shoe pack")
    return not any(w in title for w in non_doll_words)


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
    wayback_ts: str | None = None,
) -> tuple[str, Path | None, str | None]:
    """
    Descarga una imagen en dest_dir.
    Si el CDN responde 404/410 y se dispone de wayback_ts, reintenta desde Wayback Machine.
    Devuelve (estado, ruta, error) donde estado es 'downloaded', 'skipped' o 'error'.
    """
    filename = build_image_filename(index, url)
    dest_path = dest_dir / filename

    if not overwrite and dest_path.exists() and dest_path.stat().st_size > 0:
        return ("skipped", dest_path, None)

    session = get_image_session()
    tmp_path = dest_dir / f".{filename}.part"

    candidate_urls = [url]
    if wayback_ts:
        candidate_urls.append(f"https://web.archive.org/web/{wayback_ts}id_/{url}")

    last_error: str | None = None
    for idx_url, candidate_url in enumerate(candidate_urls):
        try:
            with request_with_retry(session, candidate_url, timeout=45, stream=True) as resp:
                content_type = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
                real_ext = CONTENT_TYPE_TO_EXT.get(content_type)
                if real_ext and dest_path.suffix.lower() != real_ext:
                    # Si el servidor entregó otro formato real, ajustar la extensión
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
        except requests.HTTPError as exc:
            status_code = exc.response.status_code if exc.response is not None else None
            last_error = f"{candidate_url} -> {exc}"
            if tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass
            # Si el CDN devolvió 404/410 y tenemos fallback de Wayback Machine, probarlo
            if idx_url == 0 and status_code in (404, 410) and len(candidate_urls) > 1:
                continue
            return ("error", None, last_error)
        except Exception as exc:
            last_error = f"{candidate_url} -> {exc}"
            if tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass
            if idx_url == 0 and len(candidate_urls) > 1:
                continue
            return ("error", None, last_error)

    return ("error", None, last_error or f"{url} -> error desconocido")


def product_key(product: dict[str, Any]) -> str:
    """Devuelve una clave única estable para un producto."""
    pid = product.get("id")
    if pid is not None and pid != "":
        return str(pid)
    return str(product.get("handle") or id(product))


def resolve_folder_names(products: list[dict[str, Any]]) -> dict[str, str]:
    """Asigna nombres de carpeta únicos para cada producto."""
    base_names = {
        product_key(p): sanitize_name(p.get("title") or p.get("handle") or product_key(p))
        for p in products
    }
    counts: dict[str, int] = {}
    for name in base_names.values():
        key = name.lower()
        counts[key] = counts.get(key, 0) + 1

    resolved: dict[str, str] = {}
    for p in products:
        pkey = product_key(p)
        name = base_names[pkey]
        if counts[name.lower()] > 1:
            handle = sanitize_name(p.get("handle") or pkey, max_length=60)
            name = f"{name} ({handle})"
        resolved[pkey] = name
    return resolved


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Descarga todas las imágenes en máxima calidad de Bratz organizadas por carpetas, "
            "incluyendo productos agotados y (opcionalmente) descatalogados vía Wayback Machine."
        )
    )
    parser.add_argument(
        "-u",
        "--collection-url",
        default=DEFAULT_COLLECTION_URL,
        help=(
            f"URL de la tienda o colección de Bratz (por defecto: {DEFAULT_COLLECTION_URL}, "
            "que usa /products.json para incluir productos agotados y ocultos fuera de /collections/all)."
        ),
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
        "--include-archived",
        action="store_true",
        help=(
            "Incluir también productos descatalogados/borrados (HTTP 404 en bratz.com) "
            "recuperándolos desde Wayback Machine."
        ),
    )
    parser.add_argument(
        "--only-archived",
        action="store_true",
        help="Descargar únicamente productos descatalogados/borrados desde Wayback Machine.",
    )
    parser.add_argument(
        "--archived-subdir",
        default=None,
        help=(
            "Subcarpeta dentro de --output donde guardar los productos descatalogados "
            "(ej: descatalogados). Si se omite, se guardan junto al resto."
        ),
    )
    parser.add_argument(
        "--archived-from",
        default=DEFAULT_ARCHIVED_FROM,
        help=f"Fecha inicial YYYYMMDD para buscar en Wayback Machine (por defecto: {DEFAULT_ARCHIVED_FROM}).",
    )
    parser.add_argument(
        "--fast-archived",
        action="store_true",
        help=(
            "Modo rápido para archivados: usar solo los sitemaps históricos de Wayback Machine "
            "(1 imagen principal por producto, sin descargar cada página HTML)."
        ),
    )
    parser.add_argument(
        "--wayback-delay",
        type=float,
        default=1.2,
        help="Pausa mínima en segundos entre peticiones a Wayback Machine (por defecto: 1.2).",
    )
    parser.add_argument(
        "--availability",
        choices=("all", "available", "sold-out"),
        default="all",
        help="Filtrar productos actuales por disponibilidad en tienda (por defecto: all).",
    )
    parser.add_argument(
        "--only-dolls",
        action="store_true",
        help="Descargar solo productos cuyo tipo sea 'fashion doll' o 'doll' (excluye accesorios/peluches/mini).",
    )
    parser.add_argument(
        "--filter",
        dest="title_filter",
        default=None,
        help="Filtrar productos cuyo título contenga este texto (sin distinguir mayúsculas).",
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
        help="Guardar también un archivo info.json con los datos del producto en cada carpeta.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Mostrar qué productos e imágenes se descargarían sin descargar archivos.",
    )
    return parser.parse_args()


def main() -> int:
    global _wayback_min_interval
    args = parse_args()
    _wayback_min_interval = max(0.0, args.wayback_delay)

    live_products: list[dict[str, Any]] = []
    live_handles: set[str] = set()

    print(f"Obteniendo catálogo actual desde {args.collection_url} ...")
    try:
        live_products = fetch_collection_products(args.collection_url)
        live_handles = {(p.get("handle") or "").lower() for p in live_products if p.get("handle")}
    except Exception as exc:
        if not args.only_archived:
            print(f"Error al obtener el catálogo: {exc}", file=sys.stderr)
            return 1
        print(
            f"  [aviso] No se pudo obtener el catálogo actual ({exc}); continuando solo con Wayback Machine...",
            file=sys.stderr,
        )

    avail_count = sum(1 for p in live_products if p.get("_status") == "available")
    sold_out_count = sum(1 for p in live_products if p.get("_status") == "sold_out")
    print(f"Catálogo actual: {len(live_products)} productos ({avail_count} disponibles, {sold_out_count} agotados).")

    if args.only_archived:
        products: list[dict[str, Any]] = []
    else:
        products = list(live_products)
        if args.availability == "available":
            products = [p for p in products if p.get("_status") == "available"]
        elif args.availability == "sold-out":
            products = [p for p in products if p.get("_status") == "sold_out"]

    if args.include_archived or args.only_archived:
        archived_products = fetch_archived_products(
            live_handles,
            archived_from=args.archived_from,
            fast_mode=args.fast_archived,
            title_filter=args.title_filter,
            workers=min(args.workers, 3),
        )
        print(f"Productos descatalogados recuperados desde Wayback Machine: {len(archived_products)}")
        products.extend(archived_products)

    if args.only_dolls:
        products = [p for p in products if is_doll_product(p)]

    if args.title_filter:
        needle = args.title_filter.lower()
        products = [
            p
            for p in products
            if needle in (p.get("title") or "").lower() or needle in (p.get("handle") or "").lower()
        ]

    if args.limit is not None:
        products = products[: max(0, args.limit)]

    if not products:
        print("No se encontraron productos con los filtros indicados.")
        return 0

    folder_names = resolve_folder_names(products)
    total_images = sum(len(extract_product_images(p)) for p in products)
    print(f"Total a procesar: {len(products)} productos, {total_images} imágenes.")

    if args.dry_run:
        for idx, p in enumerate(products, 1):
            imgs = extract_product_images(p)
            status = p.get("_status", "live")
            ptype = p.get("product_type") or "sin tipo"
            prefix = f"{args.archived_subdir}/" if (status == "archived" and args.archived_subdir) else ""
            print(
                f"[{idx:03d}/{len(products):03d}] {prefix}{folder_names[product_key(p)]} "
                f"({len(imgs)} imágenes) [{ptype} | {status}]"
            )
        return 0

    args.output.mkdir(parents=True, exist_ok=True)

    downloaded_total = 0
    skipped_total = 0
    errors: list[str] = []

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as executor:
        for idx, product in enumerate(products, 1):
            pkey = product_key(product)
            folder_name = folder_names[pkey]
            is_archived = product.get("_status") == "archived"
            base_dir = args.output / args.archived_subdir if (is_archived and args.archived_subdir) else args.output
            product_dir = base_dir / folder_name
            product_dir.mkdir(parents=True, exist_ok=True)

            img_urls = extract_product_images(product)

            if args.save_metadata:
                pub_raw = product.get("published_at")
                cre_raw = product.get("created_at")
                rel_date = (str(pub_raw)[:10] if pub_raw else (str(cre_raw)[:10] if cre_raw else None))
                rel_year = int(rel_date[:4]) if rel_date and rel_date[:4].isdigit() else None
                meta = {
                    "id": product.get("id"),
                    "title": product.get("title"),
                    "handle": product.get("handle"),
                    "product_type": product.get("product_type"),
                    "status": product.get("_status", "unknown"),
                    "source": product.get("_source", "live"),
                    "tags": product.get("tags", []),
                    "url": f"https://www.bratz.com/products/{product.get('handle', '')}",
                    "wayback_url": product.get("_wayback_url"),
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

            wayback_ts = product.get("_wayback_ts") or None
            futures = [
                executor.submit(
                    download_single_image,
                    url,
                    product_dir,
                    img_idx,
                    overwrite=args.overwrite,
                    wayback_ts=wayback_ts,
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

            status_tag = product.get("_status", "")
            print(
                f"[{idx:03d}/{len(products):03d}] [{status_tag}] {folder_name} -> "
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
