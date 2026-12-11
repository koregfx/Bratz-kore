import type { UserPhotoRecord } from "../types";

const DB_NAME = "dolls_archive_photos_db_v1";
const STORE_NAME = "photos";

function openPhotoDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("dollId", "dollId", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAllUserPhotos(): Promise<UserPhotoRecord[]> {
  const db = await openPhotoDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result)
          ? (req.result as UserPhotoRecord[])
          : [];
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    } finally {
      db.close();
    }
  });
}

export async function saveUserPhoto(photo: UserPhotoRecord): Promise<boolean> {
  const db = await openPhotoDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(photo);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

export async function saveUserPhotosBulk(
  photos: UserPhotoRecord[],
): Promise<boolean> {
  const db = await openPhotoDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const p of photos) {
        store.put(p);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

export async function deleteUserPhoto(photoId: string): Promise<boolean> {
  const db = await openPhotoDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(photoId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

export async function replaceAllUserPhotos(
  photos: UserPhotoRecord[],
): Promise<boolean> {
  const db = await openPhotoDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const p of photos) {
        store.put(p);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer el archivo"));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Imagen no válida"));
    img.src = src;
  });
}

function renderResizedDataUrl(
  img: HTMLImageElement,
  maxSide: number,
  quality: number,
): { dataUrl: string; width: number; height: number } {
  const origW = img.naturalWidth || img.width || 1;
  const origH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxSide / Math.max(origW, origH));
  const width = Math.max(1, Math.round(origW * scale));
  const height = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { dataUrl: img.src, width: origW, height: origH };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp")) {
    return { dataUrl: webp, width, height };
  }
  return { dataUrl: canvas.toDataURL("image/jpeg", quality), width, height };
}

export async function processUploadedPhoto(
  file: File,
  dollId: string,
  caption = "",
): Promise<UserPhotoRecord> {
  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawUrl);

  const main = renderResizedDataUrl(img, 1800, 0.88);
  const thumb = renderResizedDataUrl(img, 520, 0.82);

  return {
    id: `uphoto-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    dollId,
    name: file.name || "mi_foto.webp",
    caption: caption.trim(),
    createdAt: new Date().toISOString(),
    dataUrl: main.dataUrl,
    thumbUrl: thumb.dataUrl,
    width: main.width,
    height: main.height,
  };
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(blob);
  });
}

export function sanitizeImportedPhotos(raw: unknown): UserPhotoRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: UserPhotoRecord[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const o = entry as Record<string, unknown>;
    if (
      typeof o.id !== "string" ||
      typeof o.dollId !== "string" ||
      typeof o.dataUrl !== "string" ||
      (!o.dataUrl.startsWith("data:image/") && !o.dataUrl.startsWith("http"))
    ) {
      continue;
    }
    out.push({
      id: o.id,
      dollId: o.dollId,
      name: typeof o.name === "string" ? o.name : "mi_foto.webp",
      caption: typeof o.caption === "string" ? o.caption : "",
      createdAt:
        typeof o.createdAt === "string"
          ? o.createdAt
          : new Date().toISOString(),
      dataUrl: o.dataUrl,
      thumbUrl:
        typeof o.thumbUrl === "string" &&
        (o.thumbUrl.startsWith("data:image/") || o.thumbUrl.startsWith("http"))
          ? o.thumbUrl
          : o.dataUrl,
      width: typeof o.width === "number" ? o.width : 0,
      height: typeof o.height === "number" ? o.height : 0,
    });
  }
  return out;
}
