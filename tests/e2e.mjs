// 브라우저 테스트: npm run build 후 npm run test:e2e
// dist/ 를 직접 서빙하면서 서버에 도착한 요청을 기록해, 이미지가 서버로 나가지 않는 것까지 확인한다.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, '..', 'dist');
const fx = (name) => join(here, 'fixtures', name);
const shots = join(here, 'screenshots');
mkdirSync(shots, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json', '.gz': 'application/octet-stream',
};
const serverLog = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  serverLog.push({ method: req.method, path, bytes: Number(req.headers['content-length'] ?? 0) });
  if (req.method !== 'GET') return res.writeHead(405).end();
  const file = join(dist, normalize(path === '/' ? '/index.html' : path));
  if (!file.startsWith(dist) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined),
});
const context = await browser.newContext({
  ...devices['Pixel 7'],
  locale: 'ko-KR',
  timezoneId: 'Asia/Seoul',
  acceptDownloads: true,
});
// 테스트 이미지의 날짜와 맞추기 위해 '오늘'을 2026-12-15로 고정한다.
await context.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));
const external = [];
context.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith(ORIGIN) && !u.startsWith('blob:') && !u.startsWith('data:') && !u.startsWith('about:')) external.push(u);
});

let step = 0;
const ok = (msg) => console.log(`  ✓ ${String(++step).padStart(2, '0')} ${msg}`);
const OCR_WAIT = { timeout: 120_000 };

/** OS의 '공유 → 마감캡처'가 하는 일을 그대로 흉내 낸다: 매니페스트에 적힌 action 으로 multipart POST 탐색. */
async function shareFromOutside(page, file, name = 'Screenshot_20261215-101900.png', type = 'image/png') {
  const manifest = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'));
  const t = manifest.share_target;
  assert.equal(t.method, 'POST');
  assert.equal(t.enctype, 'multipart/form-data');
  const action = new URL(t.action, `${ORIGIN}/manifest.webmanifest`).href;
  const field = t.params.files[0].name;
  await page.goto('about:blank'); // 앱 화면이 하나도 열려 있지 않은 상태
  await page.setContent(`<form method="post" enctype="multipart/form-data" action="${action}"><input type="file" name="${field}"></form>`);
  await page.setInputFiles('input', { name, mimeType: type, buffer: readFileSync(file) });
  await Promise.all([page.waitForURL((u) => u.origin === ORIGIN && !u.pathname.endsWith('share-target')), page.evaluate(() => document.forms[0].submit())]);
}

const tempCount = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('magam-capture', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('shared-images', { keyPath: 'id' });
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('shared-images').objectStore('shared-images').count();
          req.onsuccess = () => (open.result.close(), resolve(req.result));
        };
      }),
  );

const titles = (page) => page.locator('[data-testid="open-list"] .item-title').allTextContents();

try {
  /* ---- 설치 전 첫 방문 ---- */
  let page = await context.newPage();
  await page.goto(ORIGIN + '/');
  await page.getByRole('heading', { name: '마감캡처' }).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  ok('첫 화면 표시, 서비스 워커 활성화');
  assert.ok(await page.getByTestId('empty-list').isVisible());
  assert.ok(await page.getByTestId('guide-install').isVisible());
  assert.ok(await page.getByRole('button', { name: '사진 선택' }).isVisible());
  ok('빈 목록, Android 설치 안내, 사진 선택 버튼 표시');
  await page.screenshot({ path: join(shots, '01-home-empty.png') });
  await page.close();

  /* ---- 앱을 닫은 상태에서 공유 → 등록 화면 ---- */
  page = await context.newPage();
  const postsBefore = serverLog.filter((l) => l.method !== 'GET').length;
  await shareFromOutside(page, fx('notice.png'));
  const shareUrl = new URL(page.url());
  assert.match(shareUrl.searchParams.get('share') ?? '', /^[0-9a-f-]{36}$/);
  assert.equal(serverLog.filter((l) => l.method !== 'GET').length, postsBefore);
  ok('공유 POST를 서비스 워커가 받아 303으로 ?share=<일회용 ID> 화면을 엶 (서버에는 POST가 도착하지 않음)');
  await page.getByRole('heading', { name: '마감 등록' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: '마감캡처' }).count(), 0);
  await page.getByAltText('등록할 이미지 미리보기').waitFor();
  assert.ok(await page.evaluate(() => document.querySelector('.preview img').naturalWidth > 0));
  ok('홈을 거치지 않고 등록 화면에 공유한 이미지 미리보기 표시');
  await page.getByTestId('ocr-running').waitFor();
  assert.equal(await tempCount(page), 1);
  ok('이미지를 다시 고르지 않아도 OCR이 시작되고 진행 상태 표시');
  await page.screenshot({ path: join(shots, '02-register-ocr-running.png') });

  await page.locator('.candidate').first().waitFor(OCR_WAIT);
  const cands = await page.locator('.candidate-date').allTextContents();
  assert.equal(cands.length, 3, `후보: ${cands}`);
  assert.ok(cands[0].startsWith('2026년 12월 22일 (화)'));
  assert.ok((await page.locator('.candidate').first().textContent()).includes('제출 마감'));
  assert.equal(await page.locator('.candidate input:checked').count(), 0);
  assert.ok(await page.getByRole('button', { name: '저장' }).isDisabled());
  ok(`한국어 OCR로 날짜 후보 3개를 주변 문장과 함께 표시, 자동 선택 없음: ${cands.map((c) => c.replace(/\s+/g, ' ')).join(' | ')}`);
  assert.equal(await page.locator('.field input[type=text]').inputValue(), '자료구조 기말 보고서 제출 안내');
  ok('제목 초안 자동 입력');

  // 연도가 없는 후보는 확인 전까지 저장할 수 없다.
  await page.locator('.candidate', { hasText: '12월 18일' }).click();
  await page.getByTestId('confirm-box').waitFor();
  assert.ok(await page.getByRole('button', { name: '저장' }).isDisabled());
  await page.getByTestId('confirm-box').getByRole('checkbox').check();
  assert.ok(await page.getByRole('button', { name: '저장' }).isEnabled());
  ok('연도 없는 날짜(12월 18일)는 확인란을 체크해야 저장 가능');
  await page.screenshot({ path: join(shots, '03-register-confirm-needed.png'), fullPage: true });

  await page.locator('.candidate', { hasText: '제출 마감' }).click();
  assert.equal(await page.getByTestId('confirm-box').count(), 0);
  assert.equal(await page.locator('.field input[type=date]').inputValue(), '2026-12-22');
  await page.screenshot({ path: join(shots, '04-register-selected.png'), fullPage: true });
  await page.getByRole('button', { name: '저장' }).click();
  await page.getByTestId('open-list').waitFor();
  assert.deepEqual(await titles(page), ['자료구조 기말 보고서 제출 안내']);
  assert.ok((await page.locator('.item-date').first().textContent()).includes('2026년 12월 22일 (화)'));
  assert.ok((await page.locator('.item-date').first().textContent()).includes('D-7'));
  assert.equal(new URL(page.url()).search, '');
  assert.equal(await tempCount(page), 0);
  ok('날짜 선택 → 저장 → 마감 목록에 추가, 임시 이미지 삭제');

  await page.reload();
  await page.getByTestId('open-list').waitFor();
  assert.deepEqual(await titles(page), ['자료구조 기말 보고서 제출 안내']);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('magam-capture:deadlines:v1')));
  assert.deepEqual(Object.keys(stored[0]).sort(), ['date', 'done', 'id', 'title']);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 1);
  ok('새로고침 후 목록 유지, 저장 데이터는 id·제목·날짜·완료 상태뿐');

  /* ---- 취소하면 임시 이미지 삭제 ---- */
  await shareFromOutside(page, fx('single.png'));
  await page.getByTestId('ocr-running').waitFor();
  assert.equal(await tempCount(page), 1);
  await page.getByRole('button', { name: '취소' }).click();
  await page.getByRole('heading', { name: '마감캡처' }).waitFor();
  assert.equal(await tempCount(page), 0);
  assert.equal((await titles(page)).length, 1);
  ok('공유 후 취소하면 임시 이미지 삭제, 목록 변화 없음');

  /* ---- 빈 파일 / 지원하지 않는 파일 ---- */
  await shareFromOutside(page, fx('empty.png'));
  assert.equal(new URL(page.url()).searchParams.get('share-error'), 'empty');
  await page.getByTestId('image-problem').waitFor();
  assert.ok((await page.getByTestId('image-problem').textContent()).includes('비어 있어서'));
  assert.ok(await page.getByTestId('image-problem').getByRole('button', { name: '사진 선택' }).isVisible());
  assert.equal(await tempCount(page), 0);
  ok('빈 파일 공유: 안내 문구와 사진 선택 버튼 표시, 임시 저장 없음');
  await page.screenshot({ path: join(shots, '05-empty-file.png') });

  await shareFromOutside(page, fx('not-image.png'));
  assert.equal(new URL(page.url()).searchParams.get('share-error'), 'unsupported');
  assert.ok((await page.getByTestId('image-problem').textContent()).includes('지원하지 않는 파일'));
  ok('이미지가 아닌 파일(.png 이름, image/png 신고): 내용 검사로 거부');

  // 안내 화면의 '사진 선택'으로 이어서 등록 (같은 등록 화면·같은 OCR)
  await page.getByTestId('image-problem').getByTestId('photo-input').setInputFiles(fx('single.png'));
  await page.locator('.candidate').first().waitFor(OCR_WAIT);
  assert.equal(await page.getByTestId('image-problem').count(), 0);
  assert.equal(await page.locator('.candidate input:checked').count(), 1);
  assert.equal(await page.locator('.field input[type=date]').inputValue(), '2026-12-29');
  await page.locator('.field input[type=text]').fill('운영체제 과제');
  await page.getByRole('button', { name: '저장' }).click();
  await page.getByTestId('open-list').waitFor();
  assert.deepEqual(await titles(page), ['자료구조 기말 보고서 제출 안내', '운영체제 과제']);
  ok('안내 화면에서 사진 선택 → OCR → 날짜 하나면 미리 선택 → 저장');

  /* ---- OCR 실패 ---- */
  await shareFromOutside(page, fx('corrupt.png'));
  await page.getByTestId('ocr-failed').waitFor(OCR_WAIT);
  assert.ok(await page.getByRole('button', { name: 'OCR 다시 시도' }).isVisible());
  await page.screenshot({ path: join(shots, '06-ocr-failed.png'), fullPage: true });
  await page.locator('.field input[type=text]').fill('알고리즘 퀴즈');
  await page.locator('.field input[type=date]').fill('2026-12-17');
  await page.getByRole('button', { name: '저장' }).click();
  await page.getByTestId('open-list').waitFor();
  assert.deepEqual(await titles(page), ['알고리즘 퀴즈', '자료구조 기말 보고서 제출 안내', '운영체제 과제']);
  assert.equal(await tempCount(page), 0);
  ok('OCR 실패(깨진 이미지): 제목·날짜 직접 입력으로 저장, 목록은 마감일순');

  /* ---- 홈의 사진 선택 (iPhone 등 대체 경로) ---- */
  await page.locator('.hero').getByTestId('photo-input').setInputFiles(fx('nodate.png'));
  await page.getByRole('heading', { name: '마감 등록' }).waitFor();
  await page.getByTestId('no-dates').waitFor(OCR_WAIT);
  assert.ok(await page.getByRole('button', { name: '저장' }).isDisabled());
  ok('홈에서 사진 선택 → 같은 등록 화면, 날짜가 없으면 직접 입력 안내');
  await page.goBack();
  await page.getByRole('heading', { name: '마감캡처' }).waitFor();
  ok('뒤로 가기로 홈 복귀');

  await page.locator('.hero').getByTestId('photo-input').setInputFiles(fx('not-image.png'));
  await page.getByTestId('image-problem').waitFor();
  await page.getByRole('button', { name: '취소' }).click();
  await page.getByRole('heading', { name: '마감캡처' }).waitFor();
  ok('직접 고른 파일도 같은 검사로 거부');

  /* ---- 수정 · 완료 · 삭제 · ICS ---- */
  const quiz = page.getByTestId('deadline-item').filter({ hasText: '알고리즘 퀴즈' });
  await quiz.getByRole('button', { name: '수정' }).click();
  await page.getByRole('dialog').locator('input[type=text]').fill('알고리즘 퀴즈 2');
  await page.getByRole('dialog').locator('input[type=date]').fill('2026-12-30');
  await page.getByRole('button', { name: '수정 저장' }).click();
  assert.deepEqual(await titles(page), ['자료구조 기말 보고서 제출 안내', '운영체제 과제', '알고리즘 퀴즈 2']);
  ok('수정: 제목·날짜 변경 후 다시 마감일순 정렬');

  await page.getByTestId('deadline-item').filter({ hasText: '운영체제 과제' }).getByRole('checkbox').check();
  assert.deepEqual(await page.locator('[data-testid="done-list"] .item-title').allTextContents(), ['운영체제 과제']);
  assert.equal((await titles(page)).length, 2);
  ok('완료 표시');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /캘린더로 내보내기/ }).click()]);
  assert.equal(download.suggestedFilename(), 'magam-capture.ics');
  const ics = readFileSync(await download.path(), 'utf8');
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 2);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261222') && ics.includes('DTSTART;VALUE=DATE:20261230'));
  assert.ok(ics.includes('SUMMARY:[마감] 자료구조 기말 보고서 제출 안내'));
  ok('.ics 내보내기: 완료하지 않은 마감 2건이 하루 종일 일정으로 들어감');

  const item = page.getByTestId('deadline-item').filter({ hasText: '알고리즘 퀴즈 2' });
  await item.getByRole('button', { name: '삭제' }).click();
  await item.getByRole('button', { name: '정말 삭제' }).click();
  assert.deepEqual(await titles(page), ['자료구조 기말 보고서 제출 안내']);
  await page.screenshot({ path: join(shots, '07-home-list.png'), fullPage: true });
  await page.reload();
  await page.getByTestId('open-list').waitFor();
  assert.deepEqual(await titles(page), ['자료구조 기말 보고서 제출 안내']);
  assert.equal(await page.locator('[data-testid="done-list"] .item').count(), 1);
  ok('삭제, 새로고침 후에도 수정·완료·삭제 결과 유지');

  /* ---- 중간에 닫아서 남은 임시 이미지 ---- */
  await shareFromOutside(page, fx('single.png'));
  const leftoverId = new URL(page.url()).searchParams.get('share');
  await page.close(); // 저장도 취소도 하지 않고 닫음
  page = await context.newPage();
  await page.goto(ORIGIN + '/');
  assert.equal(await tempCount(page), 1);
  ok('등록 중 앱을 닫으면 임시 이미지는 만료 전까지 남음');
  // 임시 이미지의 저장 시각은 서비스 워커의 실제 시계로 찍히므로, 실제 시각 기준으로 1시간 넘게 지난 것으로 만든다.
  await context.clock.setFixedTime(new Date(Date.now() + 2 * 60 * 60 * 1000));
  await page.goto(`${ORIGIN}/?share=${leftoverId}`);
  await page.getByTestId('image-problem').waitFor();
  assert.ok((await page.getByTestId('image-problem').textContent()).includes('찾을 수 없어요'));
  assert.equal(await tempCount(page), 0);
  ok('만료(1시간) 뒤 정리: 임시 이미지 삭제, 등록 화면은 안내와 사진 선택 표시');
  await context.clock.setFixedTime(new Date('2026-12-15T10:00:00+09:00'));

  /* ---- 오프라인 ---- */
  await page.goto(ORIGIN + '/');
  await context.setOffline(true);
  await page.reload();
  await page.getByTestId('open-list').waitFor();
  await shareFromOutside(page, fx('single.png'));
  await page.locator('.candidate').first().waitFor(OCR_WAIT);
  await page.getByRole('button', { name: '취소' }).click();
  await context.setOffline(false);
  ok('오프라인: 앱 열기, 공유 수신, OCR 모두 동작 (OCR 파일은 첫 사용 때 캐시됨)');

  /* ---- 네트워크 ---- */
  assert.deepEqual(external, []);
  const nonGet = serverLog.filter((l) => l.method !== 'GET');
  assert.deepEqual(nonGet, []);
  ok(`외부 서버 요청 0건, 앱 서버로 간 요청은 정적 파일 GET ${serverLog.length}건뿐 (POST·업로드 0건)`);

  console.log(`\n모든 브라우저 테스트 통과 (${step}단계)`);
} catch (err) {
  console.error('\n✗ 실패:', err);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
