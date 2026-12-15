import { describe, expect, it } from 'vitest';
import { nextSession } from './engine';
import { dropUntouchedExtras as engineDrop } from './engine';
import {
  HEAD_CLOCK_AFTER_MIN,
  LOG_SETS_MAX,
  addSet,
  alternativesOf,
  canMoveToEnd,
  canSwap,
  firstOpenPosition,
  formatClock,
  formatPrev,
  dropUntouchedExtras,
  effortQuestion,
  headLine,
  historyBefore,
  isEngineDropped,
  isSuggested,
  lastPlannedIndex,
  loadBox,
  logStatus,
  moveToEnd,
  nudge,
  nudgeReps,
  parseNum,
  removeLastExtra,
  removeSet,
  restFor,
  sessionStats,
  sessionWarmups,
  setEffort,
  setValue,
  setupLine,
  skipLog,
  statsLine,
  stepOf,
  swapBlock,
  swapLog,
  targetsForLogs,
  toggleSet,
  unskipLog,
  visibleIndexes,
} from './sessionView';
import { startSession, type HealthData } from './storeCore';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type MachineSetup, type Plan, type PlanDay, type PlanItem, type Session } from './types';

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

  it('chu kỳ đã đủ buổi: không có đề bài, màn vẫn dùng được', () => {
    const s = begin(plan);
    expect(targetsForLogs(plan, [s], { ...s, index: 12 })).toEqual([null, null, null]);
  });

  it('buổi sau một buổi đã xóa (lỗ ở thứ tự, D-124): vẫn có đề bài của chính nó, "Lần trước" là buổi trước lỗ, bài giữ vẫn đếm giây', () => {
    const timed = planOf([item('a', { load: 50 }), item('p', { sec: 40, reps: undefined, load: null, sets: 2 })]);
    const done = (index: number, date: string, reps: number[], sec: number[]): Session => {
      const s = begin(timed, date);
      return {
        ...s,
        id: `s${index}`,
        index,
        date,
        status: 'xong',
        startedAt: index * 1000,
        exercises: [
          { ...s.exercises[0], sets: reps.map((r) => ({ reps: r, load: 50, done: true })) },
          { ...s.exercises[1], sets: sec.map((r) => ({ reps: r, load: null, done: true })) },
        ],
      };
    };
    const s0 = done(0, '2026-12-01', [12, 12, 12], [40, 40]);
    // Buổi 1 đã xóa: buổi 2 còn giữ thứ tự 2.
    const s2 = done(2, '2026-12-05', [11, 11, 10], [35, 35]);
    const t = targetsForLogs(timed, [s0, s2], s2);
    expect(t.map((x) => x && x.exercise)).toEqual(['a', 'p']);
    expect(t[0]?.previous.map((p) => p.reps)).toEqual([12, 12, 12]);
    expect(t[1]?.sec).toBe(40);
    expect(t[1]?.reps).toBeUndefined();
    // Không có lỗ thì như trước: buổi 1 có đề bài của buổi 1.
    const s1 = { ...s2, id: 's1', index: 1 };
    expect(targetsForLogs(timed, [s0, s1], s1).map((x) => x && x.exercise)).toEqual(['a', 'p']);
    // Lỗ không làm mất luật nghỉ dài: vẫn tính từ buổi thật cuối cùng (01/12 → 20/12 là 19 ngày).
    const late = { ...s2, date: '2026-12-20' };
    expect(targetsForLogs(timed, [s0, late], late)[0]?.reasons.map((r) => r.kind)).toContain('nghỉ dài');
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

  it('số gợi ý và số đã ghi: sửa số (bảng hay −/+) làm hiệp đó thành đã ghi; mức kéo theo không làm hiệp sau thành đã ghi', () => {
    let s = begin(plan);
    expect(s.exercises[0].sets.map(isSuggested)).toEqual([true, true, true]);
    s = setValue(s, 0, 0, 'load', 45);
    expect(s.exercises[0].sets.map((x) => x.load)).toEqual([45, 45, 45]);
    expect(s.exercises[0].sets.map(isSuggested)).toEqual([false, true, true]);
    s = setValue(s, 0, 1, 'reps', 10);
    expect(s.exercises[0].sets[1]).toEqual({ reps: 10, load: 45, done: false, entered: true });
    // Tích hiệp: số đang hiện là số được ghi; bỏ tích hiệp chưa sửa thì về gợi ý.
    s = toggleSet(s, 0, 2);
    expect(s.exercises[0].sets[2]).toEqual({ reps: 10, load: 45, done: true });
    expect(isSuggested(s.exercises[0].sets[2])).toBe(false);
    expect(isSuggested(toggleSet(s, 0, 2).exercises[0].sets[2])).toBe(true);
    // Dữ liệu cũ không có `entered`: đã tích là đã ghi, chưa tích là gợi ý.
    expect(isSuggested({ reps: 12, load: 40, done: true })).toBe(false);
    expect(isSuggested({ reps: 12, load: 40, done: false })).toBe(true);
  });

  it('−/+ của hiệp hiện tại: một chạm một bước, không xuống dưới 0, hiệp thành đã ghi; hai chạm liền nhau cộng dồn', () => {
    let s = begin(plan);
    expect(s.exercises[0].sets[0].reps).toBe(10);
    s = nudgeReps(s, 0, 0, 1);
    expect(s.exercises[0].sets[0]).toEqual({ reps: 11, load: 40, done: false, entered: true });
    s = nudgeReps(nudgeReps(s, 0, 0, 1), 0, 0, 1);
    expect(s.exercises[0].sets[0].reps).toBe(13);
    // Chỉ hiệp đó đổi.
    expect(s.exercises[0].sets.slice(1).map((x) => [x.reps, isSuggested(x)])).toEqual([
      [10, true],
      [10, true],
    ]);
    // Bài giữ: bước giây.
    expect(nudgeReps(s, 0, 1, -5).exercises[0].sets[1].reps).toBe(5);
    expect(nudgeReps(s, 0, 1, -50).exercises[0].sets[1].reps).toBe(0);
    // Hiệp hay bài không có: không đổi gì.
    expect(nudgeReps(s, 0, 9, 1)).toBe(s);
    expect(nudgeReps(s, 9, 0, 1)).toBe(s);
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

  it('không đổi được bài thì nói vì sao: đã bỏ, đã tích, không có đề bài; lịch không có bài thay thế vẫn đổi được (đổi từ kho)', () => {
    const p2 = planOf([item('a'), item('b'), item('a2')], [ex('cau-mong', { name: 'Cầu mông' }), ex('d', { alternatives: ['cau-mong'] }), ex('e', { alternatives: ['a2', 'b'] })]);
    const s = begin(p2);
    // a có hai bài thay thế đều đã có trong buổi, b không ghi bài thay thế nào: vẫn đổi được sang bài khác của kho.
    expect(alternativesOf(p2, s, 0)).toEqual([]);
    expect(swapBlock(p2, s, 0)).toBeNull();
    expect(swapBlock(p2, s, 1)).toBeNull();
    // Đổi được thì null.
    const p4 = planOf([item('a'), item('b')]);
    const s4 = begin(p4);
    expect(swapBlock(p4, s4, 0)).toBeNull();
    expect(swapBlock(p4, s4, 0, false)).toBe('Không đổi được lúc này');
    expect(swapBlock(p4, toggleSet(toggleSet(s4, 0, 0), 0, 1), 0)).toBe('Đã tích 2 hiệp');
    expect(swapBlock(p4, skipLog(s4, 0, 'khác'), 0)).toBe('Đã bỏ bài này');
    expect(swapBlock(p4, s4, 9)).toBe('Không đổi được lúc này');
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

  it('swapLog giữ các trường dành sẵn của dòng (hiệp thêm, nhóm, ghi chú); dòng không có thì vẫn không có', () => {
    const s0 = begin(plan);
    const base = targetsForLogs(plan, [s0], s0)[0]!;
    const marked = { ...s0, exercises: s0.exercises.map((l, i) => (i === 0 ? { ...l, extra: true, group: 'A', note: 'Tay cầm rộng' } : l)) };
    expect(swapLog(marked, 0, { ...base, exercise: 'a2' }).exercises[0]).toMatchObject({ exercise: 'a2', extra: true, group: 'A', note: 'Tay cầm rộng' });
    const plain = swapLog(s0, 0, { ...base, exercise: 'a2' }).exercises[0];
    expect(['extra', 'group', 'note'].filter((k) => k in plain)).toEqual([]);
  });
});

describe('gợi ý khởi động trong buổi', () => {
  const exs = [
    ex('dui', { regions: ['gối'] }),
    ex('dui2', { regions: ['gối'] }),
    ex('vai', { regions: ['vai'] }),
    ex('hit', { unit: 'thân', step: 0, regions: ['vai'] }),
    ex('plank', { unit: 'thân', step: 0, regions: ['lưng dưới'] }),
  ];
  const plan = planOf(
    [item('hit', { load: null, reps: [8, 12] }), item('dui', { load: 30 }), item('dui2', { load: 40 }), item('vai', { load: 20 }), item('plank', { reps: undefined, sec: 30, load: null })],
    exs,
  );

  it('bài có tạ đầu tiên của mỗi vùng theo thứ tự tập; bài thân người không chiếm vùng', () => {
    const s = begin(plan);
    const w = sessionWarmups(plan, s, targetsForLogs(plan, [], s));
    // Hít đất (vai, thân người) đứng đầu nhưng không chiếm vùng vai: Đẩy vai vẫn có gợi ý.
    expect(w).toEqual([null, 'Khởi động: 1 hiệp 15 kg × 10', null, 'Khởi động: 1 hiệp 10 kg × 10', null]);
  });

  it('dời bài, bỏ bài: tính lại theo thứ tự tập hôm nay', () => {
    const moved = moveToEnd(begin(plan), 1);
    const w = sessionWarmups(plan, moved, targetsForLogs(plan, [], moved));
    expect(moved.exercises.map((l) => l.exercise)).toEqual(['hit', 'dui2', 'vai', 'plank', 'dui']);
    expect(w).toEqual([null, 'Khởi động: 1 hiệp 20 kg × 10', 'Khởi động: 1 hiệp 10 kg × 10', null, null]);
    const skipped = skipLog(begin(plan), 1, 'đau');
    expect(sessionWarmups(plan, skipped, targetsForLogs(plan, [], skipped))).toEqual([null, null, 'Khởi động: 1 hiệp 20 kg × 10', 'Khởi động: 1 hiệp 10 kg × 10', null]);
  });

  it('không có đề bài thì không có gợi ý', () => {
    const s = begin(plan);
    expect(sessionWarmups(plan, s, s.exercises.map(() => null))).toEqual([null, null, null, null, null]);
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
    expect(formatPrev({ reps: 12, load: 65, done: true }, 'kg', false)).toBe('65\u202f×\u202f12');
    expect(formatPrev({ reps: 12, load: 37.5, done: true }, 'kg', false)).toBe('37,5\u202f×\u202f12');
    expect(formatPrev({ reps: 10, load: 7, done: true }, 'nấc', false)).toBe('7\u202f×\u202f10');
    expect(formatPrev({ reps: 10, load: null, done: true }, 'kg', false)).toBe('10');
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

// ——— Chặng 1 (ghi buổi tập): hiệp thêm, đầu màn, giờ nghỉ, sửa buổi đã lưu ———

describe('chặng 1: thêm, bớt hiệp ngay tại chỗ', () => {
  const plan = planOf([item('a'), item('b'), item('p', { reps: [8, 12], load: null, restSec: 45 })]);
  const sets = (s: Session, li = 0) => s.exercises[li].sets;

  it('"+ Thêm hiệp" chép mức và số lần của hàng ngay trên, là hiệp thêm, chưa tích, chưa sửa (số gợi ý); không sửa buổi cũ', () => {
    const s0 = begin(plan);
    const edited = setValue(toggleSet(s0, 0, 2), 0, 2, 'reps', 11);
    const s1 = addSet(edited, 0);
    expect(sets(s1)).toHaveLength(4);
    expect(sets(s1)[3]).toEqual({ reps: 11, load: 40, done: false, extra: true });
    expect(isSuggested(sets(s1)[3])).toBe(true);
    expect(sets(edited)).toHaveLength(3);
    expect(s1.exercises[1]).toBe(edited.exercises[1]);
    // Thêm tiếp: chép hàng hiệp thêm vừa thêm.
    expect(sets(addSet(setValue(s1, 0, 3, 'load', 45), 0))[4]).toEqual({ reps: 11, load: 45, done: false, extra: true });
  });

  it('không thêm được: bài đã bỏ, bài không có hiệp nào, dòng không có, đã tới trần', () => {
    const s0 = begin(plan);
    const skipped = skipLog(s0, 0, 'khác');
    expect(addSet(skipped, 0)).toBe(skipped);
    const empty: Session = { ...s0, exercises: [{ exercise: 'a', planned: 'a', sets: [], skipped: 'đau' }] };
    expect(addSet(empty, 0)).toBe(empty);
    expect(addSet(s0, 9)).toBe(s0);
    let full = s0;
    for (let k = 0; k < 30; k++) full = addSet(full, 0);
    expect(sets(full)).toHaveLength(LOG_SETS_MAX);
  });

  it('"Bớt" chỉ bỏ hàng cuối khi đó là hiệp thêm, và trả hiệp vừa bỏ để báo "Đã bớt hiệp 4 · Hoàn tác"', () => {
    const s0 = begin(plan);
    expect(removeLastExtra(s0, 0)).toEqual({ session: s0, removed: null });
    expect(removeLastExtra(s0, 9)).toEqual({ session: s0, removed: null });
    const s1 = toggleSet(addSet(s0, 0), 0, 3);
    const { session, removed } = removeLastExtra(s1, 0);
    expect(removed).toEqual({ reps: 10, load: 40, done: true, extra: true });
    expect(sets(session)).toEqual(sets(s0));
    // Số hiệp vừa bớt: số hiệp còn lại + 1.
    expect(sets(session).length + 1).toBe(4);
  });

  it('"Bớt" chạm hai lần nhanh trên cùng bản vẽ cũ: cú sau không bớt thêm hiệp thêm đã tích trước đó (không có Hoàn tác)', () => {
    // Hiệp đề bài, hiệp thêm 1 đã tích, hiệp thêm 2 chưa chạm: màn thấy 5 hàng, cả hai cú chạm đều tính "bớt hàng 5".
    const seen = addSet(toggleSet(addSet(begin(plan), 0), 0, 3), 0);
    expect(sets(seen).map((x) => [x.extra === true, x.done])).toEqual([
      [false, false],
      [false, false],
      [false, false],
      [true, true],
      [true, false],
    ]);
    const count = sets(seen).length;
    const first = removeLastExtra(seen, 0, count).session;
    expect(sets(first)).toHaveLength(4);
    // Cú thứ hai áp lên buổi mới nhất (đã còn 4 hàng): không bớt gì, hiệp thêm đã tích còn nguyên.
    expect(removeLastExtra(first, 0, count)).toEqual({ session: first, removed: null });
    // Không đưa số hiệp thì như cũ: bớt hàng cuối (chính hiệp đã tích).
    expect(removeLastExtra(first, 0).removed).toMatchObject({ extra: true, done: true });
  });

  it('"Xóa hiệp này" chỉ xóa hiệp thêm; hiệp đề bài giữ nguyên', () => {
    const s1 = addSet(addSet(begin(plan), 0), 0);
    const s2 = setValue(s1, 0, 4, 'reps', 7);
    const r = removeSet(s2, 0, 3);
    expect(sets(r).map((x) => [x.reps, x.extra ?? false])).toEqual([
      [10, false],
      [10, false],
      [10, false],
      [7, true],
    ]);
    expect(removeSet(s2, 0, 1)).toBe(s2);
    expect(removeSet(s2, 0, 9)).toBe(s2);
    expect(removeSet(s2, 7, 0)).toBe(s2);
  });

  it('câu "Còn sức mấy lần?" bám hiệp cuối của đề bài: hiệp thêm không đổi câu hỏi, không xóa câu trả lời', () => {
    let s = begin(plan);
    for (const j of [0, 1]) s = toggleSet(s, 0, j);
    expect(effortQuestion(s.exercises[0])).toBeNull();
    s = toggleSet(s, 0, 2);
    expect(effortQuestion(s.exercises[0])).toBe('Sau hiệp 3, còn sức mấy lần?');
    s = setEffort(addSet(s, 0), 0, 1);
    expect(lastPlannedIndex(s.exercises[0])).toBe(2);
    expect(effortQuestion(s.exercises[0])).toBe('Sau hiệp 3, còn sức mấy lần?');
    // Tích rồi bỏ tích hiệp thêm: câu trả lời còn nguyên.
    s = toggleSet(toggleSet(s, 0, 3), 0, 3);
    expect(s.exercises[0].effort).toBe(1);
    // Bỏ tích hiệp cuối của đề bài: câu hỏi và câu trả lời mất.
    s = toggleSet(s, 0, 2);
    expect(s.exercises[0].effort).toBeUndefined();
    expect(effortQuestion(s.exercises[0])).toBeNull();
    expect(effortQuestion(skipLog(toggleSet(begin(plan), 0, 2), 0, 'đau').exercises[0])).toBeNull();
    expect(lastPlannedIndex({ sets: [] })).toBe(-1);
    expect(lastPlannedIndex({ sets: [{ reps: 1, load: null, done: true, extra: true }] })).toBe(-1);
  });

  it('bài xong khi mọi hiệp đề bài đã tích; hiệp thêm chưa tích không làm bài thành dở', () => {
    let s = begin(plan);
    for (const j of [0, 1, 2]) s = toggleSet(s, 0, j);
    s = addSet(s, 0);
    expect(logStatus(s.exercises[0])).toBe('xong');
    expect(firstOpenPosition(s)).toBe(1);
    expect(logStatus(toggleSet(s, 0, 0).exercises[0])).toBe('dở');
    // Chỉ hiệp thêm được tích: bài dở.
    const onlyExtra = toggleSet(addSet(begin(plan), 0), 0, 3);
    expect(logStatus(onlyExtra.exercises[0])).toBe('dở');
  });

  it('"9/18 hiệp": hiệp thêm không vào tử số lẫn mẫu số; bài bỏ không tính', () => {
    let s = begin(plan);
    for (const j of [0, 1, 2]) s = toggleSet(s, 0, j);
    s = toggleSet(addSet(addSet(s, 0), 0), 0, 3);
    s = skipLog(s, 2, 'khác');
    const st = sessionStats(s, s.startedAt + 21 * 60_000);
    expect(st).toMatchObject({ exercises: 1, skipped: 1, setsDone: 3, setsTotal: 6, minutes: 21 });
  });

  it('lúc lưu: hiệp thêm chưa tích, chưa sửa bị bỏ (cùng một hàm với engine.ts)', () => {
    expect(dropUntouchedExtras).toBe(engineDrop);
    const s = setValue(addSet(addSet(begin(plan), 0), 0), 0, 4, 'reps', 8);
    expect(dropUntouchedExtras(s.exercises[0]).sets.map((x) => x.reps)).toEqual([10, 10, 10, 8]);
  });
});

describe('chặng 1: dòng đầu màn và giờ nghỉ', () => {
  const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);
  const T0 = Date.parse('2026-12-15T18:05:00Z');
  const st = { setsDone: 9, setsTotal: 18 };

  it('"0/18 hiệp · vừa bắt đầu", "9/18 hiệp · 21 phút", "72 phút", quá 3 giờ thì "từ 18:05"', () => {
    expect(headLine({ setsDone: 0, setsTotal: 18 }, T0, T0 + 20_000, clock)).toBe('0/18 hiệp · vừa bắt đầu');
    expect(headLine(st, T0, T0 + 59_999, clock)).toBe('9/18 hiệp · vừa bắt đầu');
    expect(headLine(st, T0, T0 + 60_000, clock)).toBe('9/18 hiệp · 1 phút');
    expect(headLine(st, T0, T0 + 21 * 60_000 + 20_000, clock)).toBe('9/18 hiệp · 21 phút');
    expect(headLine(st, T0, T0 + 72 * 60_000, clock)).toBe('9/18 hiệp · 72 phút');
    expect(headLine(st, T0, T0 + HEAD_CLOCK_AFTER_MIN * 60_000, clock)).toBe('9/18 hiệp · 180 phút');
    expect(headLine({ setsDone: 12, setsTotal: 18 }, T0, T0 + HEAD_CLOCK_AFTER_MIN * 60_000 + 1, clock)).toBe('12/18 hiệp · từ 18:05');
  });

  it('phút khớp với bảng Xong buổi (cùng cách làm tròn)', () => {
    const s: Session = { ...begin(planOf([item('a')])), startedAt: T0 };
    for (const m of [1.4, 21.5, 47.49, 120]) {
      const now = T0 + m * 60_000;
      expect(headLine(sessionStats(s, now), T0, now, clock)).toBe(`0/3 hiệp · ${sessionStats(s, now).minutes} phút`);
    }
  });

  it('đồng hồ máy chạy lùi thì "vừa bắt đầu"; mốc hỏng thì chỉ còn số hiệp', () => {
    expect(headLine(st, T0, T0 - 5 * 60_000, clock)).toBe('9/18 hiệp · vừa bắt đầu');
    expect(headLine(st, Number.NaN, T0, clock)).toBe('9/18 hiệp');
  });

  it('giờ nghỉ: số đã nhớ cho đúng bài đang tập, không có thì số của lịch', () => {
    const t = { exercise: 'a', restSec: 90 };
    const setups: MachineSetup[] = [
      { exercise: 'b', values: {}, restSec: 30 },
      { exercise: 'a', values: { ghế: '3' } },
    ];
    expect(restFor(t, setups)).toBe(90);
    expect(restFor(t, [...setups.slice(0, 1), { exercise: 'a', values: {}, restSec: 105 }])).toBe(105);
    expect(restFor(t, [{ exercise: 'a', values: {}, restSec: 0 }])).toBe(0);
    expect(restFor(t, [{ exercise: 'a', values: {}, restSec: -5 }])).toBe(90);
    expect(restFor(t, [{ exercise: 'a', values: {}, restSec: Number.NaN }])).toBe(90);
    expect(restFor({ exercise: 'b', restSec: 60 }, setups)).toBe(30);
  });
});

describe('chặng 1: đề bài của buổi đã lưu khi mở để sửa', () => {
  const plan = planOf([item('a'), item('b')]);
  const done = (s: Session, index: number, date: string, startedAt: number): Session => ({
    ...s,
    id: `s${index}`,
    index,
    date,
    startedAt,
    status: 'xong',
    finishedAt: startedAt + 40 * 60_000,
    exercises: s.exercises.map((l) => ({ ...l, sets: l.sets.map((x) => ({ ...x, reps: 12, done: true })), effort: 1 })),
  });

  it('historyBefore: cùng lịch thì thứ tự nhỏ hơn, lịch khác thì bắt đầu sớm hơn, không gồm chính buổi đó', () => {
    const s0 = done(begin(plan), 0, '2026-12-02', 1000);
    const s1 = done(begin(plan), 1, '2026-12-04', 5000);
    const o1: Session = { ...s0, id: 'o1', planId: 'p2', index: 7, startedAt: 3000 };
    const o2: Session = { ...s0, id: 'o2', planId: 'p2', index: 8, startedAt: 9000 };
    expect(historyBefore([s0, s1, o1, o2], s1).map((s) => s.id)).toEqual(['s0', 'o1']);
    expect(historyBefore([s0, s1, o1, o2], s0).map((s) => s.id)).toEqual([]);
    expect(historyBefore([s0, s1, o1, o2], { ...s1, index: 5 }).map((s) => s.id)).toEqual(['s0', 'o1']);
  });

  it('buổi cũ có lại đúng đề bài của nó: không thấy chính nó và các buổi sau nó', () => {
    const s0 = done(begin(plan), 0, '2026-12-02', 1000);
    const next = nextSession(plan, [s0], { kind: 'khỏe' }, '2026-12-04');
    const s1 = done(startSession(data(plan), { planId: 'p1', next, readiness: { kind: 'khỏe' }, today: '2026-12-04' }, 's1', 5000).session, 1, '2026-12-04', 5000);
    const history = [s0, s1];
    // Buổi 0: đề bài lúc bắt đầu (chưa có lần trước, mức của lịch).
    const t0 = targetsForLogs(plan, history, s0);
    expect(t0.map((t) => t && [t.load, t.previous.length])).toEqual([
      [40, 0],
      [40, 0],
    ]);
    // Buổi 1: lần trước là buổi 0 đủ 3 × 12 (5 kg trên 40 kg là bước lớn: giữ mức, nói vì sao), không thấy chính nó.
    const t1 = targetsForLogs(plan, history, s1);
    expect(t1.map((t) => t && [t.load, t.reasons.map((r) => r.kind), t.previous.length])).toEqual([
      [40, ['bước lớn'], 3],
      [40, ['bước lớn'], 3],
    ]);
  });
});

describe('chặng 1: nhật ký lạ không làm sập', () => {
  it('hàm hiệp thêm và đếm hiệp với bài không có hiệp, hiệp thiếu trường', () => {
    const s: Session = {
      id: 'x',
      planId: 'p1',
      index: 0,
      date: '2026-12-02',
      readiness: { kind: 'khỏe' },
      status: 'đang tập',
      startedAt: 0,
      exercises: [{ exercise: 'a', planned: 'a', sets: [] }, { exercise: 'b', planned: 'b', sets: [{ reps: Number.NaN, load: null, done: true, extra: true }] }],
    };
    expect(() => [addSet(s, 0), addSet(s, 1), removeLastExtra(s, 0), removeLastExtra(s, 1), removeSet(s, 1, 0), toggleSet(s, 0, 0), toggleSet(s, 1, 0)]).not.toThrow();
    expect(logStatus(s.exercises[0])).toBe('chưa');
    expect(logStatus(s.exercises[1])).toBe('xong');
    expect(sessionStats(s, 60_000)).toMatchObject({ setsDone: 0, setsTotal: 0 });
    expect(effortQuestion(s.exercises[1])).toBeNull();
  });
});
