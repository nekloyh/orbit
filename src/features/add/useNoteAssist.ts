/**
 * Ghi chú của màn Ghi: gợi ý theo lịch sử (F-43), "Điền" một dòng "phở 45k" (F-63), danh mục đoán cho nút lưu trong hàng
 * ghi chú (N9), và đoán danh mục khi rời ô (A-04): lịch sử và từ khóa trên máy trước, không được thì hỏi model nhỏ.
 */
import { type Dispatch, useLayoutEffect, useRef } from 'react';
import { useNoteIndex } from '../../app/noteIndex';
import { type AddAction, type AddForm, editTabs } from '../../domain/addForm';
import { type History, guessCategory, parseLine } from '../../domain/parseLine';
import { noteSuggestions } from '../../domain/suggest';
import type { Category, Transaction, TxKind } from '../../domain/types';

export function useNoteAssist({
  form,
  act,
  amount,
  fresh,
  focus,
  categories,
  recent,
  editTx,
  people,
}: {
  form: AddForm;
  act: Dispatch<AddAction>;
  amount: number;
  fresh: boolean;
  /** Ô ghi chú đang được chọn. */
  focus: boolean;
  categories: Category[];
  recent: Transaction[] | undefined;
  editTx: Transaction | null | undefined;
  /** Tên người trong sổ: ghi chú có tên này không gửi lên AI (D-23). */
  people: string[];
}) {
  const { tab, kind, note, picked } = form;
  // Lịch sử: chỉ mục ghi chú của cả bảng (src/app/noteIndex.ts), dựng ở lần đầu chọn ô ghi chú; trong lúc dựng: 30 ngày gần đây.
  const noteIndex = useNoteIndex(focus);
  const history: History = noteIndex ?? recent ?? [];
  // Gợi ý theo lịch sử chỉ cho khoản chi, khoản thu thường (không cho chi từ quỹ, hoàn tiền).
  const canSuggest = focus && (tab === 'chi' || (tab === 'thu' && kind === 'income')) && note.trim() !== '';
  const suggestions = canSuggest
    ? (noteIndex ? noteIndex.suggest(note, categories, 3) : noteSuggestions(note, recent ?? [], categories, 3)).filter((s) => s.kind === kind)
    : [];
  // Ghi chú là câu chia tiền ("trà sữa 120 chia 3"): không gợi ý "Điền" (sẽ lấy nhầm số 3), bấm Chia để đọc cả câu.
  // Cùng quy tắc với mentionsSplitWord (domain/splitSentence), viết lại ở đây để gói chính không mang bộ tách câu.
  const splitNote = /(?:^|[^\p{L}])chia(?![\p{L}])/iu.test(note.normalize('NFC'));
  // Số do app điền sẵn vẫn được thay; số người dùng đã gõ, số đã lưu của giao dịch đang sửa thì không (D-54).
  const parsedRaw = canSuggest && (amount === 0 || (fresh && !form.edit)) && !splitNote ? parseLine(note, categories, history) : null;
  // "Điền" không được đổi sang loại mà giao dịch đang sửa không cho đổi (khoản cố định, khoản chia tiền).
  const parsed = parsedRaw && (!editTx || editTabs(editTx).includes(parsedRaw.kind === 'income' ? 'thu' : 'chi')) ? parsedRaw : null;
  const guess = (k: TxKind) => guessCategory(note, categories.filter((c) => c.type === k), history);
  const barGuess = focus && !picked && note.trim() && (kind === 'expense' || kind === 'income') ? guess(kind) : null;

  // Lần vẽ mới nhất, cho việc chạy sau khi React cập nhật (rời ô ngay lúc bấm "Điền") hay sau khi chờ mạng (AI đoán).
  const latest = useRef({ form, applyNote: () => {} });
  // A-04: trên máy không đoán được thì hỏi model nhỏ (noteAI.ts, tải khi cần). Gói AI không tải được (mất mạng lần đầu):
  // giữ cách đoán trên máy.
  const guessWithAI = async (n: string, k: 'expense' | 'income') => {
    const m = await import('./noteAI').catch(() => null);
    const r = m && (await m.guessNoteAI(n, k, categories, people, () => latest.current.form.note.trim() === n));
    if (!r) return;
    if ('local' in r) return act({ type: 'aiNote', note: r.local });
    const cur = latest.current.form;
    if (cur.picked || cur.note.trim() !== n || cur.kind !== k) return;
    act('id' in r ? { type: 'guess', id: r.id, ai: true } : { type: 'aiNote', note: r.note });
  };

  const applyNote = () => {
    if (picked || !note.trim() || (kind !== 'expense' && kind !== 'income')) return;
    const g = guess(kind);
    if (g) return act({ type: 'guess', id: g, ai: false });
    void guessWithAI(note.trim(), kind);
  };
  useLayoutEffect(() => {
    latest.current = { form, applyNote };
  });
  return {
    history,
    suggestions,
    parsed,
    splitNote,
    barGuess,
    /** Rời ô ghi chú: đoán danh mục bằng lần vẽ mới nhất (ghi chú có thể vừa đổi do chính lần chạm làm rời ô). */
    leave: () => latest.current.applyNote(),
  };
}
