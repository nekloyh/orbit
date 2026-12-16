import { describe, expect, it } from 'vitest';
import { healthFromRows, healthLine, healthToday } from './todayStatus';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Plan, type Session, type StoredPlan } from './types';

// Tuần 14–20/12/2026: thứ Hai 14 … Chủ nhật 20. Lịch 4 tuần, tập thứ Hai, Tư, Sáu: 12 buổi.
const P: Plan = {
  format: WORKOUT_FORMAT,
  version: WORKOUT_VERSION,
  title: 'Lịch thử',
  weeks: 4,
  startDate: '2026-12-14',
  schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
  exercises: [{ id: 'ep-nguc', name: 'Ép ngực máy', equipment: 'máy', unit: 'kg', step: 5, setup: [], regions: [], cues: [], alternatives: [] }],
  days: [{ id: 'A', name: 'Toàn thân', items: [{ exercise: 'ep-nguc', sets: 3, reps: [10, 12], load: 40, restSec: 90 }] }],
  deloadWeeks: [],
};

function session(index: number, date: string, p: Partial<Session> = {}): Session {
  const startedAt = new Date(`${date}T18:00:00`).getTime();
  return { id: `s${index}-${date}`, planId: 'p', index, date, readiness: { kind: 'khỏe' }, exercises: [], status: 'xong', startedAt, finishedAt: startedAt + 41 * 60_000, ...p };
}

describe('Vòng nhỏ Sức khỏe: buổi đã tập và buổi của hôm nay (D-129)', () => {
  it('thứ tập chưa tập: có buổi hôm nay; tập xong thì thôi', () => {
    expect(healthToday(P, [], '2026-12-14', null)).toEqual({ done: 0, total: 12, sessionToday: true });
    expect(healthToday(P, [session(0, '2026-12-14')], '2026-12-14', null)).toEqual({ done: 1, total: 12, sessionToday: false });
  });

  it('đang tập dở: vẫn là có buổi hôm nay', () => {
    const live = session(0, '2026-12-14', { status: 'đang tập', finishedAt: undefined });
    expect(healthToday(P, [live], '2026-12-14', null)).toMatchObject({ done: 0, sessionToday: true });
  });

  it('ngày nghỉ: không có buổi, trừ khi đã chạm "Tập sớm" hôm nay', () => {
    expect(healthToday(P, [], '2026-12-15', null).sessionToday).toBe(false);
    expect(healthToday(P, [], '2026-12-15', '2026-12-15|0').sessionToday).toBe(true);
    // "Tập sớm" của hôm qua hết hiệu lực.
    expect(healthToday(P, [], '2026-12-15', '2026-12-14|0').sessionToday).toBe(false);
  });

  it('đã xong rồi chạm "Tập sớm" cho buổi kế tiếp: có buổi cho tới khi tập xong buổi đó', () => {
    const mon = session(0, '2026-12-14');
    expect(healthToday(P, [mon], '2026-12-14', '2026-12-14|1').sessionToday).toBe(true);
    expect(healthToday(P, [mon, session(1, '2026-12-14', { id: 'them' })], '2026-12-14', '2026-12-14|1')).toEqual({ done: 2, total: 12, sessionToday: false });
  });

  it('hết chu kỳ: không còn buổi nào', () => {
    const all = Array.from({ length: 12 }, (_, i) => session(i, '2026-12-14', { id: `s${i}` }));
    expect(healthToday(P, all, '2026-12-16', null)).toEqual({ done: 12, total: 12, sessionToday: false });
  });
});

describe('healthLine: dòng của vòng nhỏ, cùng cho HealthShell và lượt tính lúc rảnh (D-129)', () => {
  const stored: StoredPlan = { id: 'p', plan: P, importedAt: 1, active: true };

  it('chưa có lịch: 0 trên 0, không báo', () => {
    expect(healthLine(null, [], '2026-12-14', null)).toEqual({ day: '2026-12-14', share: 0, count: [0, 0], alert: null });
  });

  it('thứ tập chưa tập: báo; số theo healthToday', () => {
    const s = [session(0, '2026-12-14')];
    expect(healthLine(stored, s, '2026-12-16', null)).toEqual({ day: '2026-12-16', share: 1 / 12, count: [1, 12], alert: 'session' });
    expect(healthLine(stored, s, '2026-12-15', null).alert).toBeNull();
  });
});

describe('healthFromRows: dòng thô của ba bảng Sức khỏe → lịch đang dùng và buổi của nó, như kho đọc', () => {
  const plan = (id: string, importedAt: number, active: boolean): StoredPlan => ({ id, plan: P, importedAt, active });
  const s0 = session(0, '2026-12-14');
  const s1 = session(1, '2026-12-16');

  it('lịch đang dùng, buổi đã xong của lịch đó và buổi đang tập, xếp theo thứ tự buổi', () => {
    const live = session(2, '2026-12-18', { id: 'live', status: 'đang tập', finishedAt: undefined });
    const other = session(0, '2026-12-01', { id: 'khac', planId: 'cu' });
    const r = healthFromRows({ plans: [plan('cu', 1, false), plan('p', 2, true)], sessions: [s1, other, s0], current: [live] });
    expect(r.plan?.id).toBe('p');
    expect(r.sessions.map((s) => s.id)).toEqual([s0.id, s1.id, 'live']);
  });

  it('dòng hỏng bỏ qua; không lịch nào đang dùng thì lấy lịch nhập sau cùng; hai lịch đang dùng thì giữ lịch nhập trước', () => {
    expect(healthFromRows({ plans: [{ id: 'hong' }, plan('a', 1, false), plan('p', 5, false)], sessions: [{ id: 'x' }, s0], current: [] }).plan?.id).toBe('p');
    expect(healthFromRows({ plans: [plan('p', 2, true), plan('a', 1, true)], sessions: [], current: [] }).plan?.id).toBe('a');
  });

  it('buổi đang tập trùng mã một buổi đã xong, hay buổi "xong" nằm ở bảng đang tập: không tính', () => {
    const dup = { ...s0, status: 'đang tập', finishedAt: undefined };
    const r = healthFromRows({ plans: [plan('p', 1, true)], sessions: [s0], current: [dup, s1] });
    expect(r.sessions.map((s) => s.id)).toEqual([s0.id]);
  });

  it('chưa có lịch nào: null và không buổi nào', () => {
    expect(healthFromRows({ plans: [], sessions: [s0], current: [] })).toEqual({ plan: null, sessions: [] });
  });

  it('cùng số với HealthShell: healthLine trên dòng thô bằng healthLine trên lịch và buổi đã đọc', () => {
    const rows = { plans: [plan('p', 1, true)], sessions: [s0, s1], current: [] };
    const r = healthFromRows(rows);
    expect(healthLine(r.plan, r.sessions, '2026-12-18', null)).toEqual(healthLine(plan('p', 1, true), [s0, s1], '2026-12-18', null));
    expect(healthLine(r.plan, r.sessions, '2026-12-18', null)).toMatchObject({ count: [2, 12], alert: 'session' });
  });
});
