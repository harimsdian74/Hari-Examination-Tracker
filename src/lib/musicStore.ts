const DB_NAME = 'hari_exam_music_db';
const STORE_NAME = 'tracks';
const DB_VERSION = 1;

export interface StoredMusicTrack {
  id: string;
  uid: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  addedAt: number;
}

function openMusicDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_uid', 'uid', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveMusicTrack(uid: string, file: File): Promise<StoredMusicTrack> {
  const db = await openMusicDb();
  const track: StoredMusicTrack = {
    id: `${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    uid,
    name: file.name,
    type: file.type || 'audio/mpeg',
    size: file.size,
    blob: file,
    addedAt: Date.now(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return track;
}

export async function listMusicTracks(uid: string): Promise<StoredMusicTrack[]> {
  const db = await openMusicDb();
  const items = await new Promise<StoredMusicTrack[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('by_uid');
    const req = index.getAll(uid);
    req.onsuccess = () => resolve((req.result as StoredMusicTrack[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return items.sort((a, b) => b.addedAt - a.addedAt);
}

export async function deleteMusicTrack(id: string): Promise<void> {
  const db = await openMusicDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearUserMusicTracks(uid: string): Promise<void> {
  const tracks = await listMusicTracks(uid);
  if (tracks.length === 0) return;
  const db = await openMusicDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const t of tracks) store.delete(t.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
