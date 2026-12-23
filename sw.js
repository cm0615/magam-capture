/* 마감캡처 서비스 워커
 *
 * 하는 일은 두 가지다.
 *  1) Android '공유 → 마감캡처'가 보내는 POST를 가로채 이미지를 기기 안(IndexedDB)에
 *     임시 저장하고, 303 응답으로 등록 화면(?share=<일회용 ID>)을 연다.
 *  2) 앱 셸과 OCR 파일을 캐시해서 오프라인에서도 열리게 한다.
 *
 * 이미지는 어떤 서버로도 보내지 않는다. 공유 POST는 여기서 끝나고 네트워크로 나가지 않는다.
 */

// 아래 두 값은 빌드할 때 vite.config.ts 의 swPrecache 플러그인이 채운다.
const BUILD_ID = "89cab449e2";
const PRECACHE = ["./","assets/index-7fspxktV.js","assets/index-DWP_XmOt.css","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","manifest.webmanifest"];

const SHELL_CACHE = `magam-shell-${BUILD_ID}`;
const OCR_CACHE = 'magam-ocr-v1';

// src/lib/shareStore.ts, src/lib/imageCheck.ts 와 같은 값을 써야 한다.
const DB_NAME = 'magam-capture';
const STORE = 'shared-images';
const SHARE_TTL_MS = 60 * 60 * 1000; // 등록을 마치지 않은 임시 이미지는 1시간 뒤 정리
const MAX_BYTES = 20 * 1024 * 1024;

const SCOPE = self.registration.scope;
const SHARE_PATH = new URL('share-target', SCOPE).pathname;
const OCR_PREFIX = new URL('tesseract/', SCOPE).pathname;
const PRECACHE_URLS = new Set(PRECACHE.map((p) => new URL(p, SCOPE).href));

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      if (PRECACHE.length) {
        const cache = await caches.open(SHELL_CACHE);
        await cache.addAll(PRECACHE.map((p) => new Request(new URL(p, SCOPE).href, { cache: 'reload' })));
      }
      // 설치 직후 첫 공유부터 받을 수 있도록 바로 활성화한다.
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith('magam-shell-') && n !== SHELL_CACHE).map((n) => caches.delete(n)),
      );
      await self.clients.claim();
      await purgeExpired().catch(() => {});
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === SHARE_PATH) {
    if (req.method === 'POST') event.respondWith(receiveShare(req));
    else event.respondWith(Response.redirect(SCOPE, 303));
    return;
  }
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    event.respondWith(serveShell(req));
    return;
  }
  if (url.pathname.startsWith(OCR_PREFIX)) {
    event.respondWith(cacheFirst(req, OCR_CACHE));
    return;
  }
  if (PRECACHE_URLS.has(url.href)) {
    event.respondWith(cacheFirst(req, SHELL_CACHE));
  }
});

async function serveShell(req) {
  try {
    return await fetch(req);
  } catch (err) {
    const cached = await caches.match(SCOPE, { cacheName: SHELL_CACHE });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req.url, res.clone());
  return res;
}

/* ---------- 공유 수신 ---------- */

function redirectToApp(params) {
  const url = new URL(SCOPE);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return Response.redirect(url.href, 303);
}

async function receiveShare(req) {
  try {
    const form = await req.formData();
    const files = form.getAll('image').filter((v) => typeof v !== 'string');
    const file = files[0];
    if (!file || file.size === 0) return redirectToApp({ 'share-error': 'empty' });
    if (file.size > MAX_BYTES) return redirectToApp({ 'share-error': 'too-large' });

    const buffer = await file.arrayBuffer();
    // 확장자나 신고된 MIME 형식이 아니라 실제 파일 앞부분(시그니처)으로 종류를 판별한다.
    const type = sniffImageType(new Uint8Array(buffer, 0, Math.min(12, buffer.byteLength)));
    if (!type) return redirectToApp({ 'share-error': 'unsupported' });

    const id = crypto.randomUUID();
    await purgeExpired().catch(() => {});
    await putShared({ id, buffer, type, name: file.name || 'shared-image', createdAt: Date.now() });

    // 저장이 끝난 뒤에만 등록 화면으로 보낸다.
    const params = { share: id };
    if (files.length > 1) params.more = '1';
    return redirectToApp(params);
  } catch (err) {
    return redirectToApp({ 'share-error': 'failed' });
  }
}

function sniffImageType(b) {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // WEBP
  ) {
    return 'image/webp';
  }
  return null;
}

/* ---------- IndexedDB ---------- */

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putShared(record) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function purgeExpired() {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const cursorReq = tx.objectStore(STORE).openCursor();
      const limit = Date.now() - SHARE_TTL_MS;
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        if (!(cursor.value.createdAt > limit)) cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
