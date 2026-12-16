import { describe, expect, it } from 'vitest';
import { catalogEntry } from './catalog';
import { nextSession } from './engine';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type ExerciseLog, type Plan, type PlanItem, type Readiness, type Reason, type Session } from './types';
import {
  cycleEndLine,
  cycleNote,
  dayDate,
  dayHero,
  dayTitle,
  doneSummary,
  droppedNote,
  editEffects,
  estimateMinutes,
  exerciseSvg,
  formatDayLabel,
  formatKg,
  initialOf,
  formatMetric,
  kgError,
  waistError,
  nextTrainingDate,
  painAlertText,
  painChipLabel,
  parseKg,
  raisedLine,
  raisedNext,
  readinessLine,
  sessionDayLine,
  sessionSummary,
  setupText,
  targetKey,
  targetNotes,
  todayState,
  upcomingTargets,
  weekStrip,
} from './view';

describe('ước lượng buổi', () => {
  it('Σ hiệp × (40 giây + nghỉ), làm tròn tới 5 phút, ít nhất 5 phút', () => {
    // 3 × (40 + 90) × 4 bài = 1.560 giây = 26 phút → 25.
    const t = { sets: 3, restSec: 90 };
    expect(estimateMinutes([t, t, t, t])).toBe(25);
    expect(estimateMinutes([{ sets: 1, restSec: 0 }])).toBe(5);
    expect(estimateMinutes([])).toBe(0);
    expect(sessionSummary([t, t, t, t])).toBe('4 bài · khoảng 25 phút');
    expect(sessionSummary([])).toBe('Không còn bài nào hôm nay');
  });
});

describe('chữ của màn Hôm nay', () => {
  it('chip đau theo thứ tự vùng cố định', () => {
    expect(painChipLabel({ kind: 'khỏe' })).toBe('Đau…');
    expect(painChipLabel({ kind: 'đau', regions: [] })).toBe('Đau…');
    expect(painChipLabel({ kind: 'đau', regions: ['vai', 'gối'] })).toBe('Đau vai, gối');
    expect(painChipLabel({ kind: 'đau', regions: ['gối', 'vai'] })).toBe('Đau vai, gối');
  });

  it('báo sắp hết chu kỳ khi còn 1–2 buổi', () => {
    expect(cycleEndLine(15, 18)).toBeNull();
    expect(cycleEndLine(16, 18)).toBe('Còn 2 buổi là hết chu kỳ');
    expect(cycleEndLine(17, 18)).toBe('Còn 1 buổi là hết chu kỳ');
    expect(cycleEndLine(18, 18)).toBeNull();
  });

  it('số chỉnh máy theo thứ tự chỗ chỉnh của bài, bỏ chỗ chưa có số', () => {
    const setups = [{ exercise: 'dap-dui', values: { 'tựa lưng': '3', ghế: '5', lạ: '1' } }];
    expect(setupText({ id: 'dap-dui', setup: ['ghế', 'tựa lưng', 'đệm'] }, setups)).toBe('ghế 5, tựa lưng 3');
    expect(setupText({ id: 'khac', setup: ['ghế'] }, setups)).toBeNull();
    expect(setupText({ id: 'dap-dui', setup: ['đệm'] }, setups)).toBeNull();
  });

  it('chữ cái đầu viết hoa, kể cả chữ có dấu', () => {
    expect(initialOf('đạp đùi')).toBe('Đ');
    expect(initialOf('  ')).toBe('?');
  });
});

describe('cân nặng gõ tay', () => {
  it('nhận dấu phẩy hoặc chấm thập phân', () => {
    expect(parseKg('72,5')).toBe(72.5);
    expect(parseKg(' 72.25 ')).toBe(72.25);
    expect(parseKg('72')).toBe(72);
    expect(parseKg('7,2,5')).toBeNull();
    expect(parseKg('72kg')).toBeNull();
    expect(parseKg('1.000')).toBeNull();
  });

  it('lời báo lỗi', () => {
    expect(kgError('')).toBe('Nhập cân nặng.');
    expect(kgError('abc')).toBe('Chỉ gõ số, ví dụ 72,5.');
    expect(kgError('19,9')).toBe('Cân nặng từ 20 đến 300 kg.');
    expect(kgError('300')).toBeNull();
    // Vòng eo không bắt buộc: để trống không phải lỗi.
    expect(waistError('  ')).toBeNull();
    expect(waistError('83,5')).toBeNull();
    expect(waistError('tám tư')).toBe('Chỉ gõ số, ví dụ 84.');
    expect(waistError('12')).toBe('Vòng eo từ 30 đến 250 cm.');
    expect(formatMetric({ kg: 72.4 })).toBe('72,4 kg');
    expect(formatMetric({ kg: 72.4, waistCm: 83.5 })).toBe('72,4 kg · 83,5 cm');
    expect(formatMetric({ kg: 71.25, waistCm: 83.25 })).toBe('71,25 kg · 83,25 cm');
    expect(formatKg(72.5)).toBe('72,5 kg');
    expect(formatKg(72)).toBe('72 kg');
  });
});

describe('hình của bài', () => {
  it('kho theo id, SVG riêng, mã trùng kho; "same" chưa thay thì không có hình', () => {
    const kho = catalogEntry('plank')!;
    expect(exerciseSvg({ id: 'x', image: { kind: 'catalog', id: 'plank' } })).toBe(kho.svg);
    expect(exerciseSvg({ id: 'x', image: { kind: 'svg', svg: '<svg/>' } })).toBe('<svg/>');
    expect(exerciseSvg({ id: 'plank' })).toBe(kho.svg);
    expect(exerciseSvg({ id: 'plank', image: { kind: 'same' } })).toBeNull();
    expect(exerciseSvg({ id: 'khong-co' })).toBeNull();
    expect(exerciseSvg({ id: 'x', image: { kind: 'catalog', id: 'khong-co' } })).toBeNull();
  });
});

describe('nhãn ngày của lần cân', () => {
  it('hôm nay, hôm qua, thứ và ngày; khác năm thì thêm năm', () => {
    expect(formatDayLabel('2026-11-30', '2026-11-30')).toBe('Hôm nay');
    expect(formatDayLabel('2026-11-29', '2026-11-30')).toBe('Hôm qua');
    expect(formatDayLabel('2026-11-27', '2026-11-30')).toBe('Thứ Sáu, 27/11');
    expect(formatDayLabel('2025-11-27', '2026-11-30')).toBe('Thứ Năm, 27/11/2025');
  });
});

describe('tên buổi trên khối đầu của Hôm nay (dayHero)', () => {
  it('tên tới 12 ký tự hiện nguyên, không dòng dưới', () => {
    expect(dayHero('Buổi B', 1)).toEqual({ big: 'Buổi B', line: null });
    expect(dayHero('Thân trên A', 0)).toEqual({ big: 'Thân trên A', line: null });
    expect(dayHero('  Đẩy  ', 0)).toEqual({ big: 'Đẩy', line: null });
    expect(dayHero('Thứ Hai', 0)).toEqual({ big: 'Thứ Hai', line: null });
    // Đếm theo ký tự đã ghép dấu: "Thân dưới" gõ dấu rời (NFD) vẫn là 9 ký tự.
    expect(dayHero('Thân dưới A1'.normalize('NFD'), 0).line).toBeNull();
  });

  it('tên dán ở dạng tách dấu (NFD) có thứ ở đầu: vẫn nhận ra thứ, không lấy "Thứ Hai" làm chữ lớn', () => {
    expect(dayHero('Thứ Hai: ngực, vai giữa, tay sau'.normalize('NFD'), 0)).toEqual(dayHero('Thứ Hai: ngực, vai giữa, tay sau', 0));
    expect(dayHero('Thứ Hai: ngực, vai giữa, tay sau'.normalize('NFD'), 0).big).not.toBe('Thứ Hai');
  });

  it('phần đầu ngắn trước ":" hay " – " là chữ lớn, phần sau là dòng dưới (giữ nguyên chữ)', () => {
    expect(dayHero('Thân trên: ngực, lưng', 0)).toEqual({ big: 'Thân trên', line: 'ngực, lưng' });
    expect(dayHero('Buổi A: chân và mông', 0)).toEqual({ big: 'Buổi A', line: 'chân và mông' });
    expect(dayHero('Đẩy – ngực, vai, tay sau', 2)).toEqual({ big: 'Đẩy', line: 'ngực, vai, tay sau' });
    expect(dayHero('Kéo - lưng, tay trước', 2)).toEqual({ big: 'Kéo', line: 'lưng, tay trước' });
    // Gạch nối không có khoảng trắng là một phần của tên, không phải chỗ tách.
    expect(dayHero('Push-pull toàn thân nhẹ', 1)).toEqual({ big: 'Buổi B', line: 'Push-pull toàn thân nhẹ' });
  });

  it('mở đầu bằng một thứ: bỏ thứ đó; phần còn lại ngắn thì thành chữ lớn, dài thì "Buổi" và chữ cái theo vị trí buổi', () => {
    expect(dayHero('Thứ Năm: thân trên', 1)).toEqual({ big: 'Thân trên', line: null });
    expect(dayHero('Thứ Hai: ngực, vai giữa, tay sau', 0)).toEqual({ big: 'Buổi A', line: 'Ngực, vai giữa, tay sau' });
    expect(dayHero('Thứ Bảy: thân dưới và bụng', 2)).toEqual({ big: 'Buổi C', line: 'Thân dưới và bụng' });
    expect(dayHero('Chủ nhật - thân trên nhẹ', 3)).toEqual({ big: 'Buổi D', line: 'Thân trên nhẹ' });
    expect(dayHero('Thứ 2: Đẩy – ngực, vai giữa', 0)).toEqual({ big: 'Đẩy', line: 'ngực, vai giữa' });
    expect(dayHero('T6 đùi sau, mông, lưng dưới', 4)).toEqual({ big: 'Buổi E', line: 'Đùi sau, mông, lưng dưới' });
  });

  it('không có phần đầu dùng được: "Buổi" và chữ cái, dòng dưới là cả tên', () => {
    expect(dayHero('Thân trên nặng', 0)).toEqual({ big: 'Buổi A', line: 'Thân trên nặng' });
    expect(dayHero('Ngực, vai, tay sau', 2)).toEqual({ big: 'Buổi C', line: 'Ngực, vai, tay sau' });
    // Phần đầu dài quá 12 ký tự thì không dùng.
    expect(dayHero('Thân trên nặng tay: ngực', 1)).toEqual({ big: 'Buổi B', line: 'Thân trên nặng tay: ngực' });
    // Không có phần sau thì cũng không tách.
    expect(dayHero('Ngực vai tay sau nặng:', 6)).toEqual({ big: 'Buổi G', line: 'Ngực vai tay sau nặng:' });
    expect(dayHero('Ngực vai tay sau nặng', -1).big).toBe('Buổi A');
  });

  it('chữ lớn không bao giờ quá 12 ký tự', () => {
    const names = ['Thân trên: ngực, lưng', 'Thứ Hai: ngực, vai giữa, tay sau', 'Chân, mông, bắp chân và bụng dưới', 'Lưng, vai sau, tay trước', 'Thứ Năm: ngực trên, lưng, vai, tay'];
    for (const [i, n] of names.entries()) expect([...dayHero(n, i).big].length).toBeLessThanOrEqual(12);
  });
});

// ——— Hôm nay v0.17.2: ngày tập, nghỉ, đã xong ———
// Tuần 14–20/12/2026: thứ Hai 14 … Chủ nhật 20. Lịch tập thứ Hai, Tư, Sáu.

const ex = (id: string, name: string, p: Partial<Exercise> = {}): Exercise => ({ id, name, equipment: 'máy', unit: 'kg', step: 5, setup: [], regions: [], cues: [], alternatives: [], ...p });
const item = (exercise: string, p: Partial<PlanItem> = {}): PlanItem => ({ exercise, sets: 3, reps: [10, 12], load: 40, restSec: 90, ...p });

function plan(p: Partial<Plan> = {}): Plan {
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: 'Lịch thử',
    weeks: 4,
    startDate: '2026-12-14',
    schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
    exercises: [
      ex('dap-dui', 'Đạp đùi máy', { unit: 'nấc', step: 1, regions: ['gối'], alternatives: ['ep-nguc'] }),
      ex('da-dui', 'Đá đùi máy', { regions: ['gối'] }),
      ex('ep-nguc', 'Ép ngực máy', { regions: ['vai'] }),
      ex('keo-xo', 'Kéo xô máy', { step: 2.5, regions: ['vai'] }),
    ],
    days: [
      { id: 'A', name: 'Thân dưới', items: [item('dap-dui', { load: 5 }), item('da-dui')] },
      { id: 'B', name: 'Thân trên', items: [item('ep-nguc'), item('keo-xo')] },
    ],
    deloadWeeks: [],
    ...p,
  };
}

const done = (exercise: string, reps: number, load: number, n = 3): ExerciseLog => ({ exercise, planned: exercise, sets: Array.from({ length: n }, () => ({ reps, load, done: true })), effort: 1 });

function session(index: number, date: string, exercises: ExerciseLog[], p: Partial<Session> = {}): Session {
  const startedAt = new Date(`${date}T18:00:00`).getTime();
  return { id: `s${index}-${date}`, planId: 'p', index, date, readiness: { kind: 'khỏe' }, exercises, status: 'xong', startedAt, finishedAt: startedAt + 41 * 60_000, ...p };
}

describe('trạng thái Hôm nay', () => {
  const P = plan();

  it('thứ tập, chưa tập: bắt đầu; buổi tới là hôm nay', () => {
    expect(todayState(P, [], '2026-12-14')).toEqual({ kind: 'start', nextDate: '2026-12-14', session: null });
  });

  it('không phải thứ tập: nghỉ, buổi tới là thứ tập kế tiếp', () => {
    expect(todayState(P, [], '2026-12-15')).toMatchObject({ kind: 'rest', nextDate: '2026-12-16' });
    // Cuối tuần sang tuần sau: thứ Bảy, Chủ nhật → thứ Hai 21/12.
    expect(todayState(P, [], '2026-12-19')).toMatchObject({ kind: 'rest', nextDate: '2026-12-21' });
    expect(todayState(P, [], '2026-12-20')).toMatchObject({ kind: 'rest', nextDate: '2026-12-21' });
  });

  it('đã lưu một buổi hôm nay: đã xong, buổi tới là thứ tập sau hôm nay (kể cả khi tập sớm vào ngày nghỉ)', () => {
    const s = session(0, '2026-12-14', [done('dap-dui', 12, 5)]);
    expect(todayState(P, [s], '2026-12-14')).toEqual({ kind: 'done', nextDate: '2026-12-16', session: s });
    // Tập sớm thứ Ba (ngày nghỉ): buổi tới vẫn là thứ Tư.
    const early = session(1, '2026-12-15', []);
    expect(todayState(P, [s, early], '2026-12-15')).toMatchObject({ kind: 'done', nextDate: '2026-12-16', session: early });
    // Thứ Sáu xong thì buổi tới là thứ Hai tuần sau.
    expect(todayState(P, [session(2, '2026-12-18', [])], '2026-12-18')).toMatchObject({ kind: 'done', nextDate: '2026-12-21' });
    // Buổi hôm qua không làm hôm nay thành đã xong.
    expect(todayState(P, [s], '2026-12-15').kind).toBe('rest');
  });

  it('buổi bắt đầu trước nửa đêm, lưu sau nửa đêm: hôm sau vẫn là đã xong', () => {
    const startedAt = new Date('2026-12-15T23:50:00').getTime();
    const late = session(0, '2026-12-15', [], { startedAt, finishedAt: new Date('2026-12-16T00:40:00').getTime() });
    // Thứ Tư 16/12 là thứ tập: không mời tập tiếp ngay sau buổi vừa lưu. Buổi đó là buổi thứ Ba (ngày của buổi), nên thứ Tư
    // vẫn là ngày tập chưa có buổi: buổi tới là hôm nay, như khi tập sớm thứ Ba mà lưu trước nửa đêm.
    expect(todayState(P, [late], '2026-12-16')).toEqual({ kind: 'done', nextDate: '2026-12-16', session: late });
    // Ngày sau nữa thì không còn tính.
    expect(todayState(P, [late], '2026-12-18').kind).toBe('start');
  });

  it('buổi thứ Hai lưu lúc 00:40 thứ Ba (lịch T2 T3 T5 T6): vẫn đã xong, buổi tới là hôm nay, dải 7 ngày nói cùng một điều', () => {
    const P4 = plan({ schedule: { daysPerWeek: 4, weekdays: [1, 2, 4, 5] } });
    const mon = session(0, '2026-12-14', [], { startedAt: new Date('2026-12-14T23:30:00').getTime(), finishedAt: new Date('2026-12-15T00:40:00').getTime() });
    const st = todayState(P4, [mon], '2026-12-15');
    expect(st).toEqual({ kind: 'done', nextDate: '2026-12-15', session: mon });
    expect(weekStrip(P4, [mon], '2026-12-15', st.nextDate).map((d) => d.mark)).toEqual(['done', 'next', 'off', 'planned', 'planned', 'off', 'off']);
    expect(dayDate('2026-12-15', '2026-12-15')).toBe('hôm nay');
    // Đã có buổi mang ngày hôm nay (tập thêm sau buổi qua nửa đêm): buổi tới là thứ tập sau hôm nay.
    const tue = session(1, '2026-12-15', []);
    expect(todayState(P4, [mon, tue], '2026-12-15')).toMatchObject({ kind: 'done', nextDate: '2026-12-17', session: tue });
    // Hôm sau buổi qua nửa đêm là ngày nghỉ: buổi tới là thứ tập kế tiếp.
    const fri = session(3, '2026-12-18', [], { startedAt: new Date('2026-12-18T23:30:00').getTime(), finishedAt: new Date('2026-12-19T00:40:00').getTime() });
    expect(todayState(P4, [fri], '2026-12-19')).toMatchObject({ kind: 'done', nextDate: '2026-12-21' });
  });

  it('hai buổi cùng ngày: lấy buổi xong sau cùng', () => {
    const a = session(0, '2026-12-14', []);
    const b = session(1, '2026-12-14', [], { finishedAt: (a.finishedAt ?? 0) + 3_600_000 });
    expect(todayState(P, [b, a], '2026-12-14').session).toBe(b);
  });

  it('đang tập dở thì luôn bắt đầu (Tiếp tục buổi), kể cả ngày nghỉ hay đã xong một buổi', () => {
    const cur = session(1, '2026-12-15', [], { status: 'đang tập', finishedAt: undefined });
    expect(todayState(P, [cur], '2026-12-15').kind).toBe('start');
    expect(todayState(P, [session(0, '2026-12-15', []), cur], '2026-12-15').kind).toBe('start');
  });

  it('lịch không ghi thứ: không bao giờ nghỉ; đã xong thì không biết ngày buổi tới', () => {
    const free = plan({ schedule: { daysPerWeek: 3, weekdays: [] } });
    for (const d of ['2026-12-14', '2026-12-15', '2026-12-19', '2026-12-20']) expect(todayState(free, [], d).kind).toBe('start');
    expect(todayState(free, [session(0, '2026-12-15', [])], '2026-12-15')).toMatchObject({ kind: 'done', nextDate: null });
    expect(nextTrainingDate(free, '2026-12-15')).toBeNull();
  });

  it('thứ ghi sai (ngoài 1–7) bị bỏ qua; chỉ một thứ thì buổi tới cách 7 ngày', () => {
    const weekly = plan({ schedule: { daysPerWeek: 1, weekdays: [0, 6, 9] } });
    expect(nextTrainingDate(weekly, '2026-12-19')).toBe('2026-12-26');
    expect(todayState(weekly, [], '2026-12-19').kind).toBe('start');
  });
});

describe('dải 7 ngày', () => {
  const P = plan();

  it('thứ Hai đến Chủ nhật: đã tập, buổi tới, thứ tập khác, ngày nghỉ; hôm nay có một nhãn đọc riêng', () => {
    const history = [session(0, '2026-12-14', []), session(1, '2026-12-15', [], { planId: 'lich-cu' })];
    const strip = weekStrip(P, history, '2026-12-16', '2026-12-18');
    expect(strip.map((d) => d.label)).toEqual(['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']);
    expect(strip.map((d) => d.mark)).toEqual(['done', 'done', 'planned', 'off', 'next', 'off', 'off']);
    expect(strip.map((d) => d.today)).toEqual([false, false, true, false, false, false, false]);
    expect(strip[0].a11y).toBe('thứ Hai, đã tập');
    expect(strip[2].a11y).toBe('thứ Tư, ngày tập, hôm nay');
    expect(strip[4].a11y).toBe('thứ Sáu, buổi tới');
    expect(strip[6].a11y).toBe('Chủ nhật, nghỉ');
  });

  it('Chủ nhật vẫn thuộc tuần bắt đầu từ thứ Hai trước đó; buổi tới ở tuần sau thì không có vòng xanh', () => {
    const strip = weekStrip(P, [], '2026-12-20', '2026-12-21');
    expect(strip[0].date).toBe('2026-12-14');
    expect(strip[6]).toMatchObject({ date: '2026-12-20', today: true, mark: 'off' });
    expect(strip.some((d) => d.mark === 'next')).toBe(false);
  });

  it('buổi đang tập dở không tính là đã tập', () => {
    const cur = session(0, '2026-12-14', [], { status: 'đang tập' });
    expect(weekStrip(P, [cur], '2026-12-14', '2026-12-14')[0].mark).toBe('next');
  });
});

describe('chữ của trạng thái Đã xong và Nghỉ', () => {
  it('ngày giữa câu, thứ và tên buổi', () => {
    expect(dayDate('2026-12-24', '2026-12-22')).toBe('thứ Năm 24/12');
    expect(dayDate('2026-12-27', '2026-12-22')).toBe('Chủ nhật 27/12');
    expect(dayDate('2027-01-04', '2026-12-31')).toBe('thứ Hai 4/1/2027');
    expect(dayTitle('2026-12-24', 'Thân trên')).toBe('Thứ Năm: thân trên');
    expect(dayTitle('2026-12-22', 'Buổi B')).toBe('Thứ Ba: buổi B');
    // Tên viết tắt giữ nguyên; tên đã mở đầu bằng một thứ thì thay bằng thứ thật của ngày tập.
    expect(dayTitle('2026-12-22', 'PPL đẩy')).toBe('Thứ Ba: PPL đẩy');
    expect(dayTitle('2026-12-24', 'Thứ Hai: ngực, vai giữa')).toBe('Thứ Năm: ngực, vai giữa');
    expect(dayTitle('2026-12-24', 'Thứ Hai')).toBe('Thứ Năm');
    expect(dayTitle('2026-12-27', 'Chủ nhật - chạy bộ')).toBe('Chủ nhật: chạy bộ');
    expect(dayTitle('2026-12-24', 'Thứ 2: ngực, vai')).toBe('Thứ Năm: ngực, vai');
    expect(doneSummary('Thứ Ba: thân dưới', { exercises: 4, minutes: 41 })).toBe('Thứ Ba: thân dưới · 4 bài · 41 phút');
    expect(doneSummary('Thứ Ba: thân dưới', { exercises: 4, minutes: null })).toBe('Thứ Ba: thân dưới · 4 bài');
  });

  it('cảnh báo đau lặp lại, viết hoa chữ đầu vùng', () => {
    expect(painAlertText({ region: 'gối', sessions: 2 })).toBe('Gối đau 2 buổi liền. Nên đi khám trước khi tập nặng.');
    expect(painAlertText({ region: 'lưng dưới', sessions: 3 })).toBe('Lưng dưới đau 3 buổi liền. Nên đi khám trước khi tập nặng.');
  });
});

describe('bài lên mức sau buổi hôm nay', () => {
  const P = plan();

  it('so đề bài của lần tập tới với buổi hôm nay: đủ đỉnh thì "lên nấc 6"; hụt thì không nói gì', () => {
    // Hôm nay (buổi A): Đạp đùi đủ 3 × 12 ở nấc 5 (bước 1 nấc trên 5 = 20%: bước lớn, cần hai buổi liền); Đá đùi hụt.
    const prev = session(0, '2026-12-14', [done('dap-dui', 12, 5), done('da-dui', 11, 40)]);
    const first = session(1, '2026-12-16', [done('ep-nguc', 10, 40), done('keo-xo', 10, 40)]);
    const today = session(2, '2026-12-18', [done('dap-dui', 12, 5), done('da-dui', 11, 40)]);
    const history = [prev, first, today];
    const up = raisedNext(P, history, today, '2026-12-18');
    // Buổi kế tiếp là buổi B (không có Đạp đùi): phải đi tới buổi A sau đó mới thấy mức mới.
    expect(nextSession(P, history, { kind: 'khỏe' }, '2026-12-18').day.id).toBe('B');
    expect(up).toEqual([{ exercise: 'dap-dui', text: 'Đạp đùi máy lên nấc 6' }]);
    expect(raisedLine(up)).toBe('Đạp đùi máy lên nấc 6');
  });

  it('nhiều bài lên: bài đầu theo thứ tự buổi, "thêm N bài"', () => {
    // Ép ngực 5 kg trên 50 kg (10%), Kéo xô 2,5 kg trên 40 kg: bước thường, đủ đỉnh một buổi là tăng.
    const today = session(0, '2026-12-14', [done('ep-nguc', 12, 50), done('keo-xo', 12, 40)], { index: 1 });
    const prevA = session(0, '2026-12-11', [done('dap-dui', 10, 5), done('da-dui', 10, 40)]);
    const up = raisedNext(P, [prevA, today], today, '2026-12-14');
    expect(up.map((u) => u.text)).toEqual(['Ép ngực máy lên 55 kg', 'Kéo xô máy lên 42,5 kg']);
    expect(raisedLine(up)).toBe('Ép ngực máy lên 55 kg, thêm 1 bài');
    expect(raisedLine([])).toBeNull();
  });

  it('hai dòng của cùng một bài cùng lên mức: không thành "thêm 1 bài"', () => {
    const two = plan({
      schedule: { daysPerWeek: 1, weekdays: [1] },
      days: [{ id: 'A', name: 'Thân dưới', items: [item('da-dui', { reps: [6, 8], load: 80 }), item('da-dui', { sets: 2, reps: [12, 15], load: 50 })] }],
    });
    const s = session(0, '2026-12-14', [{ ...done('da-dui', 8, 80), row: 0 }, { ...done('da-dui', 15, 50, 2), row: 1 }]);
    const up = raisedNext(two, [s], s, '2026-12-14');
    expect(up.map((u) => u.text)).toEqual(['Đá đùi máy lên 85 kg', 'Đá đùi máy lên 55 kg']);
    expect(raisedLine(up)).toBe('Đá đùi máy lên 85 kg');
    // Có thêm một bài khác lên mức thì mới "thêm 1 bài".
    expect(raisedLine([...up, { exercise: 'ep-nguc', text: 'Ép ngực máy lên 45 kg' }])).toBe('Đá đùi máy lên 85 kg, thêm 1 bài');
  });

  it('buổi hôm nay mệt, bài bỏ, hay hết chu kỳ trước lần tập tới: không có bài lên', () => {
    const tired = session(1, '2026-12-14', [done('ep-nguc', 12, 40), { ...done('keo-xo', 12, 40), skipped: 'đau' }], { readiness: { kind: 'mệt' } });
    expect(raisedNext(P, [session(0, '2026-12-11', []), tired], tired, '2026-12-14')).toEqual([]);
    // Lịch 1 tuần × 2 buổi: buổi B là buổi cuối, không còn lần tập tới.
    const short = plan({ weeks: 1, schedule: { daysPerWeek: 2, weekdays: [1, 4] } });
    const last = session(1, '2026-12-14', [done('ep-nguc', 12, 40)]);
    expect(raisedNext(short, [session(0, '2026-12-11', []), last], last, '2026-12-14')).toEqual([]);
  });
});

describe('dòng chung dưới câu hỏi sẵn sàng và lời riêng từng bài', () => {
  const P = plan();

  it('Hơi mệt: một dòng chung, các bài không còn lý do lặp lại', () => {
    const next = nextSession(P, [], { kind: 'mệt' }, '2026-12-14');
    expect(readinessLine(next, { kind: 'mệt' })).toBe('Bớt 1 hiệp mỗi bài: hôm nay hơi mệt');
    expect(next.targets.flatMap((t) => targetNotes(P, t))).toEqual([]);
    const deload = nextSession(plan({ deloadWeeks: [1] }), [], { kind: 'mệt' }, '2026-12-14');
    expect(readinessLine(deload, { kind: 'mệt' })).toBe('Tuần nhẹ đã bớt hiệp, không bớt thêm');
    expect(readinessLine(next, { kind: 'khỏe' })).toBeNull();
    expect(readinessLine(next, { kind: 'đau', regions: [] })).toBeNull();
  });

  it('Đau: đếm bài đổi, bài bỏ; chỉ bài đổi, bài bỏ có lời riêng', () => {
    const r: Readiness = { kind: 'đau', regions: ['gối'] };
    const next = nextSession(P, [], r, '2026-12-14');
    // Đạp đùi đổi sang Ép ngực (bài thay thế không chạm gối), Đá đùi không có bài thay thế nên bỏ.
    expect(readinessLine(next, r)).toBe('Đổi 1 bài, bỏ 1 bài: đang đau gối');
    expect(targetNotes(P, next.targets[0])).toEqual(['Thay cho Đạp đùi máy']);
    expect(next.dropped.map((d) => droppedNote(P, d))).toEqual(['Bỏ Đá đùi máy: không có bài thay thế hợp']);
    const none = nextSession(P, [], { kind: 'đau', regions: ['cổ'] }, '2026-12-14');
    expect(readinessLine(none, { kind: 'đau', regions: ['cổ'] })).toBe('Không bài nào chạm cổ');
    const onlyDrop = { deload: false, targets: [], dropped: next.dropped };
    expect(readinessLine(onlyDrop, r)).toBe('Bỏ 1 bài: đang đau gối');
  });

  it('lý do riêng của bài (tăng, giữ bước lớn) vẫn hiện ở bài đó', () => {
    const reasons: Reason[] = [
      { kind: 'tăng', text: 'Tăng 5 kg: buổi trước đủ 3 × 12' },
      { kind: 'tuần nhẹ', text: 'Bớt 1 hiệp: tuần nhẹ' },
    ];
    expect(targetNotes(P, { exercise: 'ep-nguc', planned: 'ep-nguc', reasons })).toEqual(['Tăng 5 kg: buổi trước đủ 3 × 12']);
  });
});

// ——— v0.17.4 ———

describe('dòng tên buổi ở Nhật ký buổi (sessionDayLine)', () => {
  it('tên mở đầu bằng "Buổi" không lặp chữ "buổi"', () => {
    expect(sessionDayLine('Buổi A', 0, 4, 18)).toBe('Buổi A · 4/18');
    expect(sessionDayLine('buổi B', 1, 5, 18)).toBe('buổi B · 5/18');
    expect(sessionDayLine('BUỔI C', 2, 6, 18)).toBe('BUỔI C · 6/18');
    expect(sessionDayLine('Buổi A'.normalize('NFD'), 0, 4, 18)).toBe('Buổi A · 4/18');
  });

  it('tên khác thì thêm "buổi" trước số; "Buổitập" không phải chữ "Buổi"', () => {
    expect(sessionDayLine('Thân trên', 0, 4, 18)).toBe('Thân trên · buổi 4/18');
    expect(sessionDayLine('Đẩy', 1, 2, 24)).toBe('Đẩy · buổi 2/24');
    expect(sessionDayLine('Buổitập', 0, 1, 18)).toBe('Buổitập · buổi 1/18');
  });

  it('tên dài rút như chữ lớn của Hôm nay (dayHero)', () => {
    expect(sessionDayLine('Thân trên: ngực, lưng', 0, 4, 18)).toBe('Thân trên · buổi 4/18');
    expect(sessionDayLine('Thứ Hai: ngực, vai giữa, tay sau', 0, 1, 18)).toBe('Buổi A · 1/18');
    expect(sessionDayLine('Thứ Bảy: thân dưới và bụng', 2, 9, 18)).toBe('Buổi C · 9/18');
    expect(sessionDayLine('Thứ Năm: thân trên', 1, 5, 18)).toBe('Thân trên · buổi 5/18');
  });

  it('tên rỗng: "Buổi 4/18"', () => {
    expect(sessionDayLine('  ', 0, 4, 18)).toBe('Buổi 4/18');
  });
});

describe('lời lưu ý của Claude trên Hôm nay (cycleNote)', () => {
  const s = (status: Session['status']) => ({ status });

  it('chưa có buổi nào xong và lịch có ghi chú: hiện ghi chú, gộp khoảng trắng', () => {
    expect(cycleNote({ notes: 'Hỏi bác sĩ về gối trước khi tập.\nTập nhẹ tuần đầu.' }, [])).toBe('Hỏi bác sĩ về gối trước khi tập. Tập nhẹ tuần đầu.');
  });

  it('buổi đầu đang tập dở vẫn là buổi đầu: còn hiện', () => {
    expect(cycleNote({ notes: 'Hỏi bác sĩ trước khi tập.' }, [s('đang tập')])).toBe('Hỏi bác sĩ trước khi tập.');
  });

  it('đã xong một buổi của lịch: ẩn', () => {
    expect(cycleNote({ notes: 'Hỏi bác sĩ trước khi tập.' }, [s('xong')])).toBeNull();
    expect(cycleNote({ notes: 'Hỏi bác sĩ trước khi tập.' }, [s('xong'), s('đang tập')])).toBeNull();
  });

  it('không có ghi chú, hay ghi chú chỉ có khoảng trắng: không có dòng', () => {
    expect(cycleNote({}, [])).toBeNull();
    expect(cycleNote({ notes: '   ' }, [])).toBeNull();
  });
});

// ——— Chặng 1 (ghi buổi tập): kỷ lục ở dòng Đã xong, buổi sau đổi theo bản sửa ———

describe('chặng 1: dòng Đã xong có số kỷ lục', () => {
  it('"Buổi B · 6 bài · 48 phút · 2 kỷ lục"; 0 hay không đưa thì không nói', () => {
    expect(doneSummary('Buổi B', { exercises: 6, minutes: 48 }, 2)).toBe('Buổi B · 6 bài · 48 phút · 2 kỷ lục');
    expect(doneSummary('Buổi B', { exercises: 6, minutes: null }, 1)).toBe('Buổi B · 6 bài · 1 kỷ lục');
    expect(doneSummary('Buổi B', { exercises: 6, minutes: 48 }, 0)).toBe('Buổi B · 6 bài · 48 phút');
    expect(doneSummary('Buổi B', { exercises: 6, minutes: 48 })).toBe('Buổi B · 6 bài · 48 phút');
    expect(doneSummary('Buổi B', { exercises: 6, minutes: 48 }, Number.NaN)).toBe('Buổi B · 6 bài · 48 phút');
  });
});

describe('chặng 1: đề bài lần tập tới của mọi bài (upcomingTargets)', () => {
  const P = plan();

  it('đi một vòng các buổi của lịch: buổi kế tiếp rồi các buổi sau, mỗi bài (cùng khoảng lần) một đề bài', () => {
    const h = [session(0, '2026-12-14', [done('dap-dui', 10, 5), done('da-dui', 10, 50)])];
    const up = upcomingTargets(P, h, '2026-12-16');
    expect([...up.keys()]).toEqual(['ep-nguc|r10-12', 'keo-xo|r10-12', 'dap-dui|r10-12', 'da-dui|r10-12']);
    expect(up.get('da-dui|r10-12')).toMatchObject({ load: 50, reasons: [] });
    expect(targetKey({ exercise: 'plank', sec: 40 })).toBe('plank|s40');
    // Chỉ cần vài khóa: đủ thì dừng.
    expect([...upcomingTargets(P, h, '2026-12-16', undefined, new Set(['keo-xo|r10-12'])).keys()]).toEqual(['keo-xo|r10-12']);
  });
});

describe('chặng 1: buổi sau đổi theo bản sửa (editEffects)', () => {
  const P = plan();
  // Buổi A (14/12) và buổi B (16/12); hôm nay 18/12, buổi kế tiếp là buổi A.
  const a0 = session(0, '2026-12-14', [done('dap-dui', 10, 5), done('da-dui', 12, 50)].map((l, i) => (i === 1 ? { ...l, sets: l.sets.map((x, j) => (j === 2 ? { ...x, reps: 11 } : x)) } : l)));
  const b1 = session(1, '2026-12-16', [done('ep-nguc', 10, 50), done('keo-xo', 10, 40)]);
  const TODAY = '2026-12-18';
  const setReps = (s: Session, li: number, reps: number[]): Session => ({ ...s, exercises: s.exercises.map((l, i) => (i === li ? { ...l, sets: l.sets.map((x, j) => ({ ...x, reps: reps[j] ?? x.reps })) } : l)), editedAt: 1 });

  it('sửa cho đủ đỉnh: "Đá đùi máy lên 55 kg", dùng đúng chữ lý do của luật', () => {
    const after = setReps(a0, 1, [12, 12, 12]);
    expect(editEffects(P, [a0, b1], a0, after, TODAY)).toEqual([{ exercise: 'da-dui', name: 'Đá đùi máy', text: 'Đá đùi máy lên 55 kg', why: 'Tăng 5 kg: buổi trước đủ 3 × 12', dir: 'lên' }]);
    // Lịch sử chưa có bản cũ cũng được (bản cùng id bị thay).
    expect(editEffects(P, [b1], a0, after, TODAY)).toEqual(editEffects(P, [a0, b1], a0, after, TODAY));
  });

  it('sửa bỏ một lần tăng: giữ mức, nói lý do đã mất', () => {
    const full = setReps(a0, 1, [12, 12, 12]);
    expect(editEffects(P, [full, b1], full, a0, TODAY)).toEqual([{ exercise: 'da-dui', name: 'Đá đùi máy', text: 'Đá đùi máy giữ 50 kg', why: 'Không còn "Tăng 5 kg: buổi trước đủ 3 × 12"', dir: 'giữ' }]);
  });

  it('sửa buổi cũ hơn làm hết GIẢM: giữ mức', () => {
    const miss = (s: Session) => setReps(s, 1, [9, 9, 9]);
    const old = miss(a0);
    const a2 = miss({ ...a0, id: 'a2', index: 2, date: '2026-12-18', startedAt: a0.startedAt + 4 * 86_400_000 });
    const b3 = { ...b1, id: 'b3', index: 3, date: '2026-12-20' };
    const h = [old, b1, a2, b3];
    expect(upcomingTargets(P, h, '2026-12-22').get('da-dui|r10-12')).toMatchObject({ load: 45, reasons: [{ kind: 'giảm' }] });
    const fixed = setReps(old, 1, [12, 12, 12]);
    expect(editEffects(P, h, old, fixed, '2026-12-22')).toEqual([{ exercise: 'da-dui', name: 'Đá đùi máy', text: 'Đá đùi máy giữ 50 kg', why: 'Không còn "Giảm 5 kg: hai buổi liền chưa đủ 10 lần"', dir: 'giữ' }]);
  });

  it('sửa mức làm việc: buổi sau theo số đã sửa', () => {
    const heavier = { ...a0, exercises: a0.exercises.map((l, i) => (i === 1 ? { ...l, sets: l.sets.map((x) => ({ ...x, load: 52.5, entered: true })) } : l)) };
    expect(editEffects(P, [a0, b1], a0, heavier, TODAY)).toEqual([{ exercise: 'da-dui', name: 'Đá đùi máy', text: 'Đá đùi máy lên 52,5 kg', why: 'Theo số đã sửa', dir: 'lên' }]);
  });

  it('không đổi gì cho buổi sau: mảng rỗng; thêm hiệp thêm cũng không đổi gì', () => {
    expect(editEffects(P, [a0, b1], a0, setReps(a0, 1, [12, 11, 10]), TODAY)).toEqual([]);
    const withExtra = { ...a0, exercises: a0.exercises.map((l) => ({ ...l, sets: [...l.sets, { reps: 15, load: 80, done: true, extra: true }] })) };
    expect(editEffects(P, [a0, b1], a0, withExtra, TODAY)).toEqual([]);
    expect(editEffects(P, [a0, b1], a0, a0, TODAY)).toEqual([]);
  });

  it('đổi ngày buổi cuối thành có kỳ nghỉ dài: mỗi bài giảm một dòng, theo thứ tự lần tập tới', () => {
    const a = session(0, '2026-11-20', [done('dap-dui', 10, 5), done('da-dui', 10, 50)]);
    const b = session(1, '2026-12-02', [done('ep-nguc', 10, 50), done('keo-xo', 10, 40)]);
    const moved = { ...b, date: '2026-11-21', startedAt: b.startedAt - 11 * 86_400_000 };
    expect(editEffects(P, [a, b], b, moved, '2026-12-10')).toEqual([
      { exercise: 'da-dui', name: 'Đá đùi máy', text: 'Đá đùi máy xuống 45 kg', why: 'Giảm còn 45 kg: nghỉ 19 ngày', dir: 'xuống' },
      { exercise: 'ep-nguc', name: 'Ép ngực máy', text: 'Ép ngực máy xuống 45 kg', why: 'Giảm còn 45 kg: nghỉ 19 ngày', dir: 'xuống' },
      { exercise: 'keo-xo', name: 'Kéo xô máy', text: 'Kéo xô máy xuống 35 kg', why: 'Giảm còn 35 kg: nghỉ 19 ngày', dir: 'xuống' },
    ]);
  });

  it('chu kỳ đã đủ buổi: không còn buổi sau, không có gì để nói', () => {
    const short = plan({ weeks: 1, schedule: { daysPerWeek: 2, weekdays: [1, 4] } });
    expect(editEffects(short, [a0, b1], a0, setReps(a0, 1, [12, 12, 12]), TODAY)).toEqual([]);
  });
});
