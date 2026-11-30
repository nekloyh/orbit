/**
 * Lịch nhiệt của Tổng quan (thiết kế "Token cho CSS", mục "Hai quy tắc tính cho ô lịch").
 * Mức màu: m là mức chi trung bình mỗi ngày của 30 ngày gần nhất. Không chi: viền đứt.
 * Dưới 0,4m: mức 1. Từ 0,4m đến 1,6m: mức 2. Từ 1,6m đến 3,2m: mức 3. Trên 3,2m: mức 4.
 */
import { addDays, dateInMonth, daysInMonth, monthOf, monthStart, weekday } from './dates';
import type { Transaction } from './types';

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface DayFlow {
  /** Chi − hoàn tiền trong ngày (không âm). Không tính vay nợ, góp quỹ. */
  spend: number;
  income: number;
}

export function dayFlows(txs: Transaction[]): Map<string, DayFlow> {
  const map = new Map<string, DayFlow>();
  for (const t of txs) {
    if (t.kind !== 'expense' && t.kind !== 'refund' && t.kind !== 'income') continue;
    const f = map.get(t.date) ?? { spend: 0, income: 0 };
    if (t.kind === 'income') f.income += t.amount;
    else f.spend += t.kind === 'expense' ? t.amount : -t.amount;
    map.set(t.date, f);
  }
  for (const f of map.values()) f.spend = Math.max(0, f.spend);
  return map;
}

/** m: chi trung bình mỗi ngày của 30 ngày gần nhất, tính cả hôm nay. */
export function dailyMean(flows: Map<string, DayFlow>, today: string): number {
  let sum = 0;
  for (let i = 0; i < 30; i++) sum += flows.get(addDays(today, -i))?.spend ?? 0;
  return sum / 30;
}

export function heatLevel(spend: number, mean: number): HeatLevel {
  if (spend <= 0) return 0;
  if (mean <= 0) return 2;
  const r = spend / mean;
  return r < 0.4 ? 1 : r < 1.6 ? 2 : r < 3.2 ? 3 : 4;
}

export interface CalendarCell {
  date: string;
  day: number;
  spend: number;
  income: number;
  level: HeatLevel;
  isToday: boolean;
  isFuture: boolean;
}

export interface CalendarMonth {
  /** Số ô trống trước ngày 1 (tuần bắt đầu thứ Hai). */
  leading: number;
  cells: CalendarCell[];
  mean: number;
}

export function calendarMonth(txs: Transaction[], month: string, today: string): CalendarMonth {
  const flows = dayFlows(txs);
  const mean = dailyMean(flows, today);
  const cells: CalendarCell[] = [];
  for (let d = 1; d <= daysInMonth(month); d++) {
    const date = dateInMonth(month, d);
    const f = flows.get(date) ?? { spend: 0, income: 0 };
    cells.push({ date, day: d, spend: f.spend, income: f.income, level: heatLevel(f.spend, mean), isToday: date === today, isFuture: date > today });
  }
  return { leading: (weekday(monthStart(month)) + 6) % 7, cells, mean };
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
