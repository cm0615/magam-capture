import type { Deadline } from './types';

const KEY = 'magam-capture:deadlines:v1';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function loadDeadlines(): Deadline[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (d): d is Deadline =>
          !!d && typeof d.id === 'string' && typeof d.title === 'string' && typeof d.date === 'string' && ISO_DATE.test(d.date),
      )
      .map((d) => ({ id: d.id, title: d.title, date: d.date, done: d.done === true }));
  } catch {
    return [];
  }
}

/** 저장에 실패하면(저장 공간 부족, 비공개 모드 등) false를 돌려준다. */
export function saveDeadlines(list: Deadline[]): boolean {
  try {
    const minimal = list.map(({ id, title, date, done }) => ({ id, title, date, done }));
    localStorage.setItem(KEY, JSON.stringify(minimal));
    return true;
  } catch {
    return false;
  }
}

export function newId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 마감일이 빠른 순. 같은 날짜면 제목순. */
export function sortByDate(list: Deadline[]): Deadline[] {
  return [...list].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'ko'));
}
