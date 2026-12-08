/**
 * Tiny IndexedDB wrapper used for the in-browser repository cache.
 *
 * Three object stores:
 *  - repos   — repository metadata and the last known tree
 *  - files   — cached file contents keyed by `owner/repo@branch:path`
 *  - changes — locally staged (not yet committed) edits
 */

const DB_NAME = "reposmith";
const DB_VERSION = 1;

export const STORES = Object.freeze({
  REPOS: "repos",
  FILES: "files",
  CHANGES: "changes",
} as const);

export type StoreName = (typeof STORES)[keyof typeof STORES];

let dbPromise: Promise<IDBDatabase> | null = null;

export function idbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

export function openDb(): Promise<IDBDatabase> {
  if (!idbAvailable()) return Promise.reject(new Error("IndexedDB is not available in this context."));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.REPOS)) {
        db.createObjectStore(STORES.REPOS, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORES.FILES)) {
        const files = db.createObjectStore(STORES.FILES, { keyPath: "key" });
        files.createIndex("byRepo", "repo", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.CHANGES)) {
        const changes = db.createObjectStore(STORES.CHANGES, { keyPath: "key" });
        changes.createIndex("byWorkspace", "workspace", { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open the local database."));
    request.onblocked = () => reject(new Error("The local database is blocked by another tab."));
  });
  return dbPromise;
}

function transaction<T>(
  db: IDBDatabase,
  storeName: StoreName,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let request: IDBRequest<T>;
    try {
      request = operation(store);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    tx.oncomplete = () => resolve(request.result ?? null);
    tx.onerror = () => reject(tx.error ?? new Error("Local database transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Local database transaction was aborted."));
  });
}

export async function dbGet<T>(storeName: StoreName, key: IDBValidKey): Promise<T | null> {
  const db = await openDb();
  return transaction<T>(db, storeName, "readonly", (store) => store.get(key) as IDBRequest<T>);
}

export async function dbPut<T>(storeName: StoreName, value: T): Promise<IDBValidKey | null> {
  const db = await openDb();
  return transaction<IDBValidKey>(db, storeName, "readwrite", (store) => store.put(value as unknown as object));
}

export async function dbDelete(storeName: StoreName, key: IDBValidKey): Promise<undefined | null> {
  const db = await openDb();
  return transaction<undefined>(db, storeName, "readwrite", (store) => store.delete(key));
}

export async function dbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  return (await transaction<T[]>(db, storeName, "readonly", (store) => store.getAll() as IDBRequest<T[]>)) ?? [];
}

export async function dbGetAllByIndex<T>(storeName: StoreName, indexName: string, query: IDBValidKey): Promise<T[]> {
  const db = await openDb();
  const result = await transaction<T[]>(
    db,
    storeName,
    "readonly",
    (store) => store.index(indexName).getAll(query) as IDBRequest<T[]>,
  );
  return result ?? [];
}

export async function dbClear(storeName: StoreName): Promise<undefined | null> {
  const db = await openDb();
  return transaction<undefined>(db, storeName, "readwrite", (store) => store.clear());
}

export async function dbCount(storeName: StoreName): Promise<number> {
  const db = await openDb();
  return (await transaction<number>(db, storeName, "readonly", (store) => store.count())) ?? 0;
}

export async function deleteDatabase(): Promise<void> {
  dbPromise = null;
  if (!idbAvailable()) return;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}
