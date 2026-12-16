import { describe, expect, it } from 'vitest';
import { muscleWeek } from './muscles';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type Plan, type PlanItem, type Session, type SetLog } from './types';

// Đạp đùi máy: đùi trước · Kéo xô máy: lưng · Đẩy ngực máy: ngực · Đẩy vai máy: vai. Tuần: thứ Hai 7/12 – CN 13/12/2026; 14/12 – 20/12.
const ex = (id: string, p: Partial<Exercise> = {}): Exercise => ({ id, name: id, equipment: 'máy', unit: 'kg', step: 5, setup: [], regions: [], cues: [], alternatives: [], image: { kind: 'catalog', id }, ...p });
const item = (exercise: string, sets = 3): PlanItem => ({ exercise, sets, reps: [10, 12], load: 40, restSec: 90 });
const makePlan = (p: Partial<Plan> = {}): Plan => ({
  format: WORKOUT_FORMAT,
  version: WORKOUT_VERSION,
  title: 'Thử',
  weeks: 3,
  startDate: '2026-12-07',
  schedule: { daysPerWeek: 2, weekdays: [1, 4] },
  exercises: ['dap-dui-may', 'keo-xo-may', 'day-nguc-may', 'day-vai-may'].map((id) => ex(id)),
  days: [
    { id: 'A', name: 'Buổi A', items: [item('dap-dui-may', 4), item('keo-xo-may')] },
    { id: 'B', name: 'Buổi B', items: [item('day-nguc-may'), item('day-vai-may', 2)] },
  ],
  deloadWeeks: [],
  ...p,
});
const sets = (done: number, total = done, p: Partial<SetLog> = {}): SetLog[] => Array.from({ length: total }, (_, i) => ({ reps: 10, load: 40, done: i < done, ...p }));
const log = (exercise: string, s: SetLog[], p: Partial<ExerciseLog> = {}): ExerciseLog => ({ exercise, planned: exercise, sets: s, ...p });
let seq = 0;
const session = (index: number, date: string, exercises: ExerciseLog[], p: Partial<Session> = {}): Session => ({
  id: `s${++seq}`,
  planId: 'p',
  index,
  date,
  readiness: { kind: 'khỏe' },
  exercises,
  status: 'xong',
  startedAt: Date.parse(`${date}T18:00:00Z`) + seq,
  ...p,
});
const table = (w: ReturnType<typeof muscleWeek>) => Object.fromEntries((w?.rows ?? []).map((r) => [r.title, `${r.done}/${r.planned}`]));
const plans = (plan: Plan = makePlan()) => [{ id: 'p', plan }];

describe('muscleWeek', () => {
  it('tuần này chưa tập: đủ hai buổi của lịch, chưa hiệp nào; theo thứ tự nhóm cơ', () => {
    const w = muscleWeek(plans(), 'p', [], '2026-12-09', '2026-12-09');
    expect(w?.rows.map((r) => r.title)).toEqual(['Ngực', 'Lưng', 'Vai', 'Đùi trước']);
    expect(table(w)).toEqual({ Ngực: '0/3', Lưng: '0/3', Vai: '0/2', 'Đùi trước': '0/4' });
  });

  it('đã tập buổi A: buổi B còn lại vẫn là vòng rỗng; hiệp thêm tính vào đã tập, không vào lịch', () => {
    const a = session(0, '2026-12-07', [log('dap-dui-may', [...sets(4), ...sets(1, 1, { extra: true })]), log('keo-xo-may', sets(2, 3))]);
    expect(table(muscleWeek(plans(), 'p', [a], '2026-12-09', '2026-12-09'))).toEqual({ Ngực: '0/3', Lưng: '2/3', Vai: '0/2', 'Đùi trước': '5/4' });
  });

  it('đủ số buổi tuần này thì không cộng thêm buổi nào; hiệp khởi động không tính', () => {
    const a = session(0, '2026-12-07', [log('dap-dui-may', [...sets(4), ...sets(1, 1, { extra: true, kind: 'khởi động' })])]);
    const b = session(1, '2026-12-10', [log('day-nguc-may', sets(3)), log('day-vai-may', sets(2))]);
    expect(table(muscleWeek(plans(), 'p', [a, b], '2026-12-13', '2026-12-13'))).toEqual({ Ngực: '3/3', Vai: '2/2', 'Đùi trước': '4/4' });
  });

  it('đổi sang bài nhóm khác: nhóm cũ vẫn thiếu, nhóm mới có phần đã tập; bỏ bài giữa chừng vẫn tính hiệp đã tích', () => {
    const b = session(0, '2026-12-07', [log('day-vai-may', sets(3), { planned: 'day-nguc-may' }), log('keo-xo-may', sets(1, 3), { skipped: 'khác' })]);
    const w = muscleWeek(plans(makePlan({ schedule: { daysPerWeek: 1, weekdays: [] } })), 'p', [b], '2026-12-07', '2026-12-07');
    expect(table(w)).toEqual({ Ngực: '0/3', Lưng: '1/3', Vai: '3/0' });
  });

  it('bài bị bỏ vì đau lúc bắt đầu (nhật ký không có hiệp): số hiệp lấy từ lịch', () => {
    const a = session(0, '2026-12-07', [log('dap-dui-may', [], { skipped: 'đau', row: 0 }), log('keo-xo-may', sets(3), { row: 1 })]);
    expect(table(muscleWeek(plans(), 'p', [a], '2026-12-07', '2026-12-07'))['Đùi trước']).toBe('0/4');
  });

  it('tuần nhẹ: buổi còn lại đã bớt hiệp như luật (4 → 2, 3 → 2)', () => {
    const plan = makePlan({ deloadWeeks: [1] });
    expect(table(muscleWeek(plans(plan), 'p', [], '2026-12-07', '2026-12-07'))).toEqual({ Ngực: '0/2', Lưng: '0/2', Vai: '0/1', 'Đùi trước': '0/2' });
  });

  it('hết chu kỳ: chỉ còn phần đã tập, không cộng buổi không có thật', () => {
    const plan = makePlan({ weeks: 1 });
    const b = session(1, '2026-12-14', [log('day-nguc-may', sets(3))]);
    expect(table(muscleWeek(plans(plan), 'p', [b], '2026-12-14', '2026-12-15'))).toEqual({ Ngực: '3/3' });
  });

  it('tuần trước: chỉ buổi của tuần đó, buổi lịch còn thiếu hiện là chưa tập', () => {
    const a = session(0, '2026-12-08', [log('dap-dui-may', sets(4)), log('keo-xo-may', sets(3))]);
    const b = session(1, '2026-12-14', [log('day-nguc-may', sets(3)), log('day-vai-may', sets(2))]);
    expect(table(muscleWeek(plans(), 'p', [a, b], '2026-12-08', '2026-12-15'))).toEqual({ Ngực: '0/3', Lưng: '3/3', Vai: '0/2', 'Đùi trước': '4/4' });
  });

  it('tuần trước khi lịch chưa bắt đầu: không có gì để nói', () => {
    const a = session(0, '2026-12-14', [log('dap-dui-may', sets(4))]);
    expect(muscleWeek(plans(), 'p', [a], '2026-12-08', '2026-12-15')).toBeNull();
  });

  it('đổi lịch giữa tuần: buổi của lịch cũ vẫn tính, phần còn lại theo lịch đang dùng', () => {
    const old = makePlan({ days: [{ id: 'X', name: 'X', items: [item('day-vai-may', 5)] }] });
    const s = session(0, '2026-12-07', [log('day-vai-may', sets(5))], { planId: 'cu' });
    const w = muscleWeek([{ id: 'cu', plan: old }, ...plans()], 'p', [s], '2026-12-09', '2026-12-09');
    // Còn một buổi của tuần: buổi A của lịch mới.
    expect(table(w)).toEqual({ Vai: '5/5', Lưng: '0/3', 'Đùi trước': '0/4' });
  });

  it('tuần trước theo lịch dùng lúc đó, không theo lịch đang dùng; buổi Chủ nhật vẫn thuộc tuần đó', () => {
    const old = makePlan({ schedule: { daysPerWeek: 2, weekdays: [] }, days: [{ id: 'X', name: 'X', items: [item('day-vai-may', 5)] }] });
    const s = session(0, '2026-12-13', [log('day-vai-may', sets(5))], { planId: 'cu' });
    const w = muscleWeek([{ id: 'cu', plan: old }, ...plans()], 'p', [s], '2026-12-08', '2026-12-15');
    expect(table(w)).toEqual({ Vai: '5/10' });
    // Sang tuần mới thì buổi Chủ nhật không còn tính.
    expect(table(muscleWeek([{ id: 'cu', plan: old }, ...plans()], 'p', [s], '2026-12-15', '2026-12-15')).Vai).toBe('0/2');
  });

  it('lịch bắt đầu từ tuần sau: tuần này chưa đòi buổi nào, buổi của lịch cũ vẫn tính', () => {
    const sau = makePlan({ startDate: '2026-12-21' });
    expect(muscleWeek(plans(sau), 'p', [], '2026-12-16', '2026-12-16')?.rows).toEqual([]);
    const s = session(0, '2026-12-14', [log('day-vai-may', sets(2))], { planId: 'cu' });
    expect(table(muscleWeek([{ id: 'cu', plan: makePlan() }, ...plans(sau)], 'p', [s], '2026-12-16', '2026-12-16'))).toEqual({ Vai: '2/2' });
    // Tập sớm một buổi của lịch mới thì tính như thường.
    const som = session(0, '2026-12-16', [log('dap-dui-may', sets(4)), log('keo-xo-may', sets(3))]);
    expect(table(muscleWeek(plans(sau), 'p', [som], '2026-12-16', '2026-12-16'))).toEqual({ Ngực: '0/3', Lưng: '3/3', Vai: '0/2', 'Đùi trước': '4/4' });
  });

  it('một bài hai dòng trong một buổi, dòng sau bị bỏ vì đau: lấy đúng số hiệp của dòng đó', () => {
    const plan = makePlan({ schedule: { daysPerWeek: 1, weekdays: [] }, days: [{ id: 'A', name: 'A', items: [item('day-vai-may', 2), item('day-vai-may', 5)] }] });
    const a = session(0, '2026-12-07', [log('day-vai-may', sets(2), { row: 0 }), log('day-vai-may', [], { skipped: 'đau', row: 1 })]);
    expect(table(muscleWeek(plans(plan), 'p', [a], '2026-12-07', '2026-12-07'))).toEqual({ Vai: '2/7' });
  });

  it('cùng buổi lưu hai bản: chỉ bản bắt đầu sau được tính', () => {
    const one = session(0, '2026-12-07', [log('dap-dui-may', sets(1, 4))]);
    const two = session(0, '2026-12-07', [log('dap-dui-may', sets(4))]);
    expect(table(muscleWeek(plans(), 'p', [one, two], '2026-12-07', '2026-12-07'))['Đùi trước']).toBe('4/4');
  });

  it('nhóm không có bài chính trong lịch được nêu tên; bài tự vẽ vào "Khác" và khi đó không nêu nhóm thiếu', () => {
    expect(muscleWeek(plans(), 'p', [], '2026-12-07', '2026-12-07')?.missing).toEqual(['tay trước', 'tay sau', 'đùi sau', 'mông', 'bắp chân', 'bụng']);
    const plan = makePlan({ exercises: [...makePlan().exercises, ex('bai-la', { image: { kind: 'svg', svg: '<svg/>' } })], days: [{ id: 'A', name: 'A', items: [item('bai-la')] }] });
    const w = muscleWeek(plans(plan), 'p', [], '2026-12-07', '2026-12-07');
    expect(table(w)).toEqual({ Khác: '0/6' });
    expect(w?.missing).toEqual([]);
  });
});
