/**
 * G-10 Chia tiền: bản nháp mở bảng Chia (từ màn Ghi, từ Nhập nhanh hay từ ô gõ câu trong bảng). Đọc câu chia tiền
 * ("trà sữa 120 chia 3", "hôm qua lẩu 600 chia đôi") thành bản nháp: đoán danh mục theo ghi chú, ngày theo "hôm qua".
 * Chuyển từ features/split/SplitSheet.tsx sang đây ở đợt 6 (v0.16.3) để có unit test và để Nhập nhanh không phải nạp bảng Chia.
 */
import { addDays } from './dates';
import { type History, guessCategory } from './parseLine';
import { otherCategoryId } from './parseSentence';
import { parseSplitSentence } from './splitSentence';
import type { Category } from './types';

export interface SplitDraft {
  total: number;
  note: string;
  categoryId: string | null;
  /** Danh mục do người dùng tự chọn ở màn Thêm (không phải chọn sẵn): giữ khi đọc câu chia tiền từ ghi chú. */
  categoryPicked?: boolean;
  date: string;
  walletId: string;
  /** Tổng số người kể cả mình ("chia 3"). */
  count?: number | null;
  people?: string[];
  /** null: mình trả. */
  payer?: string | null;
  /** Tổng đọc từ câu chưa chắc ("lẩu 1.200 chia 4"): hiện viền cam đến khi người dùng sửa tổng (M-23). */
  unsure?: boolean;
}

/**
 * Bản nháp từ một câu chia tiền; null nếu câu không phải câu chia tiền. Danh mục: đoán theo ghi chú trong các danh mục chi,
 * không đoán được thì "Khác". Ngày: theo chữ chỉ ngày trong câu, không bao giờ sau hôm nay.
 */
export function draftFromSentence(
  text: string,
  ctx: { today: string; walletId: string; categories: Category[]; history: History; known?: string[] },
): SplitDraft | null {
  const s = parseSplitSentence(text, { known: ctx.known });
  if (!s) return null;
  const expense = ctx.categories.filter((c) => c.type === 'expense');
  const date = addDays(ctx.today, s.dayOffset);
  return {
    total: s.total,
    note: s.note,
    categoryId: guessCategory(s.note, expense, ctx.history) ?? otherCategoryId(ctx.categories, 'expense'),
    date: date > ctx.today ? ctx.today : date,
    walletId: ctx.walletId,
    count: s.count,
    people: s.people,
    payer: s.payer,
    ...(s.unsure ? { unsure: true } : {}),
  };
}
