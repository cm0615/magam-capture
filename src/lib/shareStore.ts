// 서비스 워커(public/sw.js)가 공유받은 이미지를 넣어 두는 임시 저장소를 앱 쪽에서 읽고 지운다.
// DB 이름·스토어 이름·만료 시간은 sw.js 와 같아야 한다.
const DB_NAME = 'magam-capture';
const STORE = 'shared-images';
export const SHARE_TTL_MS = 60 * 60 * 1000;

interface SharedRecord {
  id: string;
  buffer: ArrayBuffer;
  type: string;
  name: string;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = work(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req ? req.result : undefined);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

/** 공유받은 임시 이미지를 꺼낸다. 없거나 만료됐으면 null. */
export async function takeSharedImage(id: string): Promise<File | null> {
  const rec = await run<SharedRecord | undefined>('readonly', (s) => s.get(id));
  if (!rec) return null;
  if (!(rec.createdAt > Date.now() - SHARE_TTL_MS)) {
    await deleteSharedImage(id);
    return null;
  }
  return new File([rec.buffer], rec.name, { type: rec.type });
}

export async function deleteSharedImage(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id));
}

/** 등록을 끝내지 않고 앱을 닫아서 남은 임시 이미지를 만료 시간이 지나면 지운다. */
export async function purgeExpiredShares(now = Date.now()): Promise<void> {
  await run('readwrite', (s) => {
    const cursorReq = s.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      if (!((cursor.value as SharedRecord).createdAt > now - SHARE_TTL_MS)) cursor.delete();
      cursor.continue();
    };
  });
}
