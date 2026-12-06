/**
 * Mục "Nhìn lại" ở Thống kê (v0.16.3): lối vào trang Tuần của tuần trước và trang Tổng kết của tháng trước, không phụ
 * thuộc thẻ nhắc N-13 (thẻ đó tắt được). Kết luận của tuần lấy đúng từ weeklyReview và weekCompare như trang Tuần (D-107).
 */
import { addDays, addMonths, formatDMShort, monthEnd, monthOf, weekStart } from './dates';
import { weekCompare, weeklyReview } from './summary';
import type { MonthPlan, Transaction } from './types';

export interface LookBackWeek {
  weekStart: string;
  /** "23–29/11"; tuần vắt hai tháng thì "30/11–6/12". */
  range: string;
  /** Chỉ có khi trang Tuần so với kế hoạch (weekCompare.by === 'plan'); không thì hàng chỉ ghi khoảng ngày. */
  verdict: 'trong kế hoạch' | 'vượt kế hoạch' | null;
}

export interface LookBack {
  week: LookBackWeek | null;
  month: { month: string; title: string } | null;
}

/** Khoảng ngày của tuần bắt đầu `from` (thứ Hai – Chủ nhật), ngày tháng không có số 0 đầu như thiết kế. */
export function weekRangeLabel(from: string): string {
  const to = addDays(from, 6);
  return monthOf(from) === monthOf(to) ? `${Number(from.slice(8, 10))}–${formatDMShort(to)}` : `${formatDMShort(from)}–${formatDMShort(to)}`;
}

/**
 * `start`: ngày bắt đầu dùng (ngày cài hoặc khoản sớm nhất, như trang Tuần). Kỳ kết thúc trước ngày này thì chưa có dữ
 * liệu, không có hàng. `txs`: giao dịch từ thứ Hai của tuần trước nữa tới hết tuần trước (đủ cho weeklyReview).
 * `plans`: kế hoạch của các tháng có trong tuần trước.
 */
export function lookBack(today: string, start: string, txs: Transaction[], plans: readonly MonthPlan[]): LookBack {
  const ws = addDays(weekStart(today), -7);
  const we = addDays(ws, 6);
  let week: LookBackWeek | null = null;
  if (start <= we) {
    // Ngày đã ghi không đổi kết luận so sánh nên không cần đánh dấu ngày.
    const cmp = weekCompare(weeklyReview(ws, txs, [], plans, start));
    week = { weekStart: ws, range: weekRangeLabel(ws), verdict: cmp.by === 'plan' ? (cmp.over ? 'vượt kế hoạch' : 'trong kế hoạch') : null };
  }
  const m = addMonths(monthOf(today), -1);
  const month = start <= monthEnd(m) ? { month: m, title: `Tổng kết tháng ${Number(m.slice(5, 7))}` } : null;
  return { week, month };
}
