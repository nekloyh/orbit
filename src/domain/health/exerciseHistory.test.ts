import { describe, expect, it } from 'vitest';
import { exerciseHistories } from './exerciseHistory';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type LoadUnit, type Plan, type Session, type SetLog } from './types';

const ex = (id: string, name: string, unit: LoadUnit = 'kg'): Exercise => ({ id, name, equipment: 'máy', unit, step: 5, setup: [], regions: [], cues: [], alternatives: [] });
const makePlan = (title: string, exercises: Exercise[], p: Partial<Plan> = {}): Plan => ({
  format: WORKOUT_FORMAT,
  version: WORKOUT_VERSION,
  title,
  weeks: 4,
  startDate: '2026-12-01',
  schedule: { daysPerWeek: 3, weekdays: [] },
  exercises,
  days: [{ id: 'A', name: 'Buổi A', items: exercises.map((e) => ({ exercise: e.id, sets: 3, reps: [10, 12] as [number, number], load: e.unit === 'thân' ? null : 20, restSec: 60 })) }],
  deloadWeeks: [],
  ...p,
});
const sets = (load: number | null, reps: number[]): SetLog[] => reps.map((r) => ({ reps: r, load, done: true }));
const session = (planId: string, index: number, date: string, logs: [string, SetLog[]][]): Session => ({
  id: `${planId}-${index}`,
  planId,
  index,
  date,
  readiness: { kind: 'khỏe' },
  exercises: logs.map(([exercise, s]): ExerciseLog => ({ exercise, planned: exercise, sets: s })),
  status: 'xong',
  startedAt: Date.parse(`${date}T18:00:00Z`),
});
const TODAY = '2026-12-16';

describe('exerciseHistories', () => {
  const cu = { id: 'cu', plan: makePlan('Toàn thân', [ex('vai', 'Đẩy vai'), ex('xo', 'Kéo xô')]) };
  const moi = { id: 'moi', plan: makePlan('Thân trên', [ex('nguc', 'Đẩy ngực'), ex('vai', 'Đẩy vai máy')]) };
  const history = [
    session('cu', 0, '2026-10-20', [['vai', sets(15, [12, 12, 12])], ['xo', sets(30, [12])]]),
    session('cu', 1, '2026-11-27', [['vai', sets(20, [12, 11, 8])]]),
    session('moi', 0, '2026-12-01', [['vai', sets(17.5, [12, 12, 12])]]),
    session('moi', 1, '2026-12-10', [['vai', sets(20, [12, 12, 12])]]),
  ];

  it('nối mức qua hai lịch, khúc mới nhất trước, tên bài và tiêu đề theo lịch', () => {
    const { current } = exerciseHistories([cu, moi], 'moi', history, TODAY);
    expect(current.map((h) => h.exercise.id)).toEqual(['vai']);
    const h = current[0];
    expect(h.exercise.name).toBe('Đẩy vai máy');
    expect(h.trend).toBe('15 → 20 kg');
    expect(h.up).toBe(true);
    expect(h.sessions).toBe(4);
    expect(h.values).toEqual([15, 20, 17.5, 20]);
    expect(h.breaks).toEqual([2]);
    expect(h.segments.map((s) => s.title)).toEqual(['Chu kỳ này · từ 1/12', 'Toàn thân · 20/10 – 27/11']);
    expect(h.segments[1].points.map((p) => p.setsText)).toEqual(['15 kg × 12, 12, 12', '20 kg × 12, 11, 8']);
    // 20 kg × 12 có ở 27/11 và 10/12: lấy lần gần đây hơn.
    expect(h.record).toEqual({ text: '20 kg × 12', date: '2026-12-10' });
  });

  it('bài chỉ có ở lịch cũ vào nhóm riêng; mới một buổi thì chưa có kỷ lục', () => {
    const { past } = exerciseHistories([cu, moi], 'moi', history, TODAY);
    expect(past.map((h) => [h.exercise.id, h.sessions, h.record])).toEqual([['xo', 1, null]]);
    expect(past[0].segments[0].title).toBe('Toàn thân · 20/10 – 27/11');
  });

  it('lịch mới chưa tập buổi nào: bài lịch mới vẫn có thì ở nhóm đang tập, chỉ bài lịch mới bỏ mới vào nhóm cũ', () => {
    const r = exerciseHistories([cu, moi], 'moi', history.slice(0, 2), TODAY);
    expect(r.current.map((h) => [h.exercise.id, h.exercise.name, h.trend])).toEqual([['vai', 'Đẩy vai máy', '15 → 20 kg']]);
    expect(r.current[0].segments.map((s) => s.title)).toEqual(['Toàn thân · 20/10 – 27/11']);
    expect(r.past.map((h) => h.exercise.id)).toEqual(['xo']);
  });

  it('bài chỉ là bài thay thế của lịch mới (không nằm trong buổi nào): vẫn ở nhóm cũ', () => {
    const p = { id: 'p', plan: makePlan('P', [ex('nguc', 'Đẩy ngực'), ex('xo', 'Kéo xô')], { days: [{ id: 'A', name: 'A', items: [{ exercise: 'nguc', sets: 3, reps: [10, 12], load: 20, restSec: 60 }] }] }) };
    const r = exerciseHistories([cu, p], 'p', history.slice(0, 1), TODAY);
    expect(r.current).toEqual([]);
    // Cùng ngày tập: bài lịch đang dùng có biết (dù chỉ là bài thay thế) đứng trước.
    expect(r.past.map((h) => h.exercise.id)).toEqual(['xo', 'vai']);
  });

  it('Claude đổi mã mà giữ tên: vẫn là một bài, kể cả khi lịch mới chưa tập; khác dụng cụ thì không nhận bừa', () => {
    const doi = { id: 'doi', plan: makePlan('Sửa', [ex('day-vai', 'Đẩy vai'), { ...ex('keo-xo', 'Kéo xô'), equipment: 'cáp' as const }]) };
    const chua = exerciseHistories([cu, doi], 'doi', history.slice(0, 2), TODAY);
    expect(chua.current.map((h) => [h.exercise.id, h.sessions])).toEqual([['day-vai', 2]]);
    expect(chua.past.map((h) => h.exercise.id)).toEqual(['xo']);
    const roi = exerciseHistories([cu, doi], 'doi', [...history.slice(0, 2), session('doi', 0, '2026-12-01', [['day-vai', sets(22.5, [12])]])], TODAY);
    expect(roi.current.map((h) => [h.exercise.id, h.trend, h.sessions, h.record?.text])).toEqual([['day-vai', '15 → 22,5 kg', 3, '22,5 kg × 12']]);
    expect(roi.past.map((h) => h.exercise.id)).toEqual(['xo']);
  });

  it('quay lại lịch cũ: tên, đơn vị và kỷ lục theo lịch đang dùng dù buổi gần nhất ở lịch kia', () => {
    const a = { id: 'a', plan: makePlan('A', [ex('nguc', 'Đẩy ngực A')]) };
    const b = { id: 'b', plan: makePlan('B', [ex('nguc', 'Đẩy ngực B', 'nấc')]) };
    const h = exerciseHistories([a, b], 'a', [session('a', 0, '2026-12-01', [['nguc', sets(40, [12])]]), session('a', 1, '2026-12-02', [['nguc', sets(45, [12])]]), session('b', 0, '2026-12-05', [['nguc', sets(5, [12])]])], TODAY).current[0];
    expect([h.exercise.name, h.trend, h.record?.text, h.sessions]).toEqual(['Đẩy ngực A', '40 → 45 kg', '45 kg × 12', 3]);
    expect(h.segments.map((s) => s.planId)).toEqual(['b', 'a']);
  });

  it('hai lịch tập xen kẽ: nối theo ngày, cùng ngày thì lịch nhập trước đứng trước', () => {
    const b = { id: 'b', plan: makePlan('B', [ex('vai', 'Đẩy vai')]) };
    const h = exerciseHistories([cu, b], 'b', [session('b', 0, '2026-11-10', [['vai', sets(22, [12])]]), session('b', 1, '2026-11-27', [['vai', sets(24, [12])]]), ...history.slice(0, 2)], TODAY).current[0];
    expect(h.values).toEqual([15, 22, 20, 24]);
    expect(h.breaks).toEqual([1, 2, 3]);
  });

  it('đổi từ đếm lần sang giữ giây: không nối số lần với số giây', () => {
    const lan = { id: 'lan', plan: makePlan('L', [ex('plank', 'Plank', 'thân')]) };
    const giay = { id: 'giay', plan: makePlan('G', [ex('plank', 'Plank', 'thân')], { days: [{ id: 'A', name: 'A', items: [{ exercise: 'plank', sets: 3, sec: 30, load: null, restSec: 45 }] }] }) };
    const h = exerciseHistories([lan, giay], 'giay', [session('lan', 0, '2026-11-01', [['plank', sets(null, [12])]]), session('giay', 0, '2026-12-01', [['plank', sets(null, [30])]]), session('giay', 1, '2026-12-03', [['plank', sets(null, [40])]])], TODAY).current[0];
    expect([h.trend, h.record?.text, h.sessions]).toEqual(['30 → 40 giây', '40 giây', 3]);
  });

  it('một bài hai dòng trong một buổi: kỷ lục xét cả dòng nhẹ khi dòng nặng hụt đáy', () => {
    const p = { id: 'p', plan: makePlan('P', [ex('vai', 'Vai')], { days: [{ id: 'A', name: 'A', items: [{ exercise: 'vai', sets: 1, reps: [6, 8], load: 60, restSec: 60 }, { exercise: 'vai', sets: 1, reps: [12, 15], load: 40, restSec: 60 }] }] }) };
    const two = (i: number, date: string, load: number, reps: number): Session => {
      const s = session('p', i, date, [['vai', sets(60, [5])], ['vai', sets(load, [reps])]]);
      return { ...s, exercises: s.exercises.map((l, row) => ({ ...l, row })) };
    };
    const h = exerciseHistories([p], 'p', [two(0, '2026-12-01', 40, 12), two(1, '2026-12-03', 50, 15)], TODAY).current[0];
    expect(h.trend).toBe('60 kg');
    expect(h.record).toEqual({ text: '50 kg × 15', date: '2026-12-03' });
  });

  it('đổi kg sang nấc giữa hai lịch: mức và kỷ lục chỉ theo đơn vị mới, danh sách vẫn đủ buổi', () => {
    const nac = { id: 'nac', plan: makePlan('Máy mới', [ex('vai', 'Đẩy vai', 'nấc')]) };
    const h = exerciseHistories([cu, nac], 'nac', [...history.slice(0, 2), session('nac', 0, '2026-12-02', [['vai', sets(5, [12])]]), session('nac', 1, '2026-12-05', [['vai', sets(6, [10])]])], TODAY).current[0];
    expect(h.trend).toBe('nấc 5 → 6');
    expect(h.values).toEqual([5, 6]);
    expect(h.breaks).toEqual([]);
    expect(h.sessions).toBe(4);
    expect(h.segments).toHaveLength(2);
    expect(h.record).toEqual({ text: 'nấc 6 × 10', date: '2026-12-05' });
  });

  it('hiệp hụt đáy khoảng lần không thành kỷ lục; bài thân người tính theo số lần', () => {
    const p = { id: 'p', plan: makePlan('P', [ex('vai', 'Vai'), ex('hit', 'Hít đất', 'thân')]) };
    const r = exerciseHistories([p], 'p', [session('p', 0, '2026-12-01', [['vai', sets(20, [10])], ['hit', sets(null, [14])]]), session('p', 1, '2026-12-03', [['vai', sets(30, [6])], ['hit', sets(null, [11])]])], TODAY);
    expect(r.current.map((h) => h.record?.text)).toEqual(['20 kg × 10', '14 lần']);
    // Một lịch: một khúc, không vạch ngăn.
    expect(r.current[0].segments).toHaveLength(1);
    expect(r.current[0].breaks).toEqual([]);
  });

  it('chưa có lịch hay chưa có buổi: rỗng', () => {
    expect(exerciseHistories([], null, [], TODAY)).toEqual({ current: [], past: [] });
    expect(exerciseHistories([moi], 'moi', [], TODAY)).toEqual({ current: [], past: [] });
  });
});
