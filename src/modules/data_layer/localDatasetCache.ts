import type { PriceBasis, Timeframe } from '../../contracts';

export interface CachedDatasetEntry {
  key: string; // `${venue}:${symbol}:${timeframe}:${basis}`
  venue: string;
  symbol: string;
  timeframe: Timeframe;
  basis: PriceBasis;
  priceScale: number;
  barCount: number;
  savedAtUtc: number;
  csvText: string;
}

const DB_NAME = 'meridian_dataset_cache_v1';
const STORE_NAME = 'datasets';

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function putCachedDataset(entry: CachedDatasetEntry): Promise<boolean> {
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

export async function listCachedDatasets(): Promise<CachedDatasetEntry[]> {
  const db = await openCacheDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as CachedDatasetEntry[]) ?? []);
    req.onerror = () => resolve([]);
  });
}

export async function clearCachedDatasets(): Promise<boolean> {
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}
