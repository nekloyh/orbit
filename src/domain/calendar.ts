/**
 * Lịch của Tổng quan (D-64, bản final v0.7 mục 7). Màu ô theo "mức ngày" r = tiền để tiêu của tháng ÷ số ngày của tháng:
 * tới r (mức 1), tới 1,5r (mức 2), hơn 1,5r (mức 3). Ngày không chi và ngày chưa tới để trắng (mức 0).
 * Khi có kế hoạch, ô so phần tiêu linh hoạt của ngày (không tính khoản cố định đã lên kế hoạch như tiền nhà, và khoản chi từ quỹ) với r;
 * chưa có kế hoạch thì r là mức chi trung bình mỗi ngày của 30 ngày gần nhất.
 * Hai dấu: có tiền vào (chấm Cực quang), hóa đơn tới hạn chưa trả (hình thoi).
 */
import { type FixedIdsOf, flexAmount } from './budget';
import { addDays, dateInMonth, daysInMonth, monthOf, monthStart, weekday } from './dates';
import type { Transaction } from './types';

export type DayLevel = 0 | 1 | 2 | 3;

export interface DayFlow {
  /** Chi − hoàn tiền trong ngày (không âm). Không tính vay nợ, góp quỹ. */
  spend: number;
  /** Chi linh hoạt của ngày (isFlexSpend, như `flexSpentOf`): bỏ khoản trả cho khoản cố định và chi từ quỹ (không âm). */
  flex: number;
  income: number;
}

/** `fixedIds`: khoản cố định theo kế hoạch của từng tháng (isFlexSpend); mặc định không có kế hoạch nào. */
export function dayFlows(txs: Transaction[], fixedIds: FixedIdsOf = () => null): Map<string, DayFlow> {
  const map = new Map<string, DayFlow>();
  for (const t of txs) {
    if (t.kind !== 'expense' && t.kind !== 'refund' && t.kind !== 'income') continue;
    const f = map.get(t.date) ?? { spend: 0, flex: 0, income: 0 };
    if (t.kind === 'income') f.income += t.amount;
    else {
      f.spend += t.kind === 'expense' ? t.amount : -t.amount;
      f.flex += flexAmount(t, fixedIds(monthOf(t.date)));
    }
    map.set(t.date, f);
  }
  for (const f of map.values()) {
    f.spend = Math.max(0, f.spend);
    f.flex = Math.max(0, f.flex);
  }
  return map;
}

/** Chi trung bình mỗi ngày của 30 ngày gần nhất, tính cả hôm nay. */
export function dailyMean(flows: Map<string, DayFlow>, today: string): number {
  let sum = 0;
  for (let i = 0; i < 30; i++) sum += flows.get(addDays(today, -i))?.spend ?? 0;
  return sum / 30;
}

/** Mức của một ô: 0 không chi; 1 tới mức ngày; 2 tới 1,5 lần; 3 hơn 1,5 lần. Chưa có mức ngày thì mọi ngày có chi là mức 1. */
export function dayLevel(spend: number, ref: number): DayLevel {
  if (spend <= 0) return 0;
  if (ref <= 0) return 1;
  return spend <= ref ? 1 : spend <= ref * 1.5 ? 2 : 3;
}

export interface CalendarCell {
  date: string;
  day: number;
  spend: number;
  /** Phần tiêu linh hoạt dùng để tô màu khi có kế hoạch; bằng spend khi chưa có kế hoạch. */
  flex: number;
  income: number;
  level: DayLevel;
  isToday: boolean;
  isFuture: boolean;
  /** Có hóa đơn tới hạn chưa trả vào ngày này. */
  bill: boolean;
}

export interface CalendarMonth {
  /** Số ô trống trước ngày 1 (tuần bắt đầu thứ Hai). */
  leading: number;
  cells: CalendarCell[];
  /** Mức ngày dùng để tô màu. */
  ref: number;
}

export interface CalendarPlan {
  /** Tiền để tiêu linh hoạt của tháng (kế hoạch). */
  flexMonth: number;
  /** Khoản cố định của tháng: không tính vào mức tiêu của ngày. */
  fixedIds: ReadonlySet<string>;
  /** Ngày tới hạn của hóa đơn chưa trả. */
  billDates: ReadonlySet<string>;
}

export function calendarMonth(txs: Transaction[], month: string, today: string, plan?: CalendarPlan): CalendarMonth {
  // Ô chỉ có ngày của tháng này: khoản cố định theo kế hoạch tháng này; không có kế hoạch thì ô so tổng chi, không dùng flex.
  const flows = dayFlows(txs, (m) => (plan && m === month ? plan.fixedIds : null));
  const days = daysInMonth(month);
  const byPlan = plan !== undefined && plan.flexMonth > 0;
  const ref = byPlan ? plan.flexMonth / days : dailyMean(flows, today);
  const cells: CalendarCell[] = [];
  for (let d = 1; d <= days; d++) {
    const date = dateInMonth(month, d);
    const f = flows.get(date) ?? { spend: 0, flex: 0, income: 0 };
    cells.push({
      date,
      day: d,
      spend: f.spend,
      flex: byPlan ? f.flex : f.spend,
      income: f.income,
      level: f.spend > 0 ? Math.max(1, dayLevel(byPlan ? f.flex : f.spend, ref)) as DayLevel : 0,
      isToday: date === today,
      isFuture: date > today,
      bill: plan?.billDates.has(date) ?? false,
    });
  }
  return { leading: (weekday(monthStart(month)) + 6) % 7, cells, ref };
}

/** Tổng của một ngày để hiện ở tiêu đề ngày: thu − (chi − hoàn tiền). */
export function dayNet(txs: Transaction[], date: string): number {
  let net = 0;
  for (const t of txs) {
    if (t.date !== date) continue;
    if (t.kind === 'income' || t.kind === 'refund') net += t.amount;
    else if (t.kind === 'expense') net -= t.amount;
  }
  return net;
}

/** Ngày nên chọn sẵn khi mở một tháng: hôm nay nếu thuộc tháng đó, nếu không thì ngày gần nhất có giao dịch, nếu không nữa thì ngày 1. */
export function defaultDay(txs: Transaction[], month: string, today: string): string {
  if (monthOf(today) === month) return today;
  const days = txs.filter((t) => monthOf(t.date) === month).map((t) => t.date).sort();
  return days.at(-1) ?? monthStart(month);
}
