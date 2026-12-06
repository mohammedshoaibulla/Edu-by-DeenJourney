import type { BoardPage, BoardSurface } from '../types';

const DB_NAME = 'deskboard_offline_cache';
const STORE_NAME = 'boards';

interface CachedBoard {
  id: string;
  pages: BoardPage[];
  surface: BoardSurface;
  customBgColor: string;
  savedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBoardOffline(
  boardId: string,
  pages: BoardPage[],
  surface: BoardSurface,
  customBgColor: string
): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      id: boardId,
      pages,
      surface,
      customBgColor,
      savedAt: Date.now(),
    } as CachedBoard);
  } catch {
    // IndexedDB unavailable in private sandbox; gracefully ignore
  }
}

export async function loadBoardOffline(boardId: string): Promise<CachedBoard | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(boardId);
      req.onsuccess = () => resolve((req.result as CachedBoard) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
