#!/usr/bin/env python3
"""
Descarga imágenes en máxima calidad desde la base de datos de Lookin' Bratz
(https://www.lookinbratz.com/database/bratz — años 2001 a 2026, todas las categorías).

Flujo recomendado:
1. Descargar en plano (por defecto) guardando automáticamente un manifest.json:
     python3 download_lookinbratz.py -o lookinbratz_images
2. Cuando quieras, organizar offline en carpetas usando el manifest.json:
     python3 download_lookinbratz.py -o lookinbratz_images --organize year-category-line
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import shutil
import sys
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, unquote, urlencode, urlparse, urlunparse

import requests

SITEMAP_URL = "https://www.lookinbratz.com/sitemap.xml"
DEFAULT_OUTPUT_DIR = Path("lookinbratz_images")
MANIFEST_FILENAME = "manifest.json"

JSON_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/html, application/xml;q=0.9, */*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

# No enviar image/webp ni image/avif para obtener el archivo original sin recompresión.
IMAGE_HEADERS = {
    "User-Agent": JSON_HEADERS["User-Agent"],
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
}

CONTENT_TYPE_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
}

DB_PAGE_RE = re.compile(
    r"^https?://(?:www\.)?lookinbratz\.com/database/bratz-(\d{4})/([^/?#]+?)/?$",
    re.IGNORECASE,
)
LOC_RE = re.compile(r"<loc>(.*?)</loc>", re.DOTALL | re.IGNORECASE)
NOSCRIPT_RE = re.compile(r"<noscript>.*?</noscript>", re.DOTALL | re.IGNORECASE)
HTML_TAG_RE = re.compile(r"<[^>]+>")

TOKEN_RE = re.compile(
    r"(<h[1-4][^>]*>.*?</h[1-4]>|"
    r'<a[^>]+href=(?:"([^"]*)"|\'([^\']*)\')[^>]*>\s*<img[^>]+>|'
    r"<img[^>]+>)",
    re.DOTALL | re.IGNORECASE,
)
DATA_IMAGE_RE = re.compile(r'data-image=(?:"([^"]+)"|\'([^\']+)\')', re.IGNORECASE)
SRC_ATTR_RE = re.compile(r'\bsrc=(?:"([^"]+)"|\'([^\']+)\')', re.IGNORECASE)
ALT_ATTR_RE = re.compile(r'\balt=(?:"([^"]*)"|\'([^\']*)\')', re.IGNORECASE)
BANNER_FILENAME_RE = re.compile(r"^bratz\d{4}[a-z0-9_-]*$", re.IGNORECASE)

_thread_local = threading.local()


def get_text_session() -> requests.Session:
    session = getattr(_thread_local, "text_session", None)
    if session is None:
        session = requests.Session()
        session.headers.update(JSON_HEADERS)
        _thread_local.text_session = session
    return session


def get_image_session() -> requests.Session:
    session = getattr(_thread_local, "image_session", None)
    if session is None:
        session = requests.Session()
        session.headers.update(IMAGE_HEADERS)
        _thread_local.image_session = session
    return session


def request_with_retry(
    session: requests.Session,
    url: str,
    *,
    timeout: int = 30,
    max_retries: int = 5,
    stream: bool = False,
) -> requests.Response:
    """Ejecuta GET con reintentos exponenciales y respeto a Retry-After (429)."""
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


def sanitize_name(name: str, max_length: int = 100) -> str:
    """Convierte un texto en un nombre seguro multiplataforma."""
    cleaned = unicodedata.normalize("NFKC", html_lib.unescape(name))
    cleaned = cleaned.replace("®", "").replace("™", "")
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ._-")
    if not cleaned:
        cleaned = "sin_nombre"
    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length].rstrip(" ._-")
    return cleaned


def to_original_squarespace_url(raw_url: str) -> str:
    """Elimina parámetros de redimensionado (?format=500w, etc.) para obtener la imagen original."""
    raw_url = html_lib.unescape(raw_url).strip()
    if raw_url.startswith("//"):
        raw_url = "https:" + raw_url
    elif raw_url.startswith("http://"):
        raw_url = "https://" + raw_url[len("http://") :]

    parsed = urlparse(raw_url)
    kept_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in {"format", "width", "height"}
    ]
    return urlunparse(parsed._replace(query=urlencode(kept_params)))


def parse_years_spec(spec: str | None) -> set[int] | None:
    """Parsea especificaciones como '2001,2003-2006,2024' en un conjunto de años."""
    if not spec:
        return None
    years: set[int] = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            start_s, end_s = part.split("-", 1)
            start_y, end_y = int(start_s.strip()), int(end_s.strip())
            if start_y > end_y:
                start_y, end_y = end_y, start_y
            years.update(range(start_y, end_y + 1))
        else:
            years.add(int(part))
    return years


def discover_database_pages() -> list[dict[str, Any]]:
    """Descubre todas las páginas /database/bratz-YYYY/<categoria> desde sitemap.xml."""
    session = get_text_session()
    resp = request_with_retry(session, SITEMAP_URL, timeout=40)
    pages: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    for raw_loc in LOC_RE.findall(resp.text):
        url = html_lib.unescape(raw_loc).strip()
        match = DB_PAGE_RE.match(url)
        if not match:
            continue
        year = int(match.group(1))
        category = match.group(2).lower()
        canonical = f"https://www.lookinbratz.com/database/bratz-{year}/{category}"
        if canonical in seen_urls:
            continue
        seen_urls.add(canonical)
        pages.append({"year": year, "category": category, "url": canonical})

    pages.sort(key=lambda p: (p["year"], p["category"]))
    return pages


def is_ignored_heading(text: str) -> bool:
    """Detecta encabezados de navegación, créditos o secciones de anuncios (no son líneas)."""
    low = text.strip().lower()
    if not low:
        return True
    if low.startswith("←") or low.startswith("back to"):
        return True
    if low in {"commercials", "commercial", "videos", "video", "top"}:
        return True
    if "courtesy of" in low or "picture credit" in low or "photo credit" in low:
        return True
    if low.startswith(('"', "“", "'")):
        return True
    return False


def infer_image_title(alt_text: str, image_url: str, fallback_index: int) -> str:
    """Obtiene el mejor título posible para una imagen a partir de alt o del nombre de archivo."""
    alt_clean = html_lib.unescape(alt_text).strip()
    if alt_clean:
        # Quitar extensión si Squarespace usó el nombre de archivo como alt (ej. 'Cloe.jpg')
        alt_clean = re.sub(r"\.(?:jpg|jpeg|png|webp|gif)$", "", alt_clean, flags=re.IGNORECASE).strip()
        if alt_clean:
            return alt_clean

    path_name = unquote(Path(urlparse(image_url).path).name).replace("+", " ")
    stem = Path(path_name).stem.strip()
    return stem or f"imagen_{fallback_index:02d}"


def parse_lookinbratz_page(
    page: dict[str, Any],
    *,
    include_banners: bool = False,
) -> list[dict[str, Any]]:
    """Descarga ?format=json de una página de Lookin' Bratz y extrae todas sus imágenes."""
    session = get_text_session()
    json_url = f"{page['url']}?format=json"
    resp = request_with_retry(session, json_url, timeout=30)
    data = resp.json()
    main_content = data.get("mainContent") or ""
    if not main_content:
        return []

    # Eliminar bloques <noscript> para evitar duplicar cada <img>
    cleaned_html = NOSCRIPT_RE.sub("", main_content)

    year = page["year"]
    category = page["category"]
    default_line = category.replace("-", " ").title()

    current_line: str | None = None
    in_non_item_section = False
    items: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    line_counters: dict[str, int] = {}

    for match in TOKEN_RE.finditer(cleaned_html):
        token = match.group(1)
        href = match.group(2) if match.group(2) is not None else match.group(3)

        if token.lower().startswith("<h"):
            heading_txt = html_lib.unescape(HTML_TAG_RE.sub("", token))
            heading_txt = re.sub(r"\s+", " ", heading_txt).strip()
            if not heading_txt:
                continue
            low = heading_txt.lower()
            if low in {"commercials", "commercial", "videos", "video"}:
                in_non_item_section = True
                continue
            if is_ignored_heading(heading_txt):
                continue
            current_line = heading_txt
            in_non_item_section = False
            continue

        # Es una etiqueta <img> (opcionalmente envuelta en <a>)
        if in_non_item_section and not include_banners:
            continue

        src_m = DATA_IMAGE_RE.search(token) or SRC_ATTR_RE.search(token)
        if not src_m:
            continue
        raw_src = src_m.group(1) if src_m.group(1) is not None else (src_m.group(2) or "")
        if "squarespace-cdn.com" not in raw_src.lower():
            continue

        orig_url = to_original_squarespace_url(raw_src)
        dedup_key = urlparse(orig_url).path.lower()
        if dedup_key in seen_urls:
            continue

        alt_m = ALT_ATTR_RE.search(token)
        raw_alt = (
            (alt_m.group(1) if alt_m.group(1) is not None else (alt_m.group(2) or ""))
            if alt_m
            else ""
        )
        alt_text = html_lib.unescape(raw_alt).strip()
        filename_stem = unquote(Path(urlparse(orig_url).path).stem).replace("+", " ").strip()

        # Excluir banners de cabecera y botones de salto rápido (#ancla) salvo --include-banners
        is_anchor_logo = bool(href and "#" in href)
        is_header_banner = (
            current_line is None
            and (
                not alt_text
                or bool(BANNER_FILENAME_RE.match(filename_stem.replace(" ", "")))
                or bool(href and "/database/bratz-" in href)
            )
        )
        if (is_anchor_logo or is_header_banner) and not include_banners:
            continue

        seen_urls.add(dedup_key)

        if is_anchor_logo or is_header_banner:
            line_name = "Banners y Logos"
        else:
            line_name = current_line or default_line

        line_key = line_name.lower()
        line_counters[line_key] = line_counters.get(line_key, 0) + 1
        idx_in_line = line_counters[line_key]

        title = infer_image_title(alt_text, orig_url, idx_in_line)
        ext = Path(urlparse(orig_url).path).suffix.lower()
        if ext not in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}:
            ext = ".jpg"

        items.append(
            {
                "year": year,
                "category": category,
                "line": line_name,
                "title": title,
                "index_in_line": idx_in_line,
                "ext": ext,
                "page_url": page["url"],
                "image_url": orig_url,
            }
        )

    return items


def compute_relative_path(item: dict[str, Any], layout: str, used_paths: set[str]) -> Path:
    """Calcula la ruta relativa única de una imagen según el layout elegido."""
    year_s = str(item["year"])
    cat_s = sanitize_name(item["category"], max_length=40)
    line_s = sanitize_name(item["line"], max_length=70)
    title_s = sanitize_name(item["title"], max_length=90)
    idx = int(item.get("index_in_line") or 1)
    ext = item.get("ext") or ".jpg"

    if layout == "flat":
        # Evitar repetir el nombre de la línea si el título ya empieza por ella
        if title_s.lower().startswith(line_s.lower()):
            stem = f"{year_s}__{cat_s}__{title_s}"
        else:
            stem = f"{year_s}__{cat_s}__{line_s}__{title_s}"
        if len(stem) > 190:
            stem = stem[:190].rstrip(" ._-")
        parent = Path(".")
    elif layout == "year-category-line":
        parent = Path(year_s) / cat_s / line_s
        stem = f"{idx:02d}_{title_s}"
    elif layout == "year-line":
        parent = Path(year_s) / line_s
        stem = f"{idx:02d}_{title_s}"
    elif layout == "line":
        parent = Path(f"{line_s} ({year_s})")
        stem = f"{idx:02d}_{title_s}"
    else:
        raise ValueError(f"Layout no soportado: {layout}")

    candidate = parent / f"{stem}{ext}"
    key = candidate.as_posix().lower()
    suffix_num = 2
    while key in used_paths:
        candidate = parent / f"{stem}__{suffix_num:02d}{ext}"
        key = candidate.as_posix().lower()
        suffix_num += 1

    used_paths.add(key)
    return candidate


def download_single_item(
    item: dict[str, Any],
    output_dir: Path,
    rel_path: Path,
    *,
    overwrite: bool = False,
) -> tuple[str, Path | None, str | None]:
    """Descarga una imagen en output_dir / rel_path de forma atómica."""
    dest_path = output_dir / rel_path
    dest_path.parent.mkdir(parents=True, exist_ok=True)

    if not overwrite and dest_path.exists() and dest_path.stat().st_size > 0:
        return ("skipped", dest_path, None)

    session = get_image_session()
    tmp_path = dest_path.parent / f".{dest_path.name}.part"
    try:
        with request_with_retry(session, item["image_url"], timeout=45, stream=True) as resp:
            content_type = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            real_ext = CONTENT_TYPE_TO_EXT.get(content_type)
            if real_ext and dest_path.suffix.lower() != real_ext:
                if not (dest_path.suffix.lower() == ".jpeg" and real_ext == ".jpg"):
                    dest_path = dest_path.with_suffix(real_ext)
                    tmp_path = dest_path.parent / f".{dest_path.name}.part"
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
        return ("error", None, f"{item['image_url']} -> {exc}")


def load_manifest(manifest_path: Path) -> dict[str, dict[str, Any]]:
    """Carga manifest.json existente indexado por image_url."""
    if not manifest_path.exists():
        return {}
    try:
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
        entries = raw.get("items", []) if isinstance(raw, dict) else raw
        result: dict[str, dict[str, Any]] = {}
        for entry in entries:
            if isinstance(entry, dict) and entry.get("image_url"):
                result[entry["image_url"]] = entry
        return result
    except Exception as exc:
        print(f"[aviso] No se pudo leer {manifest_path}: {exc}", file=sys.stderr)
        return {}


def save_manifest(manifest_path: Path, entries_by_url: dict[str, dict[str, Any]], layout: str) -> None:
    """Guarda manifest.json de forma atómica."""
    items_list = sorted(
        entries_by_url.values(),
        key=lambda e: (
            int(e.get("year") or 0),
            str(e.get("category") or ""),
            str(e.get("line") or "").lower(),
            int(e.get("index_in_line") or 0),
            str(e.get("title") or "").lower(),
        ),
    )
    payload = {
        "source": "https://www.lookinbratz.com/database/bratz",
        "layout": layout,
        "count": len(items_list),
        "items": items_list,
    }
    tmp_path = manifest_path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp_path, manifest_path)


def remove_empty_dirs(root: Path) -> None:
    """Elimina subcarpetas vacías tras reorganizar archivos."""
    for dirpath, _, _ in os.walk(root, topdown=False):
        p = Path(dirpath)
        if p == root:
            continue
        try:
            if not any(p.iterdir()):
                p.rmdir()
        except OSError:
            pass


def run_organize(
    source_dir: Path,
    target_layout: str,
    *,
    dest_dir: Path | None = None,
    copy_files: bool = False,
    dry_run: bool = False,
) -> int:
    """Reorganiza offline los archivos ya descargados usando manifest.json."""
    manifest_path = source_dir / MANIFEST_FILENAME
    if not manifest_path.exists():
        print(
            f"Error: no existe {manifest_path}. Descarga primero las imágenes con este script.",
            file=sys.stderr,
        )
        return 1

    entries_by_url = load_manifest(manifest_path)
    if not entries_by_url:
        print("El manifest.json está vacío; no hay archivos para organizar.")
        return 0

    target_root = dest_dir if dest_dir is not None else source_dir
    used_paths: set[str] = set()
    plan: list[tuple[str, Path, Path, Path]] = []
    missing = 0

    ordered_urls = sorted(
        entries_by_url.keys(),
        key=lambda u: (
            int(entries_by_url[u].get("year") or 0),
            str(entries_by_url[u].get("category") or ""),
            str(entries_by_url[u].get("line") or "").lower(),
            int(entries_by_url[u].get("index_in_line") or 0),
            str(entries_by_url[u].get("title") or "").lower(),
        ),
    )

    for url in ordered_urls:
        entry = entries_by_url[url]
        cur_rel = entry.get("current_path")
        if not cur_rel:
            missing += 1
            continue
        src_file = source_dir / cur_rel
        if not src_file.exists():
            missing += 1
            continue

        item_for_path = dict(entry)
        item_for_path["ext"] = src_file.suffix.lower() or entry.get("ext") or ".jpg"
        new_rel = compute_relative_path(item_for_path, target_layout, used_paths)
        dst_file = target_root / new_rel
        plan.append((url, src_file, dst_file, new_rel))

    action_label = "Copiar" if copy_files else "Mover"
    print(f"Organizando {len(plan)} archivos -> layout '{target_layout}' ({action_label}) en {target_root.resolve()}")
    if missing:
        print(f"  [aviso] {missing} entradas del manifest no existen en disco y se omitirán.")

    if dry_run:
        for _, src_f, dst_f, new_rel in plan[:30]:
            print(f"  {src_f.relative_to(source_dir)}  ->  {new_rel}")
        if len(plan) > 30:
            print(f"  ... y {len(plan) - 30} archivos más.")
        return 0

    target_root.mkdir(parents=True, exist_ok=True)
    moved = 0
    unchanged = 0
    new_manifest_entries: dict[str, dict[str, Any]] = {}

    for url, src_f, dst_f, new_rel in plan:
        dst_f.parent.mkdir(parents=True, exist_ok=True)
        if src_f.resolve() == dst_f.resolve():
            unchanged += 1
        elif copy_files:
            shutil.copy2(src_f, dst_f)
            moved += 1
        else:
            shutil.move(str(src_f), str(dst_f))
            moved += 1

        updated = dict(entries_by_url[url])
        updated["current_path"] = new_rel.as_posix()
        new_manifest_entries[url] = updated

    if not copy_files and target_root.resolve() == source_dir.resolve():
        remove_empty_dirs(source_dir)
        # Conservar también entradas faltantes sin alterarlas por si vuelven a aparecer
        for url, entry in entries_by_url.items():
            if url not in new_manifest_entries:
                new_manifest_entries[url] = entry
        save_manifest(manifest_path, new_manifest_entries, target_layout)
    else:
        save_manifest(target_root / MANIFEST_FILENAME, new_manifest_entries, target_layout)

    print("\n--- Resumen de organización ---")
    print(f"Carpeta destino : {target_root.resolve()}")
    print(f"Layout          : {target_layout}")
    print(f"Procesados      : {moved}")
    print(f"Sin cambios     : {unchanged}")
    print(f"No encontrados  : {missing}")
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Descarga imágenes en máxima calidad desde https://www.lookinbratz.com/database/bratz "
            "(2001–2026). Por defecto descarga en plano y guarda manifest.json para organizarlas luego."
        )
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help=f"Carpeta de salida (por defecto: {DEFAULT_OUTPUT_DIR})",
    )
    parser.add_argument(
        "--layout",
        choices=("flat", "year-category-line", "year-line", "line"),
        default="flat",
        help="Estructura al descargar: 'flat' (en plano, por defecto) o en carpetas.",
    )
    parser.add_argument(
        "--organize",
        choices=("year-category-line", "year-line", "line", "flat"),
        default=None,
        help=(
            "Modo offline: reorganiza las imágenes ya descargadas en --output usando manifest.json "
            "sin volver a descargar nada."
        ),
    )
    parser.add_argument(
        "--dest",
        type=Path,
        default=None,
        help="Carpeta destino opcional para --organize (si se omite, reorganiza dentro de --output).",
    )
    parser.add_argument(
        "--copy",
        action="store_true",
        help="Con --organize, copiar archivos en lugar de moverlos.",
    )
    parser.add_argument(
        "--years",
        default=None,
        help="Filtrar años o rangos (ej: '2001', '2001-2005', '2001,2004,2024-2026'). Por defecto: todos.",
    )
    parser.add_argument(
        "--categories",
        default=None,
        help="Filtrar categorías separadas por comas (ej: 'dolls,playsets,fashion-packs'). Por defecto: todas.",
    )
    parser.add_argument(
        "--only-dolls",
        action="store_true",
        help="Atajo equivalente a --categories dolls.",
    )
    parser.add_argument(
        "--filter",
        dest="text_filter",
        default=None,
        help="Filtrar por texto en el nombre de la línea o de la imagen (sin distinguir mayúsculas).",
    )
    parser.add_argument(
        "--include-banners",
        action="store_true",
        help="Incluir también banners de cabecera y logos de índice de cada página.",
    )
    parser.add_argument(
        "--list-categories",
        action="store_true",
        help="Mostrar los años y categorías disponibles en Lookin' Bratz y salir.",
    )
    parser.add_argument(
        "--limit-pages",
        type=int,
        default=None,
        help="Limitar el número de páginas a analizar (útil para probar).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limitar el número total de imágenes a descargar (útil para probar).",
    )
    parser.add_argument(
        "-w",
        "--workers",
        type=int,
        default=8,
        help="Número de descargas simultáneas de imágenes (por defecto: 8).",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Sobrescribir imágenes ya descargadas.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Mostrar qué se descargaría u organizaría sin modificar archivos.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    # Modo organización offline
    if args.organize is not None:
        return run_organize(
            args.output,
            args.organize,
            dest_dir=args.dest,
            copy_files=args.copy,
            dry_run=args.dry_run,
        )

    try:
        selected_years = parse_years_spec(args.years)
    except ValueError as exc:
        print(f"Error en --years: {exc}", file=sys.stderr)
        return 2

    selected_categories: set[str] | None = None
    if args.only_dolls:
        selected_categories = {"dolls"}
    elif args.categories:
        selected_categories = {c.strip().lower() for c in args.categories.split(",") if c.strip()}

    print(f"Descubriendo páginas de la base de datos desde {SITEMAP_URL} ...")
    try:
        pages = discover_database_pages()
    except Exception as exc:
        print(f"Error al leer sitemap.xml: {exc}", file=sys.stderr)
        return 1

    if args.list_categories:
        years_all = sorted({p["year"] for p in pages})
        cat_counts: dict[str, int] = {}
        for p in pages:
            cat_counts[p["category"]] = cat_counts.get(p["category"], 0) + 1
        print(f"Total páginas de categorías: {len(pages)}")
        print(f"Años ({len(years_all)}): {', '.join(map(str, years_all))}")
        print("Categorías disponibles:")
        for cat, cnt in sorted(cat_counts.items(), key=lambda x: (-x[1], x[0])):
            print(f"  - {cat} ({cnt} años)")
        return 0

    if selected_years is not None:
        pages = [p for p in pages if p["year"] in selected_years]
    if selected_categories is not None:
        pages = [p for p in pages if p["category"] in selected_categories]
    if args.limit_pages is not None:
        pages = pages[: max(0, args.limit_pages)]

    if not pages:
        print("No se encontraron páginas con los filtros de años/categorías indicados.")
        return 0

    print(f"Analizando {len(pages)} páginas de Lookin' Bratz...")
    all_items: list[dict[str, Any]] = []
    page_errors: list[str] = []

    with ThreadPoolExecutor(max_workers=max(1, min(args.workers, 4))) as ex:
        future_map = {
            ex.submit(parse_lookinbratz_page, p, include_banners=args.include_banners): p
            for p in pages
        }
        done_pages = 0
        for fut in as_completed(future_map):
            page = future_map[fut]
            done_pages += 1
            try:
                page_items = fut.result()
                all_items.extend(page_items)
            except Exception as exc:
                page_errors.append(f"[{page['url']}] {exc}")
            if done_pages % 25 == 0 or done_pages == len(pages):
                print(f"  Páginas analizadas: {done_pages}/{len(pages)} ({len(all_items)} imágenes encontradas)")

    # Orden estable por año, categoría, línea e índice
    all_items.sort(
        key=lambda e: (
            e["year"],
            e["category"],
            e["line"].lower(),
            e["index_in_line"],
            e["title"].lower(),
        )
    )

    if args.text_filter:
        needle = args.text_filter.lower()
        all_items = [
            it
            for it in all_items
            if needle in it["line"].lower() or needle in it["title"].lower()
        ]

    if args.limit is not None:
        all_items = all_items[: max(0, args.limit)]

    if not all_items:
        print("No se encontraron imágenes con los filtros indicados.")
        return 0

    used_paths: set[str] = set()
    planned: list[tuple[dict[str, Any], Path]] = [
        (item, compute_relative_path(item, args.layout, used_paths))
        for item in all_items
    ]

    print(f"Total a procesar: {len(planned)} imágenes (layout: {args.layout}).")

    if args.dry_run:
        for idx, (item, rel_path) in enumerate(planned[:40], 1):
            print(f"[{idx:04d}/{len(planned):04d}] {rel_path}  ({item['year']} / {item['category']} / {item['line']})")
        if len(planned) > 40:
            print(f"... y {len(planned) - 40} imágenes más.")
        return 0

    args.output.mkdir(parents=True, exist_ok=True)
    manifest_path = args.output / MANIFEST_FILENAME
    manifest_entries = load_manifest(manifest_path)

    downloaded_total = 0
    skipped_total = 0
    renamed_total = 0
    errors: list[str] = list(page_errors)

    to_download: list[tuple[dict[str, Any], Path]] = []
    for item, rel_path in planned:
        if not args.overwrite:
            prev = manifest_entries.get(item["image_url"])
            if prev and prev.get("current_path"):
                prev_file = args.output / prev["current_path"]
                if prev_file.exists() and prev_file.stat().st_size > 0:
                    # Si el título/nombre corregido cambió (p. ej. tras arreglar apóstrofos),
                    # renombrar el archivo local sin volver a descargarlo.
                    target_rel = rel_path.with_suffix(prev_file.suffix.lower())
                    target_file = args.output / target_rel
                    final_rel = prev["current_path"]
                    if target_file.resolve() != prev_file.resolve() and not target_file.exists():
                        target_file.parent.mkdir(parents=True, exist_ok=True)
                        shutil.move(str(prev_file), str(target_file))
                        final_rel = target_rel.as_posix()
                        renamed_total += 1
                    manifest_entries[item["image_url"]] = {
                        "year": item["year"],
                        "category": item["category"],
                        "line": item["line"],
                        "title": item["title"],
                        "index_in_line": item["index_in_line"],
                        "ext": prev_file.suffix.lower(),
                        "page_url": item["page_url"],
                        "image_url": item["image_url"],
                        "current_path": final_rel,
                    }
                    skipped_total += 1
                    continue
        to_download.append((item, rel_path))

    if skipped_total:
        extra = f" ({renamed_total} renombradas con título completo)" if renamed_total else ""
        print(f"Omitiendo {skipped_total} imágenes ya descargadas en {MANIFEST_FILENAME}{extra}.")

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        future_map = {
            ex.submit(download_single_item, item, args.output, rel_path, overwrite=args.overwrite): (item, rel_path)
            for item, rel_path in to_download
        }
        done = skipped_total
        for fut in as_completed(future_map):
            done += 1
            item, _ = future_map[fut]
            status, final_path, err_msg = fut.result()
            if status == "downloaded":
                downloaded_total += 1
            elif status == "skipped":
                skipped_total += 1
            else:
                if err_msg:
                    errors.append(f"[{item['year']}/{item['category']}/{item['title']}] {err_msg}")

            if final_path is not None:
                rel_actual = final_path.relative_to(args.output).as_posix()
                manifest_entries[item["image_url"]] = {
                    "year": item["year"],
                    "category": item["category"],
                    "line": item["line"],
                    "title": item["title"],
                    "index_in_line": item["index_in_line"],
                    "ext": final_path.suffix.lower(),
                    "page_url": item["page_url"],
                    "image_url": item["image_url"],
                    "current_path": rel_actual,
                }

            if done % 50 == 0 or done == len(planned):
                print(
                    f"  Descarga: {done}/{len(planned)} "
                    f"({downloaded_total} descargadas, {skipped_total} omitidas, {len(errors)} errores)"
                )

    save_manifest(manifest_path, manifest_entries, args.layout)

    print("\n--- Resumen ---")
    print(f"Carpeta destino : {args.output.resolve()}")
    print(f"Layout          : {args.layout}")
    print(f"Manifest        : {manifest_path.resolve()} ({len(manifest_entries)} entradas)")
    print(f"Descargadas     : {downloaded_total}")
    print(f"Omitidas        : {skipped_total}")
    print(f"Errores         : {len(errors)}")

    if errors:
        print("\nDetalle de errores:", file=sys.stderr)
        for err in errors[:30]:
            print(f"  - {err}", file=sys.stderr)
        if len(errors) > 30:
            print(f"  ... y {len(errors) - 30} errores más.", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
