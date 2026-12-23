# 마감캡처

스크린샷에서 마감일을 찾아 목록으로 정리하는 모바일 웹앱(PWA)입니다.
Android에서는 한 번 설치해 두면 스크린샷이나 갤러리에서 **공유 → 마감캡처**를 눌러 바로 등록할 수 있습니다.

- React + TypeScript + Vite
- OCR: Tesseract.js (한국어·영어), 기기 안에서만 실행
- 저장: 브라우저 localStorage (서버 없음)

## 실행 방법

Node.js 20 이상이 필요합니다.

```bash
npm install
npm run dev        # 개발 서버 (http://localhost:5173)
npm run build      # 타입 검사 + 빌드 → dist/
npm run preview    # 빌드 결과 확인 (http://localhost:4173)
```

`dev`와 `build`는 먼저 OCR 엔진과 언어 데이터를 `node_modules`에서 `public/tesseract/`로 복사합니다(약 16MB).
이 폴더는 자동으로 만들어지므로 저장소에 올리지 않아도 됩니다.

### 테스트

```bash
npm test                      # 날짜 파서·ICS 단위 테스트
npm run build && npm run test:e2e   # 브라우저 테스트 (Chrome 필요)
```

브라우저 테스트는 `/usr/bin/google-chrome`을 사용합니다. 다른 위치라면 `CHROME_PATH=/경로/chrome npm run test:e2e`,
Chrome이 없다면 `npx playwright install chromium` 후 실행하세요.
테스트 이미지를 다시 만들려면 `python3 tests/make-fixtures.py`(Pillow, Noto Sans CJK 글꼴 필요)를 실행합니다.

## HTTPS로 올리고 설치하기

PWA 설치와 공유 수신은 **HTTPS**에서만 동작합니다. `dist/` 폴더는 정적 파일뿐이라 아무 정적 호스팅에나 올리면 됩니다.

1. `npm run build`
2. `dist/` 폴더 전체를 HTTPS 정적 호스팅에 올립니다. (예: GitHub Pages, Netlify, Cloudflare Pages, Vercel)
   - 상대 경로로 빌드하므로 `https://이름.github.io/magam-capture/` 같은 하위 경로에도 설정 변경 없이 올릴 수 있습니다.
   - `sw.js`와 `manifest.webmanifest`는 `index.html`과 같은 폴더에 있어야 합니다.
3. Android의 **Chrome**에서 그 주소를 엽니다.
4. 오른쪽 위 **⋮ → 홈 화면에 추가 → 설치**를 누릅니다. (앱 첫 화면에 ‘마감캡처 설치’ 버튼이 보이면 그 버튼을 눌러도 됩니다.)
5. 홈 화면에 마감캡처 아이콘이 생기면 설치가 끝난 것입니다.

참고

- 공유 대상 목록에 ‘마감캡처’가 나타나기까지 설치 후 잠시 걸릴 수 있습니다.
- ‘바로가기 추가’가 아니라 ‘설치’로 설치해야 공유 대상에 나타납니다.
- 매니페스트(이름, 아이콘, `share_target`)를 바꾸면 설치된 앱에 반영되기까지 시간이 걸릴 수 있습니다. 급하면 앱을 제거하고 다시 설치하세요.
- 호스팅 없이 잠깐 시험하려면 HTTPS 터널(예: `cloudflared tunnel --url http://localhost:4173`)로 `npm run preview`를 열어도 됩니다.

## 사용 흐름

### Android: 공유 → 마감캡처

1. 스크린샷 미리보기나 갤러리에서 **공유 → 마감캡처**
2. 홈 화면을 거치지 않고 등록 화면이 열리고, 이미지 미리보기와 함께 OCR이 바로 시작됩니다.
3. 날짜 후보와 제목을 확인하고 **저장**을 누르면 마감 목록에 추가됩니다.

### iPhone, 설치하지 않은 브라우저: 사진 선택

iPhone(Safari)은 웹앱이 다른 앱의 ‘공유’로 이미지를 받는 기능을 지원하지 않습니다.

1. 스크린샷을 찍습니다.
2. Safari에서 마감캡처를 열고(공유 버튼 → ‘홈 화면에 추가’를 해 두면 앱처럼 열립니다) 첫 화면의 **사진 선택**을 누릅니다.
3. 사진 보관함에서 스크린샷을 고르면 Android의 공유와 **같은 등록 화면, 같은 OCR**로 이어집니다.

이미지 없이 등록하려면 첫 화면의 **직접 입력**을 누릅니다.

### 날짜 확인 규칙

- 날짜가 여러 개면 주변 문장과 함께 후보로 보여 주고, 사용자가 고릅니다. 자동으로 고르지 않습니다.
- 후보가 하나뿐이면 미리 골라 두지만, 저장은 사용자가 눌러야 합니다.
- 다음 날짜는 추정한 값만 채워 두고, **확인란을 체크해야 저장**할 수 있습니다.
  - 연도가 없는 날짜: `12월 20일`, `12/20`, `12.20(일)`, `Dec 20`
  - 두 자리 연도: `26.12.20`, `26년 12월 20일`
  - 상대 날짜: `오늘`, `내일`, `모레`, `D-3`, `3일 후`, `이번 주 금요일`, `다음 주 월요일`, `tomorrow`, `next Friday`
- OCR이 실패하거나 날짜를 찾지 못하면 제목과 날짜를 바로 입력할 수 있습니다.

## 공유 수신 동작 방식

| 단계 | 위치 | 내용 |
| --- | --- | --- |
| 1 | `public/manifest.webmanifest` | `share_target`: `POST` + `multipart/form-data`, 파일 필드 `image` (PNG·JPEG·WebP) |
| 2 | `public/sw.js` | 서비스 워커가 `share-target` POST를 가로챔. 네트워크로 보내지 않음 |
| 3 | `public/sw.js` | 빈 파일, 20MB 초과, 파일 앞부분(시그니처)이 PNG·JPEG·WebP가 아닌 경우 거부 |
| 4 | `public/sw.js` | 일회용 ID(`crypto.randomUUID`)와 함께 IndexedDB(`magam-capture` / `shared-images`)에 임시 저장 |
| 5 | `public/sw.js` | 저장이 끝나면 `303` → `./?share=<ID>` (거부한 경우 `./?share-error=<이유>`) |
| 6 | `src/App.tsx` | 주소에 `share`가 있으면 홈 대신 등록 화면부터 표시 |
| 7 | `src/components/RegisterScreen.tsx` | ID로 임시 이미지를 꺼내 미리보기 + OCR 시작. 저장·취소 시 임시 이미지 삭제 |

- 앱이 닫혀 있어도 서비스 워커가 먼저 이미지를 저장한 뒤 화면을 열기 때문에 이미지가 전달됩니다.
- 저장도 취소도 하지 않고 앱을 닫아서 남은 임시 이미지는 **1시간 뒤** 정리됩니다(다음 공유 때, 앱을 열 때, 서비스 워커가 갱신될 때 검사).
- 여러 장을 한꺼번에 공유하면 첫 번째 한 장만 사용하고 화면에 알려 줍니다.

## 개인정보

- 이미지와 OCR 원문은 서버로 보내지 않습니다. OCR 엔진과 언어 데이터도 CDN이 아니라 이 앱과 같은 주소(`tesseract/`)에서 받아 기기에서 실행합니다.
- 저장하는 데이터는 마감 항목뿐이며, 항목마다 `id`(구분용 임의 값), `title`, `date`, `done`만 localStorage에 남습니다.
  OCR 원문과 이미지는 저장하지 않습니다.
- Tesseract.js가 언어 데이터를 다시 받지 않으려고 브라우저 IndexedDB에 캐시합니다(사용자 데이터 아님).
- OCR 파일은 처음 한 번 내려받을 때 네트워크가 필요하고, 그 뒤에는 오프라인에서도 동작합니다.

## 프로젝트 구조

```
public/
  manifest.webmanifest   앱 이름·아이콘·share_target
  sw.js                  공유 수신, 캐시
  icons/                 앱 아이콘 (scripts/make-icons.py 로 생성)
src/
  App.tsx                화면 전환, 마감 목록 상태
  components/
    Home.tsx             마감일순 목록, 수정·완료·삭제, .ics 내보내기
    RegisterScreen.tsx   공유·사진 선택 공용 등록 화면
    InstallCard.tsx      Android 설치 안내 / iPhone 안내
    EditSheet.tsx        수정
    PhotoButton.tsx      사진 선택
  lib/
    dateParser.ts        날짜 후보 찾기 (+ dateParser.test.ts)
    ocr.ts               Tesseract.js 실행
    shareStore.ts        공유 임시 이미지(IndexedDB) 읽기·삭제·만료 정리
    imageCheck.ts        파일 종류·크기 검사
    storage.ts           localStorage 저장
    ics.ts               캘린더 파일 생성
tests/
  e2e.mjs                브라우저 테스트
  make-fixtures.py       테스트 이미지 생성
```

## 확인한 범위

### 브라우저에서 확인한 것

데스크톱 Linux의 Chrome(헤드리스)을 Pixel 7 화면 크기·Android 사용자 에이전트로 설정해 `npm run test:e2e`로 확인했습니다.
‘공유’는 OS 대신 테스트가 매니페스트의 `share_target`대로 `multipart/form-data` POST를 보내는 방식으로 흉내 냈고,
앱 화면이 하나도 열려 있지 않은 상태(`about:blank`)에서 보냈습니다.

- 서비스 워커가 공유 POST를 받아 IndexedDB에 저장하고 `303`으로 `?share=<ID>` 등록 화면을 여는 것
- 홈을 거치지 않고 등록 화면에 미리보기가 뜨고, 이미지를 다시 고르지 않아도 OCR이 시작되어 진행률이 표시되는 것
- 한국어 이미지에서 날짜 후보 3개가 주변 문장과 함께 표시되고, 자동 선택되지 않는 것
- 연도 없는 날짜는 확인란을 체크해야 저장되는 것
- 날짜 선택 → 저장 → 목록 추가 → 새로고침 후 유지
- 저장·취소 시 임시 이미지 삭제, 중간에 닫은 임시 이미지의 1시간 뒤 정리
- 빈 파일, 이미지가 아닌 파일: 안내 문구와 ‘사진 선택’ 버튼, 거기서 이어서 등록
- OCR 실패(깨진 이미지): 제목·날짜 직접 입력으로 저장
- 홈의 ‘사진 선택’ 경로, 날짜 없는 이미지, 뒤로 가기
- 수정·완료·삭제, 마감일순 정렬, `.ics` 내보내기 내용
- 오프라인에서 앱 열기·공유 수신·OCR
- 외부 서버 요청 0건, 앱 서버로 간 POST 0건(이미지가 서버에 도착하지 않음)
- Chrome이 매니페스트를 오류 없이 읽고 `share_target`을 인식하는 것

### 실기기에서 확인이 필요한 것

Android 실기기와 iPhone으로는 시험하지 못했습니다. 아래는 아직 확인되지 않은 항목입니다.

- Android Chrome에서 실제로 설치되는지, 설치 후 공유 시트에 ‘마감캡처’가 나타나는지
- 앱을 완전히 닫은 상태에서 실제 ‘공유 → 마감캡처’로 등록 화면이 바로 열리는지
- 실제 스크린샷(고해상도, 어두운 테마, 작은 글씨)에서의 OCR 속도와 정확도
- 갤러리·스크린샷 미리보기·메신저 등 공유를 보내는 앱에 따른 차이(파일 형식, 여러 장 공유)
- Android 뒤로 가기 동작, `.ics` 파일이 캘린더 앱에서 열리는지
- iPhone Safari에서 ‘사진 선택’ → OCR → 저장, 홈 화면에 추가한 뒤의 동작

## Android 실기기 테스트 절차

준비: `dist/`를 HTTPS 주소에 올려 둡니다(위 ‘HTTPS로 올리고 설치하기’).

1. **설치**: Android Chrome에서 주소를 열고 ⋮ → 홈 화면에 추가 → 설치. 홈 화면 아이콘과 앱 이름 ‘마감캡처’를 확인합니다.
2. **앱 닫기**: 마감캡처와 Chrome을 최근 앱 목록에서 모두 밀어서 닫습니다.
3. **공유**: 날짜가 여러 개 있는 화면(예: 과제 공지)을 스크린샷으로 찍고, 미리보기의 공유 → 마감캡처를 누릅니다.
   - 기대: 홈 화면 없이 ‘마감 등록’ 화면이 열리고, 방금 찍은 이미지 미리보기와 OCR 진행률이 보입니다.
4. **날짜 선택**: 후보 목록에서 마감일을 고릅니다. 연도 없는 날짜를 고르면 확인란이 나타나고, 체크하기 전에는 저장할 수 없어야 합니다.
5. **저장**: 저장을 누르면 마감 목록에 추가됩니다. 앱을 닫았다가 다시 열어도 남아 있어야 합니다.
6. **갤러리에서 공유**: 갤러리 앱에서 JPEG 사진 한 장을 공유 → 마감캡처로 보내 3~5를 반복합니다.
7. **취소**: 공유 후 ‘취소’를 누르면 홈으로 돌아가고 목록은 그대로여야 합니다.
8. **지원하지 않는 파일**: GIF나 여러 장을 공유해 봅니다. 안내 문구와 ‘사진 선택’ 버튼(또는 첫 장만 사용했다는 안내)이 보여야 합니다.
9. **오프라인**: 한 번 OCR을 실행한 뒤 비행기 모드에서 3~5를 반복합니다.
10. **내보내기**: ‘캘린더로 내보내기 (.ics)’로 받은 파일을 캘린더 앱에서 열어 날짜를 확인합니다.

문제가 생기면 PC의 Chrome에서 `chrome://inspect`로 기기를 연결해 Application → Manifest / Service Workers / IndexedDB를 확인하세요.
