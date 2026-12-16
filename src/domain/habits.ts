/**
 * Tracker Thói quen (SPEC-v0.3 §2.2): chuỗi ngày (H-04), lịch theo tỷ lệ hoàn thành (H-05), thống kê tháng (H-06),
 * số liệu tuần cho gợi ý (H-07). Thuần, không đọc IndexedDB.
 * Thói quen "mỗi ngày" có perWeek = 7; "N ngày mỗi tuần" có perWeek = N, chuỗi tính theo tuần (thứ Hai → Chủ nhật).
 */
import { addDays, dateInMonth, daysInMonth, diffDays, monthEnd, monthStart, weekStart, weekday } from './dates';
import { habitsStatus, type TrackerStatus } from './trackerStatus';
import type { AiTone, Habit, HabitLog } from './types';

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export function doneDates(logs: HabitLog[], habitId: string): Set<string> {
  const s = new Set<string>();
  for (const l of logs) if (l.habitId === habitId) s.add(l.date);
  return s;
}

function isDaily(h: Habit): boolean {
  return h.perWeek >= 7;
}

function countInWeek(done: Set<string>, monday: string, until: string): number {
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    if (d > until) break;
    if (done.has(d)) n++;
  }
  return n;
}

export interface Streak {
  value: number;
  unit: 'ngày' | 'tuần';
}

/**
 * Chuỗi hiện tại. Mỗi ngày: số ngày liền nhau đã đạt, tính đến hôm nay; hôm nay chưa đạt thì tính đến hôm qua
 * (chưa mất chuỗi). N ngày/tuần: số tuần liền nhau đạt đủ N; tuần này chưa đủ thì tính từ tuần trước.
 */
export function currentStreak(h: Habit, logs: HabitLog[], today: string): Streak {
  const done = doneDates(logs, h.id);
  if (isDaily(h)) {
    let d = done.has(today) ? today : addDays(today, -1);
    let n = 0;
    while (d >= h.startDate && done.has(d)) {
      n++;
      d = addDays(d, -1);
    }
    return { value: n, unit: 'ngày' };
  }
  let monday = weekStart(today);
  if (countInWeek(done, monday, today) < h.perWeek) monday = addDays(monday, -7);
  let n = 0;
  while (addDays(monday, 6) >= h.startDate && countInWeek(done, monday, today) >= h.perWeek) {
    n++;
    monday = addDays(monday, -7);
  }
  return { value: n, unit: 'tuần' };
}

/** Chuỗi dài nhất từ ngày bắt đầu (hoặc từ `from` nếu muộn hơn) đến `until`. */
export function longestStreak(h: Habit, logs: HabitLog[], until: string, from: string = h.startDate): Streak {
  const done = doneDates(logs, h.id);
  const begin = from > h.startDate ? from : h.startDate;
  const today = until;
  let best = 0;
  let run = 0;
  if (isDaily(h)) {
    for (let d = begin; d <= today; d = addDays(d, 1)) {
      run = done.has(d) ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return { value: best, unit: 'ngày' };
  }
  for (let monday = weekStart(begin); monday <= today; monday = addDays(monday, 7)) {
    run = countInWeek(done, monday, today) >= h.perWeek ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { value: best, unit: 'tuần' };
}

/**
 * Thói quen có tính vào ngày này không: đã bắt đầu, và chưa ẩn vào ngày đó. Ẩn chỉ bỏ thói quen từ ngày ẩn trở đi
 * (archivedAt), lịch và thống kê các ngày trước vẫn giữ nguyên. Thói quen ẩn không rõ ngày thì bỏ hẳn.
 */
export function activeOn(h: Habit, date: string): boolean {
  return h.startDate <= date && (!h.archived || (h.archivedAt !== undefined && date < h.archivedAt));
}

export function habitsOn(habits: Habit[], date: string): Habit[] {
  return habits.filter((h) => activeOn(h, date));
}

/**
 * Số của màn Hôm nay (H-03) cho một ngày: thói quen đang theo dõi, cộng thói quen đã ẩn nhưng còn tính vào ngày đó (ẩn hôm
 * nay thì hôm qua vẫn tính, D-30), và số đã đạt theo cùng quy tắc với lịch (metOn). Vòng nhỏ của Thói quen ở hàng đầu (D-129)
 * đọc cùng hai số này.
 */
export function dayCounts(habits: Habit[], logs: HabitLog[], day: string): { active: Habit[]; done: number; total: number } {
  const active = habits.filter((h) => !h.archived || activeOn(h, day));
  return { active, done: active.filter((h) => metOn(h, logs, day)).length, total: active.length };
}

/**
 * Dòng trạng thái của Thói quen cho vòng nhỏ (D-129). HabitShell và lượt tính lúc rảnh của vỏ app (src/app/statusRefresh.ts)
 * cùng gọi hàm này trên cùng hai bảng, nên số trên vòng không thể khác số màn Hôm nay.
 */
export function habitsLine(habits: Habit[], logs: HabitLog[], today: string): TrackerStatus {
  const c = dayCounts(habits, logs, today);
  return habitsStatus(c.done, c.total, today);
}

/**
 * Tỷ lệ thói quen đạt trong ngày; null nếu ngày đó chưa có thói quen nào. Thói quen N ngày/tuần tính là đạt
 * khi check-in ngày đó, hoặc tuần đó đã đủ N lần (ngày nghỉ đúng kế hoạch không bị coi là bỏ lỡ).
 */
export function dayRatio(habits: Habit[], logs: HabitLog[], date: string): number | null {
  const on = habitsOn(habits, date);
  if (on.length === 0) return null;
  let n = 0;
  for (const h of on) if (metOn(h, logs, date)) n++;
  return n / on.length;
}

/** Đạt trong ngày (D-30): check-in ngày đó, hoặc thói quen N ngày/tuần mà tuần đó đã đủ N lần. */
export function metOn(h: Habit, logs: HabitLog[], date: string): boolean {
  const done = doneDates(logs, h.id);
  if (done.has(date)) return true;
  const monday = weekStart(date);
  return !isDaily(h) && countInWeek(done, monday, addDays(monday, 6)) >= h.perWeek;
}

/** 4 mức nhiệt theo tỷ lệ: dưới 1/3 mức 1, dưới 2/3 mức 2, chưa đủ mức 3, đủ hết mức 4. */
export function ratioLevel(ratio: number | null): HeatLevel {
  if (!ratio || ratio <= 0) return 0;
  if (ratio >= 1) return 4;
  if (ratio < 1 / 3) return 1;
  if (ratio < 2 / 3) return 2;
  return 3;
}

export interface HabitDay {
  date: string;
  day: number;
  level: HeatLevel;
  /** Chưa có thói quen nào vào ngày này (viền đứt). */
  none: boolean;
  future: boolean;
}

export function habitCalendar(habits: Habit[], logs: HabitLog[], month: string, today: string): { lead: number; days: HabitDay[] } {
  const first = monthStart(month);
  const days: HabitDay[] = [];
  for (let i = 1; i <= daysInMonth(month); i++) {
    const date = dateInMonth(month, i);
    const future = date > today;
    const ratio = future ? null : dayRatio(habits, logs, date);
    days.push({ date, day: i, level: ratioLevel(ratio), none: !future && ratio === null, future });
  }
  return { lead: (weekday(first) + 6) % 7, days };
}

export interface HabitMonthStat {
  habit: Habit;
  done: number;
  expected: number;
  rate: number;
  longest: Streak;
}

/**
 * H-06: tỷ lệ hoàn thành trong tháng, tính đến hôm nay. Mỗi ngày: số ngày đã làm trên số ngày từ ngày bắt đầu.
 * N ngày/tuần: chấm theo tuần thứ Hai–Chủ nhật, tuần thuộc tháng chứa thứ Năm của nó (không tuần nào bị tính hai lần);
 * mỗi tuần tính tối đa N lần; tuần đang chạy chưa đủ thì chưa tính (như chuỗi H-04); tuần bắt đầu giữa chừng
 * chỉ cần số ngày còn lại. Thói quen chưa bắt đầu trong tháng, hoặc ẩn từ trước tháng, không có trong danh sách.
 */
export function habitMonthStats(habits: Habit[], logs: HabitLog[], month: string, today: string): HabitMonthStat[] {
  const from = monthStart(month);
  const last = monthEnd(month);
  const to = last < today ? last : today;
  return habits
    .filter((h) => h.startDate <= to && (!h.archived || (h.archivedAt !== undefined && h.archivedAt > from)))
    .map((h) => {
      const end = h.archived && h.archivedAt && addDays(h.archivedAt, -1) < to ? addDays(h.archivedAt, -1) : to;
      const doneSet = doneDates(logs, h.id);
      let done = 0;
      let expected = 0;
      if (isDaily(h)) {
        for (let d = h.startDate > from ? h.startDate : from; d <= end; d = addDays(d, 1)) {
          expected++;
          if (doneSet.has(d)) done++;
        }
      } else {
        for (let monday = weekStart(from); monday <= last; monday = addDays(monday, 7)) {
          const thursday = addDays(monday, 3);
          const sunday = addDays(monday, 6);
          if (thursday < from || thursday > last || sunday < h.startDate || monday > end) continue;
          const need = Math.min(h.perWeek, diffDays(sunday, monday > h.startDate ? monday : h.startDate) + 1);
          const n = countInWeek(doneSet, monday, end);
          if (sunday > end && n < need) continue;
          done += Math.min(n, need);
          expected += need;
        }
      }
      return { habit: h, done, expected, rate: expected ? Math.min(1, done / expected) : 0, longest: longestStreak(h, logs, end, from) };
    });
}

/** Số ngày trong tháng mọi thói quen đều đạt. */
export function perfectDays(habits: Habit[], logs: HabitLog[], month: string, today: string): number {
  let n = 0;
  for (let i = 1; i <= daysInMonth(month); i++) {
    const d = dateInMonth(month, i);
    if (d > today) break;
    if (dayRatio(habits, logs, d) === 1) n++;
  }
  return n;
}

export interface HabitWeekRow {
  name: string;
  perWeek: number;
  last7: number;
  /** Số lần 7 ngày trước đó; null nếu khi đó thói quen chưa bắt đầu. */
  prev7: number | null;
  streak: Streak;
  doneToday: boolean;
  /** Bắt đầu chưa đủ 7 ngày. */
  young: boolean;
  /** Số lần còn thiếu trong tuần này (thứ Hai–Chủ nhật) và số ngày còn lại của tuần, kể cả hôm nay. */
  need: number;
  daysLeft: number;
}

/** H-07: số liệu 7 ngày qua và 7 ngày trước đó của từng thói quen đang theo dõi (dữ liệu gửi cho AI). */
export function habitWeekRows(habits: Habit[], logs: HabitLog[], today: string): HabitWeekRow[] {
  const count = (h: Habit, from: string, to: string) => logs.filter((l) => l.habitId === h.id && l.date >= from && l.date <= to).length;
  const daysLeft = 7 - ((weekday(today) + 6) % 7);
  return habits
    .filter((h) => !h.archived)
    .map((h) => ({
      name: h.name,
      perWeek: h.perWeek,
      last7: count(h, addDays(today, -6), today),
      prev7: h.startDate > addDays(today, -7) ? null : count(h, addDays(today, -13), addDays(today, -7)),
      streak: currentStreak(h, logs, today),
      doneToday: logs.some((l) => l.habitId === h.id && l.date === today),
      young: h.startDate > addDays(today, -6),
      need: Math.max(0, Math.min(7, h.perWeek) - countInWeek(doneDates(logs, h.id), weekStart(today), today)),
      daysLeft,
    }));
}

/** Câu của từng luật theo giọng (G2, v0.16). Giọng Dịu giữ nguyên văn từ v0.3. */
const TIP_TEXT: Record<AiTone, {
  streakDaily: (name: string, days: number) => string;
  streakWeekly: (name: string, weeks: number, need: number, daysLeft: number) => string;
  drop: (name: string, prev: number, last: number) => string;
  stalled: (name: string) => string;
  keep: (name: string, last: number, goal: number) => string;
  fixTime: (name: string, last: number, goal: number) => string;
}> = {
  diu: {
    streakDaily: (n, d) => `"${n}" đang có chuỗi ${d} ngày, làm hôm nay để giữ chuỗi.`,
    streakWeekly: (n, w, need, left) => `"${n}" đang có chuỗi ${w} tuần, còn thiếu ${need} lần và chỉ còn ${left} ngày trong tuần.`,
    drop: (n, p, l) => `"${n}" giảm từ ${p} xuống ${l} lần so với tuần trước. Thử gắn nó vào sau một việc bạn làm hằng ngày.`,
    stalled: (n) => `"${n}" chưa làm lần nào trong 7 ngày qua. Bắt đầu lại với phiên bản nhỏ nhất, chỉ 2 phút.`,
    keep: (n, l, g) => `"${n}" làm ${l} lần trong 7 ngày qua (mục tiêu ${g}), giữ nhịp đó.`,
    fixTime: (n, l, g) => `"${n}" làm ${l} lần trong 7 ngày qua (mục tiêu ${g}). Chọn một giờ cố định trong ngày để làm, ví dụ ngay sau bữa tối.`,
  },
  thang: {
    streakDaily: (n, d) => `"${n}": chuỗi ${d} ngày. Làm hôm nay để giữ.`,
    streakWeekly: (n, w, need, left) => `"${n}": chuỗi ${w} tuần, còn thiếu ${need} lần, tuần còn ${left} ngày.`,
    drop: (n, p, l) => `"${n}" giảm từ ${p} xuống ${l} lần. Gắn nó vào sau một việc bạn làm hằng ngày.`,
    stalled: (n) => `"${n}": 7 ngày qua chưa làm lần nào. Bắt đầu lại thật nhỏ, chỉ 2 phút.`,
    keep: (n, l, g) => `"${n}": ${l} lần trong 7 ngày qua, mục tiêu ${g}. Giữ nhịp.`,
    fixTime: (n, l, g) => `"${n}": ${l} lần trong 7 ngày qua, mục tiêu ${g}. Chọn một giờ cố định, ví dụ ngay sau bữa tối.`,
  },
  khia: {
    streakDaily: (n, d) => `"${n}" đang có chuỗi ${d} ngày, bỏ hôm nay là tiếc hùi hụi đấy.`,
    streakWeekly: (n, w, need, left) => `"${n}" còn thiếu ${need} lần mà tuần chỉ còn ${left} ngày, chuỗi ${w} tuần đang treo sợi tóc.`,
    drop: (n, p, l) => `"${n}" tụt từ ${p} xuống ${l} lần, chắc đang giận bạn. Thử gắn nó vào sau một việc quen làm hằng ngày xem.`,
    stalled: (n) => `"${n}" bặt vô âm tín 7 ngày rồi. Gọi nó về bằng 2 phút thôi.`,
    keep: (n, l, g) => `"${n}" được ${l} lần trong 7 ngày qua (mục tiêu ${g}), đà này coi chừng thành nếp thật.`,
    fixTime: (n, l, g) => `"${n}" mới ${l} lần trong 7 ngày qua (mục tiêu ${g}). Hẹn nó một giờ cố định, ví dụ ngay sau bữa tối.`,
  },
};

/** Gợi ý tuần trên máy khi không có AI: thói quen sắp mất chuỗi, tụt nhiều nhất, bỏ hẳn. Tối đa 3. */
export function offlineHabitTips(rows: HabitWeekRow[], tone: AiTone = 'diu'): string[] {
  const say = TIP_TEXT[tone] ?? TIP_TEXT.diu;
  const tips: string[] = [];
  const atRisk = rows.find(
    (r) => !r.doneToday && (r.perWeek >= 7 ? r.streak.value >= 3 : r.streak.value >= 1 && r.need > 0 && r.need === r.daysLeft),
  );
  if (atRisk) {
    tips.push(atRisk.perWeek >= 7 ? say.streakDaily(atRisk.name, atRisk.streak.value) : say.streakWeekly(atRisk.name, atRisk.streak.value, atRisk.need, atRisk.daysLeft));
  }
  // So theo mục tiêu tuần; hôm nay chưa xong thì coi như còn kịp làm.
  const goal = (r: HabitWeekRow) => Math.min(7, r.perWeek);
  const fall = (r: HabitWeekRow) => (r.prev7 === null ? 0 : Math.min(r.prev7, goal(r)) - Math.min(r.last7 + (r.doneToday ? 0 : 1), goal(r)));
  const drop = rows.filter((r) => r !== atRisk && fall(r) >= 2).sort((a, b) => fall(b) - fall(a))[0];
  if (drop) tips.push(say.drop(drop.name, drop.prev7 ?? 0, drop.last7));
  const stalled = rows.find((r) => r.last7 === 0 && r.streak.value === 0 && !r.young && r !== drop && r !== atRisk);
  if (stalled) tips.push(say.stalled(stalled.name));
  const best = [...rows].sort((a, b) => b.last7 / b.perWeek - a.last7 / a.perWeek)[0];
  if (tips.length === 0 && best) {
    tips.push(best.last7 >= goal(best) * 0.7 ? say.keep(best.name, best.last7, goal(best)) : say.fixTime(best.name, best.last7, goal(best)));
  }
  return tips.slice(0, 3);
}
