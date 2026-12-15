import { describe, expect, it } from 'vitest';
import { CATALOG, catalogEntry } from './catalog';
import { asksUnit, catalogIdOf, libraryExercise, libraryStep, livePlans, muscleOf, muscleTitle, planWithLibrary, swapChoices, withExercise } from './library';
import { MUSCLES, WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type MachineSetup, type Plan, type Session } from './types';

const ex = (id: string, p: Partial<Exercise> = {}): Exercise => ({
  id,
  name: id,
  equipment: 'máy',
  unit: 'kg',
  step: 5,
  setup: [],
  regions: [],
  cues: [],
  alternatives: [],
  ...p,
});

/** Lịch như trang phác mục 6: Đẩy vai máy có bài thay thế Đẩy vai tạ đơn ngồi; Chèo máy ngồi tự vẽ hình. */
function plan(p: Partial<Plan> = {}): Plan {
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: 'Lịch thử',
    weeks: 4,
    startDate: '2026-12-01',
    schedule: { daysPerWeek: 2, weekdays: [1, 4] },
    exercises: [
      ex('day-vai-may', { name: 'Đẩy vai máy', unit: 'nấc', step: 1, alternatives: ['day-vai-ta-don'], image: { kind: 'catalog', id: 'day-vai-may' } }),
      ex('day-vai-ta-don', { name: 'Đẩy vai tạ đơn ngồi', equipment: 'tạ đơn', step: 2 }),
      ex('cheo', { name: 'Chèo máy ngồi', image: { kind: 'svg', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>' } }),
      ex('dap', { name: 'Đạp đùi', image: { kind: 'catalog', id: 'dap-dui-may' } }),
    ],
    days: [
      {
        id: 'A',
        name: 'Buổi A',
        items: [
          { exercise: 'dap', sets: 3, reps: [10, 12], load: 50, restSec: 90 },
          { exercise: 'day-vai-may', sets: 3, reps: [10, 12], load: 6, restSec: 90 },
          { exercise: 'cheo', sets: 3, reps: [10, 12], load: 30, restSec: 90 },
        ],
      },
    ],
    deloadWeeks: [],
    ...p,
  };
}

const log = (exercise: string, planned = exercise, p: Partial<ExerciseLog> = {}): ExerciseLog => ({ exercise, planned, sets: [{ reps: 10, load: 20, done: false }], ...p });

function session(logs: ExerciseLog[], p: Partial<Session> = {}): Session {
  return { id: 's', planId: 'p', index: 0, date: '2026-12-01', readiness: { kind: 'khỏe' }, exercises: logs, status: 'đang tập', startedAt: 1, ...p };
}

describe('libraryExercise: bài kho dùng như bài của lịch', () => {
  it('lấy tên, dụng cụ, vùng, ý hướng dẫn, hình của kho; không chỗ chỉnh máy, không bài thay thế', () => {
    const e = libraryExercise('keo-mat-cap')!;
    const c = catalogEntry('keo-mat-cap')!;
    expect(e).toEqual({
      id: 'keo-mat-cap',
      name: 'Kéo cáp ngang mặt',
      equipment: 'cáp',
      unit: 'kg',
      step: 2.5,
      setup: [],
      regions: c.regions,
      cues: c.cues,
      alternatives: [],
      image: { kind: 'catalog', id: 'keo-mat-cap' },
    });
    // Mảng là bản sao: sửa bài dựng ra không đụng kho.
    e.regions.push('gối');
    expect(catalogEntry('keo-mat-cap')!.regions).not.toContain('gối');
  });

  it('đơn vị và bước mặc định theo dụng cụ; thân người là "thân", bước 0', () => {
    expect([libraryExercise('day-vai-may')!.unit, libraryExercise('day-vai-may')!.step]).toEqual(['kg', 5]);
    expect([libraryExercise('cuon-tay-ta-don')!.unit, libraryExercise('cuon-tay-ta-don')!.step]).toEqual(['kg', 2]);
    expect([libraryExercise('hit-dat')!.unit, libraryExercise('hit-dat')!.step]).toEqual(['thân', 0]);
    expect(libraryStep('tạ đòn', 'kg')).toBe(2.5);
  });

  it('lựa chọn của người tập đè lên: nấc thì bước 1, bước đã chọn thì theo bước đó; thân luôn bước 0', () => {
    expect(libraryExercise('day-vai-may', { unit: 'nấc' })).toMatchObject({ unit: 'nấc', step: 1 });
    expect(libraryExercise('day-vai-may', { unit: 'kg', step: 2.5 })).toMatchObject({ unit: 'kg', step: 2.5 });
    expect(libraryExercise('keo-mat-cap', { step: 5 })).toMatchObject({ unit: 'kg', step: 5 });
    expect(libraryExercise('hit-dat', { unit: 'kg' })).toMatchObject({ unit: 'kg', step: 2.5 });
    expect(libraryExercise('day-vai-may', { unit: 'thân', step: 5 })).toMatchObject({ unit: 'thân', step: 0 });
    expect(libraryExercise('day-vai-may', { step: 0 })).toMatchObject({ step: 5 });
  });

  it('id không có trong kho thì null', () => {
    expect(libraryExercise('khong-co')).toBeNull();
  });
});

describe('planWithLibrary: bản lịch ở bộ nhớ có thêm bài kho nhật ký đã dùng', () => {
  it('thêm bài kho mà nhật ký trỏ tới, theo thứ tự gặp, đơn vị theo số chỉnh máy; lịch gốc không đổi', () => {
    const p = plan();
    const frozen = JSON.stringify(p);
    const done = session([log('dap'), log('keo-mat-cap', 'day-vai-may'), log('hit-dat', 'cheo')], { status: 'xong' });
    const setups: MachineSetup[] = [{ exercise: 'keo-mat-cap', values: {}, unit: 'nấc', step: 1 }];
    const live = planWithLibrary(p, [done], setups);
    expect(live.exercises.map((e) => e.id)).toEqual(['day-vai-may', 'day-vai-ta-don', 'cheo', 'dap', 'keo-mat-cap', 'hit-dat']);
    expect(live.exercises[4]).toMatchObject({ name: 'Kéo cáp ngang mặt', unit: 'nấc', step: 1 });
    expect(live.days).toBe(p.days);
    expect(JSON.stringify(p)).toBe(frozen);
  });

  it('không có bài kho nào để thêm thì trả lại đúng lịch đó; id lạ (không lịch, không kho) bỏ qua; không thêm hai lần', () => {
    const p = plan();
    expect(planWithLibrary(p, [session([log('dap'), log('la-hoac', 'dap')])], [])).toBe(p);
    const twice = planWithLibrary(p, [session([log('plank', 'dap')]), session([log('plank', 'cheo')])], [], ['plank']);
    expect(twice.exercises.filter((e) => e.id === 'plank')).toHaveLength(1);
  });

  it('`also`: thêm cả bài vừa chọn ở bảng Đổi bài (chưa vào nhật ký)', () => {
    const live = planWithLibrary(plan(), [], [], ['goblet-squat', 'dap']);
    expect(live.exercises.map((e) => e.id).slice(-1)).toEqual(['goblet-squat']);
  });

  it('livePlans: mỗi lịch chỉ thêm bài kho mà buổi của chính nó (kể cả buổi đang tập) đã dùng; lịch không có thì giữ nguyên đối tượng', () => {
    const a = { id: 'a', plan: plan(), active: true };
    const b = { id: 'b', plan: plan({ title: 'B' }), active: false };
    const list = livePlans([a, b], [session([log('plank', 'dap')], { planId: 'a' }), session([log('dap')], { planId: 'b', status: 'xong' })], []);
    expect(list[0]).toMatchObject({ id: 'a', active: true });
    expect(list[0].plan.exercises.at(-1)?.id).toBe('plank');
    expect(a.plan.exercises.some((e) => e.id === 'plank')).toBe(false);
    expect(list[1]).toBe(b);
  });

  it('withExercise: thêm một bài; lịch đã có id đó thì giữ nguyên lịch', () => {
    const p = plan();
    expect(withExercise(p, libraryExercise('day-vai-may')!)).toBe(p);
    const plus = withExercise(p, libraryExercise('plank')!);
    expect(plus.exercises.at(-1)?.id).toBe('plank');
    expect(p.exercises).toHaveLength(4);
  });
});

describe('nhóm cơ của một bài', () => {
  it('theo hình kho, hay theo id khi bài không có hình; bài tự vẽ thì không có nhóm', () => {
    const p = plan();
    expect(catalogIdOf(p.exercises[3])).toBe('dap-dui-may');
    expect(muscleOf(p.exercises[3])).toBe('đùi trước');
    expect(muscleOf(p.exercises[1])).toBe('vai');
    expect(catalogIdOf(p.exercises[2])).toBeNull();
    expect(muscleOf(p.exercises[2])).toBeNull();
    expect(muscleOf(ex('la'))).toBeNull();
    expect(muscleOf(ex('x', { image: { kind: 'catalog', id: 'khong-co' } }))).toBeNull();
  });

  it('tên nhóm làm tiêu đề viết hoa chữ đầu', () => {
    expect(muscleTitle('ngực')).toBe('Ngực');
    expect(muscleTitle('tay trước')).toBe('Tay trước');
    expect(muscleTitle('đùi sau')).toBe('Đùi sau');
  });
});

describe('swapChoices: bảng Đổi bài', () => {
  const p = plan();
  const cur = session([log('dap'), log('day-vai-may'), log('cheo')]);

  it('như trang phác: Trong lịch, rồi Cùng nhóm: vai, rồi các nhóm khác theo thứ tự; mỗi bài một lần', () => {
    const sections = swapChoices(p, cur, 1);
    expect(sections.map((s) => s.title)).toEqual(['Trong lịch', 'Cùng nhóm: vai', 'Ngực', 'Lưng', 'Tay trước', 'Tay sau', 'Đùi trước', 'Đùi sau', 'Mông', 'Bắp chân', 'Bụng']);
    expect(sections.map((s) => s.kind).slice(0, 3)).toEqual(['lịch', 'cùng nhóm', 'nhóm']);
    expect(sections[0].choices.map((c) => c.exercise.name)).toEqual(['Đẩy vai tạ đơn ngồi']);
    // Bài đang tập (đã có trong buổi) xếp cuối nhóm, thẻ mờ.
    expect(sections[1].choices.map((c) => [c.exercise.name, c.state])).toEqual([
      ['Bay vai sau máy', 'ok'],
      ['Kéo cáp ngang mặt', 'ok'],
      ['Nâng tạ ngang vai', 'ok'],
      ['Đẩy vai máy', 'đã có trong buổi'],
    ]);
    const ids = sections.flatMap((s) => s.choices.map((c) => c.exercise.id));
    expect(new Set(ids).size).toBe(ids.length);
    // Đủ 30 bài kho (bài tự vẽ của lịch không có trong kho thì không vào nhóm nào).
    expect(ids).toHaveLength(CATALOG.length);
    expect(ids).not.toContain('cheo');
  });

  it('bài kho lịch có thì hiện bằng bài của lịch (đơn vị của lịch, id của lịch); bài khác là bài kho dựng theo số chỉnh máy', () => {
    const sections = swapChoices(p, cur, 1, { setups: [{ exercise: 'nang-ta-ngang-vai', values: {}, unit: 'kg', step: 1 }] });
    const all = sections.flatMap((s) => s.choices);
    expect(all.find((c) => c.exercise.id === 'day-vai-may')?.exercise.unit).toBe('nấc');
    // Lịch gọi Đạp đùi máy là `dap` (hình kho dap-dui-may): hiện một lần, bằng bài của lịch, đã có trong buổi.
    expect(all.find((c) => c.exercise.name === 'Đạp đùi')).toMatchObject({ state: 'đã có trong buổi' });
    expect(all.some((c) => c.exercise.id === 'dap-dui-may')).toBe(false);
    expect(all.find((c) => c.exercise.id === 'nang-ta-ngang-vai')?.exercise.step).toBe(1);
  });

  it('dòng đang tập bài khác: bài theo lịch đứng đầu Trong lịch; nhóm "cùng nhóm" theo bài theo lịch', () => {
    const swapped = session([log('dap'), log('ep-nguc-may', 'day-vai-may'), log('cheo')]);
    const sections = swapChoices(p, swapped, 1);
    expect(sections[0].choices.map((c) => [c.exercise.id, c.state])).toEqual([
      ['day-vai-may', 'ok'],
      ['day-vai-ta-don', 'ok'],
    ]);
    expect(sections[1].title).toBe('Cùng nhóm: vai');
    const chest = sections.find((s) => s.muscle === 'ngực')!;
    expect(chest.choices.at(-1)).toMatchObject({ state: 'đã có trong buổi' });
    expect(chest.choices.at(-1)!.exercise.id).toBe('ep-nguc-may');
  });

  it('lịch không ghi bài thay thế: không có phần Trong lịch; bài tự vẽ không có nhóm thì mọi nhóm là "nhóm khác"', () => {
    const sections = swapChoices(p, cur, 2);
    expect(sections[0].title).toBe('Ngực');
    expect(sections.map((s) => s.muscle)).toEqual([...MUSCLES]);
  });

  it('"đã dùng": bài có hiệp xong ở một buổi đã lưu', () => {
    const past = session([log('bay-vai-sau-may', 'day-vai-may', { sets: [{ reps: 10, load: 20, done: true }] }), log('keo-mat-cap', 'dap')], { status: 'xong' });
    const vai = swapChoices(p, cur, 1, { history: [past] })[1].choices;
    expect(vai.map((c) => [c.exercise.id, c.used])).toEqual([
      ['bay-vai-sau-may', true],
      ['keo-mat-cap', false],
      ['nang-ta-ngang-vai', false],
      ['day-vai-may', false],
    ]);
  });

  it('dòng lạ thì không có phần nào', () => {
    expect(swapChoices(p, cur, 9)).toEqual([]);
  });
});

describe('asksUnit: bảng mức hiệp đầu hỏi kg hay nấc chỉ khi bài kho chưa có số nào', () => {
  const lib = libraryExercise('keo-mat-cap')!;
  const now = session([log('keo-mat-cap', 'cheo')], { id: 'now', index: 1, date: '2026-12-04' });
  const past = (done: boolean) => session([log('keo-mat-cap', 'dap', { sets: [{ reps: 12, load: 20, done }] })], { id: 'cu', status: 'xong' });

  it('bài kho chưa tập bao giờ, chưa chọn đơn vị: hỏi', () => {
    expect(asksUnit(plan(), lib, undefined, [], now)).toBe(true);
    // Buổi trước có dòng bài này nhưng chưa tích hiệp nào: chưa có số nào mang đơn vị, vẫn hỏi.
    expect(asksUnit(plan(), lib, undefined, [past(false)], now)).toBe(true);
  });

  it('đã có hiệp đã tích ở buổi trước (số đã gõ ở ô, chưa chọn đơn vị): không hỏi nữa, vì chọn nấc là đổi nhãn 20 kg đã ghi thành nấc 20', () => {
    expect(asksUnit(plan(), lib, undefined, [past(true)], now)).toBe(false);
    // Buổi đang tập đã có hiệp đã tích của bài này (dòng khác, hay số gõ ở ô rồi tích): cũng không hỏi.
    const ticked = { ...now, exercises: [...now.exercises, log('keo-mat-cap', 'dap', { sets: [{ reps: 10, load: 20, done: true }] })] };
    expect(asksUnit(plan(), lib, undefined, [], ticked)).toBe(false);
    // Chính buổi đang tập nằm trong lịch sử (bản cũ cùng id) thì không tính là buổi trước.
    expect(asksUnit(plan(), lib, undefined, [{ ...past(true), id: 'now' }], now)).toBe(true);
  });

  it('đã chọn đơn vị, bài của lịch đã lưu, bài thân người: không hỏi', () => {
    expect(asksUnit(plan(), lib, { unit: 'nấc' }, [], now)).toBe(false);
    expect(asksUnit(plan(), plan().exercises[2], undefined, [], now)).toBe(false);
    expect(asksUnit(plan(), libraryExercise('hit-dat')!, undefined, [], now)).toBe(false);
  });
});
