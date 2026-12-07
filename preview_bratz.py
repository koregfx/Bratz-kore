#!/usr/bin/env python3
"""
Genera un previsualizador HTML estático compilado con React + Vite (sin servidor)
con estética Bratz / Y2K para explorar tu colección de muñecas en `mis_bratz/`.

Características:
- Usa la aplicación React compilada en un único archivo (`viewer/dist/index.html`)
  para abrir `galeria.html` con doble clic (`file://`), sin servidor ni internet.
- Incluye Objetivos de Colección configurables (por personajes, por líneas,
  Collector, Colaboraciones o selección manual) con barra de progreso y desglose.
- Genera miniaturas WebP ligeras en `.bratz_thumbs/cards/` (incremental) para
  carga instantánea, manteniendo las fotos originales al abrir cada muñeca.
- Compatible con carpetas organizadas (`Por Personaje/` + `Por Linea/` con `.lnk`
  o symlinks) y también con carpetas planas descargadas con `download_bratz.py`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import webbrowser
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote

try:
    from PIL import Image, ImageOps
except ImportError:
    Image = None  # type: ignore[assignment]
    ImageOps = None  # type: ignore[assignment]

try:
    import organize_bratz  # type: ignore[import-not-found]
except ImportError:
    organize_bratz = None

SCRIPT_DIR = Path(__file__).resolve().parent
VIEWER_DIR = SCRIPT_DIR / "viewer"
COMPILED_TEMPLATE_PATH = VIEWER_DIR / "dist" / "index.html"

DEFAULT_SOURCE_DIR = Path("mis_bratz")
CHARACTERS_ROOT_NAME = "Por Personaje"
LINES_ROOT_NAME = "Por Linea"
THUMBS_CONTAINER_NAME = ".bratz_thumbs"
THUMBS_SUBDIR_NAME = "cards"
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}
CORE_CHARACTERS = ("Cloe", "Jade", "Sasha", "Yasmin")

HIDDEN_INTERNAL_TAGS = {
    "dnu",
    "no-notify",
    "f26",
    "s27",
    "f25",
    "s26",
    "f24",
    "s25",
}


def natural_sort_key(text: str) -> list[int | str]:
    """Orden natural para nombres como 01_foto.jpg, 02_foto.jpg, 10_foto.jpg."""
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", text)]


def to_relative_url(target: Path, base_dir: Path) -> str:
    """Convierte una ruta local en una URL relativa POSIX codificada para HTML (`file://`)."""
    rel = os.path.relpath(target.resolve(), start=base_dir.resolve())
    posix = rel.replace(os.sep, "/")
    return "/".join(quote(segment, safe="-_.~") for segment in posix.split("/"))


def to_display_path(target: Path, base_dir: Path) -> str:
    """Ruta relativa legible para mostrar al usuario."""
    rel = os.path.relpath(target.resolve(), start=base_dir.resolve())
    return rel.replace(os.sep, "/")


def is_product_dir(path: Path) -> bool:
    """Detecta si una carpeta contiene un producto (info.json o imágenes directas)."""
    if not path.is_dir() or path.is_symlink():
        return False
    if path.name.startswith(".") or path.name in {CHARACTERS_ROOT_NAME, LINES_ROOT_NAME}:
        return False
    if (path / "info.json").is_file():
        return True
    try:
        for entry in path.iterdir():
            if entry.is_file() and entry.suffix.lower() in IMAGE_EXTS:
                return True
    except OSError:
        return False
    return False


def load_metadata(product_dir: Path) -> dict[str, Any]:
    info_path = product_dir / "info.json"
    if info_path.is_file():
        try:
            data = json.loads(info_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except (OSError, json.JSONDecodeError):
            pass
    return {}


def build_line_lookup(source_dir: Path) -> dict[str, str]:
    """
    Mapea nombre de carpeta de producto -> nombre de línea leyendo `Por Linea/`.
    Soporta accesos directos `.lnk` de Windows, enlaces simbólicos y subcarpetas.
    """
    lookup: dict[str, str] = {}
    lines_root = source_dir / LINES_ROOT_NAME
    if not lines_root.is_dir():
        return lookup

    for line_dir in sorted(lines_root.iterdir(), key=lambda p: p.name.lower()):
        if not line_dir.is_dir() or line_dir.name.startswith("."):
            continue
        for entry in line_dir.iterdir():
            if entry.name.startswith("."):
                continue
            product_name = entry.stem if entry.suffix.lower() == ".lnk" else entry.name
            lookup[product_name] = line_dir.name
            lookup[product_name.lower()] = line_dir.name
    return lookup


def discover_dolls(source_dir: Path) -> list[dict[str, Any]]:
    """Descubre todas las muñecas/productos en `source_dir` con personaje, línea e imágenes."""
    line_lookup = build_line_lookup(source_dir)
    # Clave de deduplicación por nombre de carpeta en minúsculas; prioriza Por Personaje/
    found_by_name: dict[str, tuple[Path, str | None]] = {}

    # 1. Estructura organizada: Por Personaje/<Personaje>/<Producto>
    chars_root = source_dir / CHARACTERS_ROOT_NAME
    if chars_root.is_dir():
        for char_dir in sorted(chars_root.iterdir(), key=lambda p: p.name.lower()):
            if not char_dir.is_dir() or char_dir.is_symlink() or char_dir.name.startswith("."):
                continue
            for entry in sorted(char_dir.iterdir(), key=lambda p: p.name.lower()):
                if is_product_dir(entry):
                    found_by_name[entry.name.lower()] = (entry, char_dir.name)
                elif entry.is_dir() and not entry.is_symlink() and not entry.name.startswith("."):
                    for nested in sorted(entry.iterdir(), key=lambda p: p.name.lower()):
                        if is_product_dir(nested):
                            found_by_name[nested.name.lower()] = (nested, entry.name)

    # 2. Carpetas planas en la raíz de source_dir (y subcarpetas de fuente como mattel/ o archive/)
    for entry in sorted(source_dir.iterdir(), key=lambda p: p.name.lower()):
        if is_product_dir(entry):
            key = entry.name.lower()
            if key not in found_by_name:
                found_by_name[key] = (entry, None)
        elif (
            entry.is_dir()
            and not entry.is_symlink()
            and not entry.name.startswith(".")
            and entry.name not in {CHARACTERS_ROOT_NAME, LINES_ROOT_NAME, "descatalogados"}
        ):
            for nested in sorted(entry.iterdir(), key=lambda p: p.name.lower()):
                if is_product_dir(nested):
                    key = f"{entry.name.lower()}::{nested.name.lower()}"
                    if key not in found_by_name:
                        found_by_name[key] = (nested, None)

    dolls_by_id: dict[str, dict[str, Any]] = {}
    for product_dir, folder_character in found_by_name.values():
        images = sorted(
            (p for p in product_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS),
            key=lambda p: natural_sort_key(p.name),
        )
        if not images:
            continue

        meta = load_metadata(product_dir)
        title = str(meta.get("title") or product_dir.name).strip()

        source_str = str(meta.get("source") or "").strip()
        url_str = str(meta.get("url") or "").strip()
        is_mh = (
            "monster" in title.lower()
            or "mh-merch" in source_str.lower()
            or "creations" in source_str.lower()
            or "mattel.com" in url_str.lower()
            or "mh-merch.com" in url_str.lower()
            or "monster_high" in str(product_dir).lower()
        )
        brand = str(meta.get("brand") or ("Monster High" if is_mh else "Bratz")).strip()

        if folder_character:
            character = folder_character
        elif meta.get("character"):
            character = str(meta["character"]).strip()
        elif not is_mh and organize_bratz is not None:
            character = organize_bratz.detect_character(product_dir.name, meta)
        else:
            character = "Skullector" if "skullector" in title.lower() else "Sin Clasificar"

        line = line_lookup.get(product_dir.name) or line_lookup.get(product_dir.name.lower())
        if not line:
            if meta.get("series"):
                line = str(meta["series"]).strip()
            elif not is_mh and organize_bratz is not None:
                line = organize_bratz.detect_line(product_dir.name, meta)
            else:
                line = "Mattel Creations" if "creations" in source_str.lower() else "Otras Lineas"

        raw_release = str(
            meta.get("release_date")
            or (str(meta.get("published_at") or "")[:10] if meta.get("published_at") else "")
            or ""
        ).strip()
        raw_year = meta.get("year")
        year_int: int | None = None
        if isinstance(raw_year, int):
            year_int = raw_year
        elif isinstance(raw_year, str) and raw_year.strip().isdigit():
            year_int = int(raw_year.strip())
        elif raw_release and len(raw_release) >= 4 and raw_release[:4].isdigit():
            year_int = int(raw_release[:4])

        release_date = raw_release or (str(year_int) if year_int else None)
        generation = str(meta.get("generation") or "").strip() or (
            "Collector" if (is_mh and "skullector" in title.lower()) else ""
        )

        raw_tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
        clean_tags: list[str] = []
        badges: list[str] = []
        seen_badges: set[str] = set()
        for raw_tag in raw_tags:
            tag_str = str(raw_tag).strip()
            if not tag_str:
                continue
            low = tag_str.lower()
            clean_tags.append(tag_str)
            if low == "collector":
                label = "Collector"
            elif low in {"badge:exclusive", "exclusive"}:
                label = "Exclusive"
            elif low in {"badge:preorder", "preorder"}:
                label = "Preorder"
            elif low in {"flag: new", "new"}:
                label = "New"
            elif low == "sale":
                label = "Sale"
            elif low in HIDDEN_INTERNAL_TAGS or ":" in tag_str:
                label = ""
            else:
                label = tag_str
            if label and label.lower() not in seen_badges:
                seen_badges.add(label.lower())
                badges.append(label)

        if "collector" in title.lower() and "collector" not in seen_badges:
            seen_badges.add("collector")
            badges.insert(0, "Collector")

        product_type_raw = str(meta.get("product_type") or "").strip()
        product_type = normalize_product_type(product_type_raw, title)

        stable_id = str(meta.get("slug") or meta.get("handle") or product_dir.name).strip().lower()
        doll_record = {
            "id": stable_id,
            "folder_path": product_dir,
            "folder_name": product_dir.name,
            "title": title,
            "brand": brand,
            "character": character,
            "line": line,
            "product_type": product_type,
            "year": year_int,
            "release_date": release_date,
            "generation": generation,
            "source": source_str,
            "badges": badges,
            "tags": clean_tags,
            "url": url_str,
            "shopify_id": meta.get("id"),
            "image_paths": images,
            "_organized": folder_character is not None,
        }
        existing = dolls_by_id.get(stable_id)
        if existing is None or (
            (doll_record["_organized"] and not existing["_organized"])
            or (
                doll_record["_organized"] == existing["_organized"]
                and len(images) > len(existing["image_paths"])
            )
        ):
            dolls_by_id[stable_id] = doll_record

    dolls = list(dolls_by_id.values())
    dolls.sort(key=lambda d: d["title"].lower())
    return dolls


def normalize_product_type(raw: str, title: str) -> str:
    low = raw.lower()
    title_low = title.lower()
    if low == "fashion doll":
        return "Fashion Doll"
    if low == "doll":
        if "collector" in title_low:
            return "Collector Doll"
        return "Doll"
    if low == "plush":
        return "Plush"
    if low == "doll accessory":
        return "Accesorio"
    if low == "mini":
        return "Mini"
    return raw.title() if raw else "Doll"


def generate_thumbnail(src_path: Path, thumbs_dir: Path, max_size: int) -> Path | None:
    """Genera (o reutiliza) una miniatura WebP ligera para una imagen de portada."""
    if Image is None or ImageOps is None:
        return None

    key = hashlib.sha1(str(src_path.resolve()).encode("utf-8")).hexdigest()[:16]
    dest_path = thumbs_dir / f"{key}_{max_size}.webp"

    try:
        if dest_path.is_file() and dest_path.stat().st_mtime >= src_path.stat().st_mtime:
            return dest_path

        with Image.open(src_path) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                rgba = im.convert("RGBA")
                bg = Image.new("RGB", rgba.size, (255, 255, 255))
                bg.paste(rgba, mask=rgba.split()[-1])
                im = bg
            elif im.mode != "RGB":
                im = im.convert("RGB")

            resampling = getattr(Image, "Resampling", Image)
            lanczos = getattr(resampling, "LANCZOS", getattr(Image, "BICUBIC", 3))
            im.thumbnail((max_size, max_size), lanczos)
            dest_path.parent.mkdir(parents=True, exist_ok=True)
            im.save(dest_path, format="WEBP", quality=84, method=4)
        return dest_path
    except Exception:
        return None


def build_thumbnails(
    dolls: list[dict[str, Any]],
    thumbs_dir: Path,
    max_size: int,
    workers: int = 8,
) -> dict[str, Path]:
    """Genera miniaturas en paralelo para las portadas (y 2ª imagen para hover)."""
    if Image is None:
        return {}

    thumbs_dir.mkdir(parents=True, exist_ok=True)
    tasks: dict[str, Path] = {}
    for doll in dolls:
        cover = doll["image_paths"][0]
        tasks[f"{doll['id']}::0"] = cover
        if len(doll["image_paths"]) > 1:
            tasks[f"{doll['id']}::1"] = doll["image_paths"][1]

    results: dict[str, Path] = {}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        future_map = {
            pool.submit(generate_thumbnail, src, thumbs_dir, max_size): key
            for key, src in tasks.items()
        }
        for future in as_completed(future_map):
            key = future_map[future]
            thumb_path = future.result()
            if thumb_path is not None:
                results[key] = thumb_path
    return results


def build_catalog_payload(
    dolls: list[dict[str, Any]],
    output_dir: Path,
    thumb_map: dict[str, Path],
    title: str,
) -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    total_images = 0
    for doll in dolls:
        img_paths: list[Path] = doll["image_paths"]
        total_images += len(img_paths)

        cover_thumb_path = thumb_map.get(f"{doll['id']}::0", img_paths[0])
        hover_thumb_path = thumb_map.get(f"{doll['id']}::1")

        images_payload = [
            {
                "src": to_relative_url(img, output_dir),
                "name": img.name,
            }
            for img in img_paths
        ]

        item_obj: dict[str, Any] = {
            "id": doll["id"],
            "title": doll["title"],
            "brand": doll.get("brand") or "Bratz",
            "character": doll["character"],
            "line": doll["line"],
            "type": doll["product_type"],
            "year": doll.get("year"),
            "releaseDate": doll.get("release_date"),
            "badges": doll["badges"],
            "tags": doll["tags"],
            "url": doll["url"],
            "folder": to_display_path(doll["folder_path"], output_dir),
            "cover": to_relative_url(cover_thumb_path, output_dir),
            "hover": to_relative_url(hover_thumb_path, output_dir) if hover_thumb_path else "",
            "count": len(img_paths),
            "images": images_payload,
        }
        if doll.get("generation"):
            item_obj["generation"] = doll["generation"]
        if doll.get("source"):
            item_obj["source"] = doll["source"]
        items.append(item_obj)

    brands = sorted({str(it.get("brand") or "") for it in items if it.get("brand")})
    return {
        "title": title,
        "generatedAt": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "brands": brands,
        "coreCharacters": list(CORE_CHARACTERS),
        "totalDolls": len(items),
        "totalImages": total_images,
        "items": items,
    }


def escape_html_attr(value: str) -> str:
    return (
        value.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def find_node_bin_dir() -> str | None:
    """Encuentra el directorio de Node/npm en PATH o en ~/.nvm/versions/node."""
    npm_path = shutil.which("npm")
    if npm_path:
        return str(Path(npm_path).resolve().parent)

    nvm_root = Path.home() / ".nvm" / "versions" / "node"
    if nvm_root.is_dir():
        versions = sorted(nvm_root.iterdir(), key=lambda p: natural_sort_key(p.name), reverse=True)
        for ver_dir in versions:
            bin_dir = ver_dir / "bin"
            if (bin_dir / "npm").is_file():
                return str(bin_dir)
    return None


def build_react_viewer() -> None:
    """Compila el proyecto React (`viewer/`) en un único HTML autocontenido."""
    if not (VIEWER_DIR / "package.json").is_file():
        raise RuntimeError(f"No se encontró el proyecto React en '{VIEWER_DIR}'.")

    env = os.environ.copy()
    node_bin = find_node_bin_dir()
    if node_bin:
        env["PATH"] = f"{node_bin}{os.pathsep}{env.get('PATH', '')}"

    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    print(f"Compilando aplicación React en {VIEWER_DIR} ...")
    subprocess.run([npm_cmd, "run", "build"], cwd=str(VIEWER_DIR), env=env, check=True)


CATALOG_TAG_PLACEHOLDER = '<script type="application/json" id="catalog-data">__CATALOG_JSON__</script>'


def load_compiled_template(force_rebuild: bool = False) -> str:
    if force_rebuild or not COMPILED_TEMPLATE_PATH.is_file():
        build_react_viewer()

    if not COMPILED_TEMPLATE_PATH.is_file():
        raise RuntimeError(
            f"No existe la plantilla React compilada en '{COMPILED_TEMPLATE_PATH}'. "
            "Ejecuta `npm run build` dentro de `viewer/` o usa `--rebuild`."
        )

    template = COMPILED_TEMPLATE_PATH.read_text(encoding="utf-8")
    if CATALOG_TAG_PLACEHOLDER not in template:
        raise RuntimeError(
            f"La plantilla '{COMPILED_TEMPLATE_PATH}' no contiene el marcador de catálogo esperado."
        )
    return template


def render_html(payload: dict[str, Any], template_html: str) -> str:
    """Inyecta el catálogo JSON de forma segura dentro de la plantilla React compilada."""
    safe_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page_title = payload["title"]
    catalog_tag = f'<script type="application/json" id="catalog-data">{safe_json}</script>'
    return template_html.replace("__PAGE_TITLE__", escape_html_attr(page_title)).replace(
        CATALOG_TAG_PLACEHOLDER, catalog_tag, 1
    )


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Genera el previsualizador React compilado (estilo Bratz / Y2K) para tu colección."
    )
    parser.add_argument(
        "source",
        nargs="?",
        default=str(DEFAULT_SOURCE_DIR),
        help="Carpeta raíz de la colección (por defecto: mis_bratz)",
    )
    parser.add_argument(
        "-o",
        "--output",
        default=None,
        help="Ruta del archivo HTML a generar (por defecto: <source>/galeria.html)",
    )
    parser.add_argument(
        "--title",
        default="BRATZ ARCHIVE",
        help="Título principal mostrado en la galería",
    )
    parser.add_argument(
        "--no-thumbs",
        action="store_true",
        help="No generar miniaturas WebP (usa las imágenes originales directamente)",
    )
    parser.add_argument(
        "--thumb-size",
        type=int,
        default=520,
        help="Tamaño máximo en píxeles de las miniaturas de portada (por defecto: 520)",
    )
    parser.add_argument(
        "--rebuild",
        action="store_true",
        help="Recompilar la app React (`viewer/`) antes de generar el HTML final",
    )
    parser.add_argument(
        "--open",
        action="store_true",
        help="Abrir el archivo HTML generado en el navegador al terminar",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv or sys.argv[1:])
    source_dir = Path(args.source).resolve()

    if not source_dir.is_dir():
        print(f"Error: no existe la carpeta '{source_dir}'.", file=sys.stderr)
        return 1

    try:
        template_html = load_compiled_template(force_rebuild=args.rebuild)
    except Exception as exc:
        print(f"Error cargando la plantilla React: {exc}", file=sys.stderr)
        return 1

    output_html = Path(args.output).resolve() if args.output else (source_dir / "galeria.html")
    output_html.parent.mkdir(parents=True, exist_ok=True)

    dolls = discover_dolls(source_dir)
    if not dolls:
        print(f"No se encontraron carpetas de muñecas con imágenes en '{source_dir}'.", file=sys.stderr)
        return 1

    thumb_map: dict[str, Path] = {}
    if not args.no_thumbs:
        if Image is None:
            print("Aviso: Pillow no está instalado; se usarán las imágenes originales sin miniaturas.")
        else:
            # Nesting en .bratz_thumbs/cards/ garantiza que organize_bratz.is_product_dir() lo ignore
            thumbs_dir = output_html.parent / THUMBS_CONTAINER_NAME / THUMBS_SUBDIR_NAME
            print(f"Generando/actualizando miniaturas en {thumbs_dir} ...")
            thumb_map = build_thumbnails(dolls, thumbs_dir, max_size=max(160, args.thumb_size))

    payload = build_catalog_payload(dolls, output_html.parent, thumb_map, title=args.title)
    html_text = render_html(payload, template_html)
    output_html.write_text(html_text, encoding="utf-8")

    chars = len({d["character"] for d in dolls})
    lines = len({d["line"] for d in dolls})
    size_kb = output_html.stat().st_size / 1024
    print(
        f"✓ Previsualizador React generado: {output_html} ({size_kb:.1f} KB)\n"
        f"  {payload['totalDolls']} productos · {payload['totalImages']} fotos · "
        f"{chars} personajes · {lines} líneas"
    )
    if thumb_map:
        print(f"  {len(thumb_map)} miniaturas WebP listas para carga instantánea.")

    if args.open:
        webbrowser.open(output_html.as_uri())

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
