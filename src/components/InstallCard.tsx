import { useEffect, useState } from 'react';
import { isAndroid, isIos, isStandalone } from '../lib/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** 설치 방법과 '공유 → 마감캡처' 사용법 안내. 환경에 맞는 내용만 보여 준다. */
export default function InstallCard() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isIos()) {
    return (
      <section className="card guide" data-testid="guide-ios">
        <h2>iPhone에서는 이렇게 써요</h2>
        <p>
          iPhone은 다른 앱의 ‘공유’로 이미지를 받을 수 없어요. 스크린샷을 찍은 뒤 이 화면에서{' '}
          <strong>사진 선택</strong>을 눌러 등록해 주세요.
        </p>
        <p className="muted small">Safari의 공유 버튼 → ‘홈 화면에 추가’를 하면 앱처럼 열 수 있어요.</p>
      </section>
    );
  }

  if (installed) {
    return (
      <section className="card guide" data-testid="guide-installed">
        <h2>스크린샷에서 바로 등록하기</h2>
        <p>
          스크린샷 미리보기나 갤러리에서 <strong>공유 → 마감캡처</strong>를 누르면 날짜 확인 화면이 바로 열려요.
        </p>
      </section>
    );
  }

  return (
    <section className="card guide" data-testid="guide-install">
      <h2>{isAndroid() ? 'Android에 설치하면 공유로 바로 등록돼요' : '설치하면 앱처럼 쓸 수 있어요'}</h2>
      {promptEvent ? (
        <button
          type="button"
          className="btn btn-outline"
          onClick={async () => {
            await promptEvent.prompt();
            await promptEvent.userChoice.catch(() => {});
            setPromptEvent(null);
          }}
        >
          마감캡처 설치
        </button>
      ) : (
        <ol>
          <li>Android의 Chrome에서 이 페이지를 엽니다.</li>
          <li>
            오른쪽 위 <strong>⋮</strong> 메뉴 → <strong>홈 화면에 추가</strong> → <strong>설치</strong>를 누릅니다.
          </li>
          <li>
            이후 스크린샷이나 갤러리에서 <strong>공유 → 마감캡처</strong>를 누르면 됩니다.
          </li>
        </ol>
      )}
      <p className="muted small">
        설치는 한 번만 하면 돼요. 공유 대상에 나타나기까지 잠시 걸릴 수 있어요. 설치하지 않아도 ‘사진 선택’으로 등록할 수
        있어요.
      </p>
    </section>
  );
}
