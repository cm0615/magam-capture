import { useState } from 'react';
import { isValidIso } from '../lib/dateParser';
import type { Deadline } from '../lib/types';

interface Props {
  deadline: Deadline;
  onSave: (title: string, date: string) => void;
  onClose: () => void;
}

export default function EditSheet({ deadline, onSave, onClose }: Props) {
  const [title, setTitle] = useState(deadline.title);
  const [date, setDate] = useState(deadline.date);
  const ok = title.trim().length > 0 && isValidIso(date);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet"
        role="dialog"
        aria-label="마감 수정"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onSave(title.trim(), date);
        }}
      >
        <h2>마감 수정</h2>
        <label className="field">
          <span>제목</span>
          <input type="text" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>
        <label className="field">
          <span>마감일</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div className="sheet-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="btn btn-primary" disabled={!ok}>
            수정 저장
          </button>
        </div>
      </form>
    </div>
  );
}
