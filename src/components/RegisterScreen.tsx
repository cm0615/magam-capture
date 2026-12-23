import { useEffect, useMemo, useRef, useState } from 'react';
import {
  extractDateCandidates,
  formatKoreanDate,
  isValidIso,
  suggestTitle,
  type DateCandidate,
} from '../lib/dateParser';
import { checkImage, PROBLEM_MESSAGE, type ImageProblem } from '../lib/imageCheck';
import { recognizeImage } from '../lib/ocr';
import { deleteSharedImage, takeSharedImage } from '../lib/shareStore';
import PhotoButton from './PhotoButton';

export type RegisterSource =
  | { kind: 'shared'; id: string; more?: boolean } // 공유 → 마감캡처
  | { kind: 'file'; file: File } // 앱에서 '사진 선택'
  | { kind: 'manual' } // 이미지 없이 직접 입력
  | { kind: 'problem'; problem: ImageProblem }; // 공유받은 파일을 쓸 수 없음

interface Props {
  source: RegisterSource;
  onSave: (title: string, date: string) => void;
  onCancel: () => void;
}

type Ocr =
  | { phase: 'idle' }
  | { phase: 'running'; progress: number; label: string }
  | { phase: 'done'; text: string }
  | { phase: 'failed' };

const KIND_BADGE: Record<DateCandidate['kind'], string> = {
  absolute: '연도 확인 필요',
  'no-year': '연도 없음 · 확인 필요',
  relative: '상대 날짜 · 확인 필요',
};

export default function RegisterScreen({ source, onSave, onCancel }: Props) {
  const [file, setFile] = useState<File | null>(source.kind === 'file' ? source.file : null);
  const [loadingShare, setLoadingShare] = useState(source.kind === 'shared');
  const [problem, setProblem] = useState<ImageProblem | null>(source.kind === 'problem' ? source.problem : null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBroken, setPreviewBroken] = useState(false);
  const [ocr, setOcr] = useState<Ocr>({ phase: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const [candidates, setCandidates] = useState<DateCandidate[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const titleTouched = useRef(false);
  const dateTouched = useRef(false);

  const sharedId = source.kind === 'shared' ? source.id : null;

  // 1) 공유로 들어온 경우: 서비스 워커가 저장해 둔 임시 이미지를 꺼낸다.
  useEffect(() => {
    if (!sharedId) return;
    let alive = true;
    takeSharedImage(sharedId)
      .then((f) => {
        if (!alive) return;
        if (f) setFile(f);
        else setProblem('expired');
      })
      .catch(() => alive && setProblem('failed'))
      .finally(() => alive && setLoadingShare(false));
    return () => {
      alive = false;
    };
  }, [sharedId]);

  // 2) 이미지가 정해지면(공유든 직접 선택이든) 같은 검사 → 같은 OCR → 같은 날짜 찾기를 거친다.
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const abort = new AbortController();
    let alive = true;
    setPreviewUrl(url);
    setPreviewBroken(false);
    setCandidates([]);
    setSelected(null);

    (async () => {
      const check = await checkImage(file);
      if (!alive) return;
      if (!check.ok) {
        setFile(null);
        setProblem(check.problem);
        return;
      }
      setProblem(null);
      setOcr({ phase: 'running', progress: 0, label: 'OCR 엔진을 불러오는 중' });
      try {
        const text = await recognizeImage(
          file,
          (p) => alive && setOcr({ phase: 'running', progress: p.progress, label: p.label }),
          abort.signal,
        );
        if (!alive) return;
        const found = extractDateCandidates(text);
        setCandidates(found);
        setOcr({ phase: 'done', text });
        if (!titleTouched.current) setTitle(suggestTitle(text));
        // 후보가 하나뿐일 때만 미리 골라 둔다. 여러 개면 사용자가 고른다.
        if (found.length === 1 && !dateTouched.current) {
          setSelected(0);
          setDate(found[0].iso);
          setConfirmed(false);
        }
      } catch {
        if (alive) setOcr({ phase: 'failed' });
      }
    })();

    return () => {
      alive = false;
      abort.abort();
      URL.revokeObjectURL(url);
    };
  }, [file, attempt]);

  const chosen = selected !== null ? candidates[selected] : null;
  const needsConfirm = !!chosen && chosen.needsConfirm && chosen.iso === date;
  const dateOk = isValidIso(date);
  const canSave = title.trim().length > 0 && dateOk && (!needsConfirm || confirmed);

  const saveHint = useMemo(() => {
    if (!title.trim()) return '제목을 입력해 주세요.';
    if (!dateOk) return candidates.length > 1 ? '날짜 후보를 고르거나 직접 입력해 주세요.' : '마감일을 입력해 주세요.';
    if (needsConfirm && !confirmed) return '추정한 날짜가 맞는지 확인해 주세요.';
    return '';
  }, [title, dateOk, needsConfirm, confirmed, candidates.length]);

  const discardTemp = () => {
    // 저장하든 취소하든 임시 이미지는 지운다.
    if (sharedId) deleteSharedImage(sharedId).catch(() => {});
  };

  const pickCandidate = (i: number) => {
    setSelected(i);
    setDate(candidates[i].iso);
    setConfirmed(false);
    dateTouched.current = false;
  };

  const pickFile = (f: File) => {
    setProblem(null);
    setOcr({ phase: 'idle' });
    setFile(f);
  };

  const showForm = !loadingShare;

  return (
    <div className="screen">
      <header className="topbar">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            discardTemp();
            onCancel();
          }}
        >
          취소
        </button>
        <h1>마감 등록</h1>
        <span className="topbar-spacer" />
      </header>

      <main className="content">
        {loadingShare && <p className="muted center">공유한 이미지를 불러오는 중…</p>}

        {problem && (
          <section className="notice" role="alert" data-testid="image-problem">
            <p>
              <strong>{PROBLEM_MESSAGE[problem]}</strong>
            </p>
            <p className="muted">사진을 직접 고르거나, 아래에 제목과 날짜를 바로 입력할 수 있어요.</p>
            <PhotoButton onPick={pickFile}>사진 선택</PhotoButton>
          </section>
        )}

        {source.kind === 'shared' && source.more && !problem && (
          <p className="muted small">여러 장을 공유해서 첫 번째 이미지만 사용했어요.</p>
        )}

        {file && previewUrl && (
          <section className="preview">
            {previewBroken ? (
              <div className="preview-broken">미리보기를 표시할 수 없어요</div>
            ) : (
              <img src={previewUrl} alt="등록할 이미지 미리보기" onError={() => setPreviewBroken(true)} />
            )}
          </section>
        )}

        {ocr.phase === 'running' && (
          <section className="ocr" aria-live="polite" data-testid="ocr-running">
            <div className="ocr-row">
              <span>{ocr.label}</span>
              <span>{Math.round(ocr.progress * 100)}%</span>
            </div>
            <progress value={ocr.progress} max={1} />
            <p className="muted small">이미지는 이 기기 안에서만 처리돼요. 기다리는 동안 아래에 직접 입력해도 됩니다.</p>
          </section>
        )}

        {ocr.phase === 'failed' && (
          <section className="notice" role="alert" data-testid="ocr-failed">
            <p>
              <strong>이미지에서 글자를 읽지 못했어요.</strong>
            </p>
            <p className="muted">아래에 제목과 날짜를 직접 입력해 주세요.</p>
            <button type="button" className="btn btn-outline" onClick={() => setAttempt((n) => n + 1)}>
              OCR 다시 시도
            </button>
          </section>
        )}

        {ocr.phase === 'done' && candidates.length === 0 && (
          <section className="notice" data-testid="no-dates">
            <p>
              <strong>이미지에서 날짜를 찾지 못했어요.</strong>
            </p>
            <p className="muted">아래에 마감일을 직접 입력해 주세요.</p>
          </section>
        )}

        {candidates.length > 0 && (
          <section>
            <h2>{candidates.length > 1 ? `날짜 후보 ${candidates.length}개 — 마감일을 골라 주세요` : '찾은 날짜'}</h2>
            <ul className="candidates">
              {candidates.map((c, i) => (
                <li key={`${c.iso}-${i}`}>
                  <label className={`candidate${selected === i && c.iso === date ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="date-candidate"
                      checked={selected === i && c.iso === date}
                      onChange={() => pickCandidate(i)}
                    />
                    <span className="candidate-body">
                      <span className="candidate-date">
                        {formatKoreanDate(c.iso)}
                        {c.needsConfirm && <em className="badge badge-warn">{KIND_BADGE[c.kind]}</em>}
                      </span>
                      <span className="candidate-context">
                        {c.context.slice(0, c.matchStart)}
                        <mark>{c.context.slice(c.matchStart, c.matchStart + c.matchLength)}</mark>
                        {c.context.slice(c.matchStart + c.matchLength)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}

        {showForm && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!canSave) return;
              discardTemp();
              onSave(title.trim(), date);
            }}
          >
            <label className="field">
              <span>제목</span>
              <input
                type="text"
                value={title}
                maxLength={80}
                placeholder="예: 자료구조 보고서 제출"
                onChange={(e) => {
                  titleTouched.current = true;
                  setTitle(e.target.value);
                }}
              />
            </label>

            <label className="field">
              <span>마감일</span>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  // 사용자가 직접 입력한 날짜는 그 자체가 확정이다.
                  dateTouched.current = true;
                  setSelected(null);
                  setConfirmed(false);
                  setDate(e.target.value);
                }}
              />
            </label>

            {needsConfirm && chosen && (
              <div className="confirm" data-testid="confirm-box">
                <p>{chosen.reason}</p>
                <label className="check">
                  <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                  <span>
                    마감일은 <strong>{formatKoreanDate(date)}</strong>이 맞아요
                  </span>
                </label>
                <p className="muted small">다르다면 위 마감일을 직접 고쳐 주세요.</p>
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block" disabled={!canSave}>
              저장
            </button>
            {saveHint && <p className="muted small center">{saveHint}</p>}
          </form>
        )}

        {ocr.phase === 'done' && ocr.text.trim() && (
          <details className="raw">
            <summary>인식한 원문 보기</summary>
            <pre>{ocr.text.trim()}</pre>
            <p className="muted small">원문은 저장하지 않으며, 이 화면을 닫으면 사라져요.</p>
          </details>
        )}
      </main>
    </div>
  );
}
