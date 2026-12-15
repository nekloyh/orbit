import { describe, expect, it } from 'vitest';
import { nextSession } from './engine';
import {
  alternativesOf,
  canMoveToEnd,
  canSwap,
  firstOpenPosition,
  formatClock,
  formatPrev,
  isEngineDropped,
  loadBox,
  logStatus,
  moveToEnd,
  nudge,
  parseNum,
  sessionStats,
  setEffort,
  setValue,
  setupLine,
  skipLog,
  statsLine,
  stepOf,
  swapLog,
  targetsForLogs,
  toggleSet,
  unskipLog,
  visibleIndexes,
} from './sessionView';
import { startSession, type HealthData } from './storeCore';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type Plan, type PlanDay, type PlanItem, type Session } from './types';

const ex = (id: string, p: Partial<Exercise> = {}): Exercise => ({ id, name: id.toUpperCase(), equipment: 'máy', unit: 'kg', step: 5, setup: [], regions: [], cues: [], alternatives: [], ...p });
const item = (exercise: string, p: Partial<PlanItem> = {}): PlanItem => ({ exercise, sets: 3, reps: [10, 12], load: 40, restSec: 90, ...p });

function planOf(items: PlanItem[], exercises: Exercise[] = []): Plan {
  const day: PlanDay = { id: 'A', name: 'Buổi A', items };
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: 'Thử',
    weeks: 4,
    startDate: '2026-12-01',
    schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
    exercises: [ex('a', { alternatives: ['a2', 'b'] }), ex('a2'), ex('b'), ex('c', { regions: ['gối'] }), ex('p', { unit: 'thân', step: 0 }), ...exercises],
    days: [day],
    deloadWeeks: [],
  };
}

const data = (plan: Plan): HealthData => ({ plans: [{ id: 'p1', plan, importedAt: 0, active: true }], sessions: [], current: null, metrics: [], setups: [] });

/** Buổi đang tập bắt đầu đúng như app: qua startSession của kho. */
function begin(plan: Plan, today = '2026-12-02'): Session {
  const next = nextSession(plan, [], { kind: 'khỏe' }, today);
  return startSession(data(plan), { planId: 'p1', next, readiness: { kind: 'khỏe' }, today }, 's1', 1000).session;
}

const planned = (s: Session) => s.exercises.map((l) => l.planned);
const tgt = (t: ReturnType<typeof targetsForLogs>) => t.map((x) => x && `${x.planned}>${x.exercise}`);

describe('targetsForLogs: ghép đề bài về dòng nhật ký', () => {
  const plan = planOf([item('a'), item('b', { sets: 2, restSec: 60 }), item('c')]);

  it('dòng chưa đổi: khớp từng bài theo thứ tự', () => {
    const s = begin(plan);
    const t = targetsForLogs(plan, [s], s);
    expect(tgt(t)).toEqual(['a>a', 'b>b', 'c>c']);
    expect(t[1]?.restSec).toBe(60);
  });

  it('dòng bị dời xuống cuối: vẫn ghép đúng đề bài của mình', () => {
    const s = moveToEnd(begin(plan), 0);
    expect(planned(s)).toEqual(['b', 'c', 'a']);
    const t = targetsForLogs(plan, [s], s);
    expect(tgt(t)).toEqual(['b>b', 'c>c', 'a>a']);
    expect(t[0]?.sets).toBe(2);
  });

  it('bài đã đổi sang bài thay thế: đề bài tính lại cho bài đang tập, kèm lý do máy bận', () => {
    const s0 = begin(plan);
    const base = targetsForLogs(plan, [s0], s0)[0]!;
    const s = swapLog(s0, 0, { ...base, exercise: 'a2' });
    expect(s.exercises[0]).toMatchObject({ exercise: 'a2', planned: 'a' });
    expect(swapLog({ ...s0, exercises: s0.exercises.map((l, k) => ({ ...l, row: k })) }, 0, { ...base, exercise: 'a2', row: undefined }).exercises[0].row).toBe(0);
    const t = targetsForLogs(plan, [s], s);
    expect(t[0]).toMatchObject({ exercise: 'a2', planned: 'a', sets: 3 });
    expect(t[0]?.reasons.map((r) => r.kind)).toEqual(['máy bận']);
    expect(t[1]?.exercise).toBe('b');
  });

  it('bài bị bỏ lúc bắt đầu vì đau: dòng ẩn có đề bài null và không lấy mất đề bài của dòng khác', () => {
    const hurt = planOf([item('c'), item('a'), item('b')]);
    const next = nextSession(hurt, [], { kind: 'đau', regions: ['gối'] }, '2026-12-02');
    const s = startSession(data(hurt), { planId: 'p1', next, readiness: { kind: 'đau', regions: ['gối'] }, today: '2026-12-02' }, 's1', 1).session;
    expect(s.exercises.map(isEngineDropped)).toEqual([true, false, false]);
    expect(visibleIndexes(s)).toEqual([1, 2]);
    expect(tgt(targetsForLogs(hurt, [s], s))).toEqual([null, 'a>a', 'b>b']);
  });

  it('cùng một bài hai lần trong ngày: ghép theo số hiệp, rồi theo thứ tự', () => {
    const twice = planOf([item('a', { sets: 3, reps: [6, 8] }), item('b'), item('a', { sets: 2, reps: [12, 15], load: 20 })]);
    const s0 = begin(twice);
    const t0 = targetsForLogs(twice, [s0], s0);
    expect(t0.map((t) => t && t.sets)).toEqual([3, 3, 2]);
    expect(t0[2]?.reps).toEqual([12, 15]);
    // Dời dòng 2 hiệp lên đầu bằng cách dời hai dòng kia xuống: vẫn ra đúng khoảng lần.
    const s = moveToEnd(moveToEnd(s0, 0), 0);
    expect(s.exercises.map((l) => `${l.planned}:${l.sets.length}`)).toEqual(['a:2', 'a:3', 'b:3']);
    const t = targetsForLogs(twice, [s], s);
    expect(t.map((x) => x?.reps?.join('-'))).toEqual(['12-15', '6-8', '10-12']);
  });

  it('nhật ký có `row`: hai dòng cùng bài, cùng số hiệp, bị "làm sau" đổi thứ tự vẫn ghép đúng dòng', () => {
    const twice = planOf([item('a', { load: 80, reps: [6, 8] }), item('b'), item('a', { load: 40 })]);
    const s0 = begin(twice);
    const withRow = { ...s0, exercises: s0.exercises.map((l, k) => ({ ...l, row: k })) };
    const s = moveToEnd(withRow, 0);
    expect(s.exercises.map((l) => l.row)).toEqual([1, 2, 0]);
    const t = targetsForLogs(twice, [s], s);
    expect(t.map((x) => x && [x.row, x.load])).toEqual([
      [1, 40],
      [2, 40],
      [0, 80],
    ]);
  });

  it('lịch sử có buổi của lịch khác: chỉ buổi của lịch này (theo `session.planId`) quyết định thứ tự buổi', () => {
    const s = begin(plan);
    const other: Session = { ...s, id: 'o1', planId: 'p2', status: 'xong', index: 0, date: '2026-12-01', startedAt: 1 };
    const t = targetsForLogs(plan, [other, s], s);
    expect(tgt(t)).toEqual(['a>a', 'b>b', 'c>c']);
  });

  it('chu kỳ đã đủ buổi hoặc thứ tự buổi đã đổi: không có đề bài, màn vẫn dùng được', () => {
    const s = begin(plan);
    expect(targetsForLogs(plan, [s], { ...s, index: 7 })).toEqual([null, null, null]);
  });
});

describe('sửa buổi', () => {
  const plan = planOf([item('a'), item('b'), item('p', { reps: [8, 12], load: null, restSec: 45 })]);

  it('tích rồi bỏ tích; câu "còn sức" chỉ giữ khi hiệp cuối còn tích', () => {
    let s = begin(plan);
    s = toggleSet(s, 0, 0);
    expect(s.exercises[0].sets.map((x) => x.done)).toEqual([true, false, false]);
    expect(logStatus(s.exercises[0])).toBe('dở');
    s = toggleSet(toggleSet(s, 0, 1), 0, 2);
    expect(logStatus(s.exercises[0])).toBe('xong');
    s = setEffort(s, 0, 1);
    expect(s.exercises[0].effort).toBe(1);
    expect(setEffort(s, 0, 1).exercises[0].effort).toBeUndefined();
    expect(setEffort(s, 0, 2).exercises[0].effort).toBe(2);
    expect(toggleSet(s, 0, 0).exercises[0].effort).toBe(1);
    expect(toggleSet(s, 0, 2).exercises[0].effort).toBeUndefined();
    expect(toggleSet(s, 0, 2)).not.toBe(s);
  });

  it('không sửa buổi cũ', () => {
    const s = begin(plan);
    const before = JSON.stringify(s);
    toggleSet(s, 0, 0);
    setValue(s, 0, 0, 'load', 99);
    moveToEnd(s, 0);
    skipLog(s, 0, 'đau');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('đổi mức tạ ở hiệp j kéo theo các hiệp sau chưa tích còn cùng mức; số lần chỉ đổi hiệp đó', () => {
    let s = begin(plan);
    s = toggleSet(s, 0, 1);
    s = setValue(s, 0, 0, 'load', 45);
    expect(s.exercises[0].sets.map((x) => x.load)).toEqual([45, 40, 45]);
    s = setValue(s, 0, 0, 'reps', 11);
    expect(s.exercises[0].sets.map((x) => x.reps)).toEqual([11, 10, 10]);
    s = setValue(s, 0, 2, 'load', 50);
    expect(s.exercises[0].sets.map((x) => x.load)).toEqual([45, 40, 50]);
  });

  it('bỏ bài rồi làm lại; bài bỏ không chặn việc tìm bài đầu chưa xong', () => {
    let s = begin(plan);
    s = skipLog(s, 0, 'đau');
    expect(logStatus(s.exercises[0])).toBe('bỏ');
    expect(firstOpenPosition(s)).toBe(1);
    expect(isEngineDropped(s.exercises[0])).toBe(false);
    s = unskipLog(s, 0);
    expect(s.exercises[0].skipped).toBeUndefined();
    expect(firstOpenPosition(s)).toBe(0);
  });

  it('mở lại: vào bài đầu tiên chưa xong; tập hết rồi thì vào bài cuối', () => {
    let s = begin(plan);
    expect(firstOpenPosition(s)).toBe(0);
    for (const j of [0, 1, 2]) s = toggleSet(s, 0, j);
    expect(firstOpenPosition(s)).toBe(1);
    s = toggleSet(s, 1, 0);
    expect(firstOpenPosition(s)).toBe(1);
    for (const li of [1, 2]) for (const j of [0, 1, 2]) if (!s.exercises[li].sets[j].done) s = toggleSet(s, li, j);
    expect(firstOpenPosition(s)).toBe(2);
  });

  it('dời xuống cuối: không dời được khi đã là bài hiện cuối cùng', () => {
    const s = begin(plan);
    expect(canMoveToEnd(s, 0)).toBe(true);
    expect(canMoveToEnd(s, 2)).toBe(false);
    expect(moveToEnd(s, 2)).toBe(s);
    expect(planned(moveToEnd(s, 1))).toEqual(['a', 'p', 'b']);
  });

  it('đổi bài thay thế: chỉ khi chưa tích hiệp nào; bỏ các bài đã có trong buổi', () => {
    const withAlt = planOf([item('a'), item('b')]);
    const s = begin(withAlt);
    expect(alternativesOf(withAlt, s, 0).map((e) => e.id)).toEqual(['a2']);
    expect(canSwap(s.exercises[0])).toBe(true);
    expect(canSwap(toggleSet(s, 0, 0).exercises[0])).toBe(false);
    expect(canSwap(skipLog(s, 0, 'khác').exercises[0])).toBe(false);
  });

  it('swapLog dựng lại hiệp từ đề bài mới và bỏ câu trả lời cũ', () => {
    const s0 = begin(plan);
    const base = targetsForLogs(plan, [s0], s0)[0]!;
    const s = swapLog(setEffort(s0, 0, 2), 0, { ...base, exercise: 'a2', sets: 2, load: 30 });
    const { row, ...rest } = s.exercises[0];
    expect(rest).toEqual({ exercise: 'a2', planned: 'a', sets: [{ reps: 10, load: 30, done: false }, { reps: 10, load: 30, done: false }] });
    // `row` của dòng giữ nguyên (có hay không tùy kho đã ghi lúc bắt đầu buổi).
    expect(row).toBe(s0.exercises[0].row);
  });
});

describe('số và chữ', () => {
  it('thống kê buổi và dòng tóm tắt', () => {
    const plan = planOf([item('a'), item('b'), item('c', { reps: [8, 10] })]);
    let s = begin(plan);
    for (const j of [0, 1, 2]) s = toggleSet(s, 0, j);
    s = toggleSet(s, 1, 0);
    s = skipLog(s, 2, 'khác');
    const st = sessionStats(s, s.startedAt + 42 * 60_000);
    expect(st).toEqual({ exercises: 2, skipped: 1, setsDone: 4, setsTotal: 6, minutes: 42 });
    expect(statsLine(st)).toBe('2 bài · 4/6 hiệp · 42 phút · bỏ 1 bài');
    expect(statsLine({ ...st, skipped: 0 })).toBe('2 bài · 4/6 hiệp · 42 phút');
    expect(sessionStats(s, s.startedAt).minutes).toBe(1);
    // Bài chưa tích hiệp nào không tính là đã tập: số lúc lưu khớp số của Nhật ký buổi (progress.ts).
    const untouched = toggleSet(toggleSet(begin(plan), 0, 0), 0, 1);
    expect(sessionStats(untouched, untouched.startedAt)).toMatchObject({ exercises: 1, setsDone: 2, setsTotal: 9 });
  });

  it('parseNum nhận dấu phẩy và dấu chấm, từ chối chữ và số âm', () => {
    expect(parseNum('37,5')).toBe(37.5);
    expect(parseNum(' 12 ')).toBe(12);
    expect(parseNum('4.25')).toBe(4.25);
    for (const bad of ['', 'abc', '-5', '1,2,3', '12345', '5,555']) expect(parseNum(bad)).toBeNull();
  });

  it('bước ± theo máy và nudge không xuống dưới 0', () => {
    expect(stepOf({ step: 5, unit: 'kg' }, 'load')).toBe(5);
    expect(stepOf({ step: 0, unit: 'nấc' }, 'load')).toBe(1);
    expect(stepOf({ step: 0, unit: 'kg' }, 'load')).toBe(2.5);
    expect(stepOf({ step: 5, unit: 'kg' }, 'reps')).toBe(1);
    expect(stepOf({ step: 5, unit: 'kg' }, 'sec')).toBe(5);
    expect(nudge(2, -5)).toBe(0);
    expect(nudge(0.1, 0.2)).toBe(0.3);
  });

  it('cột Lần trước', () => {
    expect(formatPrev({ reps: 12, load: 65, done: true }, 'kg', false)).toBe('65 kg · 12');
    expect(formatPrev({ reps: 10, load: 7, done: true }, 'nấc', false)).toBe('nấc 7 · 10');
    expect(formatPrev({ reps: 40, load: null, done: true }, 'thân', true)).toBe('40 giây');
    expect(formatPrev({ reps: 12, load: null, done: true }, 'thân', false)).toBe('12');
    expect(formatPrev(undefined, 'kg', false)).toBe('—');
    expect(loadBox(37.5, 'kg')).toBe('37,5 kg');
    expect(loadBox(null, 'kg')).toBe('—');
  });

  it('đồng hồ nghỉ và dòng số chỉnh máy', () => {
    expect(formatClock(72)).toBe('1:12');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(71.2)).toBe('1:12');
    const e = ex('m', { setup: ['ghế', 'đệm đùi'] });
    expect(setupLine(e, [{ exercise: 'm', values: { ghế: '4', 'đệm đùi': '3' } }])).toBe('ghế 4 · đệm đùi 3');
    expect(setupLine(e, [{ exercise: 'm', values: { 'đệm đùi': '3' } }])).toBe('đệm đùi 3');
    expect(setupLine(e, [])).toBeNull();
  });
});

describe('dữ liệu hỏng', () => {
  it('log rỗng không làm sập các hàm đọc', () => {
    const empty: ExerciseLog = { exercise: 'a', planned: 'a', sets: [] };
    expect(logStatus(empty)).toBe('chưa');
    expect(canSwap(empty)).toBe(true);
  });
});
