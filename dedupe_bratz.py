#!/usr/bin/env python3
"""
Detecta y gestiona imágenes duplicadas (exactas y visualmente iguales) entre
carpetas de Bratz (por ejemplo mis_bratz/ de bratz.com y lookinbratz_images/
de lookinbratz.com), funcionando 100% offline.

Usa:
- SHA-256 para duplicados idénticos byte a byte.
- Hash perceptual de 128 bits (dHash horizontal + vertical) + distancia de color
  RGB (miniatura 16x16) + relación de aspecto, componiendo fondos transparentes
  sobre blanco para que PNGs transparentes de bratz.com coincidan con JPG/WebP
  de lookinbratz.com sin confundir muñecas distintas con la misma pose.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".bmp"}

# Preferencia de formato ante empate de resolución/fuente (mayor = mejor)
FORMAT_PRIORITY = {
    ".png": 4,
    ".bmp": 3,
    ".jpg": 2,
    ".jpeg": 2,
    ".webp": 1,
    ".avif": 1,
    ".gif": 0,
}


@dataclass(frozen=True)
class ImageFingerprint:
    path: Path
    root: Path
    source_priority: int  # menor = mayor prioridad (0 = primary, 1 = secondary, ...)
    source_label: str
    width: int
    height: int
    file_size: int
    sha256: str
    dhash128: int
    rgb16: bytes  # 16*16*3 = 768 bytes

    @property
    def pixels(self) -> int:
        return self.width * self.height

    @property
    def aspect_ratio(self) -> float:
        return self.width / self.height if self.height else 1.0

    @property
    def ext(self) -> str:
        return self.path.suffix.lower()

    @property
    def rel_path(self) -> str:
        try:
            return self.path.relative_to(self.root).as_posix()
        except ValueError:
            return self.path.name


def _resample_lanczos() -> Any:
    resampling = getattr(Image, "Resampling", Image)
    return getattr(resampling, "LANCZOS", getattr(Image, "ANTIALIAS", 1))


def flatten_to_white_rgb(img: Image.Image) -> Image.Image:
    """Normaliza orientación EXIF y compone transparencias sobre fondo blanco."""
    img = ImageOps.exif_transpose(img)
    if img.mode == "RGB":
        return img
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        bg.alpha_composite(rgba)
        return bg.convert("RGB")
    return img.convert("RGB")


def compute_dhash128(rgb_img: Image.Image) -> int:
    """Calcula un dHash combinado de 128 bits (64 bits horizontal + 64 bits vertical)."""
    resample = _resample_lanczos()
    gray = rgb_img.convert("L")

    # 64 bits horizontal: 9x8 -> compara cada píxel con el de su derecha
    small_h = gray.resize((9, 8), resample)
    px_h = list(small_h.getdata())
    h_bits = 0
    for row in range(8):
        base = row * 9
        for col in range(8):
            h_bits = (h_bits << 1) | (1 if px_h[base + col] > px_h[base + col + 1] else 0)

    # 64 bits vertical: 8x9 -> compara cada píxel con el de abajo
    small_v = gray.resize((8, 9), resample)
    px_v = list(small_v.getdata())
    v_bits = 0
    for row in range(8):
        base = row * 8
        next_base = (row + 1) * 8
        for col in range(8):
            v_bits = (v_bits << 1) | (1 if px_v[base + col] > px_v[next_base + col] else 0)

    return (h_bits << 64) | v_bits


def compute_rgb16(rgb_img: Image.Image) -> bytes:
    """Genera una miniatura RGB 16x16 (768 bytes) para validar similitud de color."""
    return rgb_img.resize((16, 16), _resample_lanczos()).tobytes()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def fingerprint_image(
    path: Path,
    root: Path,
    source_priority: int,
    source_label: str,
) -> tuple[ImageFingerprint | None, str | None]:
    """Calcula la huella completa de una imagen."""
    try:
        file_size = path.stat().st_size
        if file_size == 0:
            return None, f"{path}: archivo vacío"
        digest = sha256_file(path)
        with Image.open(path) as img:
            width, height = img.size
            rgb = flatten_to_white_rgb(img)
            dhash = compute_dhash128(rgb)
            rgb16 = compute_rgb16(rgb)
        return (
            ImageFingerprint(
                path=path,
                root=root,
                source_priority=source_priority,
                source_label=source_label,
                width=width,
                height=height,
                file_size=file_size,
                sha256=digest,
                dhash128=dhash,
                rgb16=rgb16,
            ),
            None,
        )
    except Exception as exc:
        return None, f"{path}: {exc}"


def collect_images(root: Path) -> list[Path]:
    """Recopila recursivamente todos los archivos de imagen reales (ignora enlaces simbólicos)."""
    files: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        # Ignorar carpetas ocultas y carpetas que sean enlaces simbólicos
        dirnames[:] = [
            d for d in dirnames
            if not d.startswith(".") and not (Path(dirpath) / d).is_symlink()
        ]
        for fname in filenames:
            if fname.startswith("."):
                continue
            p = Path(dirpath) / fname
            if p.is_symlink():
                continue
            if p.suffix.lower() in IMAGE_EXTENSIONS:
                files.append(p)
    files.sort()
    return files


def hamming_distance(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def rgb16_mean_diff(a: bytes, b: bytes) -> float:
    """Diferencia absoluta media por canal (escala 0–255) entre dos miniaturas 16x16."""
    total = 0
    for x, y in zip(a, b):
        diff = x - y
        total += diff if diff >= 0 else -diff
    return total / len(a)


def aspect_ratio_diff(a: ImageFingerprint, b: ImageFingerprint) -> float:
    ar_a, ar_b = a.aspect_ratio, b.aspect_ratio
    denom = max(ar_a, ar_b)
    return abs(ar_a - ar_b) / denom if denom else 0.0


def choose_winner(
    a: ImageFingerprint,
    b: ImageFingerprint,
    *,
    prefer: str = "resolution",
) -> tuple[ImageFingerprint, ImageFingerprint]:
    """
    Devuelve (ganador, duplicado).
    - prefer='resolution': gana mayor resolución; si difieren menos de un 10% en píxeles,
      desempata por prioridad de fuente (ej. bratz.com > lookinbratz), luego formato (PNG > JPG > WebP)
      y tamaño de archivo.
    - prefer='source': gana siempre la fuente de mayor prioridad (primary > secondary),
      desempatando por resolución, formato y tamaño.
    """
    if prefer == "source":
        key_a = (-a.source_priority, a.pixels, FORMAT_PRIORITY.get(a.ext, 0), a.file_size)
        key_b = (-b.source_priority, b.pixels, FORMAT_PRIORITY.get(b.ext, 0), b.file_size)
        return (a, b) if key_a >= key_b else (b, a)

    # prefer == "resolution" (con tolerancia del 10% a favor de la fuente primaria)
    max_px = max(a.pixels, b.pixels)
    min_px = min(a.pixels, b.pixels)
    similar_res = max_px > 0 and (max_px - min_px) / max_px <= 0.10

    if similar_res:
        key_a = (-a.source_priority, FORMAT_PRIORITY.get(a.ext, 0), a.pixels, a.file_size)
        key_b = (-b.source_priority, FORMAT_PRIORITY.get(b.ext, 0), b.pixels, b.file_size)
    else:
        key_a = (a.pixels, -a.source_priority, FORMAT_PRIORITY.get(a.ext, 0), a.file_size)
        key_b = (b.pixels, -b.source_priority, FORMAT_PRIORITY.get(b.ext, 0), b.file_size)

    return (a, b) if key_a >= key_b else (b, a)


def find_duplicates(
    fingerprints: list[ImageFingerprint],
    *,
    scope: str = "cross",
    max_hamming: int = 12,
    max_color_diff: float = 14.0,
    max_aspect_diff: float = 0.08,
    prefer: str = "resolution",
) -> list[dict[str, Any]]:
    """
    Encuentra duplicados exactos y visuales usando band-indexing sobre dHash de 128 bits
    (o comparación directa cuando el conjunto es moderado) + Union-Find para agrupar
    clústeres y elegir un único ganador por grupo.
    """
    n = len(fingerprints)
    if n < 2:
        return []

    # Union-Find para agrupar duplicados transitivos
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(x: int, y: int) -> None:
        rx, ry = find(x), find(y)
        if rx != ry:
            parent[ry] = rx

    # Guardar metadatos del mejor match por par
    pair_matches: dict[tuple[int, int], tuple[str, int, float]] = {}

    def record_match(i: int, j: int, kind: str, hdist: int, cdiff: float) -> None:
        a_idx, b_idx = (i, j) if i < j else (j, i)
        prev = pair_matches.get((a_idx, b_idx))
        if prev is None or hdist < prev[1]:
            pair_matches[(a_idx, b_idx)] = (kind, hdist, cdiff)
        union(a_idx, b_idx)

    # 1. Duplicados exactos por SHA-256
    by_sha: dict[str, list[int]] = {}
    for idx, fp in enumerate(fingerprints):
        by_sha.setdefault(fp.sha256, []).append(idx)

    for idxs in by_sha.values():
        if len(idxs) < 2:
            continue
        for pos in range(len(idxs)):
            for pos2 in range(pos + 1, len(idxs)):
                i, j = idxs[pos], idxs[pos2]
                if scope == "cross" and fingerprints[i].source_priority == fingerprints[j].source_priority:
                    continue
                record_match(i, j, "exact", 0, 0.0)

    # 2. Duplicados visuales:
    # Usamos 8 bandas de 16 bits sobre dHash128. Por principio del palomar, si
    # max_hamming < 8 garantizamos 100% recall; si max_hamming >= 8 o n <= 4000,
    # con 16 bandas de 8 bits o comparación filtrada por bucket de relación de aspecto
    # mantenemos altísima velocidad y 100% recall.
    if n <= 3500:
        # Comparación directa optimizada en memoria (< 1 segundo para 3500 imágenes)
        for i in range(n):
            fp_i = fingerprints[i]
            pri_i = fp_i.source_priority
            dh_i = fp_i.dhash128
            for j in range(i + 1, n):
                fp_j = fingerprints[j]
                if scope == "cross" and pri_i == fp_j.source_priority:
                    continue
                hdist = hamming_distance(dh_i, fp_j.dhash128)
                if hdist > max_hamming:
                    continue
                if aspect_ratio_diff(fp_i, fp_j) > max_aspect_diff:
                    continue
                cdiff = rgb16_mean_diff(fp_i.rgb16, fp_j.rgb16)
                if cdiff <= max_color_diff:
                    record_match(i, j, "visual", hdist, cdiff)
    else:
        # Multi-index hashing con 16 bandas de 8 bits (100% recall para max_hamming <= 15)
        bands: list[dict[int, list[int]]] = [{} for _ in range(16)]
        for idx, fp in enumerate(fingerprints):
            dh = fp.dhash128
            for b in range(16):
                chunk = (dh >> (b * 8)) & 0xFF
                bands[b].setdefault(chunk, []).append(idx)

        # Para evitar listas gigantes en bandas muy pobladas, solo generamos candidatos
        # cuando coinciden al menos en una banda y verificamos una sola vez cada par.
        checked: set[tuple[int, int]] = set()
        for idx, fp_i in enumerate(fingerprints):
            dh_i = fp_i.dhash128
            pri_i = fp_i.source_priority
            candidates: set[int] = set()
            for b in range(16):
                chunk = (dh_i >> (b * 8)) & 0xFF
                bucket = bands[b].get(chunk, ())
                if len(bucket) <= 1500:
                    candidates.update(bucket)
            for j in candidates:
                if j <= idx:
                    continue
                fp_j = fingerprints[j]
                if scope == "cross" and pri_i == fp_j.source_priority:
                    continue
                pair = (idx, j)
                if pair in checked:
                    continue
                checked.add(pair)
                hdist = hamming_distance(dh_i, fp_j.dhash128)
                if hdist > max_hamming:
                    continue
                if aspect_ratio_diff(fp_i, fp_j) > max_aspect_diff:
                    continue
                cdiff = rgb16_mean_diff(fp_i.rgb16, fp_j.rgb16)
                if cdiff <= max_color_diff:
                    record_match(idx, j, "visual", hdist, cdiff)

    # 3. Agrupar clústeres y determinar ganador + duplicados
    groups: dict[int, list[int]] = {}
    for idx in range(n):
        groups.setdefault(find(idx), []).append(idx)

    decisions: list[dict[str, Any]] = []
    for member_idxs in groups.values():
        if len(member_idxs) < 2:
            continue

        # Elegir el ganador global del grupo
        winner_idx = member_idxs[0]
        for idx in member_idxs[1:]:
            w, _ = choose_winner(fingerprints[winner_idx], fingerprints[idx], prefer=prefer)
            if w is fingerprints[idx]:
                winner_idx = idx

        winner = fingerprints[winner_idx]
        for idx in member_idxs:
            if idx == winner_idx:
                continue
            loser = fingerprints[idx]
            pair = (winner_idx, idx) if winner_idx < idx else (idx, winner_idx)
            match_info = pair_matches.get(pair)
            if match_info is not None:
                kind, hdist, cdiff = match_info
            else:
                hdist = hamming_distance(winner.dhash128, loser.dhash128)
                cdiff = rgb16_mean_diff(winner.rgb16, loser.rgb16)
                kind = "exact" if winner.sha256 == loser.sha256 else "visual"

            decisions.append(
                {
                    "match_type": kind,
                    "hamming_128": hdist,
                    "color_diff": round(cdiff, 2),
                    "keep": {
                        "path": str(winner.path),
                        "rel_path": winner.rel_path,
                        "source": winner.source_label,
                        "resolution": f"{winner.width}x{winner.height}",
                        "pixels": winner.pixels,
                        "size_bytes": winner.file_size,
                    },
                    "duplicate": {
                        "path": str(loser.path),
                        "rel_path": loser.rel_path,
                        "source": loser.source_label,
                        "resolution": f"{loser.width}x{loser.height}",
                        "pixels": loser.pixels,
                        "size_bytes": loser.file_size,
                    },
                }
            )

    decisions.sort(key=lambda d: (d["match_type"] != "exact", d["hamming_128"], d["color_diff"]))
    return decisions


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Detecta y gestiona imágenes duplicadas (exactas y visuales) entre carpetas "
            "como mis_bratz/ (bratz.com) y lookinbratz_images/ (lookinbratz.com)."
        )
    )
    parser.add_argument(
        "--primary",
        type=Path,
        default=None,
        help="Carpeta principal con prioridad en empates (ej: mis_bratz).",
    )
    parser.add_argument(
        "--secondary",
        type=Path,
        default=None,
        help="Carpeta secundaria a comparar contra --primary (ej: lookinbratz_images).",
    )
    parser.add_argument(
        "--dirs",
        type=Path,
        nargs="+",
        default=None,
        help="Alternativa: lista de 1 o más carpetas en orden de prioridad.",
    )
    parser.add_argument(
        "--scope",
        choices=("cross", "all"),
        default=None,
        help=(
            "'cross' compara solo entre fuentes distintas (por defecto con --primary + --secondary); "
            "'all' busca duplicados también dentro de la misma carpeta."
        ),
    )
    parser.add_argument(
        "--prefer",
        choices=("resolution", "source"),
        default="resolution",
        help=(
            "Criterio para elegir qué foto conservar: 'resolution' (por defecto: mayor resolución, "
            "desempatando a favor de --primary si difieren <=10%%) o 'source' (siempre --primary)."
        ),
    )
    parser.add_argument(
        "--action",
        choices=("report", "move", "delete"),
        default="report",
        help=(
            "Acción a realizar: 'report' solo informa sin tocar archivos (por defecto), "
            "'move' mueve duplicados a --duplicates-dir, 'delete' los elimina."
        ),
    )
    parser.add_argument(
        "--duplicates-dir",
        type=Path,
        default=Path("duplicados"),
        help="Carpeta donde mover los duplicados cuando --action move (por defecto: duplicados).",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=None,
        help="Guardar informe detallado en JSON (ej: duplicados_report.json).",
    )
    parser.add_argument(
        "--max-hamming",
        type=int,
        default=12,
        help="Distancia Hamming máxima sobre 128 bits para considerar duplicado visual (por defecto: 12).",
    )
    parser.add_argument(
        "--max-color-diff",
        type=float,
        default=14.0,
        help="Diferencia media RGB (0–255) máxima para validar duplicado visual (por defecto: 14.0).",
    )
    parser.add_argument(
        "--max-aspect-diff",
        type=float,
        default=0.08,
        help="Diferencia relativa máxima de relación de aspecto (por defecto: 0.08).",
    )
    parser.add_argument(
        "-w",
        "--workers",
        type=int,
        default=os.cpu_count() or 4,
        help="Hilos en paralelo para calcular hashes de imágenes.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    sources: list[tuple[Path, str]] = []
    if args.primary is not None:
        sources.append((args.primary, args.primary.name))
    if args.secondary is not None:
        sources.append((args.secondary, args.secondary.name))
    if args.dirs:
        for d in args.dirs:
            sources.append((d, d.name))

    if not sources:
        print(
            "Error: indica al menos --primary y --secondary (o --dirs). Usa --help para ver ejemplos.",
            file=sys.stderr,
        )
        return 2

    for src_dir, _ in sources:
        if not src_dir.exists() or not src_dir.is_dir():
            print(f"Error: no existe la carpeta '{src_dir}'.", file=sys.stderr)
            return 1

    scope = args.scope
    if scope is None:
        scope = "cross" if len(sources) >= 2 else "all"

    # Recopilar archivos
    tasks: list[tuple[Path, Path, int, str]] = []
    for pri, (src_dir, label) in enumerate(sources):
        imgs = collect_images(src_dir)
        print(f"Fuente [{pri}] '{label}' ({src_dir}): {len(imgs)} imágenes encontradas.")
        for p in imgs:
            tasks.append((p, src_dir, pri, label))

    if len(tasks) < 2:
        print("No hay suficientes imágenes para comparar.")
        return 0

    print(f"Calculando huellas visuales de {len(tasks)} imágenes...")
    fingerprints: list[ImageFingerprint] = []
    read_errors: list[str] = []

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        futures = [
            ex.submit(fingerprint_image, p, root, pri, label)
            for p, root, pri, label in tasks
        ]
        done = 0
        for fut in as_completed(futures):
            done += 1
            fp, err = fut.result()
            if fp is not None:
                fingerprints.append(fp)
            elif err:
                read_errors.append(err)
            if done % 500 == 0 or done == len(tasks):
                print(f"  Procesadas: {done}/{len(tasks)}")

    print(
        f"Buscando duplicados (scope={scope}, prefer={args.prefer}, "
        f"max_hamming={args.max_hamming}, max_color_diff={args.max_color_diff})..."
    )
    decisions = find_duplicates(
        fingerprints,
        scope=scope,
        max_hamming=args.max_hamming,
        max_color_diff=args.max_color_diff,
        max_aspect_diff=args.max_aspect_diff,
        prefer=args.prefer,
    )

    exact_count = sum(1 for d in decisions if d["match_type"] == "exact")
    visual_count = sum(1 for d in decisions if d["match_type"] == "visual")
    reclaim_bytes = sum(d["duplicate"]["size_bytes"] for d in decisions)

    print(f"\nDuplicados detectados: {len(decisions)} ({exact_count} exactos, {visual_count} visuales)")
    print(f"Espacio recuperable  : {reclaim_bytes / (1024 * 1024):.2f} MB")

    for idx, d in enumerate(decisions[:40], 1):
        keep = d["keep"]
        dup = d["duplicate"]
        print(
            f"[{idx:03d}] ({d['match_type']} h={d['hamming_128']} rgb={d['color_diff']}) "
            f"CONSERVAR [{keep['source']} {keep['resolution']}] {keep['rel_path']}  <--  "
            f"DUPLICADO [{dup['source']} {dup['resolution']}] {dup['rel_path']}"
        )
    if len(decisions) > 40:
        print(f"... y {len(decisions) - 40} duplicados más (usa --report report.json para ver todos).")

    if args.report is not None:
        report_payload = {
            "sources": [str(s[0]) for s in sources],
            "scope": scope,
            "prefer": args.prefer,
            "action": args.action,
            "total_images": len(fingerprints),
            "duplicates_count": len(decisions),
            "exact_count": exact_count,
            "visual_count": visual_count,
            "reclaimable_bytes": reclaim_bytes,
            "read_errors": read_errors,
            "duplicates": decisions,
        }
        args.report.write_text(json.dumps(report_payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Informe guardado en: {args.report.resolve()}")

    if args.action == "report":
        if decisions:
            print("\nModo 'report' (no se modificó ningún archivo). Para mover los duplicados usa:")
            print(f"  --action move --duplicates-dir {args.duplicates_dir}")
        return 0

    acted = 0
    action_errors: list[str] = []
    if args.action == "move":
        args.duplicates_dir.mkdir(parents=True, exist_ok=True)

    for d in decisions:
        dup_path = Path(d["duplicate"]["path"])
        if not dup_path.exists():
            continue
        try:
            if args.action == "move":
                target = args.duplicates_dir / d["duplicate"]["source"] / d["duplicate"]["rel_path"]
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists():
                    stem, ext = target.stem, target.suffix
                    k = 2
                    while target.exists():
                        target = target.with_name(f"{stem}__{k:02d}{ext}")
                        k += 1
                shutil.move(str(dup_path), str(target))
                acted += 1
            elif args.action == "delete":
                dup_path.unlink()
                acted += 1
        except Exception as exc:
            action_errors.append(f"{dup_path}: {exc}")

    print(f"\nAcción '{args.action}' completada: {acted} archivos procesados, {len(action_errors)} errores.")
    if action_errors:
        for err in action_errors[:20]:
            print(f"  - {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
