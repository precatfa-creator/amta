import type { AppSettings, NotificationItem, Profile, ScheduleItem, SyncOperation } from '../types';

const DB_NAME = 'amta_offline_db';
const DB_VERSION = 1;

const STORE_ITEMS = 'items';
const STORE_META = 'meta';
const STORE_QUEUE = 'sync_queue';
const STORE_NOTIFS = 'notifications';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ITEMS)) {
        db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'opId' });
      }
      if (!db.objectStoreNames.contains(STORE_NOTIFS)) {
        db.createObjectStore(STORE_NOTIFS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadCachedItems(): Promise<ScheduleItem[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_ITEMS, 'readonly');
    const items = await reqPromise<ScheduleItem[]>(tx.objectStore(STORE_ITEMS).getAll());
    return (items || []).filter((i) => !i.deleted);
  } catch {
    return [];
  }
}

export async function saveCachedItems(items: ScheduleItem[]): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    const store = tx.objectStore(STORE_ITEMS);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    await txDone(tx);
  } catch {
    // Graceful fallback when storage is restricted
  }
}

export async function upsertCachedItem(item: ScheduleItem): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    if (item.deleted) {
      tx.objectStore(STORE_ITEMS).delete(item.id);
    } else {
      tx.objectStore(STORE_ITEMS).put(item);
    }
    await txDone(tx);
  } catch {}
}

export async function loadCachedSettings(): Promise<AppSettings | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const row = await reqPromise<{ key: string; value: AppSettings } | undefined>(
      tx.objectStore(STORE_META).get('settings')
    );
    return row?.value || null;
  } catch {
    return null;
  }
}

export async function saveCachedSettings(settings: AppSettings): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key: 'settings', value: settings });
    await txDone(tx);
  } catch {}
}

export async function loadCachedProfile(): Promise<Profile | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const row = await reqPromise<{ key: string; value: Profile } | undefined>(
      tx.objectStore(STORE_META).get('profile')
    );
    return row?.value || null;
  } catch {
    return null;
  }
}

export async function saveCachedProfile(profile: Profile): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key: 'profile', value: profile });
    await txDone(tx);
  } catch {}
}

/** Removes this device's copy, so the next person to use it does not see it. */
export async function clearOfflineData(): Promise<void> {
  try {
    const db = await openDb();
    const stores = [STORE_ITEMS, STORE_META, STORE_QUEUE, STORE_NOTIFS];
    const tx = db.transaction(stores, 'readwrite');
    for (const name of stores) tx.objectStore(name).clear();
    await txDone(tx);
  } catch {}
}

export async function loadCachedNotifications(): Promise<NotificationItem[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NOTIFS, 'readonly');
    const rows = await reqPromise<NotificationItem[]>(tx.objectStore(STORE_NOTIFS).getAll());
    return rows || [];
  } catch {
    return [];
  }
}

export async function saveCachedNotifications(notifs: NotificationItem[]): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NOTIFS, 'readwrite');
    const store = tx.objectStore(STORE_NOTIFS);
    store.clear();
    for (const n of notifs) store.put(n);
    await txDone(tx);
  } catch {}
}

export async function enqueueSyncOp(...ops: SyncOperation[]): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    for (const op of ops) store.put(op);
    await txDone(tx);
  } catch {}
}

export async function getPendingSyncOps(): Promise<SyncOperation[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_QUEUE, 'readonly');
    const ops = await reqPromise<SyncOperation[]>(tx.objectStore(STORE_QUEUE).getAll());
    return (ops || []).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  } catch {
    return [];
  }
}

export async function clearSyncOps(opIds: string[]): Promise<void> {
  if (opIds.length === 0) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_QUEUE);
    for (const id of opIds) store.delete(id);
    await txDone(tx);
  } catch {}
}
