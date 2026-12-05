/**
 * Nhập nhanh trên màn Ghi (D-81): phần chạy trên máy, không gọi mạng.
 * AI luôn là bên quyết định kết quả; bộ tách trên máy chỉ cho bản nháp lúc chờ và kết quả khi mất mạng.
 * Khoản "chưa chắc" được viền cam để người dùng biết nên kiểm khoản nào.
 */
import { otherCategoryId, type SentenceItem } from './parseSentence';
import type { Category } from './types';

export interface QuickItem extends SentenceItem {
  /** Rơi vào "Khác", số tiền AI đọc không khớp số nào bộ tách trên máy thấy, hoặc bộ tách trên máy phải đoán chỗ cắt. */
  unsure: boolean;
  /** Khoản cố định chưa trả cùng số tiền (ảnh hóa đơn, D-77). */
  fixedItemId?: string;
  /** Ảnh thu nhỏ của khoản đọc từ ảnh, chỉ trong bộ nhớ. */
  thumb?: string;
  /** Ví đã đổi khi sửa khoản bằng màn Ghi; không có thì dùng ví của màn Ghi. */
  walletId?: string;
}

/**
 * Gắn cờ chưa chắc. `local`: kết quả bộ tách trên máy cho cùng câu (null với ảnh). Một số tiền trên máy chỉ khớp
 * một khoản AI: "ăn trưa 40 nghìn, cà phê 40 nghìn" mà máy chỉ thấy một số 40 thì khoản thứ hai vẫn chưa chắc.
 */
export function markUnsure(items: SentenceItem[], local: SentenceItem[] | null, categories: Category[]): QuickItem[] {
  const pool = local ? local.map((i) => i.amount) : null;
  return items.map((item) => {
    const other = !item.categoryId || item.categoryId === otherCategoryId(categories, item.kind);
    let missing = false;
    if (pool) {
      const at = pool.indexOf(item.amount);
      if (at >= 0) pool.splice(at, 1);
      else missing = true;
    }
    return { ...item, unsure: other || missing || item.unsure === true };
  });
}

/** Tổng chi và tổng thu của danh sách, cho đầu trang Kiểm tra. */
export function quickTotals(items: SentenceItem[]): { expense: number; income: number } {
  let expense = 0;
  let income = 0;
  for (const i of items) {
    if (i.kind === 'income') income += i.amount;
    else expense += i.amount;
  }
  return { expense, income };
}

/** Nhóm theo ngày, ngày mới trước; giữ thứ tự trong ngày như câu đã nói. Trả vị trí gốc để sửa đúng khoản. */
export function groupByDay<T extends { date: string }>(items: T[]): { date: string; rows: { item: T; index: number }[] }[] {
  const days = [...new Set(items.map((i) => i.date))].sort().reverse();
  return days.map((date) => ({ date, rows: items.flatMap((item, index) => (item.date === date ? [{ item, index }] : [])) }));
}
