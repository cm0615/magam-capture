import { useEffect, useState } from 'react';
import { daysUntil, formatKoreanDate } from '../lib/dateParser';
import { downloadIcs } from '../lib/ics';
import { sortByDate } from '../lib/storage';
import type { Deadline } from '../lib/types';
import EditSheet from './EditSheet';
import InstallCard from './InstallCard';
import PhotoButton from './PhotoButton';

interface Props {
  deadlines: Deadline[];
  saveFailed: boolean;
  onPickImage: (file: File) => void;
  onManual: () => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string, title: string, date: string) => void;
}

function dday(iso: string): { label: string; tone: 'late' | 'soon' | 'normal' } {
  const n = daysUntil(iso);
  if (n < 0) return { label: `${-n}일 지남`, tone: 'late' };
  if (n === 0) return { label: '오늘', tone: 'soon' };
  return { label: `D-${n}`, tone: n <= 3 ? 'soon' : 'normal' };
}

export default function Home({ deadlines, saveFailed, onPickImage, onManual, onToggle, onDelete, onEdit }: Props) {
  const [editing, setEditing] = useState<Deadline | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  // '삭제' 확인 상태는 잠시 뒤 스스로 풀린다.
  useEffect(() => {
    if (!deleting) return;
    const t = setTimeout(() => setDeleting(null), 4000);
    return () => clearTimeout(t);
  }, [deleting]);

  const sorted = sortByDate(deadlines);
  const open = sorted.filter((d) => !d.done);
  const done = sorted.filter((d) => d.done);

  const renderItem = (d: Deadline) => {
    const badge = dday(d.date);
    return (
      <li key={d.id} className={`item${d.done ? ' is-done' : ''}`} data-testid="deadline-item">
        <label className="item-check">
          <input
            type="checkbox"
            checked={d.done}
            onChange={() => onToggle(d.id)}
            aria-label={`${d.title} 완료 표시`}
          />
        </label>
        <div className="item-body">
          <p className="item-title">{d.title}</p>
          <p className="item-date">
            {formatKoreanDate(d.date)}
            {!d.done && <span className={`badge badge-${badge.tone}`}>{badge.label}</span>}
          </p>
          <div className="item-actions">
            <button type="button" className="link" onClick={() => setEditing(d)}>
              수정
            </button>
            {deleting === d.id ? (
              <button type="button" className="link link-danger" onClick={() => onDelete(d.id)}>
                정말 삭제
              </button>
            ) : (
              <button type="button" className="link" onClick={() => setDeleting(d.id)}>
                삭제
              </button>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="screen">
      <header className="hero">
        <h1>마감캡처</h1>
        <p>스크린샷 속 마감일을 찾아 목록으로 정리해요.</p>
        <div className="hero-actions">
          <PhotoButton onPick={onPickImage}>사진 선택</PhotoButton>
          <button type="button" className="btn btn-outline" onClick={onManual}>
            직접 입력
          </button>
        </div>
      </header>

      <main className="content">
        {saveFailed && (
          <p className="notice" role="alert">
            이 브라우저에 저장하지 못했어요. 저장 공간이나 비공개 모드를 확인해 주세요.
          </p>
        )}

        <section>
          <div className="section-head">
            <h2>마감 목록</h2>
            {open.length > 0 && (
              <button type="button" className="link" onClick={() => downloadIcs(open)}>
                캘린더로 내보내기 (.ics)
              </button>
            )}
          </div>
          {open.length === 0 ? (
            <p className="empty" data-testid="empty-list">
              {done.length ? '남은 마감이 없어요.' : '아직 등록한 마감이 없어요. 스크린샷을 골라 첫 마감을 등록해 보세요.'}
            </p>
          ) : (
            <ul className="list" data-testid="open-list">
              {open.map(renderItem)}
            </ul>
          )}
        </section>

        {done.length > 0 && (
          <section>
            <h2>완료 {done.length}</h2>
            <ul className="list" data-testid="done-list">
              {done.map(renderItem)}
            </ul>
          </section>
        )}

        <InstallCard />

        <p className="muted small center">
          이미지와 인식한 글자는 이 기기 밖으로 나가지 않아요. 저장하는 것은 제목·날짜·완료 여부뿐이에요.
        </p>
      </main>

      {editing && (
        <EditSheet
          deadline={editing}
          onClose={() => setEditing(null)}
          onSave={(title, date) => {
            onEdit(editing.id, title, date);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
