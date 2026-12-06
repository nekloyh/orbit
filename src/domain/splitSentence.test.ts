/**
 * Câu chia tiền của Nhập nhanh (bo-6, v0.16.3): Nhập nhanh tách phần chia tiền bằng extractSplits rồi mở bảng Chia tiền
 * (src/features/add/quickRead.ts), không qua parseSentence. Kiểm tổng tiền, số người (kể cả mình) và phần của mình.
 */
import { describe, expect, it } from 'vitest';
import { splitShares } from './split';
import { extractSplits, parseSplitSentence } from './splitSentence';

/** Đi đúng đường của Nhập nhanh: tách câu chia tiền ra, đọc nó, chia đều với số người đọc được. */
function quickSplit(text: string) {
  const { rest, clauses } = extractSplits(text);
  expect(rest, text).toBe('');
  expect(clauses, text).toHaveLength(1);
  const s = parseSplitSentence(clauses[0]!.text)!;
  const count = s.count ?? 0;
  const mine =
    count >= 2
      ? splitShares({ total: s.total, mode: 'equal', myParts: 1, others: Array.from({ length: count - 1 }, (_, i) => ({ name: `Người ${i + 1}`, parts: 1 })), payer: null })
          .myShare
      : null;
  return { total: s.total, count: s.count, mine, note: s.note };
}

describe('v0.16.3 (bo-6): câu chia tiền của Nhập nhanh', () => {
  it.each([
    ['lẩu 1tr2 chia 4', 1_200_000, 4, 300_000, 'lẩu'],
    ['tiền phòng karaoke 800k chia đôi', 800_000, 2, 400_000, 'tiền phòng karaoke'],
    ['pizza 600 nghìn chia 3 người', 600_000, 3, 200_000, 'pizza'],
    ['ăn trưa 4 người 480k chia đều', 480_000, 4, 120_000, 'ăn trưa'],
  ])('"%s": tổng %i, %i người, phần mình %i', (text, total, count, mine, note) => {
    expect(quickSplit(text)).toEqual({ total, count, mine, note });
  });

  it('"N người" đứng trước "chia đều" là số người; "chia" có số thì số đó thắng', () => {
    expect(parseSplitSentence('cơm 3 người 300k chia đều')).toMatchObject({ total: 300_000, count: 3, note: 'cơm' });
    expect(parseSplitSentence('nhậu 5 người 1tr chia 4')).toMatchObject({ count: 4 });
    // "2 vé" không phải số người.
    expect(parseSplitSentence('2 vé phim 200k chia đều')).toMatchObject({ count: null, note: '2 vé phim' });
  });
});
