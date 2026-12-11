import type {
  CatalogData,
  CollectionDefinition,
  CollectionPack,
  DollItem,
  StoredCollectionPack,
} from "@/types";
import {
  deriveCoreCharactersFromItems,
  getBrandShortLabel,
  hashColorFromPalette,
  parseCollectionImport,
  slugifyId,
} from "@/utils/collections";

const COLLECTIONS_DB_NAME = "collector_archive_collections_v1";
const COLLECTIONS_STORE_NAME = "packs";
const COLLECTIONS_DB_VERSION = 1;
const DISABLED_COLLECTIONS_KEY = "collector_archive_disabled_collections_v1";

function openCollectionsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = window.indexedDB.open(
      COLLECTIONS_DB_NAME,
      COLLECTIONS_DB_VERSION,
    );
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(COLLECTIONS_STORE_NAME)) {
        db.createObjectStore(COLLECTIONS_STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadImportedCollections(): Promise<
  StoredCollectionPack[]
> {
  try {
    const db = await openCollectionsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(COLLECTIONS_STORE_NAME, "readonly");
      const req = tx.objectStore(COLLECTIONS_STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result || []) as StoredCollectionPack[];
        list.sort((a, b) => a.importedAt.localeCompare(b.importedAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function getStoredPackById(
  db: IDBDatabase,
  id: string,
): Promise<StoredCollectionPack | undefined> {
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(COLLECTIONS_STORE_NAME, "readonly");
    const req = tx.objectStore(COLLECTIONS_STORE_NAME).get(id);
    req.onsuccess = () =>
      resolve(req.result as StoredCollectionPack | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function putStoredPack(
  db: IDBDatabase,
  record: StoredCollectionPack,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(COLLECTIONS_STORE_NAME, "readwrite");
    tx.objectStore(COLLECTIONS_STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveImportedCollection(
  pack: CollectionPack,
  mode: "replace" | "merge" = "replace",
): Promise<StoredCollectionPack> {
  const db = await openCollectionsDb();
  const id = pack.collection.id?.trim() || slugifyId(pack.collection.name);
  const now = new Date().toISOString();
  const existing = await getStoredPackById(db, id);

  let finalPack: CollectionPack = {
    schemaVersion: 1,
    collection: {
      ...pack.collection,
      id,
      name: pack.collection.name.trim(),
      shortLabel:
        pack.collection.shortLabel?.trim() ||
        getBrandShortLabel(pack.collection.name),
      accentColor:
        pack.collection.accentColor?.trim() ||
        hashColorFromPalette(pack.collection.name),
      isBuiltIn: false,
      updatedAt: now,
    },
    items: pack.items.map((item) => ({
      ...item,
      brand: pack.collection.name.trim(),
      collectionId: id,
    })),
  };

  if (mode === "merge" && existing) {
    const mergedMap = new Map<string, DollItem>();
    const order: string[] = [];
    for (const oldItem of existing.pack.items || []) {
      mergedMap.set(oldItem.id, oldItem);
      order.push(oldItem.id);
    }
    for (const newItem of finalPack.items) {
      if (!mergedMap.has(newItem.id)) order.push(newItem.id);
      mergedMap.set(newItem.id, newItem);
    }
    const mergedItems = order
      .map((itemId) => mergedMap.get(itemId))
      .filter((x): x is DollItem => Boolean(x));

    finalPack = {
      schemaVersion: 1,
      collection: {
        ...existing.pack.collection,
        ...finalPack.collection,
        coreCharacters:
          finalPack.collection.coreCharacters &&
          finalPack.collection.coreCharacters.length > 0
            ? finalPack.collection.coreCharacters
            : deriveCoreCharactersFromItems(mergedItems, undefined, 6),
        updatedAt: now,
      },
      items: mergedItems,
    };
  }

  const stored: StoredCollectionPack = {
    id,
    pack: finalPack,
    enabled: existing ? existing.enabled : true,
    importedAt: existing?.importedAt || now,
    updatedAt: now,
  };

  await putStoredPack(db, stored);
  return stored;
}

export async function updateImportedCollectionMeta(
  id: string,
  patch: Partial<CollectionDefinition>,
): Promise<StoredCollectionPack | null> {
  const db = await openCollectionsDb();
  const existing = await getStoredPackById(db, id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextName = (patch.name ?? existing.pack.collection.name).trim();
  const nextCollection: CollectionDefinition = {
    ...existing.pack.collection,
    ...patch,
    id: existing.id,
    name: nextName,
    shortLabel:
      patch.shortLabel !== undefined
        ? patch.shortLabel.trim() || getBrandShortLabel(nextName)
        : existing.pack.collection.shortLabel,
    accentColor:
      patch.accentColor !== undefined
        ? patch.accentColor.trim() || hashColorFromPalette(nextName)
        : existing.pack.collection.accentColor,
    updatedAt: now,
    isBuiltIn: false,
  };

  const nextItems = existing.pack.items.map((item) => ({
    ...item,
    brand: nextName,
    collectionId: existing.id,
  }));

  const updated: StoredCollectionPack = {
    ...existing,
    pack: {
      schemaVersion: 1,
      collection: nextCollection,
      items: nextItems,
    },
    updatedAt: now,
  };

  await putStoredPack(db, updated);
  return updated;
}

export async function setImportedCollectionEnabled(
  id: string,
  enabled: boolean,
): Promise<void> {
  const db = await openCollectionsDb();
  const existing = await getStoredPackById(db, id);
  if (!existing) return;
  await putStoredPack(db, {
    ...existing,
    enabled,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteImportedCollection(id: string): Promise<void> {
  const db = await openCollectionsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(COLLECTIONS_STORE_NAME, "readwrite");
    tx.objectStore(COLLECTIONS_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadDisabledCollectionIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DISABLED_COLLECTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveDisabledCollectionIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DISABLED_COLLECTIONS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadStaticCatalogSources(): Promise<{
  baseCatalog: CatalogData;
  extraStaticPacks: CollectionPack[];
}> {
  const res = await fetch("/catalogo_colecciones.json");
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const baseCatalog = (await res.json()) as CatalogData;

  const extraStaticPacks: CollectionPack[] = [];
  try {
    const idxRes = await fetch("/collections/index.json");
    if (idxRes.ok) {
      const idxJson = (await idxRes.json()) as { packs?: unknown };
      const packUrls = Array.isArray(idxJson?.packs)
        ? idxJson.packs.filter((u): u is string => typeof u === "string")
        : [];
      for (const url of packUrls) {
        try {
          const pRes = await fetch(url);
          if (!pRes.ok) continue;
          const rawText = await pRes.text();
          const parsed = parseCollectionImport(rawText, { fileName: url });
          if (parsed.ok) {
            extraStaticPacks.push(...parsed.packs);
          } else {
            console.warn(`Pack estático ignorado (${url}): ${parsed.error}`);
          }
        } catch (err) {
          console.warn(`No se pudo cargar pack estático ${url}:`, err);
        }
      }
    }
  } catch {
    // /collections/index.json is optional
  }

  return { baseCatalog, extraStaticPacks };
}
