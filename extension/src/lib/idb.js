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

export const STORES = Object.freeze({ REPOS: "repos", FILES: "files", CHANGES: "changes" });

let dbPromise = null;

export function idbAvailable() {
  return typeof indexedDB !== "undefined";
}

export function openDb() {
  if (!idbAvailable()) return Promise.reject(new Error("IndexedDB is not available in this context."));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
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
    request.onerror = () => reject(request.error || new Error("Could not open the local database."));
    request.onblocked = () => reject(new Error("The local database is blocked by another tab."));
  });
  return dbPromise;
}

function transaction(db, storeName, mode, operation) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let request;
    try {
      request = operation(store);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(request?.result ?? null);
    tx.onerror = () => reject(tx.error || new Error("Local database transaction failed."));
    tx.onabort = () => reject(tx.error || new Error("Local database transaction was aborted."));
  });
}

export async function dbGet(storeName, key) {
  const db = await openDb();
  return transaction(db, storeName, "readonly", (store) => store.get(key));
}

export async function dbPut(storeName, value) {
  const db = await openDb();
  return transaction(db, storeName, "readwrite", (store) => store.put(value));
}

export async function dbDelete(storeName, key) {
  const db = await openDb();
  return transaction(db, storeName, "readwrite", (store) => store.delete(key));
}

export async function dbGetAll(storeName) {
  const db = await openDb();
  return transaction(db, storeName, "readonly", (store) => store.getAll());
}

export async function dbGetAllByIndex(storeName, indexName, query) {
  const db = await openDb();
  return transaction(db, storeName, "readonly", (store) => store.index(indexName).getAll(query));
}

export async function dbClear(storeName) {
  const db = await openDb();
  return transaction(db, storeName, "readwrite", (store) => store.clear());
}

export async function dbCount(storeName) {
  const db = await openDb();
  return transaction(db, storeName, "readonly", (store) => store.count());
}

export async function deleteDatabase() {
  dbPromise = null;
  if (!idbAvailable()) return;
  /** @type {Promise<void>} */
  const deleted = new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
  await deleted;
}
