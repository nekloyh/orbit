/**
 * A-04: lịch sử và từ khóa trên máy không đoán được danh mục từ ghi chú thì hỏi model nhỏ (chỉ gửi ghi chú và tên danh
 * mục). Tải khi cần cùng phần AI, không nằm trong gói chính (B-05).
 */
import { aiAvailable, askAI } from '../../ai/client';
import { acceptCategory, categorizeRequest, mentionsDebt, mentionsSplit } from '../../ai/features';
import { FAIL_TEXT } from '../../ai/openai';
import type { Category } from '../../domain/types';

/**
 * `id`: danh mục AI đoán. `note`: AI lỗi gì. `local`: vì sao không gửi (D-48: ghi chú kiểu "vé bowling 400 chia với Hoàng"
 * có tên người; D-23: có vay nợ hay tên người trong sổ nợ), chỉ nói khi ghi chú vẫn là ghi chú đó (`sameNote`) và AI đang
 * dùng được. null: im lặng (chưa có key, đã tắt).
 */
export async function guessNoteAI(
  n: string,
  k: 'expense' | 'income',
  categories: Category[],
  people: string[],
  sameNote: () => boolean,
): Promise<{ id: string } | { note: string } | { local: string } | null> {
  const local = mentionsSplit(n) ? 'chia tiền' : mentionsDebt(n, people) ? 'vay nợ' : null;
  if (local) return sameNote() && (await aiAvailable('categorize')) ? { local: `Ghi chú có ${local} nên chỉ đoán trên máy.` } : null;
  const r = await askAI({
    feature: 'categorize',
    ...categorizeRequest(n, k, categories),
    accept: (d: unknown) => (typeof (d as { category?: unknown })?.category === 'string' ? { id: acceptCategory(d, k, categories) } : null),
  });
  if (r.ok) return r.data.id ? { id: r.data.id } : null;
  return r.reason !== 'no-key' && r.reason !== 'off' ? { note: FAIL_TEXT[r.reason] } : null;
}
