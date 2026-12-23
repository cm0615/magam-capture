import { useCallback, useEffect, useState } from 'react';
import Home from './components/Home';
import RegisterScreen, { type RegisterSource } from './components/RegisterScreen';
import type { ImageProblem } from './lib/imageCheck';
import { purgeExpiredShares } from './lib/shareStore';
import { loadDeadlines, newId, saveDeadlines } from './lib/storage';
import type { Deadline } from './lib/types';

type View = { name: 'home' } | { name: 'register'; source: RegisterSource; key: number };

const SHARE_PROBLEMS: ImageProblem[] = ['empty', 'unsupported', 'too-large', 'failed'];

/** '공유 → 마감캡처'로 열렸는지 주소에서 읽는다. 그렇다면 홈을 거치지 않고 등록 화면부터 연다. */
function initialView(): View {
  const params = new URLSearchParams(window.location.search);
  const share = params.get('share');
  if (share) {
    return { name: 'register', key: 0, source: { kind: 'shared', id: share, more: params.get('more') === '1' } };
  }
  const error = params.get('share-error') as ImageProblem | null;
  if (error) {
    return {
      name: 'register',
      key: 0,
      source: { kind: 'problem', problem: SHARE_PROBLEMS.includes(error) ? error : 'failed' },
    };
  }
  return { name: 'home' };
}

function clearShareParams() {
  if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
}

export default function App() {
  const [deadlines, setDeadlines] = useState<Deadline[]>(loadDeadlines);
  const [view, setView] = useState<View>(initialView);
  const [saveFailed, setSaveFailed] = useState(false);

  const update = useCallback((next: (prev: Deadline[]) => Deadline[]) => {
    setDeadlines((prev) => {
      const list = next(prev);
      setSaveFailed(!saveDeadlines(list));
      return list;
    });
  }, []);

  useEffect(() => {
    purgeExpiredShares().catch(() => {});
  }, []);

  // Android 뒤로 가기: 홈에서 연 등록 화면은 홈으로 돌아간다.
  useEffect(() => {
    const onPop = () => setView({ name: 'home' });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openRegister = (source: RegisterSource) => {
    window.history.pushState({ register: true }, '');
    setView({ name: 'register', source, key: Date.now() });
  };

  const closeRegister = () => {
    if (window.history.state?.register) {
      window.history.back(); // popstate 에서 홈으로 전환
    } else {
      clearShareParams();
      setView({ name: 'home' });
    }
  };

  if (view.name === 'register') {
    return (
      <RegisterScreen
        key={view.key}
        source={view.source}
        onSave={(title, date) => {
          update((prev) => [...prev, { id: newId(), title, date, done: false }]);
          closeRegister();
        }}
        onCancel={closeRegister}
      />
    );
  }

  return (
    <Home
      deadlines={deadlines}
      saveFailed={saveFailed}
      onPickImage={(file) => openRegister({ kind: 'file', file })}
      onManual={() => openRegister({ kind: 'manual' })}
      onToggle={(id) => update((prev) => prev.map((d) => (d.id === id ? { ...d, done: !d.done } : d)))}
      onDelete={(id) => update((prev) => prev.filter((d) => d.id !== id))}
      onEdit={(id, title, date) => update((prev) => prev.map((d) => (d.id === id ? { ...d, title, date } : d)))}
    />
  );
}
