import { describe, expect, it } from 'vitest';
import {
  currentStreak,
  dayCounts,
  dayRatio,
  habitsLine,
  habitCalendar,
  habitMonthStats,
  habitWeekRows,
  longestStreak,
  offlineHabitTips,
  perfectDays,
  ratioLevel,
  type HabitWeekRow,
} from './habits';
import { addDays, weekday } from './dates';
import type { Habit, HabitLog } from './types';

const habit = (p: Partial<Habit> & Pick<Habit, 'id'>): Habit => ({
  name: p.id,
  perWeek: 7,
  startDate: '2026-11-01',
  archived: false,
  order: 0,
  createdAt: 0,
  ...p,
});

const logs = (habitId: string, dates: string[]): HabitLog[] => dates.map((date) => ({ id: `${habitId}:${date}`, habitId, date, createdAt: 0 }));

describe('H-04 chuỗi ngày (mỗi ngày)', () => {
  const run = habit({ id: 'run' });
  const l = logs('run', ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);

  it('hôm nay chưa check-in: tính đến hôm qua, chưa mất chuỗi', () => {
    expect(currentStreak(run, l, '2026-12-01')).toEqual({ value: 4, unit: 'ngày' });
  });

  it('hôm nay đã check-in: cộng cả hôm nay; qua đổi tháng không đứt', () => {
    expect(currentStreak(run, [...l, ...logs('run', ['2026-12-01'])], '2026-12-01')).toEqual({ value: 5, unit: 'ngày' });
  });

  it('bỏ một ngày là mất chuỗi', () => {
    expect(currentStreak(run, l, '2026-12-02')).toEqual({ value: 0, unit: 'ngày' });
  });

  it('không tính trước ngày bắt đầu', () => {
    const late = habit({ id: 'run', startDate: '2026-11-29' });
    expect(currentStreak(late, l, '2026-11-30').value).toBe(2);
  });

  it('năm nhuận: 28/2 → 29/2 → 1/3 liền nhau', () => {
    const h = habit({ id: 'x', startDate: '2028-02-01' });
    expect(currentStreak(h, logs('x', ['2028-02-28', '2028-02-29', '2028-03-01']), '2028-03-01').value).toBe(3);
    expect(currentStreak(h, logs('x', ['2028-02-28', '2028-03-01']), '2028-03-01').value).toBe(1);
  });

  it('chuỗi dài nhất', () => {
    const many = logs('run', ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06']);
    expect(longestStreak(run, many, '2026-12-01')).toEqual({ value: 3, unit: 'ngày' });
  });
});

describe('H-04 chuỗi tuần (N ngày mỗi tuần)', () => {
  const gym = habit({ id: 'gym', perWeek: 3, startDate: '2026-11-02' });
  // Tuần 16/11 (3 lần), tuần 23/11 (3 lần), tuần này 30/11 (1 lần đến 01/12).
  const l = logs('gym', ['2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23', '2026-11-25', '2026-11-27', '2026-12-01']);

  it('tuần này chưa đủ: tính từ tuần trước', () => {
    expect(currentStreak(gym, l, '2026-12-01')).toEqual({ value: 2, unit: 'tuần' });
  });

  it('tuần này đủ thì cộng', () => {
    expect(currentStreak(gym, [...l, ...logs('gym', ['2026-11-30', '2026-12-02'])], '2026-12-02').value).toBe(3);
  });

  it('chuỗi tuần dài nhất', () => {
    expect(longestStreak(gym, l, '2026-12-01')).toEqual({ value: 2, unit: 'tuần' });
  });
});

describe('H-05 lịch theo tỷ lệ', () => {
  const a = habit({ id: 'a' });
  const b = habit({ id: 'b' });
  const c = habit({ id: 'c', startDate: '2026-12-02' });
  const l = [...logs('a', ['2026-12-01']), ...logs('b', ['2026-12-01'])];

  it('tỷ lệ chỉ tính thói quen đã bắt đầu và chưa ẩn', () => {
    expect(dayRatio([a, b, c], l, '2026-12-01')).toBe(1);
    expect(dayRatio([a, b, c], logs('a', ['2026-12-02']), '2026-12-02')).toBeCloseTo(1 / 3);
    expect(dayRatio([habit({ id: 'z', archived: true })], [], '2026-12-01')).toBeNull();
  });

  it('4 mức nhiệt', () => {
    expect([null, 0, 0.2, 0.5, 0.8, 1].map(ratioLevel)).toEqual([0, 0, 1, 2, 3, 4]);
  });

  it('lịch tháng: ngày tương lai, ngày chưa có thói quen viền đứt', () => {
    const cal = habitCalendar([habit({ id: 'a', startDate: '2026-12-02' })], logs('a', ['2026-12-02']), '2026-12', '2026-12-03');
    expect(cal.lead).toBe(1); // 01/12/2026 là thứ Ba
    expect(cal.days[0]).toMatchObject({ date: '2026-12-01', none: true, level: 0 });
    expect(cal.days[1]).toMatchObject({ date: '2026-12-02', none: false, level: 4 });
    expect(cal.days[2]).toMatchObject({ date: '2026-12-03', none: false, level: 0 });
    expect(cal.days[3]).toMatchObject({ future: true });
  });
});

describe('H-06 thống kê tháng', () => {
  it('tỷ lệ theo mục tiêu, tính đến hôm nay', () => {
    const daily = habit({ id: 'd', startDate: '2026-11-01' });
    const weekly = habit({ id: 'w', perWeek: 2, startDate: '2026-11-01' });
    const l = [...logs('d', ['2026-12-01', '2026-12-02', '2026-12-04']), ...logs('w', ['2026-12-03'])];
    const [sd, sw] = habitMonthStats([daily, weekly], l, '2026-12', '2026-12-07');
    expect(sd).toMatchObject({ done: 3, expected: 7 });
    expect(sd!.rate).toBeCloseTo(3 / 7);
    expect(sw).toMatchObject({ done: 1, expected: 2, rate: 0.5 });
    expect(perfectDays([daily], l, '2026-12', '2026-12-07')).toBe(3);
  });
});

describe('H-07 số liệu tuần và gợi ý trên máy', () => {
  it('7 ngày qua, 7 ngày trước, chuỗi, đã làm hôm nay', () => {
    const read = habit({ id: 'read', name: 'Đọc sách' });
    const l = logs('read', ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-29', '2026-11-30']);
    expect(habitWeekRows([read], l, '2026-12-01')).toEqual([
      { name: 'Đọc sách', perWeek: 7, last7: 2, prev7: 4, streak: { value: 2, unit: 'ngày' }, doneToday: false, young: false, need: 6, daysLeft: 6 },
    ]);
    // Thói quen mới: 7 ngày trước đó chưa có, chưa đủ 7 ngày.
    expect(habitWeekRows([habit({ id: 'n', startDate: '2026-11-28' })], [], '2026-12-01')[0]).toMatchObject({ prev7: null, young: true });
  });

  const row = (p: Partial<HabitWeekRow> & Pick<HabitWeekRow, 'name'>): HabitWeekRow => ({
    perWeek: 7,
    last7: 0,
    prev7: 0,
    streak: { value: 0, unit: 'ngày' },
    doneToday: false,
    young: false,
    need: 7,
    daysLeft: 6,
    ...p,
  });

  it('gợi ý: sắp mất chuỗi, tụt mạnh, bỏ hẳn; tối đa 3', () => {
    const tips = offlineHabitTips([
      row({ name: 'Chạy', last7: 6, prev7: 6, streak: { value: 6, unit: 'ngày' } }),
      row({ name: 'Đọc sách', last7: 2, prev7: 6 }),
      row({ name: 'Thiền', perWeek: 3, prev7: 1, streak: { value: 0, unit: 'tuần' } }),
    ]);
    expect(tips).toHaveLength(3);
    expect(tips[0]).toContain('"Chạy" đang có chuỗi 6 ngày');
    expect(tips[1]).toContain('"Đọc sách" giảm từ 6 xuống 2');
    expect(tips[2]).toContain('"Thiền" chưa làm lần nào');
  });

  it('gợi ý: không gọi thói quen mới tạo hay thói quen tuần đang giữ chuỗi là "bỏ"; cảnh báo thói quen tuần sắp mất chuỗi', () => {
    expect(offlineHabitTips([row({ name: 'Mới', young: true, prev7: null })]).join()).not.toContain('chưa làm lần nào');
    expect(offlineHabitTips([row({ name: 'Gọi mẹ', perWeek: 1, streak: { value: 4, unit: 'tuần' }, need: 1, daysLeft: 6 })]).join()).not.toContain('chưa làm');
    expect(offlineHabitTips([row({ name: 'Gym', perWeek: 3, last7: 2, prev7: 3, streak: { value: 4, unit: 'tuần' }, need: 1, daysLeft: 1 })])[0]).toBe(
      '"Gym" đang có chuỗi 4 tuần, còn thiếu 1 lần và chỉ còn 1 ngày trong tuần.',
    );
  });

  it('không có gì đáng báo: khen khi đạt gần mục tiêu, gợi ý giờ cố định khi còn xa', () => {
    expect(offlineHabitTips([row({ name: 'Chạy', last7: 6, prev7: 6, doneToday: true, streak: { value: 2, unit: 'ngày' } })])).toEqual([
      '"Chạy" làm 6 lần trong 7 ngày qua (mục tiêu 7), giữ nhịp đó.',
    ]);
    expect(offlineHabitTips([row({ name: 'Đọc', last7: 1, prev7: null, young: true, doneToday: true, streak: { value: 1, unit: 'ngày' } })])[0]).toContain('Chọn một giờ cố định');
  });

  it('G2 gợi ý theo giọng: cùng điều kiện, câu đổi theo giọng; mặc định là Dịu', () => {
    const rows = [
      row({ name: 'Chạy', last7: 6, prev7: 6, streak: { value: 6, unit: 'ngày' } }),
      row({ name: 'Đọc sách', last7: 2, prev7: 6 }),
      row({ name: 'Thiền', perWeek: 3, prev7: 1, streak: { value: 0, unit: 'tuần' } }),
    ];
    expect(offlineHabitTips(rows, 'diu')).toEqual(offlineHabitTips(rows));
    expect(offlineHabitTips(rows, 'thang')).toEqual([
      '"Chạy": chuỗi 6 ngày. Làm hôm nay để giữ.',
      '"Đọc sách" giảm từ 6 xuống 2 lần. Gắn nó vào sau một việc bạn làm hằng ngày.',
      '"Thiền": 7 ngày qua chưa làm lần nào. Bắt đầu lại thật nhỏ, chỉ 2 phút.',
    ]);
    expect(offlineHabitTips(rows, 'khia')).toEqual([
      '"Chạy" đang có chuỗi 6 ngày, bỏ hôm nay là tiếc hùi hụi đấy.',
      '"Đọc sách" tụt từ 6 xuống 2 lần, chắc đang giận bạn. Thử gắn nó vào sau một việc quen làm hằng ngày xem.',
      '"Thiền" bặt vô âm tín 7 ngày rồi. Gọi nó về bằng 2 phút thôi.',
    ]);
    const weekly = [row({ name: 'Gym', perWeek: 3, last7: 2, prev7: 3, streak: { value: 4, unit: 'tuần' }, need: 1, daysLeft: 1 })];
    expect(offlineHabitTips(weekly, 'thang')).toEqual(['"Gym": chuỗi 4 tuần, còn thiếu 1 lần, tuần còn 1 ngày.']);
    expect(offlineHabitTips(weekly, 'khia')).toEqual(['"Gym" còn thiếu 1 lần mà tuần chỉ còn 1 ngày, chuỗi 4 tuần đang treo sợi tóc.']);
    const good = [row({ name: 'Chạy', last7: 6, prev7: 6, doneToday: true, streak: { value: 2, unit: 'ngày' } })];
    expect(offlineHabitTips(good, 'thang')).toEqual(['"Chạy": 6 lần trong 7 ngày qua, mục tiêu 7. Giữ nhịp.']);
    expect(offlineHabitTips(good, 'khia')).toEqual(['"Chạy" được 6 lần trong 7 ngày qua (mục tiêu 7), đà này coi chừng thành nếp thật.']);
    const far = [row({ name: 'Đọc', last7: 1, prev7: null, young: true, doneToday: true, streak: { value: 1, unit: 'ngày' } })];
    expect(offlineHabitTips(far, 'thang')).toEqual(['"Đọc": 1 lần trong 7 ngày qua, mục tiêu 7. Chọn một giờ cố định, ví dụ ngay sau bữa tối.']);
    expect(offlineHabitTips(far, 'khia')).toEqual(['"Đọc" mới 1 lần trong 7 ngày qua (mục tiêu 7). Hẹn nó một giờ cố định, ví dụ ngay sau bữa tối.']);
  });

  it('gợi ý "giảm": so theo mục tiêu tuần, hôm nay chưa làm vẫn còn kịp', () => {
    // Mỗi ngày: 7 → 5 nhưng hôm nay chưa làm, thực chất chỉ hụt 1 ngày.
    expect(offlineHabitTips([row({ name: 'Chạy', last7: 5, prev7: 7, streak: { value: 0, unit: 'ngày' } })]).join()).not.toContain('giảm');
    // 2 lần/tuần: 4 → 2 vẫn đủ mục tiêu.
    expect(offlineHabitTips([row({ name: 'Gym', perWeek: 2, last7: 2, prev7: 4, streak: { value: 2, unit: 'tuần' }, need: 0 })]).join()).not.toContain('giảm');
  });
});

describe('Rà soát Sprint 14', () => {
  it('H-06 thói quen N lần/tuần chấm theo tuần thật: tuần thuộc tháng chứa thứ Năm', () => {
    // (a) 2 lần/tuần, thứ Hai và thứ Năm, tháng 1/2027 (bắt đầu thứ Sáu): mọi tuần đạt → 100%.
    const a = habit({ id: 'a', perWeek: 2, startDate: '2026-12-01' });
    const aLogs: HabitLog[] = [];
    for (let d = '2026-12-07'; d <= '2027-02-10'; d = addDays(d, 7)) aLogs.push(...logs('a', [d, addDays(d, 3)]));
    expect(habitMonthStats([a], aLogs, '2027-01', '2027-02-10')[0]).toMatchObject({ rate: 1 });
    // (b) 1 lần/tuần vào thứ Hai: tuần 30/11–6/12 thuộc tháng 12 (thứ Năm 3/12), check-in 30/11 vẫn tính.
    const b = habit({ id: 'b', perWeek: 1, startDate: '2026-11-02' });
    const bLogs = logs('b', ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    expect(habitMonthStats([b], bLogs, '2026-12', '2026-12-06')[0]).toMatchObject({ done: 1, expected: 1, rate: 1 });
    // (c) 3 lần/tuần, làm mọi ngày 1–12/2 rồi bỏ: mỗi tuần tối đa 3 lần → 50%.
    const c = habit({ id: 'c', perWeek: 3, startDate: '2027-02-01' });
    const cLogs: HabitLog[] = [];
    for (let d = '2027-02-01'; d <= '2027-02-12'; d = addDays(d, 1)) cLogs.push(...logs('c', [d]));
    expect(habitMonthStats([c], cLogs, '2027-02', '2027-03-05')[0]).toMatchObject({ done: 6, expected: 12, rate: 0.5 });
  });

  it('ẩn thói quen không đổi lịch và thống kê các ngày trước ngày ẩn', () => {
    const a = habit({ id: 'a', startDate: '2026-10-01' });
    const b = habit({ id: 'b', startDate: '2026-10-01', archived: true, archivedAt: '2026-11-01' });
    const l: HabitLog[] = [];
    for (let d = '2026-10-01'; d <= '2026-10-31'; d = addDays(d, 1)) l.push(...logs('b', [d]));
    for (let d = '2026-11-01'; d <= '2026-11-30'; d = addDays(d, 1)) l.push(...logs('a', [d]));
    expect(habitCalendar([a, b], l, '2026-10', '2026-12-01').days[0]).toMatchObject({ none: false, level: 2 }); // b xong, a chưa
    expect(perfectDays([a, b], l, '2026-11', '2026-12-01')).toBe(30); // từ 1/11 b đã ẩn
    expect(habitMonthStats([a, b], l, '2026-10', '2026-12-01').map((s) => [s.habit.id, s.done, s.expected])).toEqual([
      ['a', 0, 31],
      ['b', 31, 31],
    ]);
    expect(habitMonthStats([a, b], l, '2026-11', '2026-12-01').map((s) => s.habit.id)).toEqual(['a']);
  });

  it('ngày nghỉ đúng kế hoạch của thói quen N lần/tuần không làm giảm tỷ lệ ngày', () => {
    const d = habit({ id: 'd' });
    const w = habit({ id: 'w', perWeek: 3, startDate: '2026-11-02' });
    const l: HabitLog[] = [];
    for (let x = '2026-11-02'; x <= '2026-11-29'; x = addDays(x, 1)) {
      l.push(...logs('d', [x]));
      if ([1, 3, 5].includes(weekday(x))) l.push(...logs('w', [x]));
    }
    expect(perfectDays([d, w], l, '2026-11', '2026-12-01')).toBe(28); // mọi ngày 2–29/11
    expect(dayRatio([d, w], l, '2026-11-03')).toBe(1); // thứ Ba nghỉ, tuần đã đủ 3 lần
  });

  it('chuỗi dài nhất của tháng chỉ tính trong tháng; tháng trước khi bắt đầu không liệt kê', () => {
    const h = habit({ id: 'h', startDate: '2026-10-01' });
    const l = logs('h', ['2026-10-01', '2026-10-02', '2026-10-03']);
    for (let d = '2026-11-01'; d <= '2026-11-30'; d = addDays(d, 1)) l.push(...logs('h', [d]));
    expect(habitMonthStats([h], l, '2026-10', '2026-12-01')[0]!.longest).toEqual({ value: 3, unit: 'ngày' });
    expect(habitMonthStats([habit({ id: 'x', startDate: '2026-11-15' })], [], '2026-10', '2026-12-01')).toEqual([]);
  });
});

describe('Số của màn Hôm nay (dayCounts, D-129)', () => {
  // 2026-12-02 là thứ Tư; tuần từ thứ Hai 30/11.
  const read = habit({ id: 'read' });
  const gym = habit({ id: 'gym', perWeek: 3 });
  const old = habit({ id: 'old', archived: true, archivedAt: '2026-12-02' });

  it('đếm thói quen đang theo dõi và thói quen đã ẩn còn tính vào ngày đó', () => {
    const l = [...logs('read', ['2026-12-01'])];
    expect(dayCounts([read, gym, old], l, '2026-12-01')).toMatchObject({ done: 1, total: 3 });
    // Ẩn từ 2/12: hôm đó không còn tính.
    expect(dayCounts([read, gym, old], l, '2026-12-02')).toMatchObject({ done: 0, total: 2 });
  });

  it('thói quen N ngày/tuần đã đủ tuần thì hôm nay tính là xong (như lịch)', () => {
    const l = logs('gym', ['2026-11-30', '2026-12-01', '2026-12-02']);
    const r = dayCounts([read, gym], l, '2026-12-03');
    expect([r.done, r.total, r.active.map((h) => h.id)]).toEqual([1, 2, ['read', 'gym']]);
  });

  it('chưa có thói quen nào: 0 trên 0', () => {
    expect(dayCounts([], [], '2026-12-02')).toMatchObject({ done: 0, total: 0 });
  });
});

describe('habitsLine: dòng của vòng nhỏ, cùng cho HabitShell và lượt tính lúc rảnh (D-129)', () => {
  it('số đã đạt trên số thói quen của hôm nay; còn việc thì báo', () => {
    const l = logs('read', ['2026-12-01']);
    expect(habitsLine([habit({ id: 'read' }), habit({ id: 'walk' })], l, '2026-12-01')).toEqual({ day: '2026-12-01', share: 0.5, count: [1, 2], alert: 'habit' });
    expect(habitsLine([habit({ id: 'read' })], l, '2026-12-01')).toMatchObject({ count: [1, 1], alert: null });
    expect(habitsLine([], [], '2026-12-01')).toMatchObject({ count: [0, 0], alert: null });
  });
});
