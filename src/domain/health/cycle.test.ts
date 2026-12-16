import { describe, expect, it } from 'vitest';
import { cycleEndSentence, cycleGain, cycleLine, cyclePace, cycleSpanLine, paceTitle } from './cycle';
import { cycleHero } from './progress';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type Plan, type Session, type SetLog } from './types';

const ex = (id: string, name: string, p: Partial<Exercise> = {}): Exercise => ({ id, name, equipment: 'máy', unit: 'kg', step: 5, setup: [], regions: [], cues: [], alternatives: [], ...p });

/** 6 tuần × 3 buổi, bắt đầu thứ Hai 07/12/2026, tuần 6 tập nhẹ. */
function makePlan(p: Partial<Plan> = {}): Plan {
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: 'Toàn thân 3 buổi',
    weeks: 6,
    startDate: '2026-12-07',
    schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
    exercises: [ex('dap-dui', 'Đạp đùi máy'), ex('day-nguc', 'Đẩy ngực máy'), ex('keo-xo', 'Kéo xô máy', { unit: 'nấc', step: 1 }), ex('hit-dat', 'Hít đất', { equipment: 'thân người', unit: 'thân', step: 0 })],
    days: [{ id: 'A', name: 'Buổi A', items: [{ exercise: 'dap-dui', sets: 3, reps: [10, 12], load: 50, restSec: 90 }] }],
    deloadWeeks: [6],
    ...p,
  };
}

const sets = (load: number | null, reps: number[]): SetLog[] => reps.map((r) => ({ reps: r, load, done: true }));
const log = (exercise: string, s: SetLog[]): ExerciseLog => ({ exercise, planned: exercise, sets: s });
let seq = 0;
function session(index: number, date: string, exercises: ExerciseLog[] = [], p: Partial<Session> = {}): Session {
  seq++;
  return { id: `s${seq}`, planId: 'p', index, date, readiness: { kind: 'khỏe' }, exercises, status: 'xong', startedAt: Date.parse(`${date}T18:00:00Z`) + seq, finishedAt: Date.parse(`${date}T18:45:00Z`), ...p };
}
/** `n` buổi liền nhau từ thứ tự 0, ngày `date`. */
const many = (n: number, date = '2026-12-07'): Session[] => Array.from({ length: n }, (_, i) => session(i, date));

describe('nhịp của chu kỳ: Đúng / Lệch quỹ đạo', () => {
  it('tuần đầu chưa hết thì chưa đòi buổi nào', () => {
    const p = cyclePace(makePlan(), [], '2026-12-13');
    expect(p).toEqual({ on: true, required: 0, done: 0, short: 0, weeks: 0 });
    expect(paceTitle(p)).toBe('Đúng quỹ đạo');
  });

  it('qua một tuần trọn thì đòi đủ số buổi mỗi tuần; thiếu thì lệch và nói thiếu mấy buổi', () => {
    expect(cyclePace(makePlan(), many(3), '2026-12-14')).toMatchObject({ on: true, required: 3, short: 0, weeks: 1 });
    const off = cyclePace(makePlan(), many(1), '2026-12-21');
    expect(off).toMatchObject({ on: false, required: 6, done: 1, short: 5, weeks: 2 });
    expect(paceTitle(off)).toBe('Lệch quỹ đạo');
  });

  it('tập trước ngày ghi trong lịch thì tính từ buổi đầu; ngày bắt đầu ở tương lai thì chưa đòi', () => {
    const early = [session(0, '2026-11-30')];
    expect(cyclePace(makePlan(), early, '2026-12-08')).toMatchObject({ weeks: 1, required: 3, on: false, short: 2 });
    expect(cyclePace(makePlan({ startDate: '2026-12-28' }), [], '2026-12-08')).toMatchObject({ weeks: 0, required: 0, on: true });
  });

  it('không đòi quá tổng buổi của chu kỳ; buổi đang tập không tính', () => {
    expect(cyclePace(makePlan(), many(18), '2027-03-01')).toMatchObject({ required: 18, on: true });
    const live = [...many(2), session(2, '2026-12-14', [], { status: 'đang tập' })];
    expect(cyclePace(makePlan(), live, '2026-12-14')).toMatchObject({ done: 2, required: 3, short: 1 });
  });
});

describe('dòng dưới vòng chu kỳ', () => {
  it('tuần, nhịp, tuần nhẹ kế tiếp', () => {
    const plan = makePlan();
    const s = many(4);
    expect(cycleLine(plan, cycleHero(plan, s), cyclePace(plan, s, '2026-12-14')).text).toBe('Tuần 2/6 · Đúng quỹ đạo · tuần 6 tập nhẹ');
    const off = cycleLine(plan, cycleHero(plan, s), cyclePace(plan, s, '2026-12-21'));
    expect(off).toMatchObject({ week: 'Tuần 2/6', pace: 'Lệch quỹ đạo · thiếu 2 buổi', light: 'tuần 6 tập nhẹ' });
  });

  it('đang ở tuần nhẹ thì nói "tuần nhẹ"; không còn tuần nhẹ phía trước thì bỏ', () => {
    const plan = makePlan();
    const s = many(15);
    expect(cycleLine(plan, cycleHero(plan, s), cyclePace(plan, s, '2026-12-14')).text).toBe('Tuần 6/6 · Đúng quỹ đạo · tuần nhẹ');
    const none = makePlan({ deloadWeeks: [] });
    expect(cycleLine(none, cycleHero(none, many(1)), cyclePace(none, many(1), '2026-12-08')).text).toBe('Tuần 1/6 · Đúng quỹ đạo');
  });

  it('hết chu kỳ: "Hết chu kỳ", không nói nhịp', () => {
    const plan = makePlan();
    const s = many(18);
    expect(cycleLine(plan, cycleHero(plan, s), cyclePace(plan, s, '2027-01-30'))).toEqual({ week: 'Hết chu kỳ', pace: null, light: null, text: 'Hết chu kỳ' });
  });
});

describe('Hết vòng chu kỳ', () => {
  it('dòng nhỏ: số tuần và tuần nhẹ', () => {
    expect(cycleSpanLine(makePlan())).toBe('6 tuần · tuần 6 tập nhẹ');
    expect(cycleSpanLine(makePlan({ deloadWeeks: [] }))).toBe('6 tuần');
    expect(cycleSpanLine(makePlan({ deloadWeeks: [6, 3, 9] }))).toBe('6 tuần · tuần 3, 6 tập nhẹ');
  });

  it('bài tăng nhiều kg nhất thắng bài tăng nhiều phần trăm hơn', () => {
    const plan = makePlan();
    const s = [
      session(0, '2026-12-07', [log('dap-dui', sets(50, [12])), log('day-nguc', sets(20, [12]))]),
      session(1, '2026-12-09', [log('dap-dui', sets(65, [12])), log('day-nguc', sets(30, [12]))]),
    ];
    expect(cycleGain(plan, s)).toEqual({ name: 'Đạp đùi máy', change: '50 → 65 kg', text: 'Đạp đùi máy 50 → 65 kg, mức tăng nhiều nhất' });
  });

  it('không bài kg nào tăng thì xét nấc, rồi số lần', () => {
    const plan = makePlan();
    const nac = [session(0, '2026-12-07', [log('dap-dui', sets(50, [12])), log('keo-xo', sets(3, [10]))]), session(1, '2026-12-09', [log('dap-dui', sets(50, [12])), log('keo-xo', sets(5, [10]))])];
    expect(cycleGain(plan, nac).text).toBe('Kéo xô máy nấc 3 → 5, mức tăng nhiều nhất');
    const reps = [session(0, '2026-12-07', [log('hit-dat', sets(null, [8]))]), session(1, '2026-12-09', [log('hit-dat', sets(null, [15]))])];
    expect(cycleGain(plan, reps).text).toBe('Hít đất 8 → 15 lần, mức tăng nhiều nhất');
  });

  it('không bài nào tăng: nói số bài giữ mức; chưa có số đo nào thì nói vậy', () => {
    const plan = makePlan();
    const flat = [session(0, '2026-12-07', [log('dap-dui', sets(50, [12])), log('day-nguc', sets(30, [12]))]), session(1, '2026-12-09', [log('dap-dui', sets(45, [12])), log('day-nguc', sets(30, [12]))])];
    expect(cycleGain(plan, flat)).toEqual({ name: null, change: null, text: '2 bài giữ nguyên mức cả chu kỳ' });
    expect(cycleGain(plan, []).text).toBe('Chu kỳ này chưa có số đo của bài nào');
  });

  it('câu cho trình đọc màn hình có số buổi, số tuần và câu có số', () => {
    const plan = makePlan();
    const s = [session(0, '2026-12-07', [log('dap-dui', sets(50, [12]))]), ...many(16).slice(1), session(17, '2027-01-15', [log('dap-dui', sets(65, [12]))])];
    expect(cycleEndSentence(plan, s)).toBe('Hết vòng chu kỳ Toàn thân 3 buổi: đã tập 17 trên 18 buổi trong 6 tuần. Đạp đùi máy 50 → 65 kg, mức tăng nhiều nhất.');
  });
});
