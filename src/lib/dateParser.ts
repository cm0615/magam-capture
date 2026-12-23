/**
 * OCR 원문에서 날짜 후보를 찾는다.
 *
 * 원칙: 연·월·일이 모두 적힌 날짜만 '확실한 날짜'로 본다.
 * 연도가 없거나(12월 20일, 12/20), 두 자리 연도이거나(26.12.20), 상대적인 표현(내일, 다음 주 금요일, D-3)은
 * 오늘 날짜를 기준으로 추정만 하고 needsConfirm 으로 표시해서 사용자가 직접 확인하게 한다.
 */

export type DateKind = 'absolute' | 'no-year' | 'relative';

export interface DateCandidate {
  /** YYYY-MM-DD */
  iso: string;
  kind: DateKind;
  /** 원문에서 날짜로 읽은 부분 */
  matched: string;
  /** 주변 문장 */
  context: string;
  /** context 안에서 matched 가 시작하는 위치와 길이 */
  matchStart: number;
  matchLength: number;
  needsConfirm: boolean;
  /** 확인이 필요한 이유 (needsConfirm 일 때) */
  reason?: string;
  score: number;
}

const DEADLINE_WORDS = /마감|까지|기한|제출|접수|신청|납부|만료|종료|due|deadline|until|\bby\b|expire|submit/i;
const WEEKDAYS_KO = '일월화수목금토';
const WEEKDAYS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_EN_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const pad = (n: number) => String(n).padStart(2, '0');

export function toIso(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function isoOf(date: Date): string {
  return toIso(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function isValidYmd(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(y, m, 0).getDate();
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

/** 연도가 없는 날짜: 오늘이거나 앞으로 올 가장 가까운 해로 추정한다. */
function guessYear(m: number, d: number, today: Date): number | null {
  const y = today.getFullYear();
  for (const cand of [y, y + 1, y + 2, y + 3, y + 4]) {
    if (isValidYmd(cand, m, d) && toIso(cand, m, d) >= isoOf(today)) return cand;
  }
  return null;
}

interface RawHit {
  start: number;
  end: number;
  iso: string;
  kind: DateKind;
  needsConfirm: boolean;
  reason?: string;
}

type Rule = {
  re: RegExp;
  read: (m: RegExpExecArray, today: Date) => Omit<RawHit, 'start' | 'end'> | null;
};

const absolute = (y: number, m: number, d: number): Omit<RawHit, 'start' | 'end'> | null =>
  isValidYmd(y, m, d) ? { iso: toIso(y, m, d), kind: 'absolute', needsConfirm: false } : null;

const twoDigitYear = (yy: number, m: number, d: number): Omit<RawHit, 'start' | 'end'> | null => {
  const y = 2000 + yy;
  return isValidYmd(y, m, d)
    ? { iso: toIso(y, m, d), kind: 'absolute', needsConfirm: true, reason: `연도가 두 자리라서 ${y}년으로 추정했어요.` }
    : null;
};

const noYear = (m: number, d: number, today: Date): Omit<RawHit, 'start' | 'end'> | null => {
  const y = guessYear(m, d, today);
  return y === null
    ? null
    : { iso: toIso(y, m, d), kind: 'no-year', needsConfirm: true, reason: `연도가 적혀 있지 않아 ${y}년으로 추정했어요.` };
};

const relative = (date: Date, label: string): Omit<RawHit, 'start' | 'end'> => ({
  iso: isoOf(date),
  kind: 'relative',
  needsConfirm: true,
  reason: `'${label}'은(는) 오늘을 기준으로 계산한 날짜예요.`,
});

/** 이번 주(월요일 시작) 기준 weekOffset 주 뒤의 해당 요일 */
function weekdayInWeek(today: Date, weekday: number, weekOffset: number): Date {
  const mondayBased = (today.getDay() + 6) % 7;
  const target = (weekday + 6) % 7;
  return addDays(today, target - mondayBased + 7 * weekOffset);
}

/** 오늘 포함, 가장 가까운 해당 요일 */
function upcomingWeekday(today: Date, weekday: number): Date {
  return addDays(today, (weekday - today.getDay() + 7) % 7);
}

// 앞에 있는 규칙이 먼저 자리를 차지한다(구체적인 형식 → 느슨한 형식 순).
const RULES: Rule[] = [
  // 2026년 12월 20일
  {
    re: /(?<!\d)(20\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,
    read: (m) => absolute(+m[1], +m[2], +m[3]),
  },
  // 26년 12월 20일
  {
    re: /(?<!\d)(\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,
    read: (m) => twoDigitYear(+m[1], +m[2], +m[3]),
  },
  // 2026.12.20 / 2026-12-20 / 2026/12/20 / 2026. 12. 20.
  {
    re: /(?<!\d)(20\d{2})\s*([.\-/])\s*(\d{1,2})\s*\2\s*(\d{1,2})(?!\d)/g,
    read: (m) => absolute(+m[1], +m[3], +m[4]),
  },
  // December 20, 2026 / Dec 20 / Dec. 20th
  {
    re: new RegExp(`\\b${MONTH_EN_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:\\s*,?\\s*(20\\d{2})(?!\\d))?`, 'gi'),
    read: (m, today) => {
      const month = MONTHS_EN.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
      return m[3] ? absolute(+m[3], month, +m[2]) : noYear(month, +m[2], today);
    },
  },
  // 20 December 2026 / 20 Dec
  {
    re: new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_EN_RE}\\b\\.?(?:\\s*,?\\s*(20\\d{2})(?!\\d))?`, 'gi'),
    read: (m, today) => {
      const month = MONTHS_EN.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
      return m[3] ? absolute(+m[3], month, +m[1]) : noYear(month, +m[1], today);
    },
  },
  // 26.12.20 / 26-12-20 / 26/12/20
  {
    re: /(?<![\d.\-/])(\d{2})([.\-/])(\d{1,2})\2(\d{1,2})(?![\d.\-/]\d|\d)/g,
    read: (m) => twoDigitYear(+m[1], +m[3], +m[4]),
  },
  // 12월 20일
  {
    re: /(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,
    read: (m, today) => noYear(+m[1], +m[2], today),
  },
  // 12/20
  {
    re: /(?<![\d/.])(\d{1,2})\s?\/\s?(\d{1,2})(?![\d/])/g,
    read: (m, today) => noYear(+m[1], +m[2], today),
  },
  // 12.20(금) — 점으로 구분한 월.일은 요일이 붙어 있을 때만 날짜로 본다(소수·버전 번호와 구분).
  {
    re: /(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.?\s?\(\s?[일월화수목금토]\s?\)/g,
    read: (m, today) => noYear(+m[1], +m[2], today),
  },
  // D-3
  {
    re: /\bD\s?-\s?(\d{1,3})(?!\d)/g,
    read: (m, today) => relative(addDays(today, +m[1]), m[0]),
  },
  { re: /\bD\s?-\s?day\b/gi, read: (m, today) => relative(today, m[0]) },
  // 3일 후 / 3일 뒤 / 3일 이내 / 2주 후
  {
    re: /(?<!\d)(\d{1,3})\s*일\s*(?:후|뒤|이내|안에|남음)/g,
    read: (m, today) => relative(addDays(today, +m[1]), m[0]),
  },
  {
    re: /(?<!\d)(\d{1,2})\s*주\s*(?:후|뒤|이내|안에)/g,
    read: (m, today) => relative(addDays(today, 7 * +m[1]), m[0]),
  },
  // 이번 주 금요일 / 다음 주 월요일 / 다다음 주 수요일
  {
    re: /(이번|금|다음|차|다다음)\s?주\s*([일월화수목금토])\s?요일/g,
    read: (m, today) => {
      const offset = m[1] === '다다음' ? 2 : m[1] === '다음' || m[1] === '차' ? 1 : 0;
      return relative(weekdayInWeek(today, WEEKDAYS_KO.indexOf(m[2]), offset), m[0]);
    },
  },
  // 금요일 (가장 가까운 금요일)
  {
    re: /([일월화수목금토])요일/g,
    read: (m, today) => relative(upcomingWeekday(today, WEEKDAYS_KO.indexOf(m[1])), m[0]),
  },
  { re: /모레|내일\s?모레/g, read: (m, today) => relative(addDays(today, 2), m[0]) },
  { re: /내일/g, read: (m, today) => relative(addDays(today, 1), m[0]) },
  { re: /오늘/g, read: (m, today) => relative(today, m[0]) },
  { re: /\btomorrow\b/gi, read: (m, today) => relative(addDays(today, 1), m[0]) },
  { re: /\b(?:today|tonight)\b/gi, read: (m, today) => relative(today, m[0]) },
  {
    re: /\bin\s+(\d{1,3})\s+days?\b/gi,
    read: (m, today) => relative(addDays(today, +m[1]), m[0]),
  },
  {
    re: /\b(next|this)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi,
    read: (m, today) => {
      const wd = WEEKDAYS_EN.indexOf(m[2].toLowerCase());
      const next = m[1].toLowerCase() === 'next';
      return relative(next ? weekdayInWeek(today, wd, 1) : upcomingWeekday(today, wd), m[0]);
    },
  },
];

function buildContext(text: string, start: number, end: number): { context: string; matchStart: number } {
  let ls = text.lastIndexOf('\n', start - 1) + 1;
  let le = text.indexOf('\n', end);
  if (le === -1) le = text.length;
  // 날짜만 있는 짧은 줄이면 앞뒤 줄을 붙여서 무엇의 날짜인지 보이게 한다.
  if (text.slice(ls, le).trim().length < (end - start) + 6) {
    if (ls > 0) ls = text.lastIndexOf('\n', ls - 2) + 1;
    if (le < text.length) {
      const next = text.indexOf('\n', le + 1);
      le = next === -1 ? text.length : next;
    }
  }
  const from = Math.max(ls, start - 40);
  const to = Math.min(le, end + 40);
  const prefix = from > ls ? '…' : '';
  const suffix = to < le ? '…' : '';
  const body = text.slice(from, to).replace(/\s/g, ' ');
  const lead = body.length - body.trimStart().length;
  return {
    context: prefix + body.trim() + suffix,
    matchStart: prefix.length + (start - from) - lead,
  };
}

export function extractDateCandidates(text: string, today: Date = new Date()): DateCandidate[] {
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayIso = isoOf(base);
  const hits: RawHit[] = [];

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (m[0].length === 0) {
        rule.re.lastIndex++;
        continue;
      }
      if (hits.some((h) => start < h.end && end > h.start)) continue;
      const read = rule.read(m, base);
      if (read) hits.push({ start, end, ...read });
    }
  }

  hits.sort((a, b) => a.start - b.start);

  const candidates = hits.map((h): DateCandidate & { pos: number } => {
    const { context, matchStart } = buildContext(text, h.start, h.end);
    const matched = text.slice(h.start, h.end).replace(/\s/g, ' ');
    let score = 0;
    if (DEADLINE_WORDS.test(context)) score += 3;
    if (h.kind === 'absolute' && !h.needsConfirm) score += 1;
    if (h.kind === 'relative') score -= 1;
    if (h.iso < todayIso) score -= 2;
    return {
      iso: h.iso,
      kind: h.kind,
      matched,
      context,
      matchStart,
      matchLength: matched.length,
      needsConfirm: h.needsConfirm,
      reason: h.reason,
      score,
      pos: h.start,
    };
  });

  // 같은 날짜가 여러 번 나오면 점수가 높은 것 하나만 남긴다.
  const best = new Map<string, DateCandidate & { pos: number }>();
  for (const c of candidates) {
    const prev = best.get(c.iso);
    if (!prev || c.score > prev.score || (c.score === prev.score && !c.needsConfirm && prev.needsConfirm)) {
      best.set(c.iso, c);
    }
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.pos - b.pos)
    .slice(0, 8)
    .map(({ pos: _pos, ...c }) => c);
}

/** OCR 원문에서 제목으로 쓸 만한 줄을 고른다. 사용자가 고칠 수 있는 초안일 뿐이다. */
export function suggestTitle(text: string): string {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  for (const line of lines.slice(0, 12)) {
    const letters = (line.match(/[가-힣A-Za-z]/g) ?? []).length;
    if (letters < 3 || letters / line.length < 0.5) continue;
    if (line.length > 40) return line.slice(0, 40).trim();
    return line;
  }
  return '';
}

const WEEKDAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'];

export function formatKoreanDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!isValidYmd(y, m, d)) return iso;
  return `${y}년 ${m}월 ${d}일 (${WEEKDAY_LABEL[new Date(y, m - 1, d).getDay()]})`;
}

export function isValidIso(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return !!m && isValidYmd(+m[1], +m[2], +m[3]);
}

/** 오늘부터 마감일까지 남은 날 수 (지났으면 음수) */
export function daysUntil(iso: string, today: Date = new Date()): number {
  const [y, m, d] = iso.split('-').map(Number);
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - a) / 86_400_000);
}
