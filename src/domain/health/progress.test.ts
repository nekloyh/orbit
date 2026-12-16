import { describe, expect, it } from 'vitest';
import {
  breakLine,
  buildWeeks,
  consistency,
  cycleHero,
  cycleRecords,
  cycleStartDate,
  dateLabel,
  deleteSessionText,
  effortLabel,
  exerciseProgress,
  finishedSessions,
  formatSets,
  readinessLabel,
  sessionLines,
  sessionStats,
  sessionStatsText,
  weekLine,
  weekStreak,
  weekStreakLine,
  weekdayLabel,
  waistTrend,
  weightTrend,
} from './progress';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type BodyMetric, type Exercise, type ExerciseLog, type Plan, type PlanDay, type PlanItem, type Session, type SetLog } from './types';

// ——— Dựng dữ liệu mẫu ———

const ex = (id: string, name: string, p: Partial<Exercise> = {}): Exercise => ({ id, name, equipment: 'máy', unit: 'kg', step: 5, setup: [], regions: [], cues: [], alternatives: [], ...p });
const EXERCISES: Exercise[] = [
  ex('dap-dui', 'Đạp đùi máy'),
  ex('cuon-dui', 'Cuốn đùi sau máy'),
  ex('keo-xo', 'Kéo xô máy', { unit: 'nấc', step: 1 }),
  ex('hit-dat', 'Hít đất', { equipment: 'thân người', unit: 'thân', step: 0 }),
  ex('plank', 'Plank', { equipment: 'thân người', unit: 'thân', step: 0 }),
  ex('xach-ta', 'Xách tạ', { equipment: 'tạ đơn', step: 2.5 }),
];
const item = (exercise: string, p: Partial<PlanItem> = {}): PlanItem => ({ exercise, sets: 3, reps: [10, 12], load: 60, restSec: 90, ...p });
const day = (id: string, items: PlanItem[]): PlanDay => ({ id, name: `Buổi ${id}`, items });

function makePlan(days?: PlanDay[], p: Partial<Plan> = {}): Plan {
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: 'Chu kỳ thử',
    weeks: 3,
    startDate: '2026-12-07',
    schedule: { daysPerWeek: 2, weekdays: [1, 4] },
    exercises: EXERCISES,
    days: days ?? [day('A', [item('dap-dui'), item('keo-xo', { reps: [8, 10], load: 7 }), item('plank', { reps: undefined, sec: 30, load: null })]), day('B', [item('cuon-dui', { reps: [12, 15] }), item('hit-dat', { reps: [8, 12], load: null })])],
    deloadWeeks: [3],
    ...p,
  };
}

const sets = (loads: (number | null)[], reps: number[], done = true): SetLog[] => reps.map((r, i) => ({ reps: r, load: loads[i] ?? loads[0] ?? null, done }));
const log = (exercise: string, s: SetLog[], p: Partial<ExerciseLog> = {}): ExerciseLog => ({ exercise, planned: exercise, sets: s, ...p });

let seq = 0;
function session(index: number, date: string, exercises: ExerciseLog[], p: Partial<Session> = {}): Session {
  seq++;
  return { id: `s${seq}`, planId: 'p', index, date, readiness: { kind: 'khỏe' }, exercises, status: 'xong', startedAt: Date.parse(`${date}T18:00:00Z`), finishedAt: Date.parse(`${date}T18:42:00Z`), ...p };
}

// Buổi A (index 0), thứ Hai 07/12/2026.
const A0 = (date = '2026-12-07', load = 60): Session =>
  session(0, date, [log('dap-dui', sets([load], [12, 12, 11])), log('keo-xo', sets([7], [10, 9, 8])), log('plank', sets([null], [30, 30, 30]))]);

// ——— Ngày ———

describe('nhãn ngày', () => {
  it('thứ viết tắt: 1 = T2 … 7 = CN', () => {
    expect([1, 2, 6, 7].map(weekdayLabel)).toEqual(['T2', 'T3', 'T7', 'CN']);
  });
  it('"T2 14/12", khác năm thì thêm năm', () => {
    expect(dateLabel('2026-12-14', '2026-12-20')).toBe('T2 14/12');
    expect(dateLabel('2026-12-06', '2026-12-20')).toBe('CN 6/12');
    expect(dateLabel('2025-12-29', '2026-01-02')).toBe('T2 29/12/2025');
  });
});

// ——— Buổi đã tập ———

describe('finishedSessions', () => {
  it('bỏ buổi đang tập, xếp theo thứ tự dù đưa vào lộn xộn', () => {
    const list = [session(2, '2026-12-14', []), session(0, '2026-12-07', []), session(1, '2026-12-10', [], { status: 'đang tập' })];
    expect(finishedSessions(list).map((s) => s.index)).toEqual([0, 2]);
  });
  it('trùng thứ tự thì buổi bắt đầu sau thắng; thứ tự hỏng bị bỏ', () => {
    const a = session(0, '2026-12-07', [], { startedAt: 1 });
    const b = session(0, '2026-12-08', [], { startedAt: 2 });
    const bad = session(-1, '2026-12-08', []);
    expect(finishedSessions([b, a, bad])).toEqual([b]);
  });
  it('rỗng thì rỗng', () => {
    expect(finishedSessions([])).toEqual([]);
  });
});

// ——— Tóm tắt buổi ———

describe('tóm tắt một buổi', () => {
  it('"5 bài · 14/15 hiệp · 42 phút": bài bỏ và bài không xong hiệp nào không tính bài, hiệp bài bỏ không tính vào tổng', () => {
    const s = session(
      0,
      '2026-12-07',
      [
        log('dap-dui', sets([60], [12, 12, 11])),
        log('keo-xo', [{ reps: 10, load: 7, done: true }, { reps: 9, load: 7, done: true }, { reps: 8, load: 7, done: false }]),
        log('cuon-dui', sets([30], [12, 12, 12], false)),
        log('hit-dat', sets([null], [10]), { skipped: 'đau' }),
      ],
    );
    expect(sessionStats(s)).toEqual({ exercises: 2, setsDone: 5, setsTotal: 9, minutes: 42 });
    expect(sessionStatsText(s)).toBe('2 bài · 5/9 hiệp · 42 phút');
  });
  it('không có giờ xong hoặc giờ vô lý thì bỏ số phút', () => {
    const base = A0();
    expect(sessionStatsText({ ...base, finishedAt: undefined })).toBe('3 bài · 9/9 hiệp');
    expect(sessionStats({ ...base, finishedAt: base.startedAt + 6 * 3600_000 }).minutes).toBeNull();
    expect(sessionStats({ ...base, finishedAt: base.startedAt }).minutes).toBeNull();
  });
  it('buổi rỗng', () => {
    expect(sessionStatsText(session(0, '2026-12-07', [], { finishedAt: undefined }))).toBe('0 bài · 0/0 hiệp');
  });
  it('nhãn sẵn sàng: khỏe không nói; đau theo thứ tự vùng', () => {
    expect(readinessLabel({ kind: 'khỏe' })).toBeNull();
    expect(readinessLabel({ kind: 'mệt' })).toBe('Hơi mệt');
    expect(readinessLabel({ kind: 'đau', regions: ['vai', 'gối'] })).toBe('Đau vai, gối');
    expect(readinessLabel({ kind: 'đau', regions: [] })).toBe('Đau');
  });
  it('còn sức', () => {
    expect([0, 1, 2].map((e) => effortLabel(e as 0 | 1 | 2))).toEqual(['hết sức', 'còn 1–2 lần', 'còn từ 3 lần']);
  });
});

// ——— Chữ các hiệp ———

describe('formatSets', () => {
  it('kg: gom các hiệp cùng mức tạ', () => {
    expect(formatSets(sets([65], [12, 12, 11]), 'kg', false)).toBe('65 kg × 12, 12, 11');
  });
  it('kg: mức đổi giữa buổi thì tách đợt, dấu phẩy thập phân', () => {
    const s: SetLog[] = [
      { reps: 12, load: 62.5, done: true },
      { reps: 10, load: 62.5, done: true },
      { reps: 8, load: 60, done: true },
    ];
    expect(formatSets(s, 'kg', false)).toBe('62,5 kg × 12, 10 · 60 kg × 8');
  });
  it('nấc', () => {
    expect(formatSets(sets([7], [10, 9]), 'nấc', false)).toBe('nấc 7 × 10, 9');
  });
  it('thân người: chỉ số lần, kể cả khi lỡ có ghi mức', () => {
    expect(formatSets(sets([null], [12, 11, 10]), 'thân', false)).toBe('12, 11, 10 lần');
    expect(formatSets(sets([5], [12, 11]), 'thân', false)).toBe('12, 11 lần');
  });
  it('bài kg chưa ghi mức: chỉ số lần', () => {
    expect(formatSets(sets([null], [10, 9]), 'kg', false)).toBe('10, 9 lần');
  });
  it('bài giữ tư thế: "40 giây × 3" hoặc liệt kê khi khác nhau', () => {
    expect(formatSets(sets([null], [40, 40, 40]), 'thân', true)).toBe('40 giây × 3');
    expect(formatSets(sets([null], [40, 35, 30]), 'thân', true)).toBe('40, 35, 30 giây');
  });
  it('bỏ hiệp chưa xong; không hiệp nào xong thì rỗng', () => {
    const s: SetLog[] = [{ reps: 12, load: 65, done: true }, { reps: 12, load: 65, done: false }];
    expect(formatSets(s, 'kg', false)).toBe('65 kg × 12');
    expect(formatSets(sets([65], [12, 12], false), 'kg', false)).toBe('');
    expect(formatSets([], 'kg', false)).toBe('');
  });
});

describe('sessionLines', () => {
  it('mỗi bài một dòng: hiệp, còn sức, bài giữ tính bằng giây', () => {
    const s = session(0, '2026-12-07', [log('dap-dui', sets([65], [12, 12, 11]), { effort: 1 }), log('plank', sets([null], [30, 30, 30]), { effort: 0 })]);
    expect(sessionLines(makePlan(), s)).toEqual([
      { exercise: 'dap-dui', name: 'Đạp đùi máy', sets: '65 kg × 12, 12, 11', effort: 'còn 1–2 lần' },
      { exercise: 'plank', name: 'Plank', sets: '30 giây × 3', effort: 'hết sức' },
    ]);
  });
  it('bài thay: ghi tên bài theo lịch; bài bỏ: lý do, không có hiệp', () => {
    const s = session(1, '2026-12-09', [
      { exercise: 'xach-ta', planned: 'cuon-dui', sets: sets([20], [12, 12]) },
      { exercise: 'hit-dat', planned: 'hit-dat', sets: [], skipped: 'máy bận' },
    ]);
    const lines = sessionLines(makePlan(), s);
    expect(lines[0]).toMatchObject({ name: 'Xách tạ', replaced: 'Cuốn đùi sau máy', sets: '20 kg × 12, 12' });
    expect(lines[1]).toEqual({ exercise: 'hit-dat', name: 'Hít đất', sets: '', skipped: 'Bỏ vì máy bận' });
    expect(sessionLines(makePlan(), { ...s, exercises: [{ exercise: 'hit-dat', planned: 'hit-dat', sets: [], skipped: 'đau' }, { exercise: 'hit-dat', planned: 'hit-dat', sets: [], skipped: 'khác' }] }).map((l) => l.skipped)).toEqual(['Bỏ vì đau', 'Bỏ qua']);
  });
  it('bài lạ (không có trong lịch) vẫn hiện bằng mã', () => {
    const s = session(0, '2026-12-07', [log('la-hoac', sets([10], [10]))]);
    expect(sessionLines(makePlan(), s)[0].name).toBe('la-hoac');
  });
  it('bài chưa xong hiệp nào: không có dòng còn sức', () => {
    const s = session(0, '2026-12-07', [log('dap-dui', sets([65], [12], false), { effort: 2 })]);
    expect(sessionLines(makePlan(), s)[0]).toEqual({ exercise: 'dap-dui', name: 'Đạp đùi máy', sets: '' });
  });
});

// ——— Lịch theo tuần ———

describe('buildWeeks', () => {
  it('3 tuần × 2 buổi; tuần nhẹ theo lịch; buổi kế tiếp là tuần hiện tại', () => {
    const weeks = buildWeeks(makePlan(), [A0(), session(1, '2026-12-10', [log('cuon-dui', sets([30], [12]))]), session(2, '2026-12-14', [])]);
    expect(weeks.map((w) => [w.week, w.done, w.total, w.current, w.deload])).toEqual([
      [1, 2, 2, false, false],
      [2, 1, 2, true, false],
      [3, 0, 2, false, true],
    ]);
    // Buổi 2 (tuần 2, ô 1) đã tập; buổi 3 là buổi kế tiếp, tên buổi quay vòng theo số buổi.
    expect(weeks[1].slots.map((s) => [s.state, s.dayName, s.weekday])).toEqual([
      ['done', 'Buổi A', 1],
      ['next', 'Buổi B', 4],
    ]);
    expect(weeks[2].slots.map((s) => s.state)).toEqual(['later', 'later']);
  });
  it('chưa tập gì: buổi 0 là buổi kế tiếp, tuần 1 hiện tại', () => {
    const weeks = buildWeeks(makePlan(), []);
    expect(weeks[0].slots[0].state).toBe('next');
    expect(weeks[0].current).toBe(true);
    expect(weeks.flatMap((w) => w.slots).filter((s) => s.state === 'done')).toHaveLength(0);
  });
  it('hết chu kỳ: không có buổi kế tiếp', () => {
    const all = Array.from({ length: 6 }, (_, i) => session(i, '2026-12-07', []));
    const weeks = buildWeeks(makePlan(), all);
    expect(weeks.flatMap((w) => w.slots).some((s) => s.state === 'next')).toBe(false);
    expect(weeks.every((w) => w.done === 2)).toBe(true);
  });
  it('buổi đang tập không tính; buổi ngoài chu kỳ không hiện; thiếu thứ gợi ý thì bỏ trống', () => {
    const weeks = buildWeeks(makePlan(undefined, { schedule: { daysPerWeek: 2, weekdays: [3] } }), [session(0, '2026-12-07', [], { status: 'đang tập' }), session(40, '2026-12-08', [])]);
    expect(weeks.flatMap((w) => w.slots)).toHaveLength(6);
    expect(weeks[0].slots[0].state).toBe('later');
    expect(weeks[0].slots.map((s) => s.weekday)).toEqual([3, undefined]);
  });
  it('lịch không có buổi: không tuần nào', () => {
    expect(buildWeeks(makePlan(undefined, { weeks: 0 }), [])).toEqual([]);
  });
});

describe('hero của Lịch', () => {
  it('"Tuần 3/6" và tuần nhẹ khi buổi kế tiếp ở tuần nhẹ', () => {
    const plan = makePlan();
    const four = [0, 1, 2, 3].map((i) => session(i, '2026-12-07', []));
    expect(weekLine(cycleHero(plan, four.slice(0, 3)))).toBe('Tuần 2/3');
    const hero = cycleHero(plan, four);
    expect(hero).toMatchObject({ done: 4, total: 6, week: 3, finished: false, deload: true });
    expect(weekLine(hero)).toBe('Tuần 3/3 · tuần nhẹ');
  });
  it('hết chu kỳ', () => {
    const hero = cycleHero(makePlan(), Array.from({ length: 6 }, (_, i) => session(i, '2026-12-07', [])));
    expect(hero).toMatchObject({ done: 6, total: 6, finished: true, deload: false });
    expect(weekLine(hero)).toBe('Hết chu kỳ');
  });
});

describe('dòng nghỉ dài', () => {
  it('quá 14 ngày thì báo, đúng 14 ngày thì không', () => {
    const s = [A0('2026-12-07')];
    expect(breakLine(s, '2026-12-21')).toBeNull();
    expect(breakLine(s, '2026-12-23')).toBe('Đã nghỉ 16 ngày: buổi tới tập nhẹ hơn, mức tạ ghi ở từng bài');
  });
  it('tính từ ngày tập lớn nhất, không theo thứ tự buổi; chưa tập thì không nói', () => {
    expect(breakLine([session(0, '2026-12-20', []), session(1, '2026-12-08', [])], '2026-12-30')).toBeNull();
    expect(breakLine([], '2026-12-30')).toBeNull();
  });
});

// ——— Tiến bộ từng bài ———

describe('exerciseProgress', () => {
  const plan = makePlan();
  const s0 = A0('2026-12-07', 60);
  const s1 = session(1, '2026-12-10', [log('cuon-dui', sets([30], [15, 15, 15])), log('hit-dat', sets([null], [10, 9, 8]))]);
  const s2 = session(2, '2026-12-14', [log('dap-dui', sets([65], [12, 12, 12])), log('keo-xo', sets([8], [10, 10, 9])), log('plank', sets([null], [40, 40, 40]))]);

  it('theo thứ tự bài trong lịch; chỉ bài đã tập; mức đầu → mức mới nhất', () => {
    const list = exerciseProgress(plan, [s2, s0, s1]);
    expect(list.map((p) => p.exercise.id)).toEqual(['dap-dui', 'cuon-dui', 'keo-xo', 'hit-dat', 'plank']);
    const byId = Object.fromEntries(list.map((p) => [p.exercise.id, p]));
    expect(byId['dap-dui']).toMatchObject({ metric: 'load', trend: '60 → 65 kg', up: true, values: [60, 65] });
    expect(byId['keo-xo'].trend).toBe('nấc 7 → 8');
    expect(byId['hit-dat']).toMatchObject({ metric: 'reps', trend: '10 lần', up: false });
    expect(byId['plank']).toMatchObject({ metric: 'sec', trend: '30 → 40 giây' });
    expect(byId['cuon-dui'].trend).toBe('30 kg');
  });
  it('bài thân người: số lần tốt nhất đầu → mới nhất', () => {
    const more = session(3, '2026-12-17', [log('hit-dat', sets([null], [14, 12, 10]))]);
    const p = exerciseProgress(plan, [s1, more]).find((x) => x.exercise.id === 'hit-dat');
    expect(p?.trend).toBe('10 → 14 lần');
  });
  it('buổi đang tập, hiệp chưa xong, bài bỏ không tạo điểm', () => {
    const open = session(2, '2026-12-14', [log('dap-dui', sets([65], [12]))], { status: 'đang tập' });
    const undone = session(3, '2026-12-17', [log('keo-xo', sets([9], [10, 10], false)), log('plank', [], { skipped: 'đau' })]);
    const list = exerciseProgress(plan, [s0, open, undone]);
    expect(list.find((p) => p.exercise.id === 'dap-dui')?.points).toHaveLength(1);
    expect(list.find((p) => p.exercise.id === 'keo-xo')?.points).toHaveLength(1);
    expect(list.find((p) => p.exercise.id === 'plank')?.points).toHaveLength(1);
  });
  it('bài tập thay tính cho bài đã tập thật và ghi tên bài theo lịch', () => {
    const swapped = session(1, '2026-12-10', [{ exercise: 'xach-ta', planned: 'cuon-dui', sets: sets([20], [12, 12, 12]) }]);
    const list = exerciseProgress(plan, [swapped]);
    expect(list.map((p) => p.exercise.id)).toEqual(['xach-ta']);
    expect(list[0].points[0].replaced).toBe('Cuốn đùi sau máy');
  });
  it('buổi không có trong lịch (bài lạ) xếp cuối', () => {
    const odd = session(0, '2026-12-07', [log('la-hoac', sets([10], [10])), log('dap-dui', sets([60], [12]))]);
    expect(exerciseProgress(plan, [odd]).map((p) => p.exercise.id)).toEqual(['dap-dui', 'la-hoac']);
  });
  it('mức tạ cao nhất trong buổi là mức của buổi', () => {
    const pyramid = session(0, '2026-12-07', [log('dap-dui', [{ reps: 12, load: 55, done: true }, { reps: 10, load: 65, done: true }, { reps: 8, load: 60, done: true }])]);
    expect(exerciseProgress(plan, [pyramid])[0].values).toEqual([65]);
  });
  it('rỗng', () => {
    expect(exerciseProgress(plan, [])).toEqual([]);
    expect(exerciseProgress(makePlan([]), [A0()])).toHaveLength(3);
  });

  it('một bài ở hai buổi có khoảng lần khác nhau: đáy theo dòng lịch của chính buổi đó', () => {
    const two = makePlan([day('A', [item('dap-dui', { reps: [6, 8], load: 80 })]), day('B', [item('dap-dui', { reps: [12, 15], load: 50 })])]);
    const a = session(0, '2026-12-07', [log('dap-dui', sets([80], [7, 7, 6]))]);
    const b = session(1, '2026-12-10', [log('dap-dui', sets([50], [13, 12, 11]))]);
    const [p] = exerciseProgress(two, [a, b]);
    expect(p.points.map((x) => [x.bottom, x.missed])).toEqual([[6, false], [12, true]]);
    expect(p.trend).toBe('80 → 50 kg');
    expect(p.up).toBe(false);
  });

  it('"đang chững": hai buổi gần nhất đều có hiệp hụt đáy', () => {
    const one = makePlan([day('A', [item('dap-dui', { reps: [10, 12] })])], { schedule: { daysPerWeek: 1, weekdays: [1] } });
    const ok = session(0, '2026-12-07', [log('dap-dui', sets([60], [12, 11, 10]))]);
    const miss1 = session(1, '2026-12-14', [log('dap-dui', sets([60], [10, 9, 8]))]);
    const miss2 = session(2, '2026-12-21', [log('dap-dui', sets([60], [10, 10, 9]))]);
    expect(exerciseProgress(one, [ok, miss1])[0].stalled).toBe(false);
    expect(exerciseProgress(one, [ok, miss1, miss2])[0].stalled).toBe(true);
    const back = session(3, '2026-12-28', [log('dap-dui', sets([55], [12, 11, 10]))]);
    expect(exerciseProgress(one, [ok, miss1, miss2, back])[0].stalled).toBe(false);
  });
  it('bài giữ tư thế hụt giây cũng là chững', () => {
    const one = makePlan([day('A', [item('plank', { reps: undefined, sec: 30, load: null })])], { schedule: { daysPerWeek: 1, weekdays: [1] } });
    const mk = (i: number, v: number[]) => session(i, i === 0 ? '2026-12-07' : '2026-12-14', [log('plank', sets([null], v))]);
    expect(exerciseProgress(one, [mk(0, [30, 30, 25]), mk(1, [28, 30, 30])])[0].stalled).toBe(true);
  });
});

// ——— Kỷ lục ———

describe('cycleRecords', () => {
  const plan = makePlan();
  it('hiệp nặng nhất mà số lần vẫn đủ đáy; cần ít nhất hai buổi của bài đó', () => {
    const a = session(0, '2026-12-07', [log('dap-dui', sets([60], [12, 12, 11]))]);
    const b = session(2, '2026-12-14', [log('dap-dui', [{ reps: 12, load: 65, done: true }, { reps: 7, load: 80, done: true }, { reps: 11, load: 70, done: true }])]);
    const recs = cycleRecords(exerciseProgress(plan, [a, b]));
    // 80 kg × 7 hụt đáy (10) nên không tính; 70 kg × 11 là cao nhất đủ đáy.
    expect(recs).toEqual([{ exercise: 'dap-dui', name: 'Đạp đùi máy', text: '70 kg × 11', date: '2026-12-14' }]);
    expect(cycleRecords(exerciseProgress(plan, [a]))).toEqual([]);
  });
  it('nấc, tối đa 3 dòng, mới nhất trước; bài thân và bài giữ không có kỷ lục', () => {
    const mk = (i: number, date: string, l: number) => session(i, date, [log('dap-dui', sets([l], [12])), log('keo-xo', sets([l / 10], [10])), log('plank', sets([null], [30])), log('hit-dat', sets([null], [10]))]);
    const list = exerciseProgress(plan, [mk(0, '2026-12-07', 60), mk(2, '2026-12-14', 70)]);
    expect(cycleRecords(list).map((r) => r.exercise)).toEqual(['dap-dui', 'keo-xo']);
    expect(cycleRecords(list)[1].text).toBe('nấc 7 × 10');
    expect(cycleRecords(list, 1)).toHaveLength(1);
  });
  it('cùng mức tạ: nhiều lần hơn; rỗng thì rỗng', () => {
    const a = session(0, '2026-12-07', [log('dap-dui', sets([60], [12, 10]))]);
    const b = session(2, '2026-12-14', [log('dap-dui', sets([60], [10]))]);
    expect(cycleRecords(exerciseProgress(plan, [a, b]))[0].text).toBe('60 kg × 12');
    expect(cycleRecords([])).toEqual([]);
  });
});

// ——— Đều đặn ———

describe('consistency', () => {
  // Hôm nay thứ Ba 22/12/2026; hai tuần qua: 07–13 và 14–20/12... tuần này bắt đầu 21/12.
  const today = '2026-12-22';
  const mk = (dates: string[]): Session[] => dates.map((d, i) => session(i, d, []));
  it('dưới 2 buổi: chưa đủ dữ liệu', () => {
    expect(consistency([], 3, today).text).toBe('Chưa đủ dữ liệu');
    expect(consistency(mk(['2026-12-14']), 3, today).text).toBe('Chưa đủ dữ liệu');
  });
  it('đủ số buổi cả hai tuần qua', () => {
    const c = consistency(mk(['2026-12-07', '2026-12-09', '2026-12-11', '2026-12-14', '2026-12-16', '2026-12-18']), 3, today);
    expect(c.text).toBe('Đều: 3/3 buổi mỗi tuần trong 2 tuần gần đây');
    expect(c.steady).toBe(true);
    expect(c.weeks.map((w) => w.count)).toEqual([3, 3]);
  });
  it('thiếu buổi: nói số từng tuần, cũ trước', () => {
    const c = consistency(mk(['2026-12-07', '2026-12-14', '2026-12-16', '2026-12-18']), 3, today);
    expect(c.text).toBe('2 tuần gần đây: 1/3 và 3/3 buổi');
    expect(c.steady).toBe(false);
  });
  it('tuần trước buổi đầu không bị tính là hụt', () => {
    const c = consistency(mk(['2026-12-14', '2026-12-16', '2026-12-18']), 3, today);
    expect(c.weeks).toHaveLength(1);
    expect(c.text).toBe('Đều: 3/3 buổi tuần trước');
    expect(consistency(mk(['2026-12-14', '2026-12-16']), 3, today).text).toBe('Tuần trước: 2/3 buổi');
  });
  it('mọi buổi đều ở tuần này: nói tuần này', () => {
    expect(consistency(mk(['2026-12-21', '2026-12-22']), 3, today).text).toBe('Tuần này: 2/3 buổi');
  });
  it('tuần bỏ trống giữa chừng tính 0; Chủ nhật thuộc tuần của thứ Hai trước đó', () => {
    const c = consistency(mk(['2026-12-06', '2026-12-20']), 2, today);
    expect(c.weeks).toEqual([{ start: '2026-12-07', count: 0 }, { start: '2026-12-14', count: 1 }]);
    expect(c.text).toBe('2 tuần gần đây: 0/2 và 1/2 buổi');
  });
  it('buổi đưa vào lộn xộn, buổi đang tập không tính', () => {
    const c = consistency([session(2, '2026-12-18', []), session(0, '2026-12-14', []), session(1, '2026-12-16', [], { status: 'đang tập' })], 2, today);
    expect(c.text).toBe('Đều: 2/2 buổi tuần trước');
  });
});

// ——— Cân nặng ———

const kg = (date: string, v: number, id = date): BodyMetric => ({ id, date, kg: v });

describe('weightTrend', () => {
  it('không có số cân', () => {
    expect(weightTrend([], '2026-12-07')).toEqual({ series: [], latest: null, change: null, changeText: null });
  });
  it('một lần cân: chỉ có số mới nhất', () => {
    const t = weightTrend([kg('2026-12-09', 67.4)], '2026-12-07');
    expect(t.latest?.kg).toBe(67.4);
    expect(t.changeText).toBeNull();
  });
  it('thay đổi từ lần cân đầu của chu kỳ, dấu trừ thật, dấu phẩy thập phân, đầu vào lộn xộn', () => {
    const t = weightTrend([kg('2026-12-20', 67.4), kg('2026-12-14', 68), kg('2026-12-01', 70)], '2026-12-07', '2026-12-22');
    expect(t.series.map((m) => m.kg)).toEqual([68, 67.4]);
    expect(t.latest?.kg).toBe(67.4);
    expect(t.changeText).toBe('−0,6 kg từ 14/12');
  });
  it('tăng thì dấu +; không đổi thì nói không đổi', () => {
    expect(weightTrend([kg('2026-12-14', 67), kg('2026-12-20', 67.4)], '2026-12-07').changeText).toBe('+0,4 kg từ 14/12');
    expect(weightTrend([kg('2026-12-14', 67), kg('2026-12-20', 67.04)], '2026-12-07').changeText).toBe('Không đổi từ 14/12');
  });
  it('chu kỳ mới chỉ có một lần cân: biểu đồ lấy các lần cân gần nhất (tối đa 12)', () => {
    const many = Array.from({ length: 15 }, (_, i) => kg(`2026-11-${String(i + 10).padStart(2, '0')}`, 70 - i * 0.1));
    const t = weightTrend([...many, kg('2026-12-20', 68)], '2026-12-15');
    expect(t.series).toHaveLength(12);
    expect(t.series.at(-1)?.kg).toBe(68);
    expect(t.latest?.kg).toBe(68);
  });
});

describe('ngày bắt đầu chu kỳ', () => {
  it('sớm hơn của startDate và buổi đầu', () => {
    expect(cycleStartDate(makePlan(), [])).toBe('2026-12-07');
    expect(cycleStartDate(makePlan(), [A0('2026-12-03')])).toBe('2026-12-03');
    expect(cycleStartDate(makePlan(), [A0('2026-12-09')])).toBe('2026-12-07');
  });
});

describe('hỏi trước khi xóa một buổi đã tập', () => {
  it('buổi cuối: nói buổi kế tiếp lùi về đâu; buổi giữa: thành chưa tập, buổi sau giữ nguyên', () => {
    const plan = makePlan();
    const a = session(0, '2026-12-07', []);
    const b = session(1, '2026-12-10', []);
    const c = session(2, '2026-12-14', []);
    expect(deleteSessionText(plan, [a, b, c], c)).toBe('Các hiệp đã ghi của buổi này sẽ mất. Buổi kế tiếp lùi về Buổi A (số 3).');
    expect(deleteSessionText(plan, [a, b, c], b)).toBe('Các hiệp đã ghi của buổi này sẽ mất. Buổi này thành chưa tập; các buổi sau giữ nguyên.');
    expect(deleteSessionText(plan, [a], a)).toContain('lùi về Buổi A (số 1)');
    // Tên buổi không mở đầu bằng "Buổi": giữ chữ "buổi" trước số.
    const named = { ...plan, days: plan.days.map((d) => ({ ...d, name: 'Thân trên' })) };
    expect(deleteSessionText(named, [a], a)).toContain('lùi về Thân trên (buổi 1)');
  });
});

// ——— v0.17.1: ghép dòng lịch bằng `row`, bài giữ làm thay ———

describe('v0.17.1: nhật ký ghép với dòng lịch', () => {
  it('"làm sau" đổi thứ tự: mỗi nhật ký lấy đáy khoảng lần của đúng dòng của nó', () => {
    const plan = makePlan([day('A', [item('dap-dui', { reps: [6, 8], load: 80 }), item('dap-dui', { reps: [10, 12] })])]);
    const s = session(0, '2026-12-07', [log('dap-dui', sets([60], [9, 9, 9]), { row: 1 }), log('dap-dui', sets([80], [8, 8, 8]), { row: 0 })]);
    const pt = exerciseProgress(plan, [s])[0].points[0];
    expect(pt).toMatchObject({ bottom: 6, missed: false, load: 80 });
  });

  it('bài giữ làm thay cho bài có lần, có dòng giữ trong lịch: hiện bằng giây', () => {
    const plan = makePlan();
    const s = session(0, '2026-12-07', [log('plank', sets([null], [35, 35, 35]), { planned: 'dap-dui', row: 0 })]);
    expect(sessionLines(plan, s)[0]).toMatchObject({ sets: '35 giây × 3', replaced: 'Đạp đùi máy' });
    expect(exerciseProgress(plan, [s]).find((p) => p.exercise.id === 'plank')).toMatchObject({ metric: 'sec', trend: '35 giây' });
  });

  it('không so số lần với số giây: bài đo bằng giây chỉ lấy các lần đo bằng giây', () => {
    const plan = makePlan([day('A', [item('dap-dui')]), day('B', [item('plank', { reps: undefined, sec: 30, load: null })])], {
      exercises: EXERCISES.map((e) => (e.id === 'plank' ? { ...e } : e)),
    });
    // Dữ liệu cũ: Plank làm thay bị ghi "Lần 12" ở dòng có lần. Nay Plank có dòng giữ nên lần đó cũng tính là giây.
    const h = [session(0, '2026-12-07', [log('plank', sets([null], [12, 12]), { planned: 'dap-dui' })]), session(1, '2026-12-10', [log('plank', sets([null], [20, 20]))])];
    const p = exerciseProgress(plan, h).find((x) => x.exercise.id === 'plank')!;
    expect(p.metric).toBe('sec');
    expect(p.points.every((x) => x.timed)).toBe(true);
    // Bài thay không rõ kiểu (không dòng, không hình kho) giữ mục tiêu của dòng nó thay: thay dòng có lần thì đo bằng lần,
    // thay dòng giữ thì đo bằng giây. Hai kiểu không lẫn vào một chuỗi.
    const h2 = [
      session(0, '2026-12-07', [log('xach-ta', sets([40], [12, 12]), { planned: 'dap-dui' })]),
      session(2, '2026-12-14', [log('xach-ta', sets([20], [25, 25]), { planned: 'plank' })]),
    ];
    const p2 = exerciseProgress(makePlan(), h2).find((x) => x.exercise.id === 'xach-ta')!;
    expect(p2).toMatchObject({ metric: 'sec', values: [25], trend: '25 giây' });
  });
});

describe('v0.17.2: chuỗi tuần đủ buổi', () => {
  // Lịch 2 buổi mỗi tuần. Hôm nay thứ Tư 23/12/2026; tuần này 21–27/12, các tuần trước 14–20, 07–13, 30/11–06/12.
  const plan = makePlan();
  const today = '2026-12-23';
  const mk = (dates: string[], p: Partial<Session> = {}): Session[] => dates.map((d, i) => session(i, d, [], p));

  it('đếm lùi các tuần đủ buổi; tuần này chưa đủ thì không tính mà cũng không làm đứt', () => {
    expect(weekStreak(plan, mk(['2026-12-07', '2026-12-10', '2026-12-14', '2026-12-19', '2026-12-21']), today)).toBe(2);
    expect(weekStreak(plan, mk(['2026-12-07', '2026-12-10', '2026-12-14', '2026-12-19', '2026-12-21', '2026-12-22']), today)).toBe(3);
  });

  it('một tuần thiếu buổi làm đứt chuỗi; chưa tập gì thì 0', () => {
    expect(weekStreak(plan, mk(['2026-11-30', '2026-12-02', '2026-12-08', '2026-12-14', '2026-12-16']), today)).toBe(1);
    expect(weekStreak(plan, [], today)).toBe(0);
    expect(weekStreak(plan, mk(['2026-12-07', '2026-12-10']), today)).toBe(0);
  });

  it('tập bù muộn trong tuần vẫn tính (thứ Bảy, Chủ nhật thay cho thứ Hai, thứ Năm)', () => {
    expect(weekStreak(plan, mk(['2026-12-19', '2026-12-20']), today)).toBe(1);
  });

  it('buổi đang tập, buổi sau hôm nay và buổi trùng thứ tự không tính thêm; buổi của lịch khác có tính', () => {
    const dup = [session(0, '2026-12-14', []), session(0, '2026-12-15', [], { startedAt: Date.parse('2026-12-15T19:00:00Z') })];
    expect(weekStreak(plan, dup, today)).toBe(0);
    expect(weekStreak(plan, [...mk(['2026-12-14']), ...mk(['2026-12-16'], { status: 'đang tập' })], today)).toBe(0);
    expect(weekStreak(plan, mk(['2026-12-24', '2026-12-25']), today)).toBe(0);
    expect(weekStreak(plan, [session(0, '2026-12-14', [], { planId: 'cu' }), session(0, '2026-12-16', [])], today)).toBe(1);
  });

  it('weekStreakLine: từ 2 tuần mới nói', () => {
    expect(weekStreakLine(0)).toBeNull();
    expect(weekStreakLine(1)).toBeNull();
    expect(weekStreakLine(3)).toBe('3 tuần liền đủ buổi');
  });
});

describe('v0.17.2 sửa sau soát chéo: chuỗi tuần theo lịch của từng tuần', () => {
  const today = '2026-12-23';
  const now = makePlan(undefined, { schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] } });
  const old = makePlan();
  const plans = [{ id: 'cu', plan: old }, { id: 'p', plan: now }];
  const at = (date: string, planId: string, index: number) => session(index, date, [], { planId });

  it('tuần cũ xét theo số buổi của lịch cũ (2), tuần mới theo lịch mới (3)', () => {
    const h = [at('2026-12-07', 'cu', 0), at('2026-12-10', 'cu', 1), at('2026-12-14', 'p', 0), at('2026-12-16', 'p', 1), at('2026-12-18', 'p', 2)];
    expect(weekStreak(now, h, today, plans)).toBe(2);
    // Không đưa danh sách lịch: như trước, mọi tuần theo lịch đang dùng.
    expect(weekStreak(now, h, today)).toBe(1);
  });

  it('tuần có buổi của hai lịch: theo lịch của buổi sau cùng tuần đó; lịch lạ thì theo lịch đang dùng', () => {
    const mixed = [at('2026-12-14', 'cu', 5), at('2026-12-16', 'p', 0)];
    expect(weekStreak(now, mixed, today, plans)).toBe(0);
    const lateOld = [at('2026-12-14', 'p', 0), at('2026-12-16', 'cu', 5)];
    expect(weekStreak(now, lateOld, today, plans)).toBe(1);
    expect(weekStreak(now, [at('2026-12-14', 'la', 0), at('2026-12-16', 'la', 1)], today, plans)).toBe(0);
  });
});

// ——— rt1: một bài hai dòng trong một buổi ———

describe('một bài hai dòng trong một buổi: điểm của buổi là dòng nặng', () => {
  const P = makePlan([day('A', [item('dap-dui', { reps: [6, 8], load: 80 }), item('dap-dui', { sets: 2, reps: [12, 15], load: 50 })])], { schedule: { daysPerWeek: 1, weekdays: [1] } });
  const s0 = session(0, '2026-10-05', [log('dap-dui', sets([80], [8, 8, 8]), { row: 0 }), log('dap-dui', sets([50], [15, 15]), { row: 1 })]);
  const s1 = session(1, '2026-10-12', [log('dap-dui', sets([85], [8, 8, 8]), { row: 0 }), log('dap-dui', sets([55], [15, 15]), { row: 1 })]);

  it('Tiến bộ và Kỷ lục theo dòng nặng (85 kg × 8), không theo dòng ghi sau cùng (55 kg × 15)', () => {
    const [p] = exerciseProgress(P, [s0, s1]);
    expect(p).toMatchObject({ metric: 'load', values: [80, 85], trend: '80 → 85 kg', up: true });
    expect(p.points.map((x) => x.setsText)).toEqual(['80 kg × 8, 8, 8', '85 kg × 8, 8, 8']);
    expect(cycleRecords([p])[0].text).toBe('85 kg × 8');
  });

  it('dời dòng nặng xuống cuối ("làm sau") không đổi điểm của buổi', () => {
    const moved = { ...s1, exercises: [...s1.exercises].reverse() };
    expect(exerciseProgress(P, [s0, moved])).toEqual(exerciseProgress(P, [s0, s1]));
  });

  it('hai dòng cùng mức (bài thân người): lấy dòng nhiều lần hơn, không theo thứ tự ghi', () => {
    const body = makePlan([day('A', [item('hit-dat', { reps: [6, 8], load: null }), item('hit-dat', { reps: [12, 15], load: null })])], { schedule: { daysPerWeek: 1, weekdays: [1] } });
    const s = session(0, '2026-10-05', [log('hit-dat', sets([null], [15, 14]), { row: 1 }), log('hit-dat', sets([null], [8, 8]), { row: 0 })]);
    expect(exerciseProgress(body, [s])[0]).toMatchObject({ metric: 'reps', values: [15] });
  });
});

// ——— Chặng 1 (ghi buổi tập): hiệp thêm, bài bỏ giữa chừng ———

describe('chặng 1: hiệp thêm và bài bỏ giữa chừng trong Nhật ký buổi', () => {
  const extra = (reps: number, load: number | null, done = true): SetLog => ({ reps, load, done, extra: true });

  it('tóm tắt buổi: hiệp thêm không vào tử số lẫn mẫu số; bài bỏ không tính; số bài vẫn đếm bài đã tập', () => {
    const s = session(0, '2026-12-07', [
      log('dap-dui', [...sets([60], [12, 12, 11]), extra(10, 60), extra(8, 60, false)]),
      log('keo-xo', [...sets([7], [10, 9]), ...sets([7], [8], false), extra(6, 7)]),
      log('plank', sets([null], [30, 30]), { skipped: 'đau' }),
    ]);
    expect(sessionStats(s)).toEqual({ exercises: 2, setsDone: 5, setsTotal: 6, minutes: 42 });
    expect(sessionStatsText(s)).toBe('2 bài · 5/6 hiệp · 42 phút');
  });

  it('bài bỏ sau khi đã tích hiệp: dòng vẫn ghi các hiệp đã tích, kèm lý do bỏ, không có câu còn sức', () => {
    const s = session(0, '2026-12-07', [log('dap-dui', [...sets([15], [8]), ...sets([15], [8, 8], false)], { skipped: 'đau', effort: 1 }), log('plank', [], { skipped: 'khác' })]);
    expect(sessionLines(makePlan(), s)).toEqual([
      { exercise: 'dap-dui', name: 'Đạp đùi máy', sets: '15 kg × 8', skipped: 'Bỏ vì đau' },
      { exercise: 'plank', name: 'Plank', sets: '', skipped: 'Bỏ qua' },
    ]);
  });

  it('hiệp thêm vẫn hiện trong dòng của bài (đã tập là vào lịch sử)', () => {
    const s = session(0, '2026-12-07', [log('dap-dui', [...sets([60], [12, 12, 12]), extra(10, 60), extra(9, 60, false)])]);
    expect(sessionLines(makePlan(), s)[0].sets).toBe('60 kg × 12, 12, 12, 10');
  });

  it('"đứng mức" chỉ xét hiệp luật chấm: hiệp thêm ít lần hơn không làm bài thành hụt đáy', () => {
    const h = [
      session(0, '2026-12-07', [log('dap-dui', [...sets([60], [12, 11, 10]), extra(5, 60)])]),
      session(2, '2026-12-14', [log('dap-dui', [...sets([60], [12, 12, 10]), extra(6, 60)])]),
    ];
    const p = exerciseProgress(makePlan(), h).find((x) => x.exercise.id === 'dap-dui')!;
    expect(p.points.map((x) => x.missed)).toEqual([false, false]);
    expect(p.stalled).toBe(false);
    const missed = [session(0, '2026-12-07', [log('dap-dui', sets([60], [12, 9, 9]))]), session(2, '2026-12-14', [log('dap-dui', sets([60], [11, 9, 8]))])];
    expect(exerciseProgress(makePlan(), missed).find((x) => x.exercise.id === 'dap-dui')!.stalled).toBe(true);
  });
});

describe('waistTrend', () => {
  const m = (date: string, waistCm?: number): BodyMetric => ({ id: date, date, kg: 70, ...(waistCm === undefined ? {} : { waistCm }) });
  it('chưa đo thì null; đo một lần thì chỉ có số', () => {
    expect(waistTrend([m('2026-12-01')], '2026-12-01')).toBeNull();
    expect(waistTrend([m('2026-12-01', 84), m('2026-12-03')], '2026-12-01')).toEqual({ latest: { date: '2026-12-01', cm: 84 }, changeText: null });
  });
  it('thay đổi từ đầu chu kỳ, bỏ qua lần cân không đo eo; thứ tự đưa vào không quan trọng', () => {
    const list = [m('2026-12-14', 84), m('2026-12-10'), m('2026-12-01', 86), m('2026-12-07', 85.5), m('2026-11-01', 90)];
    expect(waistTrend(list, '2026-12-01', '2026-12-16')).toEqual({ latest: { date: '2026-12-14', cm: 84 }, changeText: '−2 cm từ 1/12 · 3 lần đo' });
  });
  it('chu kỳ này mới đo một lần: so với các lần trước đó; bằng nhau thì "Không đổi"', () => {
    expect(waistTrend([m('2026-12-14', 84), m('2026-11-01', 84)], '2026-12-01', '2026-12-16')?.changeText).toBe('Không đổi từ 1/11 · 2 lần đo');
  });
});
