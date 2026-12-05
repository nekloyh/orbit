/**
 * Kỷ lục (SPEC-v0.10 mục 5, D-80): ba con số người dùng tự vượt chính mình, tính trên máy.
 *
 * - K-01 Chuỗi ngày trong mức: ngày có ghi (có giao dịch hoặc đã đánh dấu không tiêu) và tiêu không quá hạn mức hôm đó,
 *   đúng như dòng "hôm nay" ở Tổng quan nói lúc cuối ngày. Ngày không ghi, ngày không có kế hoạch, ngày đã vượt kế hoạch
 *   tháng đều cắt chuỗi. Chỉ tính tới hôm qua: hôm nay chưa hết.
 * - K-02 Tuần tiêu nhẹ nhất: tuần trọn (thứ Hai đến Chủ nhật, đã qua), có ghi từ 5 ngày; tiền tiêu linh hoạt (bỏ khoản
 *   cố định trong kế hoạch và chi từ quỹ).
 * - K-03 Tháng nhiều ngày không chi nhất: cùng cách đếm của Hết vòng (ngày từ lúc bắt đầu dùng Orbit, không có khoản chi),
 *   tháng đang chạy tính tới hôm qua.
 *
 * Không có huy hiệu, không báo khi đứt chuỗi (D-80).
 */
import { computeBudget, todayLeft } from './budget';
import { dayFlows } from './calendar';
import { addDays, addMonths, dateInMonth, daysInMonth, monthOf, weekStart } from './dates';
import { formatCompact } from './money';
import type { MonthPlan, Transaction } from './types';

export interface Records {
  streak: {
    /** Chuỗi đang chạy, kết thúc hôm qua. */
    current: number;
    best: number;
    /** Ngày cuối của chuỗi dài nhất (chuỗi gần nhất nếu bằng nhau). */
    bestEnd: string | null;
  };
  /** null khi chưa có tuần trọn nào đủ 5 ngày ghi. `weeks`: số tuần đủ điều kiện đã so. */
  lightWeek: { start: string; amount: number; weeks: number } | null;
  /** null khi chưa có ngày nào để đếm. `months`: số tháng đã so. */
  zeroMonth: { month: string; days: number; months: number } | null;
}

/** Ngày tối thiểu của một tuần để vào K-02. */
export const LIGHT_WEEK_MIN_DAYS = 5;

/**
 * `marks`: các ngày đã đánh dấu không tiêu. `start`: ngày bắt đầu dùng Orbit (ngày cài hoặc ngày của khoản sớm nhất).
 */
export function computeRecords(txs: Transaction[], plans: MonthPlan[], marks: string[], today: string, start: string): Records {
  const yesterday = addDays(today, -1);
  const logged = new Set<string>(marks);
  for (const t of txs) logged.add(t.date);

  // K-01
  const planOf = new Map(plans.map((p) => [p.month, p]));
  const byMonth = new Map<string, Transaction[]>();
  for (const t of txs) {
    const m = monthOf(t.date);
    const list = byMonth.get(m);
    if (list) list.push(t);
    else byMonth.set(m, [t]);
  }
  let run = 0;
  let best = 0;
  let bestEnd: string | null = null;
  for (let d = start; d <= yesterday; d = addDays(d, 1)) {
    const plan = planOf.get(monthOf(d));
    let ok = false;
    if (plan && logged.has(d)) {
      const b = computeBudget(plan, (byMonth.get(monthOf(d)) ?? []).filter((t) => t.date <= d), d);
      const left = todayLeft(b);
      ok = left !== null && left.kind !== 'over';
    }
    run = ok ? run + 1 : 0;
    if (run > 0 && run >= best) {
      best = run;
      bestEnd = d;
    }
  }

  // K-02 và K-03 dùng tiền theo ngày.
  const fixedIds = new Set(plans.flatMap((p) => p.fixedItems.map((i) => i.id)));
  const flows = dayFlows(txs, fixedIds);

  let lightWeek: Records['lightWeek'] = null;
  let weeks = 0;
  for (let w = weekStart(start) < start ? addDays(weekStart(start), 7) : weekStart(start); addDays(w, 6) <= yesterday; w = addDays(w, 7)) {
    let n = 0;
    let amount = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(w, i);
      if (logged.has(d)) n++;
      amount += flows.get(d)?.flex ?? 0;
    }
    if (n < LIGHT_WEEK_MIN_DAYS) continue;
    weeks++;
    if (!lightWeek || amount <= lightWeek.amount) lightWeek = { start: w, amount, weeks: 0 };
  }
  if (lightWeek) lightWeek.weeks = weeks;

  let zeroMonth: Records['zeroMonth'] = null;
  let months = 0;
  for (let m = monthOf(start); m <= monthOf(yesterday); m = addMonths(m, 1)) {
    let days = 0;
    let counted = 0;
    for (let i = 1; i <= daysInMonth(m); i++) {
      const d = dateInMonth(m, i);
      if (d < start || d > yesterday) continue;
      counted++;
      if ((flows.get(d)?.spend ?? 0) <= 0) days++;
    }
    if (counted === 0) continue;
    months++;
    if (!zeroMonth || days >= zeroMonth.days) zeroMonth = { month: m, days, months: 0 };
  }
  if (zeroMonth) zeroMonth.months = months;

  return { streak: { current: run, best, bestEnd }, lightWeek, zeroMonth };
}

/** Phần ghi nhớ để biết kỷ lục nào là mới (lưu trên máy, không vào file sao lưu). */
export interface RecordsSeen {
  streak: number;
  /** Ngày đầu của chuỗi dài nhất: chuỗi đã báo kéo dài thêm thì không báo lại mỗi ngày. */
  streakFrom: string | null;
  lightWeek: string | null;
  zeroMonth: number;
  /** Tháng giữ kỷ lục ngày không chi: tháng đang chạy thêm ngày thì không báo lại. */
  zeroMonthOf: string | null;
}

export function recordsSeen(r: Records): RecordsSeen {
  const { best, bestEnd } = r.streak;
  return {
    streak: best,
    streakFrom: bestEnd ? addDays(bestEnd, 1 - best) : null,
    lightWeek: r.lightWeek?.start ?? null,
    zeroMonth: r.zeroMonth?.days ?? 0,
    zeroMonthOf: r.zeroMonth?.month ?? null,
  };
}

/** Ngưỡng để một kỷ lục đáng báo: chuỗi từ 3 ngày; tuần nhẹ khi đã có từ 3 tuần để so; tháng từ 3 ngày không chi và đã có tháng trước để so. */
const MIN_STREAK = 3;
const MIN_WEEKS = 3;
const MIN_ZERO_DAYS = 3;

/**
 * Câu báo kỷ lục mới khi mở app, hoặc null. Chỉ báo khi kỷ lục vừa lập (chuỗi đang chạy chính là chuỗi dài nhất; tuần nhẹ
 * nhất là tuần vừa qua; tháng đang chạy hoặc tháng vừa hết). Lần đầu chưa có gì ghi nhớ thì không báo, chỉ ghi nhớ.
 * Mỗi chuỗi, mỗi tuần, mỗi tháng báo nhiều nhất một lần. Nhiều kỷ lục cùng lúc thì báo một, theo thứ tự K-01, K-02, K-03.
 */
export function newRecordText(r: Records, seen: RecordsSeen | null, today: string): string | null {
  if (!seen) return null;
  const now = recordsSeen(r);
  if (r.streak.best > seen.streak && r.streak.best >= MIN_STREAK && r.streak.current === r.streak.best && now.streakFrom !== seen.streakFrom) {
    return `Kỷ lục mới: ${r.streak.best} ngày liền trong mức.`;
  }
  const lastWeek = addDays(weekStart(today), -7);
  if (r.lightWeek && r.lightWeek.start !== seen.lightWeek && r.lightWeek.start === lastWeek && r.lightWeek.weeks >= MIN_WEEKS) {
    return `Kỷ lục mới: tuần tiêu nhẹ nhất, ${formatCompact(r.lightWeek.amount)}.`;
  }
  const z = r.zeroMonth;
  if (z && z.days > seen.zeroMonth && z.month !== seen.zeroMonthOf && z.days >= MIN_ZERO_DAYS && z.months >= 2 && z.month >= addMonths(monthOf(today), -1)) {
    return `Kỷ lục mới: ${z.days} ngày không chi trong tháng ${Number(z.month.slice(5, 7))}.`;
  }
  return null;
}

/**
 * Đệm kỷ lục (v0.15): tính cần cả lịch sử nên chỉ tính khi cần. `rev`: bộ đếm sửa đổi lúc chụp dữ liệu (ledgerSums).
 * `epoch`: lần gần nhất dữ liệu bị thay cả (khôi phục sao lưu, xóa toàn bộ). `checked`: lần đọc cả lịch sử của ngày
 * `today` (tính kỷ lục, kiểm tổng từng ví) đã chạy trên đúng dữ liệu đó. `announced`: đã xét báo "Kỷ lục mới" (đã báo
 * hoặc đã ghi nhớ) cho ngày đó; chưa được báo (đang ở Thói quen, Hết vòng đang chờ) thì giữ false để báo sau từ đệm.
 */
export interface RecordsCache {
  today: string;
  rev: number;
  epoch: number;
  records: Records;
  checked: boolean;
  announced: boolean;
}

/** Đọc đệm từ JSON; sai hình dạng thì coi như chưa có. */
export function parseRecordsCache(v: unknown): RecordsCache | null {
  if (!v || typeof v !== 'object') return null;
  const c = v as Partial<RecordsCache>;
  const r = c.records as Partial<Records> | undefined;
  if (typeof c.today !== 'string' || typeof c.rev !== 'number' || typeof c.epoch !== 'number' || typeof c.checked !== 'boolean' || typeof c.announced !== 'boolean') return null;
  if (!r || typeof r !== 'object' || !r.streak || typeof r.streak.best !== 'number' || typeof r.streak.current !== 'number') return null;
  if (!('lightWeek' in r) || !('zeroMonth' in r)) return null;
  return c as RecordsCache;
}

/** Lúc mở app hoặc sang ngày: chỉ kiểm một lần mỗi ngày, trừ khi dữ liệu vừa bị thay cả (`epoch` đổi). */
export function needsDailyCheck(cache: RecordsCache | null, today: string, epoch: number): boolean {
  return !(cache && cache.today === today && cache.epoch === epoch && cache.checked);
}

/** Tab Thống kê: tính lại khi dữ liệu đã đổi (`rev`) hoặc đã sang ngày. */
export function needsRefresh(cache: RecordsCache | null, today: string, rev: number): boolean {
  return !cache || cache.today !== today || cache.rev !== rev;
}

/** Đệm mới sau khi tính ở tab Thống kê: giữ dấu đã kiểm, đã báo nếu vẫn cùng ngày, cùng dữ liệu. */
export function refreshedCache(prev: RecordsCache | null, today: string, rev: number, epoch: number, records: Records): RecordsCache {
  const same = !!prev && prev.today === today && prev.epoch === epoch;
  return { today, rev, epoch, records, checked: same && prev.checked, announced: same && prev.announced };
}
