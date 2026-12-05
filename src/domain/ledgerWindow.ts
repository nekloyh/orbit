/**
 * Danh sách Giao dịch nạp theo khoảng ngày (v0.15): chọn phần nào của bảng `transactions` cần đọc cho bộ lọc đang
 * chọn, để tab không phải đọc cả lịch sử sau mỗi lần lưu. Màn hình chỉ thực thi mô tả trả về; lọc chi tiết (loại,
 * danh mục, chữ tìm) vẫn chạy trong bộ nhớ trên phần đã nạp.
 */
import { addMonths, monthEnd, monthOf, monthStart } from './dates';

/** Mô tả truy vấn: cả bảng, một tháng (chỉ mục `date`), một danh mục (chỉ mục `categoryId`), hoặc từ một ngày trở đi. */
export type LedgerQuery =
  | { kind: 'all' }
  | { kind: 'month'; from: string; to: string }
  | { kind: 'category'; categoryId: string }
  | { kind: 'income' }
  | { kind: 'since'; from: string };

/** Số tháng nạp thêm mỗi lần cuộn gần hết. */
export const WINDOW_STEP_MONTHS = 3;

/** Khoảng nạp ban đầu: từ ngày đầu của tháng thứ hai trước tháng này (3 tháng tính cả tháng này). */
export function ledgerWindowStart(today: string): string {
  return monthStart(addMonths(monthOf(today), -(WINDOW_STEP_MONTHS - 1)));
}

/** Lùi đầu khoảng nạp thêm 3 tháng. */
export function extendLedgerWindow(from: string): string {
  return monthStart(addMonths(monthOf(from), -WINDOW_STEP_MONTHS));
}

/**
 * Chọn truy vấn. Thứ tự: đã chọn tháng thì chỉ đọc tháng đó; lọc danh mục thì đọc theo danh mục; lọc Thu nhập thì đọc
 * theo chỉ mục `kind` (khoản thu thưa, lùi từng 3 tháng sẽ đọc lại cửa sổ nhiều lần); đang tìm (ô tìm có chữ) thì đọc
 * cả bảng; còn lại (Tất cả, Chi tiêu: dày, gồm cả hoàn tiền) đọc từ `from`.
 */
export function ledgerQuery(opts: { filter: string; month: string | null; searching: boolean; from: string }): LedgerQuery {
  const { filter, month, searching, from } = opts;
  if (month) return { kind: 'month', from: monthStart(month), to: monthEnd(month) };
  if (filter !== 'all' && filter !== 'expense' && filter !== 'income') return { kind: 'category', categoryId: filter };
  if (filter === 'income') return { kind: 'income' };
  if (searching) return { kind: 'all' };
  return { kind: 'since', from };
}

/** Khóa ổn định của truy vấn, để biết dữ liệu đang có là của truy vấn nào. */
export function ledgerQueryKey(q: LedgerQuery): string {
  switch (q.kind) {
    case 'all':
      return 'all';
    case 'month':
      return `month:${q.from}`;
    case 'category':
      return `cat:${q.categoryId}`;
    case 'income':
      return 'income';
    case 'since':
      return `since:${q.from}`;
  }
}

/**
 * Còn phần cũ hơn chưa nạp không. `earliest`: ngày sớm nhất có trong sổ (giao dịch hoặc ngày đánh dấu không tiêu),
 * `null` khi sổ trống, `undefined` khi chưa biết (lúc đó chưa nạp thêm; màn hình đợi biết rồi mới quyết).
 */
export function hasOlder(q: LedgerQuery, earliest: string | null | undefined): boolean {
  if (q.kind !== 'since' || earliest == null) return false;
  return earliest < q.from;
}
