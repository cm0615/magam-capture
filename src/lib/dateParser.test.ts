import { describe, expect, it } from 'vitest';
import { daysUntil, extractDateCandidates, formatKoreanDate, isValidIso, suggestTitle } from './dateParser';
import { buildIcs } from './ics';

// 2026-12-15 화요일
const TODAY = new Date(2026, 11, 15);
const find = (text: string) => extractDateCandidates(text, TODAY);

describe('연·월·일이 모두 있는 날짜', () => {
  it.each([
    ['제출 마감: 2026년 12월 22일 23:59까지', '2026-12-22'],
    ['2026 년 12 월 22 일', '2026-12-22'],
    ['기한 2026.12.22', '2026-12-22'],
    ['2026. 12. 22. (화)', '2026-12-22'],
    ['2027-01-05 까지', '2027-01-05'],
    ['2026/12/31', '2026-12-31'],
    ['Due December 20, 2026', '2026-12-20'],
    ['due 3 Jan 2027', '2027-01-03'],
  ])('%s → %s', (text, iso) => {
    const [c] = find(text);
    expect(c.iso).toBe(iso);
    expect(c.kind).toBe('absolute');
    expect(c.needsConfirm).toBe(false);
  });

  it('존재하지 않는 날짜는 버린다', () => {
    expect(find('2026년 2월 30일')).toEqual([]);
    expect(find('2026.13.01')).toEqual([]);
  });
});

describe('연도가 없는 날짜는 확인이 필요하다', () => {
  it('올해 남은 날짜는 올해로 추정', () => {
    const [c] = find('12월 18일까지 업로드');
    expect(c).toMatchObject({ iso: '2026-12-18', kind: 'no-year', needsConfirm: true });
    expect(c.reason).toContain('2026년');
  });
  it('이미 지난 월·일은 내년으로 추정', () => {
    expect(find('3월 2일 개강')[0]).toMatchObject({ iso: '2027-03-02', needsConfirm: true });
  });
  it('12/20, 12.20(일), Dec 20', () => {
    expect(find('마감 12/20')[0]).toMatchObject({ iso: '2026-12-20', needsConfirm: true });
    expect(find('12.20(일) 18시')[0]).toMatchObject({ iso: '2026-12-20', needsConfirm: true });
    expect(find('by Dec 20th')[0]).toMatchObject({ iso: '2026-12-20', needsConfirm: true });
  });
  it('두 자리 연도도 확인받는다', () => {
    expect(find('26.12.22 마감')[0]).toMatchObject({ iso: '2026-12-22', needsConfirm: true });
    expect(find('26년 12월 22일')[0]).toMatchObject({ iso: '2026-12-22', needsConfirm: true });
  });
  it('소수·버전 번호·시각은 날짜로 보지 않는다', () => {
    expect(find('평점 4.5 버전 1.2.3 오후 11:30 배터리 12.5%')).toEqual([]);
  });
});

describe('상대적인 날짜는 확인이 필요하다', () => {
  it.each([
    ['내일까지 제출', '2026-12-16'],
    ['모레 마감', '2026-12-17'],
    ['오늘 자정 마감', '2026-12-15'],
    ['D-3', '2026-12-18'],
    ['3일 후 마감', '2026-12-18'],
    ['2주 뒤', '2026-12-29'],
    ['이번 주 금요일까지', '2026-12-18'],
    ['다음 주 월요일', '2026-12-21'],
    ['금요일까지', '2026-12-18'],
    ['due tomorrow', '2026-12-16'],
    ['next Friday', '2026-12-25'],
  ])('%s → %s', (text, iso) => {
    const [c] = find(text);
    expect(c).toMatchObject({ iso, kind: 'relative', needsConfirm: true });
  });
});

describe('여러 날짜', () => {
  const text = [
    '자료구조 기말 보고서 제출 안내',
    '공지일: 2026년 12월 10일',
    '제출 마감: 2026년 12월 22일 23:59까지',
    '발표 자료는 12월 18일까지 업로드',
  ].join('\n');

  it('모든 날짜를 주변 문장과 함께 돌려준다', () => {
    const cs = find(text);
    expect(cs.map((c) => c.iso).sort()).toEqual(['2026-12-10', '2026-12-18', '2026-12-22']);
    for (const c of cs) {
      expect(c.context.slice(c.matchStart, c.matchStart + c.matchLength)).toBe(c.matched);
    }
    expect(cs.find((c) => c.iso === '2026-12-22')!.context).toContain('제출 마감');
  });
  it('마감 관련 단어가 있고 지나지 않은 날짜가 먼저 온다', () => {
    const cs = find(text);
    expect(cs[0].iso).toBe('2026-12-22');
    expect(cs[cs.length - 1].iso).toBe('2026-12-10');
  });
  it('겹치는 표현은 한 번만 잡는다', () => {
    expect(find('2026년 12월 22일')).toHaveLength(1);
    expect(find('다음 주 금요일')).toHaveLength(1);
  });
  it('날짜만 있는 줄은 앞뒤 줄을 문맥으로 붙인다', () => {
    const [c] = find('과제 제출 기한\n2026.12.22\n늦으면 감점');
    expect(c.context).toContain('과제 제출 기한');
  });
});

describe('보조 함수', () => {
  it('제목 추천', () => {
    expect(suggestTitle('10:19 ▮▮▮ 87%\n자료구조 기말 보고서 제출 안내\n공지일')).toBe('자료구조 기말 보고서 제출 안내');
    expect(suggestTitle('12:00\n---')).toBe('');
  });
  it('날짜 표시와 남은 날', () => {
    expect(formatKoreanDate('2026-12-22')).toBe('2026년 12월 22일 (화)');
    expect(daysUntil('2026-12-22', TODAY)).toBe(7);
    expect(daysUntil('2026-12-14', TODAY)).toBe(-1);
    expect(isValidIso('2026-02-30')).toBe(false);
    expect(isValidIso('2026-12-22')).toBe(true);
  });
});

describe('ICS 내보내기', () => {
  it('하루 종일 일정으로 만들고 특수 문자를 이스케이프한다', () => {
    const ics = buildIcs(
      [{ id: 'a1', title: '보고서, 발표; 준비', date: '2026-12-31', done: false }],
      new Date(Date.UTC(2026, 11, 15, 1, 2, 3)),
    );
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n');
    expect(ics).toContain('DTSTAMP:20261215T010203Z');
    expect(ics).toContain('SUMMARY:[마감] 보고서\\, 발표\; 준비');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('긴 줄은 75옥텟 이하로 접는다', () => {
    const ics = buildIcs([{ id: 'b', title: '가'.repeat(60), date: '2026-12-31', done: false }]);
    const enc = new TextEncoder();
    for (const line of ics.split('\r\n')) expect(enc.encode(line).length).toBeLessThanOrEqual(75);
  });
});
