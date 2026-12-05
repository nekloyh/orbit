/** Khoảng ngày của ngữ cảnh nhận xét (v0.15): chỉ nạp giao dịch gần đây cộng giao dịch gắn quỹ và khoản vay. */
import { addMonths, monthOf, monthStart } from '../dates';
import type { Transaction } from '../types';

/**
 * Ngày đầu của tháng thứ ba trước tháng của `today`. Quy tắc lùi xa nhất là W-03 (90 ngày trước hôm nay) và S-05 (hai
 * tháng trước). Từ đầu tháng −3 tới hôm nay ít nhất 89 ngày (ngày 1/5 năm không nhuận); W-03 chỉ xét ngày sau "hôm nay − 90",
 * tức từ "hôm nay − 89", nên vẫn đủ. window.test.ts kiểm mọi ngày từ 2024 tới 2027.
 */
export function insightWindowStart(today: string): string {
  return monthStart(addMonths(monthOf(today), -3));
}

/**
 * Đúng tập giao dịch mà loadInsightContext nạp: mọi giao dịch có ngày từ `from`, cộng mọi giao dịch gắn quỹ hoặc khoản vay
 * (số dư quỹ và khoản vay cần cả lịch sử của chúng). Giữ nguyên thứ tự của `txs`.
 */
export function sliceForInsights(txs: Transaction[], from: string): Transaction[] {
  return txs.filter((t) => t.date >= from || !!t.goalId || !!t.debtId);
}
