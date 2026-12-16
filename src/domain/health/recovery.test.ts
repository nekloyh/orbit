/**
 * % hồi phục (D-130). Dữ liệu mẫu của trang phác vòng 2 (du-lieu.js, G4): buổi B xong 19:00 thứ Hai 14/12, buổi A xong 19:00 thứ Tư
 * 16/12; "bây giờ" là mốc A cộng `gio`. Giờ dựng bằng chuỗi giờ máy, nên kết quả không đổi theo múi giờ của máy chạy test.
 */
import { describe, expect, it } from 'vitest';
import { libraryExercise } from './library';
import { muscleWeek } from './muscles';
import {
  RAMP,
  agoText,
  figureLabel,
  figureState,
  mainsOf,
  needOrder,
  planHasMuscle,
  preselect,
  readyAtText,
  RECOVERY_FORMULA,
  recoverAt,
  recoveryColor,
  recoveryLine,
  recoveryOf,
  recoveryPercent,
  restedLine,
  todayRecovery,
  uncountedLine,
  weekDots,
  type GroupRecovery,
  type Recovery,
} from './recovery';
import { MUSCLES, type Effort, type ExerciseLog, type Muscle, type Plan, type Session } from './types';

const HOUR = 3_600_000;
const A_AT = new Date('2026-12-16T19:00:00').getTime();
const B_IDS = ['da-dui-may', 'moc-dui-may', 'day-vai-may', 'cheo-may-ngoi', 'day-ngoi-bap-chan', 'dang-hong-may'];
const A_IDS = ['day-nguc-may', 'keo-xo-may', 'nang-ta-ngang-vai', 'day-tay-sau-cap', 'cuon-bung-may', 'dap-dui-may'];
const B_SETS = [3, 3, 3, 3, 3, 2];
const A_SETS = [3, 3, 2, 2, 3, 3];

const PLAN: Plan = {
  format: 'orbit.workout',
  version: 1,
  title: 'Mẫu',
  weeks: 4,
  startDate: '2026-12-14',
  schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
  exercises: [...B_IDS, ...A_IDS].map((id) => libraryExercise(id)!),
  days: [
    { id: 'B', name: 'Buổi B', items: B_IDS.map((exercise, i) => ({ exercise, sets: B_SETS[i], reps: [10, 12] as [number, number], load: 20, restSec: 60 })) },
    { id: 'A', name: 'Buổi A', items: A_IDS.map((exercise, i) => ({ exercise, sets: A_SETS[i], reps: [10, 12] as [number, number], load: 20, restSec: 60 })) },
  ],
  deloadWeeks: [],
};
const PLANS = [{ id: 'p', plan: PLAN }];

const log = (exercise: string, n: number, effort: Effort = 1): ExerciseLog => ({
  exercise,
  planned: exercise,
  sets: Array.from({ length: n }, () => ({ reps: 10, load: 20, done: true })),
  effort,
});

function session(id: string, index: number, at: number, logs: ExerciseLog[]): Session {
  const d = new Date(at);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { id, planId: 'p', index, date, readiness: { kind: 'khỏe' }, exercises: logs, status: 'xong', startedAt: at - 50 * 60_000, finishedAt: at };
}

/** Dữ liệu mẫu: `effort` là câu trả lời ở mọi bài của buổi A; `heavy`: Đạp đùi máy 8 hiệp; `shift`: lùi cả hai buổi bấy nhiêu giờ. */
function sample(o: { effort?: Effort; heavy?: boolean; shift?: number } = {}): Session[] {
  const s = (o.shift ?? 0) * HOUR;
  return [
    session('b', 0, A_AT - 48 * HOUR - s, B_IDS.map((id, i) => log(id, B_SETS[i]))),
    session('a', 1, A_AT - s, A_IDS.map((id, i) => log(id, id === 'dap-dui-may' && o.heavy ? 8 : A_SETS[i], o.effort ?? 1))),
  ];
}

const at = (gio: number) => A_AT + gio * HOUR;
const rec = (gio: number, o: Parameters<typeof sample>[0] = {}) => recoveryOf(sample(o), PLANS, at(gio));
const g = (r: Recovery, m: Muscle): GroupRecovery => r.groups[MUSCLES.indexOf(m)];
const MAINS_B = mainsOf(PLAN, B_IDS);

describe('công thức', () => {
  it('vai: 2 hiệp chính và 3 hiệp phụ còn 30%, 10 giờ sau là 45%, đủ sức sau 38 giờ, khoảng 19:00 thứ Sáu', () => {
    const r = rec(10);
    const vai = g(r, 'vai');
    expect(vai.r).toBeCloseTo(0.3 + (0.7 * 10) / 48, 9);
    expect(recoveryPercent(vai.r)).toBe(45);
    expect(vai.hoursLeft).toBeCloseTo(38, 9);
    expect(recoveryLine(vai, at(10))).toBe('Đủ sức lại sau 38 giờ');
    expect(readyAtText(vai, at(10))).toBe('khoảng 19:00 thứ Sáu');
    expect(r.groups).toHaveLength(10);
    expect(r.groups.map((x) => x.muscle)).toEqual([...MUSCLES]);
  });

  it('nhiều buổi: buổi sau trừ vào giá trị đã hồi; 48 giờ sau buổi B đùi trước đã về đủ trước khi trừ', () => {
    expect(g(rec(0), 'đùi trước').r).toBeCloseTo(0.4, 9);
    // Buổi A tập 24 giờ sau B: đùi trước đang 0,4 + 0,6 × 24/48 = 0,7 rồi mới trừ 0,6.
    const close = [session('b', 0, A_AT - 24 * HOUR, [log('da-dui-may', 3)]), session('a', 1, A_AT, [log('dap-dui-may', 3)])];
    const r = recoveryOf(close, PLANS, A_AT);
    expect(g(r, 'đùi trước').r).toBeCloseTo(0.1, 9);
    expect(g(r, 'đùi trước').sessions.map((s) => s.day)).toEqual(['Buổi A', 'Buổi B']);
  });

  it('thấp nhất 10%: 8 hiệp chính không xuống dưới 0,1; từ 6 hiệp chính thì hồi trong 72 giờ', () => {
    const r = rec(0, { heavy: true });
    expect(g(r, 'đùi trước').r).toBe(0.1);
    expect(r.groups.every((x) => x.r >= 0.1)).toBe(true);
    expect(g(r, 'đùi trước').hoursLeft).toBe(72);
    expect(g(r, 'đùi trước').window).toBe(72);
    expect(recoveryLine(g(r, 'đùi trước'), at(0))).toBe('Đủ sức lại sau 3 ngày');
    // Nhóm 3 hiệp vẫn 48 giờ.
    expect(g(r, 'ngực').hoursLeft).toBe(48);
    expect(g(rec(10), 'đùi trước').hoursLeft).toBeCloseTo(38, 9);
  });

  it('48 giờ về đúng 100%; "hết sức" thì 72 giờ', () => {
    const t48 = rec(48);
    for (const m of ['ngực', 'lưng', 'vai', 'đùi trước', 'bụng'] as const) expect(g(t48, m).r, m).toBe(1);
    expect(g(t48, 'vai').hoursLeft).toBe(0);
    expect(g(t48, 'vai').readyAt).toBeNull();
    expect(g(rec(47), 'vai').r).toBeLessThan(1);
    expect(g(rec(71, { effort: 0 }), 'vai').r).toBeLessThan(1);
    const h72 = rec(72, { effort: 0 });
    expect(g(h72, 'vai').r).toBe(1);
    expect(h72.groups.every((x) => x.hoursLeft === 0)).toBe(true);
  });

  it('"hết sức" kéo dài nhóm của bài đó (cả nhóm phụ), không đụng nhóm chỉ có ở buổi trước; "còn sức" 1 và 2 như nhau', () => {
    const a = rec(10);
    const b = rec(10, { effort: 0 });
    expect(g(b, 'vai').r).toBeCloseTo(0.3 + (0.7 * 10) / 72, 9);
    expect(g(b, 'vai').hoursLeft).toBeCloseTo(62, 9);
    expect(g(b, 'bắp chân').r).toBe(1);
    expect(rec(10, { effort: 2 }).groups.map((x) => x.r)).toEqual(a.groups.map((x) => x.r));
    // Chỉ một bài hết sức: nhóm của bài đó 72 giờ, nhóm khác vẫn 48.
    const one = sample();
    one[1].exercises = one[1].exercises.map((l) => (l.exercise === 'nang-ta-ngang-vai' ? { ...l, effort: 0 as Effort } : l));
    const r = recoveryOf(one, PLANS, at(10));
    expect(g(r, 'vai').window).toBe(72);
    expect(g(r, 'ngực').window).toBe(48);
  });

  it('nhóm phụ tính nửa: tay sau = 2 hiệp chính (0,4) + 3 hiệp phụ của Đẩy ngực máy (0,3); bài chính đứng trước', () => {
    const r = rec(0);
    expect(g(r, 'tay sau').r).toBeCloseTo(0.3, 9);
    expect(g(r, 'ngực').r).toBeCloseTo(0.4, 9);
    expect(g(r, 'đùi sau').r).toBeCloseTo(0.7, 9);
    expect(g(r, 'tay trước').r).toBeCloseTo(0.7, 9);
    expect(g(r, 'tay sau').sessions[0].exercises).toEqual([
      { name: 'Đẩy tay sau cáp', sets: 2, half: false },
      { name: 'Đẩy ngực máy', sets: 3, half: true },
    ]);
  });

  it('chỉ hiệp đã tích, không phải khởi động; hiệp thêm có tính', () => {
    const s = session('x', 0, A_AT, [
      {
        exercise: 'day-vai-may',
        planned: 'day-vai-may',
        sets: [
          { reps: 10, load: 10, done: true, kind: 'khởi động' },
          { reps: 10, load: 20, done: true },
          { reps: 10, load: 20, done: false },
          { reps: 10, load: 20, done: true, extra: true },
        ],
      },
    ]);
    expect(g(recoveryOf([s], PLANS, A_AT), 'vai').r).toBeCloseTo(0.6, 9);
  });

  it('buổi sau nhóm đã hồi đủ thì bảng "cách tính" chỉ còn các buổi đang tính: vai 45% chỉ do buổi A', () => {
    const vai = g(rec(10), 'vai');
    expect(vai.sessions.map((s) => s.day)).toEqual(['Buổi A']);
    expect(vai.sessions[0].exercises.map((e) => [e.name, e.sets, e.half])).toEqual([
      ['Nâng tạ ngang vai', 2, false],
      ['Đẩy ngực máy', 3, true],
    ]);
  });

  it('bản sửa của một buổi thay bản cũ; buổi đang tập không tính', () => {
    const [b, a] = sample();
    const edited: Session = { ...a, id: 'a2', startedAt: a.startedAt + 1, exercises: [log('nang-ta-ngang-vai', 1)] };
    const r = recoveryOf([b, a, edited, { ...a, id: 'live', index: 2, status: 'đang tập' }], PLANS, at(0));
    expect(g(r, 'vai').r).toBeCloseTo(0.8, 9);
    expect(r.sessions).toBe(2);
  });

  it('bài ngoài kho không vào hình; số hiệp của nó trong 72 giờ qua được đếm riêng', () => {
    const own: Plan = { ...PLAN, exercises: [...PLAN.exercises, { ...libraryExercise('plank')!, id: 'tu-ve', name: 'Bài tự vẽ', image: { kind: 'svg', svg: '<svg/>' } }] };
    const s = [session('a', 0, A_AT, [log('tu-ve', 3), log('day-vai-may', 1)])];
    const r = recoveryOf(s, [{ id: 'p', plan: own }], at(10));
    expect(r.uncounted).toBe(3);
    expect(g(r, 'vai').r).toBeLessThan(1);
    expect(recoveryOf(s, [{ id: 'p', plan: own }], at(80)).uncounted).toBe(0);
    // Bài lịch trỏ tới hình kho thì là bài kho đó.
    const pointed: Plan = { ...PLAN, exercises: [...PLAN.exercises, { ...libraryExercise('plank')!, id: 'vai-rieng', name: 'Vai riêng', image: { kind: 'catalog', id: 'day-vai-may' } }] };
    const p = recoveryOf([session('a', 0, A_AT, [log('vai-rieng', 2)])], [{ id: 'p', plan: pointed }], A_AT);
    expect(g(p, 'vai').r).toBeCloseTo(0.6, 9);
    expect(g(p, 'tay sau').r).toBeCloseTo(0.8, 9);
    expect(g(p, 'vai').sessions[0].exercises[0].name).toBe('Vai riêng');
  });

  it('chưa tập buổi nào: mọi nhóm 100%, không chọn, không dòng Hôm nay', () => {
    const r = recoveryOf([], PLANS, at(10));
    expect(r.groups.every((x) => x.r === 1 && x.lastAt === null)).toBe(true);
    expect(r.sessions).toBe(0);
    expect(figureState(r)).toBe('chưa tập');
    expect(preselect(r.groups, MAINS_B)).toBeNull();
    expect(todayRecovery(r.groups, MAINS_B)).toBeNull();
    expect(figureLabel(r)).toBe('Tượng cơ thể. Chưa tập buổi nào.');
    expect(recoveryLine(r.groups[0], at(10))).toBe('Chưa tập nhóm này');
  });

  it('recoverAt: tuyến tính, đủ ở T, giờ âm coi như 0', () => {
    expect(recoverAt(0.4, 24, 48)).toBeCloseTo(0.7, 9);
    expect(recoverAt(0.4, 48, 48)).toBe(1);
    expect(recoverAt(0.4, -5, 48)).toBe(0.4);
  });
});

describe('chọn nhóm', () => {
  it('đủ sức cả người: mọi nhóm từ 90%, không chọn nhóm nào, không dòng Hôm nay', () => {
    for (const gio of [0, 10, 36, 72]) {
      for (const effort of [0, 1, 2] as const) {
        const r = rec(gio, { effort, shift: 96 });
        expect(r.groups.every((x) => recoveryPercent(x.r) >= 90), `${gio} ${effort}`).toBe(true);
        expect(preselect(r.groups, MAINS_B)).toBeNull();
        expect(todayRecovery(r.groups, MAINS_B)).toBeNull();
        expect(figureState(r)).toBe('đủ sức');
        expect(figureLabel(r)).toBe('Tượng cơ thể. Cả 10 nhóm đã hồi.');
      }
    }
  });

  it('nhóm chính của buổi sắp tập trước; bằng nhau theo thứ tự nhóm', () => {
    expect(preselect(rec(10).groups, MAINS_B)).toBe('vai');
    expect(preselect(rec(20, { effort: 0 }).groups, MAINS_B)).toBe('vai');
    // Buổi sắp tập chỉ có bắp chân (đã đủ sức): lấy nhóm thấp nhất cả người; vai và tay sau bằng nhau thì vai.
    expect(preselect(rec(10).groups, ['bắp chân'])).toBe('vai');
    // Một nhóm 10%: chọn nhóm đó.
    expect(preselect(rec(0, { heavy: true }).groups, MAINS_B)).toBe('đùi trước');
  });

  it('ngưỡng tính trên số đã làm tròn: 40 giờ sau, nhóm thấp nhất hiện 90% nên là "Đủ sức"', () => {
    // vai = 0,883 (hiện 90%). Trang phác tính trên số thô nên vẫn chọn vai; màn này không nói "cần nghỉ" một nhóm đang hiện 90%.
    const r = rec(40);
    expect(recoveryPercent(g(r, 'vai').r)).toBe(90);
    expect(preselect(r.groups, MAINS_B)).toBeNull();
    expect(preselect(rec(46).groups, MAINS_B)).toBeNull();
  });

  it('thứ tự nút ‹ ›: từ mệt nhất tới khỏe nhất, bằng nhau theo thứ tự nhóm', () => {
    expect(needOrder(rec(10).groups).slice(0, 6)).toEqual(['vai', 'tay sau', 'ngực', 'lưng', 'đùi trước', 'bụng']);
    expect(needOrder(recoveryOf([], PLANS, 0).groups)).toEqual([...MUSCLES]);
  });
});

describe('dòng ở Hôm nay', () => {
  it('số của nhóm thấp nhất; tối đa hai tên, hơn thì "và N nhóm nữa"', () => {
    const t = todayRecovery(rec(10).groups, MAINS_B)!;
    expect(t.text).toBe('Vai và 2 nhóm nữa mới hồi 45%');
    expect(t.label).toBe('Vai và 2 nhóm nữa mới hồi 45 phần trăm. Xem trên tượng cơ thể.');
    expect(t.muscle).toBe('vai');
    expect(todayRecovery(rec(0).groups, MAINS_B)!.text).toBe('Vai và 2 nhóm nữa mới hồi 30%');
    expect(todayRecovery(rec(18).groups, MAINS_B)!.text).toBe('Vai mới hồi 55%');
    expect(todayRecovery(rec(0, { heavy: true }).groups, MAINS_B)!.text).toMatch(/^Đùi trước và \d nhóm nữa mới hồi 10%$/);
    expect(todayRecovery(rec(10).groups, ['vai', 'tay sau'])!.text).toBe('Vai, tay sau mới hồi 45%');
  });

  it('không có khi mọi nhóm chính của buổi từ 60%; nhóm ngoài buổi không tính', () => {
    for (const gio of [30, 40, 48, 72]) expect(todayRecovery(rec(gio).groups, MAINS_B), String(gio)).toBeNull();
    // Ngực, tay sau 10 giờ sau buổi A còn dưới 60% nhưng không có trong buổi B.
    expect(todayRecovery(rec(10).groups, ['bắp chân', 'tay trước'])).toBeNull();
    expect(todayRecovery(rec(10).groups, [])).toBeNull();
  });
});

describe('chữ', () => {
  const grp = (o: Partial<GroupRecovery>): GroupRecovery => ({ muscle: 'vai', r: 0.5, hoursLeft: 0, lastAt: A_AT, readyAt: null, window: 48, sessions: [], ...o });

  it('làm tròn tới 5, từ 10 tới 100', () => {
    const c = (r: number) => recoveryPercent(r);
    expect([c(0.446), c(0.524), c(0.525), c(0.1), c(0.12), c(0.126), c(1), c(0.3), c(0.05), c(Number.NaN)]).toEqual([45, 50, 55, 10, 10, 15, 100, 30, 10, 100]);
  });

  it('giờ dưới 48, từ 48 theo ngày làm tròn lên; đã 100% thì "Tập lần cuối"', () => {
    const now = A_AT;
    expect(recoveryLine(grp({ hoursLeft: 38 }), now)).toBe('Đủ sức lại sau 38 giờ');
    expect(recoveryLine(grp({ hoursLeft: 47.2 }), now)).toBe('Đủ sức lại sau 47 giờ');
    expect(recoveryLine(grp({ hoursLeft: 48 }), now)).toBe('Đủ sức lại sau 2 ngày');
    expect(recoveryLine(grp({ hoursLeft: 49 }), now)).toBe('Đủ sức lại sau 3 ngày');
    expect(recoveryLine(grp({ hoursLeft: 65 }), now)).toBe('Đủ sức lại sau 3 ngày');
    expect(recoveryLine(grp({ hoursLeft: 72 }), now)).toBe('Đủ sức lại sau 3 ngày');
    expect(recoveryLine(grp({ hoursLeft: 0.2 }), now)).toBe('Đủ sức lại sau 1 giờ');
    expect(recoveryLine(grp({ r: 1, lastAt: now - 72 * HOUR }), now)).toBe('Tập lần cuối 3 ngày trước');
    expect(recoveryLine(grp({ r: 1, lastAt: now - 106 * HOUR }), now)).toBe('Tập lần cuối 4 ngày trước');
    expect(recoveryLine(grp({ r: 0.98, hoursLeft: 2, lastAt: now - 40 * HOUR }), now)).toBe('Tập lần cuối 40 giờ trước');
    expect(recoveryLine(grp({ r: 1, lastAt: null }), now)).toBe('Chưa tập nhóm này');
  });

  it('bắp chân của dữ liệu mẫu: "Tập lần cuối 2 ngày trước"', () => {
    expect(recoveryLine(g(rec(10), 'bắp chân'), at(10))).toBe('Tập lần cuối 2 ngày trước');
  });

  it('giờ đủ sức: làm tròn tới giờ, thứ trong tuần; cùng ngày là "hôm nay"; đã đủ thì null', () => {
    const now = new Date('2026-12-17T05:00:00').getTime();
    expect(readyAtText(grp({ readyAt: new Date('2026-12-18T19:20:00').getTime() }), now)).toBe('khoảng 19:00 thứ Sáu');
    expect(readyAtText(grp({ readyAt: new Date('2026-12-18T19:40:00').getTime() }), now)).toBe('khoảng 20:00 thứ Sáu');
    expect(readyAtText(grp({ readyAt: new Date('2026-12-17T21:00:00').getTime() }), now)).toBe('khoảng 21:00 hôm nay');
    expect(readyAtText(grp({ readyAt: new Date('2026-12-20T08:00:00').getTime() }), now)).toBe('khoảng 8:00 Chủ nhật');
    expect(readyAtText(grp({ readyAt: null }), now)).toBeNull();
    expect(readyAtText(grp({ r: 0.99, readyAt: now + HOUR }), now)).toBeNull();
  });

  it('mọi chữ của dữ liệu mẫu đúng luật: số chia hết cho 5, giờ nguyên, ngày trong tuần', () => {
    for (const o of [{}, { heavy: true }, { shift: 96 }, { effort: 0 as Effort }]) {
      for (const gio of [0, 5, 10, 23, 48, 72]) {
        const r = rec(gio, o);
        for (const x of r.groups) {
          const p = recoveryPercent(x.r);
          expect(p % 5).toBe(0);
          expect(recoveryLine(x, at(gio))).toMatch(/^(Đủ sức lại sau \d+ (giờ|ngày)|Tập lần cuối \d+ (giờ|ngày) trước|Chưa tập nhóm này)$/);
          const when = readyAtText(x, at(gio));
          if (when) expect(when).toMatch(/^khoảng \d{1,2}:00 (thứ (Hai|Ba|Tư|Năm|Sáu|Bảy)|Chủ nhật|hôm nay)$/);
        }
      }
    }
  });

  it('agoText', () => {
    expect([agoText(0.3), agoText(10), agoText(47.6), agoText(58), agoText(72)]).toEqual(['vừa xong', '10 giờ trước', '48 giờ trước', '2 ngày trước', '3 ngày trước']);
  });

  it('nhãn đọc của tượng nêu các nhóm dưới 60% kèm số', () => {
    expect(figureLabel(rec(10))).toBe(
      'Tượng cơ thể. Còn mệt: vai 45%, tay sau 45%, ngực 55%, lưng 55%, đùi trước 55%, bụng 55%. Các nhóm khác từ 60% trở lên.',
    );
    expect(figureLabel(rec(30))).toBe('Tượng cơ thể. Các nhóm đều từ 60% trở lên, thấp nhất vai 75%.');
  });
});

describe('màu', () => {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  it('một dải: sứ từ 90%, giữa ở 60%, đậm nhất ở 10%', () => {
    expect(recoveryColor(1)).toBe(RAMP.porcelain);
    expect(recoveryColor(0.9)).toBe(RAMP.porcelain);
    expect(recoveryColor(0.6)).toBe(RAMP.mid);
    expect(recoveryColor(0.1)).toBe(RAMP.deep);
    expect(recoveryColor(0)).toBe(RAMP.deep);
    expect(recoveryColor(Number.NaN)).toBe(RAMP.porcelain);
  });

  it('màu ở ngưỡng 60% đạt 3:1 với sứ; càng mệt càng đậm; không ngả đỏ hay vàng (kênh xanh lá luôn trội)', () => {
    expect(contrast(RAMP.mid, RAMP.porcelain)).toBeGreaterThanOrEqual(3);
    let prev = Infinity;
    for (let k = 0; k <= 18; k++) {
      const r = 1 - k * 0.05;
      const c = recoveryColor(r);
      expect(lum(c)).toBeLessThanOrEqual(prev + 1e-9);
      prev = lum(c);
      const [R, G] = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16)];
      if (k >= 3) expect(G, String(r)).toBeGreaterThan(R);
    }
  });
});

describe('lịch', () => {
  it('nhóm chính của buổi theo thứ tự bài, không lặp; bài ngoài kho bỏ qua', () => {
    expect(MAINS_B).toEqual(['đùi trước', 'đùi sau', 'vai', 'lưng', 'bắp chân', 'mông']);
    expect(mainsOf(PLAN, ['da-dui-may', 'dap-dui-may', 'khong-co'])).toEqual(['đùi trước']);
  });

  it('lịch có bài cho nhóm không; có bài ngoài kho thì không dám nói', () => {
    expect(planHasMuscle(PLAN, 'vai')).toBe(true);
    expect(planHasMuscle(PLAN, 'tay trước')).toBe(false);
    const odd: Plan = { ...PLAN, days: [{ id: 'X', name: 'X', items: [{ exercise: 'khong-co', sets: 3, reps: [10, 12], load: null, restSec: 60 }] }] };
    expect(planHasMuscle(odd, 'tay trước')).toBeNull();
  });
});

describe('chữ của Tiến bộ', () => {
  it('"Đủ sức": tối đa hai tên ngắn, không lặp', () => {
    expect(restedLine('Hôm nay', 'Buổi B', MAINS_B)).toBe('Hôm nay: Buổi B · đùi, vai');
    expect(restedLine('Buổi tới', 'Buổi A', ['ngực'])).toBe('Buổi tới: Buổi A · ngực');
    expect(restedLine('Hôm nay', 'Buổi X', [])).toBe('Hôm nay: Buổi X');
  });

  it('bài ngoài kho: một dòng nói số hiệp không tính; không có thì null', () => {
    expect(uncountedLine({ groups: [], sessions: 1, uncounted: 3 })).toBe('3 hiệp của bài ngoài kho không tính vào hình');
    expect(uncountedLine({ groups: [], sessions: 1, uncounted: 0 })).toBeNull();
  });

  it('công thức cuối bảng "cách tính" nói đúng các số của RECOVERY', () => {
    expect(RECOVERY_FORMULA).toContain('trừ 20%');
    expect(RECOVERY_FORMULA).toContain('thấp nhất 10%');
    expect(RECOVERY_FORMULA).toContain('48 giờ; 72 giờ');
    expect(RECOVERY_FORMULA).toContain('từ 6 hiệp');
    expect(RECOVERY_FORMULA).toContain('không đổi mức tạ');
  });

  it('chấm tuần: lấy từ muscleWeek; nhóm lịch không có thì inPlan false', () => {
    const week = muscleWeek(PLANS, 'p', sample(), '2026-12-16', '2026-12-16');
    // Tuần 14–20/12: buổi B và A đã tập, còn một buổi (B) để đủ 3 buổi.
    expect(weekDots(week, PLAN, 'vai')).toEqual({ inPlan: true, done: 5, planned: 8 });
    expect(weekDots(week, PLAN, 'tay trước')).toEqual({ inPlan: false, done: 0, planned: 0 });
    expect(weekDots(null, PLAN, 'vai')).toEqual({ inPlan: true, done: 0, planned: 0 });
  });
});
