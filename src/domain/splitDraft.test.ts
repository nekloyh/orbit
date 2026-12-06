/**
 * Bản nháp của bảng Chia tiền từ một câu (đợt 6, v0.16.3: chuyển từ SplitSheet sang domain). Kiểm phần bản nháp tự làm:
 * danh mục đoán theo ghi chú hay "Khác", ngày theo "hôm qua", ví truyền vào, nhãn chưa chắc. Cách đọc câu do
 * splitSentence.test.ts kiểm.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './defaults';
import { draftFromSentence } from './splitDraft';
import { tx } from './testing';

const TODAY = '2026-12-06';
const ctx = { today: TODAY, walletId: 'cash', categories: DEFAULT_CATEGORIES, history: [] };

describe('draftFromSentence: bản nháp Chia tiền từ một câu', () => {
  it('câu chia tiền: tổng, ghi chú, số người, ngày hôm nay, ví truyền vào, mình trả', () => {
    expect(draftFromSentence('trà sữa 120 chia 3', ctx)).toMatchObject({
      total: 120_000,
      note: 'trà sữa',
      count: 3,
      date: TODAY,
      walletId: 'cash',
      payer: null,
    });
  });

  it('"hôm qua" lùi một ngày', () => {
    expect(draftFromSentence('hôm qua lẩu 600 chia đôi', ctx)).toMatchObject({ total: 600_000, count: 2, date: '2026-12-05' });
  });

  it('danh mục: đoán theo lịch sử ghi chú trong các danh mục chi; không đoán được thì "Khác" của khoản chi', () => {
    const history = [tx({ amount: 90_000, date: '2026-12-01', note: 'karaoke', categoryId: 'giai-tri' })];
    expect(draftFromSentence('karaoke 800k chia đôi', { ...ctx, history })?.categoryId).toBe('giai-tri');
    expect(draftFromSentence('xyzw 300k chia 3', ctx)?.categoryId).toBe('khac-chi');
  });

  it('câu không chia tiền thì không có bản nháp', () => {
    expect(draftFromSentence('phở 45k', ctx)).toBeNull();
    expect(draftFromSentence('', ctx)).toBeNull();
  });
});
