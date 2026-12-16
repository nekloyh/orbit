import { describe, expect, it } from 'vitest';
import { recordBase, recordIndex, recordSets, sessionRecords, type RecordBase } from './records';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type MachineSetup, type Plan, type PlanItem, type Session, type SetLog } from './types';

// ——— Dựng dữ liệu mẫu ———

const ex = (id: string, name: string, p: Partial<Exercise> = {}): Exercise => ({ id, name, equipment: 'máy', unit: 'kg', step: 2.5, setup: [], regions: [], cues: [], alternatives: [], ...p });
const EXERCISES: Exercise[] = [
  ex('day-vai', 'Đẩy vai máy'),
  ex('cheo', 'Chèo máy ngồi', { unit: 'nấc', step: 1 }),
  ex('hit-dat', 'Hít đất', { equipment: 'thân người', unit: 'thân', step: 0 }),
  ex('plank', 'Plank', { equipment: 'thân người', unit: 'thân', step: 0 }),
  ex('xach', 'Xách tạ đi bộ', { equipment: 'tạ đơn', step: 2.5 }),
];
const item = (exercise: string, p: Partial<PlanItem> = {}): PlanItem => ({ exercise, sets: 3, reps: [10, 12], load: 20, restSec: 90, ...p });

function makePlan(p: Partial<Plan> = {}): Plan {
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: 'Thử',
    weeks: 12,
    startDate: '2026-12-01',
    schedule: { daysPerWeek: 1, weekdays: [2] },
    exercises: EXERCISES,
    days: [
      {
        id: 'A',
        name: 'Buổi A',
        items: [
          item('day-vai'),
          item('cheo', { reps: [10, 13], load: 6 }),
          item('hit-dat', { reps: [8, 15], load: null }),
          item('plank', { reps: undefined, sec: 40, load: null }),
          item('xach', { reps: undefined, sec: 30 }),
        ],
      },
    ],
    deloadWeeks: [],
    ...p,
  };
}
const P = makePlan();
const PLANS = [{ id: 'p', plan: P }];

const sets = (load: number | null, reps: number[], p: Partial<SetLog> = {}): SetLog[] => reps.map((r) => ({ reps: r, load, done: true, ...p }));
const ROW: Record<string, number> = { 'day-vai': 0, cheo: 1, 'hit-dat': 2, plank: 3, xach: 4 };
const log = (exercise: string, s: SetLog[], p: Partial<ExerciseLog> = {}): ExerciseLog => ({ exercise, planned: exercise, row: ROW[exercise], sets: s, ...p });

function session(index: number, exercises: ExerciseLog[], p: Partial<Session> = {}): Session {
  const date = `2026-12-${String(1 + index * 2).padStart(2, '0')}`;
  const startedAt = Date.parse(`${date}T18:00:00Z`);
  return { id: `s${index}`, planId: 'p', index, date, readiness: { kind: 'khỏe' }, exercises, status: 'xong', startedAt, finishedAt: startedAt + 45 * 60_000, ...p };
}

/** Kỷ lục của `log` so với các buổi `before`, với mục tiêu của dòng lịch của bài. */
function hitOf(before: Session[], l: ExerciseLog, plans = PLANS, setups: MachineSetup[] = []) {
  const it = P.days[0].items[ROW[l.planned] ?? 0];
  const timed = !it.reps && it.sec !== undefined;
  const unit = EXERCISES.find((e) => e.id === l.exercise)?.unit ?? 'kg';
  return recordIndex(l, it, recordBase(l.exercise, unit, timed, before, plans, setups));
}

// ——— Hiệp được tính ———

describe('recordSets: hiệp được tính kỷ lục', () => {
  it('đã tích, không phải khởi động hay giảm tạ; hiệp thêm loại thường thì tính', () => {
    const s: SetLog[] = [
      { reps: 12, load: 20, done: true },
      { reps: 12, load: 20, done: false },
      { reps: 10, load: 10, done: true, kind: 'khởi động' },
      { reps: 8, load: 15, done: true, kind: 'drop' },
      { reps: 11, load: 20, done: true, extra: true },
      { reps: 9, load: 10, done: true, extra: true, kind: 'khởi động' },
      { reps: 7, load: 20, done: true, kind: 'kiệt' },
      { reps: 6, load: 20, done: true, kind: 'thường' },
    ];
    expect(recordSets({ sets: s }).map((x) => x.reps)).toEqual([12, 11, 7, 6]);
    expect(recordSets({ sets: undefined as unknown as SetLog[] })).toEqual([]);
    expect(recordSets(null as unknown as ExerciseLog)).toEqual([]);
  });
});

// ——— Luật kỷ lục ———

describe('recordIndex: kỷ lục mức và kỷ lục lần', () => {
  const s0 = session(0, [log('day-vai', sets(20, [12, 12, 12]))]);

  it('hiệp đầu tiên của một bài không phải kỷ lục (chưa có gì để phá)', () => {
    expect(hitOf([], log('day-vai', sets(22.5, [12, 12, 12])))).toBeNull();
    expect(sessionRecords(P, [], s0, PLANS, [])).toEqual([]);
  });

  it('mức nặng hơn mọi hiệp trước đã đủ đáy, và chính hiệp đó đủ đáy: kỷ lục mức', () => {
    expect(hitOf([s0], log('day-vai', sets(22.5, [12, 11, 10])))).toEqual({ j: 0, kind: 'mức', prev: 20 });
    // Nặng hơn mà hụt đáy (10 lần): không phải kỷ lục mức; trước đó không có hiệp nào nặng bằng: cũng không phải kỷ lục lần.
    expect(hitOf([s0], log('day-vai', sets(22.5, [9, 8, 8])))).toBeNull();
  });

  it('hiệp trước nặng hơn mà hụt đáy không chặn kỷ lục mức; ở mức đó, nhiều lần hơn là kỷ lục lần', () => {
    const before = [session(0, [log('day-vai', [...sets(25, [6]), ...sets(20, [12, 12])])])];
    expect(hitOf(before, log('day-vai', sets(22.5, [10, 10, 10])))).toEqual({ j: 0, kind: 'mức', prev: 20 });
    expect(hitOf(before, log('day-vai', [...sets(25, [7]), ...sets(20, [11, 10])]))).toEqual({ j: 0, kind: 'lần', prev: 6 });
  });

  it('nhiều lần hơn mọi hiệp trước ở đúng mức này: kỷ lục lần; bằng thì không', () => {
    expect(hitOf([s0], log('day-vai', sets(20, [12, 13, 11])))).toEqual({ j: 1, kind: 'lần', prev: 12 });
    expect(hitOf([s0], log('day-vai', sets(20, [12, 12, 12])))).toBeNull();
  });

  it('kỷ lục lần không bao giờ nói sai "trước N lần": chỉ so với hiệp trước ở đúng mức đó, và phải hơn cả số lần ở mức nặng hơn', () => {
    // Hiệp nhẹ chưa từng tập ở mức đó (hiệp thêm 17,5 kg sau các hiệp 20 kg): không có kỷ lục. Trước đây ra "17,5 kg × 13 · trước
    // 12 lần", mà 12 lần là ở 20 kg.
    expect(hitOf([s0], log('day-vai', sets(17.5, [13, 12, 12])))).toBeNull();
    const light = session(1, [log('day-vai', [...sets(20, [12, 12, 12]), ...sets(17.5, [10], { extra: true })])]);
    // Đã từng tập 17,5 kg × 10: 13 lần là kỷ lục, "trước" là số của chính mức 17,5 kg (10), không phải 12 lần ở 20 kg.
    expect(hitOf([s0, light], log('day-vai', sets(17.5, [13])))).toEqual({ j: 0, kind: 'lần', prev: 10 });
    // Hơn số cũ ở 17,5 kg mà chưa hơn 12 lần đã làm ở 20 kg: không phải kỷ lục.
    expect(hitOf([s0, light], log('day-vai', sets(17.5, [12])))).toBeNull();
  });

  it('mỗi bài một hiệp: hiệp hơn nhất (nặng hơn, rồi nhiều lần hơn); bằng nhau thì hiệp trước', () => {
    expect(hitOf([s0], log('day-vai', sets(22.5, [12, 13, 12])))).toEqual({ j: 1, kind: 'mức', prev: 20 });
    expect(hitOf([s0], log('day-vai', sets(22.5, [12, 12, 12])))).toEqual({ j: 0, kind: 'mức', prev: 20 });
    expect(hitOf([s0], log('day-vai', [...sets(20, [14]), ...sets(25, [10]), ...sets(20, [13])]))).toEqual({ j: 1, kind: 'mức', prev: 20 });
    // Bỏ tích hiệp kỷ lục: nhãn tính lại ngay.
    const l = log('day-vai', [...sets(22.5, [12]), ...sets(22.5, [13], { done: false })]);
    expect(hitOf([s0], l)).toEqual({ j: 0, kind: 'mức', prev: 20 });
  });

  it('nấc cũng so như kg, trong cùng đơn vị: "Chèo máy ngồi nấc 7 × 13, trước 12 lần"', () => {
    const before = [session(0, [log('cheo', sets(7, [12, 12, 12]))])];
    const now = session(1, [log('cheo', sets(7, [13, 12, 12]))]);
    expect(sessionRecords(P, [...before, now], now, PLANS, [])).toEqual([
      { li: 0, exercise: 'cheo', name: 'Chèo máy ngồi', unit: 'nấc', timed: false, j: 0, kind: 'lần', prev: 12, text: 'nấc 7 × 13', before: 'trước 12 lần' },
    ]);
  });

  it('hiệp khởi động và giảm tạ không tính; hiệp thêm loại thường thì tính (cả ở lịch sử)', () => {
    const now = log('day-vai', [...sets(20, [12, 12, 12]), ...sets(30, [12], { kind: 'khởi động' }), ...sets(22.5, [12], { extra: true })]);
    expect(hitOf([s0], now)).toEqual({ j: 4, kind: 'mức', prev: 20 });
    const warm = [session(0, [log('day-vai', [...sets(20, [12, 12]), ...sets(40, [15], { kind: 'drop' })])])];
    expect(hitOf(warm, log('day-vai', sets(22.5, [10])))).toEqual({ j: 0, kind: 'mức', prev: 20 });
    const extraBefore = [session(0, [log('day-vai', [...sets(20, [12, 12]), ...sets(22.5, [12], { extra: true })])])];
    expect(hitOf(extraBefore, log('day-vai', sets(22.5, [12])))).toBeNull();
  });

  it('bài thân người chỉ so số lần (bỏ qua mức nếu có ghi); bài giữ so số giây; lần không so với giây', () => {
    expect(hitOf([session(0, [log('hit-dat', sets(null, [12, 12, 11]))])], log('hit-dat', sets(5, [13, 10])))).toEqual({ j: 0, kind: 'lần', prev: 12 });
    const plankBefore = [
      session(0, [log('plank', sets(null, [40, 40]))]),
      // Nhật ký v0.17.0 (không có row) làm Plank thay Đẩy vai: ghi theo số lần của dòng Đẩy vai, không phải giây.
      session(1, [{ exercise: 'plank', planned: 'day-vai', sets: sets(null, [60]) }]),
    ];
    const now = session(2, [log('plank', sets(null, [45, 40]))]);
    expect(sessionRecords(P, [...plankBefore, now], now, PLANS, [])).toMatchObject([{ exercise: 'plank', kind: 'lần', prev: 40, text: '45 giây', before: 'trước 40 giây' }]);
    const carry = session(1, [log('xach', sets(22.5, [30, 30]))]);
    expect(sessionRecords(P, [session(0, [log('xach', sets(20, [30, 30]))]), carry], carry, PLANS, [])).toMatchObject([{ kind: 'mức', prev: 20, text: '22,5 kg × 30 giây', before: 'trước 20 kg' }]);
    // Mục tiêu khác kiểu với base: không so.
    const base: RecordBase = { unit: 'kg', timed: true, sets: [{ load: 20, reps: 30, reached: true }] };
    expect(recordIndex(log('day-vai', sets(25, [12])), { reps: [10, 12] }, base)).toBeNull();
    // Không biết mục tiêu: không xét kỷ lục mức (không biết đáy), vẫn xét kỷ lục lần.
    const kg: RecordBase = { unit: 'kg', timed: false, sets: [{ load: 20, reps: 12, reached: true }] };
    expect(recordIndex(log('day-vai', sets(25, [12])), null, kg)).toBeNull();
    expect(recordIndex(log('day-vai', sets(20, [13])), undefined, kg)).toEqual({ j: 0, kind: 'lần', prev: 12 });
  });
});

describe('recordBase: lịch sử của bài trên mọi chu kỳ, cùng đơn vị', () => {
  it('Claude đổi mã mà giữ tên ở lịch mới: vẫn so với số cũ; khác dụng cụ thì không', () => {
    const cu = makePlan({ exercises: [ex('day-vai-cu', 'Đẩy vai máy'), ex('cheo-cu', 'Chèo máy ngồi', { unit: 'nấc', step: 1, equipment: 'cáp' })], days: [{ id: 'A', name: 'A', items: [item('day-vai-cu'), item('cheo-cu')] }] });
    const old = session(0, [
      { exercise: 'day-vai-cu', planned: 'day-vai-cu', row: 0, sets: sets(45, [12]) },
      { exercise: 'cheo-cu', planned: 'cheo-cu', row: 1, sets: sets(5, [12]) },
    ], { id: 'o', planId: 'cu' });
    const plans = [...PLANS, { id: 'cu', plan: cu }];
    // 42,5 kg ở lịch mới chưa phải kỷ lục: lịch trước đã 45 kg.
    expect(sessionRecords(P, [old], session(1, [log('day-vai', sets(42.5, [12])), log('cheo', sets(6, [12]))]), plans, [])).toEqual([]);
    const hit = sessionRecords(P, [old], session(1, [log('day-vai', sets(47.5, [12]))]), plans, []);
    expect(hit.map((r) => [r.text, r.before])).toEqual([['47,5 kg × 12', 'trước 45 kg']]);
  });

  it('so trên mọi chu kỳ cùng đơn vị; kg không bao giờ so với nấc', () => {
    const OLD_KG = makePlan();
    const OLD_NAC = makePlan({ exercises: EXERCISES.map((e) => (e.id === 'day-vai' ? { ...e, unit: 'nấc' as const, step: 1 } : e)) });
    const plans = [...PLANS, { id: 'kg', plan: OLD_KG }, { id: 'nac', plan: OLD_NAC }];
    const oldKg = session(3, [log('day-vai', sets(25, [12, 12]))], { id: 'o1', planId: 'kg', startedAt: 1 });
    const oldNac = session(4, [log('day-vai', sets(30, [12, 12]))], { id: 'o2', planId: 'nac', startedAt: 2 });
    const base = recordBase('day-vai', 'kg', false, [oldKg, oldNac], plans, []);
    expect(base.sets.map((s) => s.load)).toEqual([25, 25]);
    expect(hitOf([oldKg, oldNac], log('day-vai', sets(27.5, [12])), plans)).toEqual({ j: 0, kind: 'mức', prev: 25 });
    // Chỉ có lịch sử bằng nấc: với bài tính bằng kg là chưa có gì để phá.
    expect(hitOf([oldNac], log('day-vai', sets(10, [12])), plans)).toBeNull();
    // Không biết lịch của buổi: bỏ buổi đó.
    expect(recordBase('day-vai', 'kg', false, [{ ...oldKg, planId: 'khong-co' }], plans, []).sets).toEqual([]);
  });

  it('bài lấy từ kho (lịch không có): đơn vị theo lựa chọn đã nhớ, chưa chọn thì theo dụng cụ', () => {
    // Kéo cáp ngang mặt (kho, cáp) tập thay cho dòng Đẩy vai.
    const lib = (load: number, reps: number[]): ExerciseLog => ({ exercise: 'keo-mat-cap', planned: 'day-vai', row: 0, sets: sets(load, reps) });
    const s0 = session(0, [lib(15, [12, 12])]);
    const s1 = session(1, [lib(17.5, [12, 10])]);
    expect(sessionRecords(P, [s0, s1], s1, PLANS, [])).toEqual([
      { li: 0, exercise: 'keo-mat-cap', name: 'Kéo cáp ngang mặt', unit: 'kg', timed: false, j: 0, kind: 'mức', prev: 15, text: '17,5 kg × 12', before: 'trước 15 kg' },
    ]);
    const nac: MachineSetup[] = [{ exercise: 'keo-mat-cap', values: {}, unit: 'nấc' }];
    expect(sessionRecords(P, [s0, s1], s1, PLANS, nac)).toMatchObject([{ unit: 'nấc', text: 'nấc 17,5 × 12', before: 'trước nấc 15' }]);
    // Bài kho tính bằng nấc không so với lịch sử bằng kg của một lịch có bài cùng mã.
    const own = makePlan({ exercises: [...EXERCISES, ex('keo-mat-cap', 'Kéo cáp của lịch cũ')] });
    const old = session(5, [{ exercise: 'keo-mat-cap', planned: 'keo-mat-cap', sets: sets(40, [12]) }], { id: 'o', planId: 'own', startedAt: 1 });
    const ownPlan = { ...own, days: [{ id: 'A', name: 'A', items: [item('keo-mat-cap')] }] };
    expect(recordBase('keo-mat-cap', 'nấc', false, [old], [...PLANS, { id: 'own', plan: ownPlan }], nac).sets).toEqual([]);
    expect(recordBase('keo-mat-cap', 'kg', false, [old], [...PLANS, { id: 'own', plan: ownPlan }], nac).sets).toEqual([{ load: 40, reps: 12, reached: true }]);
  });

  it('hai bản đã xong của cùng một buổi: bản bắt đầu sau thắng; buổi đang tập không tính', () => {
    const stale = session(0, [log('day-vai', sets(30, [12]))], { id: 'a', startedAt: 1 });
    const kept = session(0, [log('day-vai', sets(20, [12]))], { id: 'b', startedAt: 2 });
    const live = session(1, [log('day-vai', sets(40, [12]))], { status: 'đang tập' });
    expect(recordBase('day-vai', 'kg', false, [stale, kept, live], PLANS, []).sets.map((s) => s.load)).toEqual([20]);
  });
});

describe('sessionRecords: bảng Xong buổi, Hôm nay, chế độ sửa', () => {
  const s0 = session(0, [log('day-vai', sets(20, [12, 12, 12])), log('cheo', sets(7, [12, 12, 12])), log('hit-dat', sets(null, [12, 12]))]);

  it('theo thứ tự trong buổi, kèm chữ để hiện; bài bỏ và bài bị bỏ lúc bắt đầu không tính', () => {
    const s1 = session(1, [
      log('day-vai', sets(22.5, [12, 12, 12])),
      { ...log('cheo', sets(8, [12])), skipped: 'đau' },
      log('hit-dat', sets(null, [15])),
      { exercise: 'plank', planned: 'plank', row: 3, sets: [], skipped: 'đau' },
    ]);
    expect(sessionRecords(P, [s0, s1], s1, PLANS, [])).toEqual([
      { li: 0, exercise: 'day-vai', name: 'Đẩy vai máy', unit: 'kg', timed: false, j: 0, kind: 'mức', prev: 20, text: '22,5 kg × 12', before: 'trước 20 kg' },
      { li: 2, exercise: 'hit-dat', name: 'Hít đất', unit: 'thân', timed: false, j: 0, kind: 'lần', prev: 12, text: '15 lần', before: 'trước 12 lần' },
    ]);
  });

  it('`only`: chỉ tính dòng của một bài, ra đúng phần của bài đó trong kết quả đầy đủ (màn Đang tập báo kỷ lục sau cú tích)', () => {
    const s1 = session(1, [log('day-vai', sets(22.5, [12, 12, 12])), log('cheo', sets(7, [13])), log('hit-dat', sets(null, [15]))]);
    const all = sessionRecords(P, [s0, s1], s1, PLANS, []);
    expect(all.map((r) => r.exercise)).toEqual(['day-vai', 'cheo', 'hit-dat']);
    for (const r of all) expect(sessionRecords(P, [s0, s1], s1, PLANS, [], r.exercise)).toEqual([r]);
    expect(sessionRecords(P, [s0, s1], s1, PLANS, [], 'plank')).toEqual([]);
  });

  it('hai dòng của cùng một bài trong buổi: một kỷ lục, hiệp nặng hơn', () => {
    const two = makePlan({ days: [{ id: 'A', name: 'A', items: [item('day-vai', { reps: [6, 8] }), item('day-vai', { reps: [12, 15] })] }] });
    const plans = [{ id: 'p', plan: two }];
    const a = session(0, [{ ...log('day-vai', sets(30, [8, 8])), row: 0 }, { ...log('day-vai', sets(20, [15, 15])), row: 1 }]);
    const b = session(1, [{ ...log('day-vai', sets(32.5, [6, 6])), row: 0 }, { ...log('day-vai', sets(20, [16, 15])), row: 1 }]);
    expect(sessionRecords(two, [a, b], b, plans, [])).toMatchObject([{ li: 0, j: 0, kind: 'mức', prev: 30, text: '32,5 kg × 6' }]);
  });

  it('chế độ sửa: chỉ so với các buổi trước buổi đang sửa, kể cả khi lịch sử có buổi sau nặng hơn', () => {
    const s1 = session(1, [log('day-vai', sets(22.5, [12, 12, 12]))]);
    const s2 = session(2, [log('day-vai', sets(25, [12, 12, 12]))]);
    expect(sessionRecords(P, [s0, s1, s2], s1, PLANS, [])).toMatchObject([{ li: 0, kind: 'mức', prev: 20 }]);
    expect(sessionRecords(P, [s0, s1, s2], s2, PLANS, [])).toMatchObject([{ li: 0, kind: 'mức', prev: 22.5 }]);
    // Buổi đang tập (chưa có trong lịch sử).
    const live: Session = { ...session(3, [log('day-vai', sets(25, [13]))]), status: 'đang tập' };
    expect(sessionRecords(P, [s0, s1, s2], live, PLANS, [])).toMatchObject([{ kind: 'lần', prev: 12, text: '25 kg × 13', before: 'trước 12 lần' }]);
  });

  it('nhật ký lạ không làm sập: hiệp thiếu số, mức hỏng, buổi tự do, lịch không có dòng', () => {
    const odd = session(1, [
      { exercise: 'day-vai', planned: 'day-vai', row: 0, sets: undefined as unknown as SetLog[] },
      log('cheo', [{ reps: Number.NaN, load: 7, done: true }, { reps: 13, load: Number.POSITIVE_INFINITY, done: true }, null as unknown as SetLog]),
      log('hit-dat', [{ reps: -3, load: null, done: true }]),
      { exercise: 'khong-co', planned: 'khong-co', sets: sets(10, [10]) },
    ]);
    expect(() => sessionRecords(P, [s0, odd], odd, PLANS, [])).not.toThrow();
    expect(sessionRecords(P, [s0, odd], odd, PLANS, [])).toEqual([]);
    expect(sessionRecords(P, [s0], { ...odd, index: -1 }, PLANS, [])).toEqual([]);
    expect(() => recordBase('day-vai', 'kg', false, [{ ...s0, index: -1 }, { ...s0, exercises: undefined as unknown as ExerciseLog[] }, null as unknown as Session], PLANS, [])).not.toThrow();
    expect(sessionRecords(makePlan({ days: [] }), [s0], session(1, [log('day-vai', sets(30, [12]))]), [{ id: 'p', plan: makePlan({ days: [] }) }], [])).toEqual([]);
  });
});
