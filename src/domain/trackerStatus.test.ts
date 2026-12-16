import { describe, expect, it } from 'vitest';
import { encodeStatus, financeStatus, habitsStatus, healthStatus, readStatus, ringView, STATUS_VERSION } from './trackerStatus';
import { plan, tx } from './testing';

/** Thu 6,2tr, không khoản cố định → để tiêu 6,2tr; ngày 12/12 tháng đã qua ≈ 39%. */
const P = plan({ month: '2026-12', expectedIncome: 6_200_000 });
const TODAY = '2026-12-12';
const rent = { id: 'rent', name: 'Tiền nhà', amount: 2_000_000, dueDay: 12, categoryId: 'hoa-don' };

describe('Dòng trạng thái Tài chính (D-129)', () => {
  it('phần đã tiêu và màu nhịp theo vòng Tổng quan; không có việc thì không báo', () => {
    const s = financeStatus(P, [tx({ amount: 2_000_000, date: '2026-12-10' })], TODAY);
    expect(s).toMatchObject({ day: TODAY, plan: true, pace: 'on', alert: null });
    expect(s.share).toBeCloseTo(2 / 6.2);
  });

  it('báo khi tiêu nhanh hơn ngày, khi đã vượt kế hoạch', () => {
    expect(financeStatus(P, [tx({ amount: 3_200_000, date: '2026-12-10' })], TODAY)).toMatchObject({ pace: 'fast', alert: 'fast' });
    const over = financeStatus(P, [tx({ amount: 6_500_000, date: '2026-12-10' })], TODAY);
    expect(over).toMatchObject({ pace: 'over', alert: 'over' });
    expect(over.share).toBeGreaterThan(1);
  });

  it('khoản cố định tới hạn hôm nay chưa trả xong thì báo; trả đủ thì thôi; hôm khác không báo', () => {
    const p = plan({ month: '2026-12', expectedIncome: 8_200_000, fixedItems: [rent] });
    expect(financeStatus(p, [], TODAY)).toMatchObject({ alert: 'bill' });
    expect(financeStatus(p, [tx({ amount: 500_000, date: TODAY, fixedItemId: 'rent', categoryId: 'hoa-don' })], TODAY)).toMatchObject({ alert: 'bill' });
    expect(financeStatus(p, [tx({ amount: 2_000_000, date: TODAY, fixedItemId: 'rent', categoryId: 'hoa-don' })], TODAY)).toMatchObject({ alert: null });
    expect(financeStatus(p, [], '2026-12-11')).toMatchObject({ alert: null });
  });

  it('tháng chưa có kế hoạch: vòng trống, không báo; có kế hoạch mà không có tiền để tiêu: vòng trống', () => {
    expect(financeStatus(null, [tx({ amount: 9_000_000, date: '2026-12-10' })], TODAY)).toEqual({ day: TODAY, share: 0, plan: false, alert: null });
    const none = plan({ month: '2026-12', expectedIncome: 2_000_000, fixedItems: [rent] });
    expect(financeStatus(none, [], TODAY)).toEqual({ day: TODAY, share: 0, plan: true, alert: 'bill' });
  });
});

describe('Dòng trạng thái Thói quen, Sức khỏe', () => {
  it('Thói quen: còn việc thì báo, đủ thì thôi, không có thói quen thì không báo', () => {
    expect(habitsStatus(1, 3, TODAY)).toEqual({ day: TODAY, share: 1 / 3, count: [1, 3], alert: 'habit' });
    expect(habitsStatus(3, 3, TODAY)).toMatchObject({ share: 1, alert: null });
    expect(habitsStatus(0, 0, TODAY)).toMatchObject({ share: 0, count: [0, 0], alert: null });
  });

  it('Sức khỏe: phần buổi đã tập; báo khi hôm nay có buổi chưa tập; chưa có lịch thì không báo', () => {
    expect(healthStatus(4, 18, true, TODAY)).toEqual({ day: TODAY, share: 4 / 18, count: [4, 18], alert: 'session' });
    expect(healthStatus(4, 18, false, TODAY)).toMatchObject({ alert: null });
    expect(healthStatus(0, 0, true, TODAY)).toMatchObject({ share: 0, alert: null });
  });
});

describe('Lưu và đọc lại', () => {
  it('đọc lại đúng dòng đã ghi trong cùng ngày', () => {
    for (const s of [financeStatus(P, [tx({ amount: 3_200_000, date: '2026-12-10' })], TODAY), habitsStatus(1, 3, TODAY), healthStatus(4, 18, true, TODAY)]) {
      expect(readStatus(encodeStatus(s), TODAY)).toEqual(s);
    }
  });

  it('dòng của ngày khác coi như trống, không vẽ số của hôm qua', () => {
    expect(readStatus(encodeStatus(habitsStatus(1, 3, '2026-12-11')), TODAY)).toBeNull();
  });

  it('chuỗi hỏng, khác phiên bản, sai kiểu thì trống', () => {
    const ok = JSON.parse(encodeStatus(habitsStatus(1, 3, TODAY))) as Record<string, unknown>;
    for (const raw of [
      null,
      '',
      '{',
      'null',
      '42',
      JSON.stringify({ ...ok, v: STATUS_VERSION + 1 }),
      JSON.stringify({ ...ok, share: -1 }),
      JSON.stringify({ ...ok, share: 'nửa' }),
      JSON.stringify({ ...ok, alert: 'cháy nhà' }),
      JSON.stringify({ ...ok, alert: undefined }),
    ]) {
      expect(readStatus(raw, TODAY)).toBeNull();
    }
    // Trường phụ sai kiểu thì bỏ trường đó, giữ phần còn lại.
    expect(readStatus(JSON.stringify({ ...ok, count: [1, 'ba'], pace: 'chậm' }), TODAY)).toEqual({ day: TODAY, share: 1 / 3, alert: 'habit' });
  });
});

describe('Vòng nhỏ ở hàng đầu', () => {
  it('tracker đang đóng: cung Đêm 70%, có chấm báo khi có việc', () => {
    const v = ringView('habits', habitsStatus(1, 3, TODAY), false);
    expect(v).toEqual({ arc: 1 / 3, head: 1 / 3, tone: 'closed', alert: true, label: 'Thói quen: 1 trên 3, còn việc hôm nay' });
    expect(ringView('habits', habitsStatus(3, 3, TODAY), false)).toMatchObject({ arc: 1, head: null, alert: false, label: 'Thói quen: 3 trên 3, đủ vòng hôm nay' });
  });

  it('tracker đang mở: màu riêng, không bao giờ có chấm báo', () => {
    expect(ringView('habits', habitsStatus(1, 3, TODAY), true)).toMatchObject({ tone: 'habit', alert: false });
    expect(ringView('habits', habitsStatus(3, 3, TODAY), true)).toMatchObject({ tone: 'done', alert: false });
    expect(ringView('health', healthStatus(4, 18, true, TODAY), true)).toMatchObject({ tone: 'done', alert: false });
    const fast = financeStatus(P, [tx({ amount: 3_200_000, date: '2026-12-10' })], TODAY);
    expect(ringView('finance', fast, true)).toMatchObject({ tone: 'fast', alert: false });
    expect(ringView('finance', fast, false)).toMatchObject({ tone: 'closed', alert: true });
  });

  it('Tài chính đã vượt: cung trọn vòng, chấm đi tiếp vòng thứ hai; nhãn không làm tròn về 100%', () => {
    const v = ringView('finance', financeStatus(P, [tx({ amount: 6_220_000, date: '2026-12-10' })], TODAY), false);
    expect(v.arc).toBe(1);
    expect(v.head).toBeCloseTo(20 / 6200);
    expect(v.label).toBe('Tài chính: đã tiêu 101% tiền để tiêu tháng này, đã vượt kế hoạch');
  });

  it('nhãn đọc của từng trường hợp', () => {
    expect(ringView('finance', financeStatus(P, [tx({ amount: 2_000_000, date: '2026-12-10' })], TODAY), false).label).toBe('Tài chính: đã tiêu 32% tiền để tiêu tháng này');
    expect(ringView('finance', financeStatus(P, [tx({ amount: 3_200_000, date: '2026-12-10' })], TODAY), false).label).toBe(
      'Tài chính: đã tiêu 52% tiền để tiêu tháng này, đang tiêu nhanh hơn ngày',
    );
    expect(ringView('finance', financeStatus(null, [], TODAY), false).label).toBe('Tài chính: chưa có kế hoạch tháng');
    expect(ringView('habits', habitsStatus(0, 0, TODAY), false).label).toBe('Thói quen: hôm nay không có việc');
    expect(ringView('health', healthStatus(4, 18, true, TODAY), false).label).toBe('Sức khỏe: 4 trên 18 buổi, hôm nay có buổi tập');
    expect(ringView('health', healthStatus(4, 18, false, TODAY), false).label).toBe('Sức khỏe: 4 trên 18 buổi');
    expect(ringView('health', healthStatus(0, 0, false, TODAY), false).label).toBe('Sức khỏe: chưa có lịch tập');
  });

  it('chưa có dòng của hôm nay (chưa mở tracker đó hôm nay): vòng trống, không chấm báo', () => {
    expect(ringView('health', null, false)).toEqual({ arc: 0, head: null, tone: 'closed', alert: false, label: 'Sức khỏe: chưa có số hôm nay' });
  });
});
