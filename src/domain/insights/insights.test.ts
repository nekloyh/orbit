import { describe, expect, it } from 'vitest';
import { computeBudget, todayLeft } from '../budget';
import { DEFAULT_CATEGORIES } from '../defaults';
import { linkedSumsOf } from '../ledgers';
import { plan, tx } from '../testing';
import type { Goal, InsightLog } from '../types';
import { afterTxInsight, openInsight, pick } from './engine';
import { outranks } from './rules';
import { n12, s02, s03, s08, w01, w02, w03, w05 } from './afterTx';
import { n13, s01, s04, s05, s07, s09, w04, w06, w07, w08, w09, w10 } from './onOpen';
import type { InsightContext } from './types';

const HOUR = 3_600_000;

function ctx(partial: Partial<InsightContext> & { today: string }): InsightContext {
  return {
    now: new Date(`${partial.today}T12:00:00`).getTime(),
    txs: [],
    plans: [],
    categories: DEFAULT_CATEGORIES,
    goals: [],
    debts: [],
    quickAdds: [],
    recurrings: [],
    dayMarks: [],
    settings: {
      id: 'app',
      installedAt: new Date('2026-10-01T08:00:00').getTime(),
      mutedRules: [],
      onboardingDone: true,
      lastKind: 'expense',
      schemaVersion: 1,
      lastBackupAt: new Date('2026-11-09T08:00:00').getTime(),
    },
    logs: [],
    // Mặc định ngày sớm nhất lấy từ chính txs của test, như khi cả lịch sử đều được nạp.
    firstDate: (partial.txs ?? []).reduce<string | null>((m, t) => (m === null || t.date < m ? t.date : m), null),
    // Tổng quỹ, khoản vay mặc định tính từ chính txs của test, như ledgerSums tính từ cả bảng.
    linked: linkedSumsOf(partial.txs ?? []),
    ...partial,
  };
}

const log = (ruleId: string, subject: string, shownAt: number): InsightLog => ({
  id: `${ruleId}-${shownAt}`,
  ruleId,
  subject,
  shownAt,
  dismissed: false,
});

const goal = (partial: Partial<Goal>): Goal => ({
  id: 'g',
  name: 'Quỹ',
  target: 10_000_000,
  archived: false,
  createdAt: 1,
  ...partial,
});

const nov6m = plan({ month: '2026-11', expectedIncome: 6_000_000 });
const coffee = (date: string, amount = 45_000) => tx({ amount, date, categoryId: 'ca-phe', note: 'cà phê' });

describe('quy tắc sau giao dịch', () => {
  it('W-03: khoản lớn bất thường, cần ≥ 5 khoản lịch sử', () => {
    const history = ['2026-10-20', '2026-10-25', '2026-11-01', '2026-11-03', '2026-11-05'].map((d) => coffee(d));
    const big = coffee('2026-11-10', 350_000);
    const c = ctx({ today: '2026-11-10', txs: [...history, big] });
    expect(w03(c, big)?.text).toBe('350.000 ₫ cao gấp 8 lần mức thường cho Cà phê/Đồ uống. Đúng chưa?');
    expect(w03({ ...c, txs: [...history.slice(1), big] }, big)).toBeNull();
  });

  it('W-05: ví dụ spec "Hôm nay vượt 120k, các ngày còn lại khoảng …"', () => {
    const t = tx({ amount: 320_000, date: '2026-11-01' });
    const c = ctx({ today: '2026-11-01', plans: [nov6m], txs: [t] });
    expect(w05(c, t)?.text).toBe('Hôm nay vượt 120k, các ngày còn lại khoảng 170k–190k/ngày');
    expect(afterTxInsight(c, t)?.ruleId).toBe('W-05');
  });

  it('W-05: phần chia mỗi ngày dưới 10k nói cùng một điều với Tổng quan (còn 90k cho 10 ngày)', () => {
    const p = plan({ month: '2026-12', expectedIncome: 1_000_000 });
    const before = [tx({ amount: 910_000, date: '2026-12-01' })];
    const small = tx({ amount: 5_000, date: '2026-12-22' });
    // Tổng quan: "Hôm nay còn tiêu được dưới 10k" thì không có W-05.
    expect(todayLeft(computeBudget(p, [...before, small], '2026-12-22'))).toEqual({ kind: 'left', label: 'dưới 10k' });
    expect(w05(ctx({ today: '2026-12-22', plans: [p], txs: [...before, small] }), small)).toBeNull();
    // Tiêu 15k: quá phần 9k của hôm nay 6k; các ngày còn lại dưới 10k, không phải "0 ₫–0 ₫".
    const big = tx({ amount: 15_000, date: '2026-12-22' });
    const c = ctx({ today: '2026-12-22', plans: [p], txs: [...before, big] });
    expect(todayLeft(computeBudget(p, c.txs, c.today))).toEqual({ kind: 'over', label: '6k' });
    expect(w05(c, big)?.text).toBe('Hôm nay vượt 6k, các ngày còn lại dưới 10k/ngày');
  });

  it('W-01: nhịp chi nhanh', () => {
    const t = tx({ amount: 100_000, date: '2026-11-09' });
    const c = ctx({ today: '2026-11-10', plans: [nov6m], txs: [tx({ amount: 2_900_000, date: '2026-11-05' }), t] });
    expect(w01(c, t)?.text).toBe('Tháng mới qua 33% nhưng đã chi 50% tiền linh hoạt');
  });

  it('W-02: chạm 80% và 100% hạn mức danh mục', () => {
    const p = plan({ month: '2026-11', categoryLimits: { 'an-uong': 1_000_000 } });
    const t80 = tx({ amount: 120_000, date: '2026-11-10' });
    const c80 = ctx({ today: '2026-11-10', plans: [p], txs: [tx({ amount: 700_000, date: '2026-11-02' }), t80] });
    expect(w02(c80, t80)?.text).toBe('Ăn uống đã dùng 82% hạn mức');
    const t100 = tx({ amount: 250_000, date: '2026-11-10' });
    const c100 = ctx({ today: '2026-11-10', plans: [p], txs: [tx({ amount: 900_000, date: '2026-11-02' }), t100] });
    expect(w02(c100, t100)?.text).toBe('Ăn uống đã vượt hạn mức 150k');
    // v0.16.3: hạn mức danh mục luôn gọi là "hạn mức", "kế hoạch tháng" là cả trang Kế hoạch.
    const tAll = tx({ amount: 100_000, date: '2026-11-10' });
    const cAll = ctx({ today: '2026-11-10', plans: [p], txs: [tx({ amount: 900_000, date: '2026-11-02' }), tAll] });
    expect(w02(cAll, tAll)?.text).toBe('Ăn uống đã dùng hết hạn mức');
    expect(n12(c100, t100)).toBeNull();
  });

  it('N-12: chuyển hạn mức từ danh mục còn dư, ưu tiên hơn W-02', () => {
    const p = plan({ month: '2026-11', categoryLimits: { 'an-uong': 1_000_000, 'giai-tri': 500_000 } });
    const t = tx({ amount: 250_000, date: '2026-11-10' });
    const txs = [tx({ amount: 900_000, date: '2026-11-02' }), tx({ amount: 100_000, date: '2026-11-03', categoryId: 'giai-tri' }), t];
    const c = ctx({ today: '2026-11-10', plans: [p], txs });
    const n = n12(c, t);
    expect(n?.text).toBe('Ăn uống vượt 150k. Lấy từ Giải trí (còn 400k)?');
    expect(n?.actions[0]).toMatchObject({ type: 'move-limit', from: 'giai-tri', to: 'an-uong', amount: 150_000 });
    expect(afterTxInsight(c, t)?.ruleId).toBe('N-12');
    const muted = { ...c, settings: { ...c.settings, mutedRules: ['N-12'] } };
    expect(afterTxInsight(muted, t)?.ruleId).toBe('W-02');
  });

  it('S-08: cặp ghi chú + số tiền lặp 3 lần/tuần', () => {
    const park = (d: string) => tx({ amount: 5_000, date: d, note: 'gửi xe', categoryId: 'di-lai' });
    const t = park('2026-11-10');
    const c = ctx({ today: '2026-11-10', txs: [park('2026-11-05'), park('2026-11-08'), t] });
    expect(s08(c, t)?.text).toBe("Thêm 'Gửi xe 5k' vào nút ghi nhanh?");
    const existing = { id: 'q', label: 'Gửi xe 5k', amount: 5_000, categoryId: 'di-lai', note: 'Gửi xe', order: 0 };
    expect(s08({ ...c, quickAdds: [existing] }, t)).toBeNull();
  });

  it('S-02: đề xuất tạo định kỳ', () => {
    const prev = tx({ amount: 260_000, date: '2026-10-15', note: 'Netflix', categoryId: 'giai-tri' });
    const t = tx({ amount: 260_000, date: '2026-11-14', note: 'Netflix', categoryId: 'giai-tri' });
    const s = s02(ctx({ today: '2026-11-14', txs: [prev, t] }), t);
    expect(s?.text).toBe('Netflix 260k có vẻ là khoản hằng tháng, tạo định kỳ?');
    expect(s?.actions[0]).toMatchObject({ recurring: { rule: 'monthly', dayOfMonth: 14, nextDate: '2026-12-14' } });
  });

  it('S-03: trả cho mình trước', () => {
    const p = plan({ month: '2026-11', expectedIncome: 15_000_000 });
    const t = tx({ kind: 'income', amount: 15_000_000, date: '2026-11-05', categoryId: 'luong' });
    const c = ctx({ today: '2026-11-05', plans: [p], txs: [t], goals: [goal({ name: 'Quỹ khẩn cấp', template: 'emergency' })] });
    expect(s03(c, t)?.text).toBe('Vừa nhận 15 triệu. Chuyển 10% (1,5tr) vào Quỹ khẩn cấp?');
    expect(s03({ ...c, goals: [] }, t)?.actions[0]).toMatchObject({ type: 'create-goal', initialSave: 1_500_000 });
    expect(s03(c, { ...t, amount: 7_000_000 })).toBeNull();
  });

  it('ưu tiên: lỗi nhập (W-03) trước vượt hạn mức ngày (W-05); tắt W-03 thì hiện W-05', () => {
    const history = ['2026-10-20', '2026-10-22', '2026-10-24', '2026-10-26', '2026-10-28'].map((d) =>
      tx({ amount: 45_000, date: d }),
    );
    const t = tx({ amount: 400_000, date: '2026-11-01' });
    const c = ctx({ today: '2026-11-01', plans: [nov6m], txs: [...history, t] });
    expect(afterTxInsight(c, t)?.ruleId).toBe('W-03');
    expect(afterTxInsight({ ...c, settings: { ...c.settings, mutedRules: ['W-03'] } }, t)?.ruleId).toBe('W-05');
  });

  it('không lặp cùng quy tắc + đối tượng trong 24 giờ', () => {
    const t = tx({ amount: 100_000, date: '2026-11-09' });
    const c = ctx({ today: '2026-11-10', plans: [nov6m], txs: [tx({ amount: 2_900_000, date: '2026-11-05' }), t] });
    const at = (hoursAgo: number) => ({ ...c, logs: [log('W-01', '2026-11', c.now - hoursAgo * HOUR)] });
    expect(afterTxInsight(at(23), t)).toBeNull();
    expect(afterTxInsight(at(25), t)?.ruleId).toBe('W-01');
  });
});

describe('quy tắc khi mở app', () => {
  it('W-08: ≥ 7 ngày chưa sao lưu, chỉ khi đã có dữ liệu', () => {
    const c = ctx({ today: '2026-11-10', txs: [tx({ amount: 1, date: '2026-11-01' })] });
    const never = { ...c, settings: { ...c.settings, lastBackupAt: undefined } };
    expect(w08(never)?.text).toBe('Đã 40 ngày dùng app mà chưa sao lưu lần nào');
    const old = { ...c, settings: { ...c.settings, lastBackupAt: c.now - 8 * 24 * HOUR } };
    expect(w08(old)?.text).toBe('Đã 8 ngày chưa sao lưu dữ liệu');
    expect(w08(c)).toBeNull();
    expect(w08({ ...never, txs: [], firstDate: null })).toBeNull();
  });

  it('W-04: hóa đơn còn ≤ 3 ngày, chưa trả', () => {
    const p = plan({ month: '2026-11', fixedItems: [{ id: 'power', name: 'Tiền điện', amount: 600_000, dueDay: 13, categoryId: 'hoa-don' }] });
    const c = ctx({ today: '2026-11-10', plans: [p] });
    expect(w04(c)[0]?.text).toBe('Tiền điện khoảng 600k đến hạn thứ Sáu');
    expect(w04({ ...c, today: '2026-11-09' })).toEqual([]);
    expect(w04({ ...c, today: '2026-11-15' })[0]?.text).toBe('Tiền điện khoảng 600k đã quá hạn 2 ngày');
    const paid = tx({ amount: 620_000, date: '2026-11-10', fixedItemId: 'power', categoryId: 'hoa-don' });
    expect(w04({ ...c, txs: [paid] })).toEqual([]);
    // Quyết định 1: trả một phần thì vẫn nhắc, nói số còn lại; nút mở màn Ghi điền sẵn số còn lại.
    const part = tx({ amount: 200_000, date: '2026-11-10', fixedItemId: 'power', categoryId: 'hoa-don' });
    expect(w04({ ...c, txs: [part] })[0]).toMatchObject({
      text: 'Tiền điện còn 400k đến hạn thứ Sáu',
      actions: [{ type: 'pay-bill', label: 'Trả tiếp', month: '2026-11', fixedItemId: 'power', amount: 400_000 }],
    });
    expect(w04({ ...c, txs: [part], plans: [{ ...p, settledFixedIds: ['power'] }] })).toEqual([]);
  });

  it('W-10: tới ngày nhận thu nhập dự kiến mà chưa ghi đã nhận', () => {
    const p = plan({ month: '2026-11', expectedIncome: 15_000_000, incomeDay: 10, incomeWalletId: 'bank' });
    const c = ctx({ today: '2026-11-10', plans: [p] });
    expect(w10(c)).toMatchObject({
      text: 'Hôm nay là ngày nhận thu nhập dự kiến 15tr',
      actions: [{ type: 'receive-income', label: 'Đã nhận', month: '2026-11' }],
    });
    expect(w10(c)?.why).toContain('vào Ngân hàng');
    expect(w10({ ...c, today: '2026-11-12' })?.text).toBe('Thu nhập dự kiến 15tr (ngày 10/11) chưa ghi đã nhận');
    expect(w10({ ...c, today: '2026-11-09' })).toBeNull(); // chưa tới ngày
    const got = tx({ kind: 'income', amount: 14_000_000, date: '2026-11-10', categoryId: 'luong', incomeMonth: '2026-11' });
    expect(w10({ ...c, txs: [got] })).toBeNull();
    // Đã gõ tay khoản lương ≥ 80% dự kiến thì thôi nhắc.
    expect(w10({ ...c, txs: [tx({ kind: 'income', amount: 12_000_000, date: '2026-11-10', categoryId: 'luong' })] })).toBeNull();
    expect(w10({ ...c, plans: [{ ...p, incomeDay: undefined }] })).toBeNull(); // chưa đặt ngày
  });

  it('W-10, W-09: bắt đầu dùng sau ngày nhận thì số dư nhập lúc đầu đã gồm khoản thu, không nhắc', () => {
    const p = plan({ month: '2026-12', expectedIncome: 15_000_000, incomeDay: 5 });
    const late = (today: string) => {
      const c = ctx({ today, plans: [p] });
      return { ...c, settings: { ...c.settings, installedAt: new Date('2026-12-10T08:00:00').getTime() } };
    };
    expect(w10(late('2026-12-10'))).toBeNull();
    expect(w10(late('2026-12-20'))).toBeNull();
    expect(w09(late('2026-12-26'))).toBeNull();
    // Cài đúng ngày nhận: vẫn nhắc, kèm lời dặn nếu số dư đã gồm khoản này.
    const same = ctx({ today: '2026-12-05', plans: [p] });
    const c = { ...same, settings: { ...same.settings, installedAt: new Date('2026-12-05T08:00:00').getTime() } };
    expect(w10(c)?.why).toContain('chỉ cần Đóng');
  });

  it('W-06: khoản vay quá hạn', () => {
    const c = ctx({
      today: '2026-11-10',
      debts: [{ id: 'd', person: 'Minh', direction: 'lent', dueDate: '2026-11-07', note: '', createdAt: 1 }],
      txs: [tx({ kind: 'lend', amount: 500_000, date: '2026-11-01', debtId: 'd' })],
    });
    expect(w06(c)[0]?.text).toBe('Minh hẹn trả 500k từ 3 ngày trước');
  });

  it('W-07: 2 ngày liền không ghi; ngày đánh dấu không tiêu không tính là thiếu', () => {
    const c = ctx({ today: '2026-11-10', txs: [tx({ amount: 1, date: '2026-11-07' })] });
    expect(w07(c)?.text).toBe('2 ngày chưa ghi gì, ghi bù nhanh?');
    expect(w07(c)?.actions[0]).toMatchObject({ type: 'backfill', date: '2026-11-08' });
    expect(w07({ ...c, dayMarks: [{ date: '2026-11-09', noSpend: true }] })).toBeNull();
    expect(w07({ ...c, dayMarks: [{ date: '2026-11-08', noSpend: true }] })).toBeNull();
  });

  it('W-09: từ ngày 25 thu < 80% dự kiến', () => {
    const p = plan({ month: '2026-11', expectedIncome: 15_000_000 });
    const income = (amount: number) => [tx({ kind: 'income', amount, date: '2026-11-05', categoryId: 'luong' })];
    const c = ctx({ today: '2026-11-25', plans: [p], txs: income(11_950_000) });
    expect(w09(c)?.text).toBe('Thu tháng này đang thấp hơn kế hoạch 20%');
    expect(w09({ ...c, today: '2026-11-24' })).toBeNull();
    expect(w09({ ...c, txs: income(12_000_000) })).toBeNull();
  });

  it('N-13: Chủ nhật xem tuần này, thứ Hai xem lại tuần vừa qua (cùng đối tượng)', () => {
    const txs = [tx({ amount: 100_000, date: '2026-11-16' }), tx({ amount: 200_000, date: '2026-11-24' })];
    const sunday = n13(ctx({ today: '2026-11-29', txs }));
    expect(sunday?.text).toBe('Tuần 23/11–29/11: chi 200k, nhiều hơn tuần trước 100% · ghi 1/7 ngày');
    expect(n13(ctx({ today: '2026-11-30', txs }))?.subject).toBe(sunday?.subject);
  });

  it('N-13 so với kế hoạch tuần: tuần có tiền nhà thì nêu riêng phần linh hoạt (M-21)', () => {
    const txs = [
      tx({ amount: 5_000_000, date: '2026-11-23', categoryId: 'hoa-don', fixedItemId: 'nha' }),
      tx({ amount: 1_000_000, date: '2026-11-24', categoryId: 'an-uong' }),
    ];
    // Tiền để tiêu 6tr như nov6m, tiền nhà nằm trong kế hoạch.
    const p = plan({ month: '2026-11', expectedIncome: 11_000_000, fixedItems: [{ id: 'nha', name: 'Nhà', amount: 5_000_000, dueDay: 23, categoryId: 'hoa-don' }] });
    const settings = { ...ctx({ today: '2026-11-29' }).settings, installedAt: new Date('2026-11-20T08:00:00').getTime() };
    expect(n13(ctx({ today: '2026-11-29', txs, plans: [p], settings }))?.text).toBe(
      'Tuần 23/11–29/11: chi 6tr, trong đó linh hoạt 1tr, kế hoạch khoảng 1,4tr · ghi 2/7 ngày',
    );
    // Không có khoản cố định: câu như cũ.
    expect(n13(ctx({ today: '2026-11-29', txs: txs.slice(1), plans: [p], settings }))?.text).toBe('Tuần 23/11–29/11: chi 1tr, kế hoạch khoảng 1,4tr · ghi 1/7 ngày');
  });

  it('N-13: tuần trước bị cắt bởi ngày cài (thứ Sáu 20/11) thì không so, như trang Tuần', () => {
    const txs = [tx({ amount: 50_000, date: '2026-11-21' }), tx({ amount: 400_000, date: '2026-11-24' })];
    const settings = { ...ctx({ today: '2026-11-30' }).settings, installedAt: new Date('2026-11-20T08:00:00').getTime() };
    const r = n13(ctx({ today: '2026-11-30', txs, settings }));
    expect(r?.text).toBe('Tuần 23/11–29/11: chi 400k · ghi 1/7 ngày');
    expect(r?.why).toBe('Chưa ghi trọn tuần trước nên chưa so sánh.');
  });

  it('N-13: chưa đủ 3 tuần tính tới hết tuần thì so với kế hoạch, như trang Tuần (cài 10/11, mở 2/12)', () => {
    const txs = [tx({ amount: 300_000, date: '2026-11-17' }), tx({ amount: 400_000, date: '2026-11-24' })];
    const p = plan({ month: '2026-11', expectedIncome: 9_000_000 });
    const settings = { ...ctx({ today: '2026-12-02' }).settings, installedAt: new Date('2026-11-10T08:00:00').getTime() };
    expect(n13(ctx({ today: '2026-12-02', txs, plans: [p], settings }))?.text).toBe('Tuần 23/11–29/11: chi 400k, kế hoạch khoảng 2,1tr · ghi 1/7 ngày');
  });

  it('S-04 và S-09: ngày cuối tháng còn tiền linh hoạt', () => {
    const c = ctx({ today: '2026-11-30', plans: [nov6m], txs: [tx({ amount: 4_800_000, date: '2026-11-20' })] });
    expect(s09(c)?.text).toBe('Số dư 1,2tr sẽ được cộng vào tháng 12');
    const withGoal = { ...c, goals: [goal({ id: 'tet', name: 'Quỹ Tết', template: 'tet', deadline: '2027-02-06' })] };
    expect(s04(withGoal)?.text).toBe('Tháng này dư 1,2 triệu. Chuyển 1,2tr vào Quỹ Tết?');
    expect(s09(withGoal)).toBeNull();
    expect(s04({ ...withGoal, today: '2026-11-29' })).toBeNull();
  });

  it('S-04 gồm phần tiết kiệm kế hoạch chưa góp, để tiền dư không bị dời sang tháng sau lần nữa', () => {
    const p = plan({ month: '2026-11', expectedIncome: 8_000_000, savingTarget: 2_000_000 });
    const c = ctx({
      today: '2026-11-30',
      plans: [p],
      goals: [goal({ id: 'tet', name: 'Quỹ Tết', template: 'tet' })],
      txs: [tx({ amount: 4_800_000, date: '2026-11-20' })],
    });
    expect(s04(c)?.actions[0]).toMatchObject({ amount: 3_200_000 });
  });

  it('S-05: đầu tháng so với tháng trước', () => {
    const txs = [
      tx({ amount: 1_000_000, date: '2026-11-10', categoryId: 'di-lai' }),
      tx({ amount: 820_000, date: '2026-12-10', categoryId: 'di-lai' }),
    ];
    expect(s05(ctx({ today: '2027-01-02', txs }))?.text).toBe('Tháng 12 chi Đi lại ít hơn 18% so với tháng 11');
    expect(s05(ctx({ today: '2027-01-09', txs }))).toBeNull();
  });

  it('S-05: tháng trước nữa bị cắt bởi ngày cài (27/10) thì không so với nó, so với kế hoạch', () => {
    const txs = [tx({ amount: 300_000, date: '2026-10-28' }), tx({ amount: 4_000_000, date: '2026-11-10' })];
    const settings = { ...ctx({ today: '2026-12-02' }).settings, installedAt: new Date('2026-10-27T08:00:00').getTime() };
    expect(s05(ctx({ today: '2026-12-02', txs, settings }))).toBeNull();
    const r = s05(ctx({ today: '2026-12-02', txs, settings, plans: [nov6m] }));
    expect(r?.text).toBe('Tháng 11 chi linh hoạt 4tr, thấp hơn kế hoạch 33%');
    expect(r?.why).toBe('Chưa ghi trọn tháng 10 nên so với tiền linh hoạt kế hoạch: 6.000.000 ₫.');
  });

  it('S-07: quỹ khẩn cấp dưới 3 tháng chi cố định', () => {
    const p = plan({ month: '2026-11', fixedItems: [{ id: 'f', name: 'Nhà', amount: 5_600_000, dueDay: 5, categoryId: 'hoa-don' }] });
    const g = goal({ id: 'e', name: 'Quỹ khẩn cấp', template: 'emergency' });
    const c = ctx({ today: '2026-11-10', plans: [p], goals: [g], txs: [tx({ kind: 'save', amount: 6_720_000, date: '2026-11-02', goalId: 'e' })] });
    expect(s07(c)?.text).toBe('Quỹ khẩn cấp đủ dùng 1,2 tháng, mục tiêu là 3–6 tháng');
    expect(s07({ ...c, goals: [] })?.actions[0]).toMatchObject({ type: 'create-goal', target: 16_800_000 });
  });

  it('S-01: khoản nhỏ lặp ≥ 8 lần trong tháng', () => {
    const txs = Array.from({ length: 22 }, (_, i) => tx({ amount: 30_000, date: `2026-11-${String(i + 1).padStart(2, '0')}`, note: 'Cà phê', categoryId: 'ca-phe' }));
    expect(s01(ctx({ today: '2026-11-25', txs }))?.text).toBe('Cà phê 22 lần = 660k/tháng, khoảng 7,9 triệu/năm');
  });

  it('tối đa 1 thẻ mỗi lần mở app, theo ưu tiên, bỏ thẻ đã hiện trong 24 giờ', () => {
    const c = ctx({
      today: '2026-11-10',
      txs: [tx({ amount: 1, date: '2026-11-07' })],
      settings: { ...ctx({ today: '2026-11-10' }).settings, lastBackupAt: undefined },
    });
    expect(openInsight(c)?.ruleId).toBe('W-08');
    const shown = { ...c, logs: [log('W-08', 'backup', c.now - HOUR)] };
    expect(openInsight(shown)?.ruleId).toBe('W-07');
    expect(pick([], c)).toBeNull();
  });
});

describe('D-63: thông điệp mới không thay thông điệp đang chờ quan trọng hơn', () => {
  it('lỗi nhập (W-03) không bị vượt hạn mức hôm nay (W-05) thay; ngược lại thì thay', () => {
    expect(outranks('W-03', 'W-05')).toBe(true);
    expect(outranks('W-05', 'W-03')).toBe(false);
  });
  it('cùng mức ưu tiên thì thông điệp mới thay', () => {
    expect(outranks('W-05', 'W-05')).toBe(false);
    expect(outranks('W-04', 'W-10')).toBe(false);
  });
  it('gợi ý (S-…) không thay cảnh báo (W-…) đang chờ', () => {
    expect(outranks('W-01', 'S-08')).toBe(true);
    expect(outranks('S-08', 'W-01')).toBe(false);
  });
});
