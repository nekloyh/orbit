/**
 * v0.16.3 mục 11: chống lệch. Lịch sử và ngày cài ngẫu nhiên, rồi kiểm trên cùng dữ liệu rằng thẻ nhắc và trang báo cáo
 * nói cùng một điều, và chi linh hoạt của tháng ghép đúng từ chi linh hoạt từng ngày.
 * Trang Tuần, trang Tháng được dựng bằng đúng các hàm ReportPages gọi (weeklyReview + weekCompare; monthSummary +
 * prevPeriodUsable), với ngày bắt đầu dùng tính như ở đó (ngày cài hoặc khoản sớm nhất).
 */
import { describe, expect, it } from 'vitest';
import { computeBudget, fixedIdsOf, fixedOverOf, flexSpentOf, savedOverOf } from './budget';
import { calendarMonth } from './calendar';
import { addDays, addMonths, dayOf, daysInMonth, formatMonthShort, monthOf, monthStart, weekStart, weekday } from './dates';
import { DEFAULT_CATEGORIES } from './defaults';
import { n13, s05 } from './insights/onOpen';
import type { InsightContext } from './insights/types';
import { insightWindowStart, sliceForInsights } from './insights/window';
import { linkedSumsOf } from './ledgers';
import { formatCompact } from './money';
import { flexSpendIn, monthSummary, prevPeriodUsable, weekCompare, weeklyReview } from './summary';
import { plan, tx } from './testing';
import type { MonthPlan, Transaction } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const CATS = ['an-uong', 'di-lai', 'mua-sam', 'hoa-don'];

interface World {
  txs: Transaction[];
  plans: MonthPlan[];
  installed: string;
  today: string;
}

function world(seed: number): World {
  const r = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T,>(xs: readonly T[]) => xs[int(0, xs.length - 1)]!;
  const chance = (p: number) => r() < p;
  const day = (from: string, to: string) => addDays(from, int(0, Math.max(0, (Date.parse(to) - Date.parse(from)) / 86_400_000)));
  // Ngày cài từ cuối tháng 8 tới cuối tháng 11; hôm nay từ ngày cài tới đầu tháng 1.
  const installed = day('2026-08-25', '2026-11-28');
  const today = day(installed, '2027-01-07');
  // Kế hoạch: có hay không, có tiền nhà và tiền điện hay không, đôi khi đã chốt "Đủ rồi".
  const plans = MONTHS.filter(() => chance(0.75)).map((month) =>
    plan({
      month,
      expectedIncome: pick([0, 6_000_000, 12_000_000, 20_000_000]),
      fixedItems: chance(0.7)
        ? [
            { id: 'rent', name: 'Tiền nhà', amount: 4_000_000, dueDay: 5, categoryId: 'hoa-don' },
            { id: 'power', name: 'Tiền điện', amount: 500_000, dueDay: 15, categoryId: 'hoa-don' },
          ]
        : [],
      savingTarget: pick([0, 1_000_000]),
      ...(chance(0.2) ? { settledFixedIds: ['rent'] } : {}),
    }),
  );
  // Giao dịch từ trước ngày cài (ghi bù) tới hôm nay.
  const first = chance(0.3) ? addDays(installed, -int(1, 40)) : installed;
  const txs: Transaction[] = [];
  for (let i = int(0, 160); i > 0; i--) {
    const date = day(first, today);
    const k = int(0, 99);
    if (k < 60) txs.push(tx({ amount: int(1, 300) * 1000, date, categoryId: pick(CATS) }));
    else if (k < 68) txs.push(tx({ kind: 'refund', amount: int(1, 100) * 1000, date, categoryId: pick(CATS) }));
    // Trả khoản cố định: đủ, thiếu, vượt; đôi khi gắn khoản đã bỏ khỏi kế hoạch.
    else if (k < 78) txs.push(tx({ amount: pick([4_000_000, 2_500_000, 4_600_000, 500_000, 300_000]), date, categoryId: 'hoa-don', fixedItemId: pick(['rent', 'power', 'gym']) }));
    else if (k < 82) txs.push(tx({ kind: 'refund', amount: pick([500_000, 4_000_000]), date, categoryId: 'hoa-don', fixedItemId: pick(['rent', 'power']) }));
    else if (k < 87) txs.push(tx({ amount: int(1, 30) * 100_000, date, goalId: 'quy', categoryId: pick(CATS) }));
    else if (k < 93) txs.push(tx({ kind: 'save', amount: int(1, 20) * 100_000, date, goalId: 'quy', categoryId: null }));
    else if (k < 97) txs.push(tx({ kind: 'income', amount: int(1, 15) * 1_000_000, date, categoryId: 'luong' }));
    else txs.push(tx({ kind: 'lend', amount: int(1, 10) * 100_000, date, categoryId: null }));
  }
  return { txs, plans, installed, today };
}

function ctxOf(w: World): InsightContext {
  return {
    now: new Date(`${w.today}T12:00:00`).getTime(),
    today: w.today,
    // Như loadInsightContext: chỉ giao dịch gần đây, ngày sớm nhất lấy từ cả lịch sử.
    txs: sliceForInsights(w.txs, insightWindowStart(w.today)),
    linked: linkedSumsOf(w.txs),
    firstDate: w.txs.reduce<string | null>((m, t) => (m === null || t.date < m ? t.date : m), null),
    plans: w.plans,
    categories: DEFAULT_CATEGORIES,
    goals: [],
    debts: [],
    quickAdds: [],
    recurrings: [],
    dayMarks: [],
    settings: { id: 'app', installedAt: new Date(`${w.installed}T08:00:00`).getTime(), mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 1, lastBackupAt: Date.now() },
    logs: [],
  };
}

/** Ngày bắt đầu dùng như ReportPages: ngày cài, hoặc khoản sớm nhất nếu sớm hơn. */
const startOf = (w: World) => w.txs.reduce((m, t) => (t.date < m ? t.date : m), w.installed);

const SEEDS = 3000;

describe('v0.16.3 chống lệch: thẻ và trang nói cùng một điều', () => {
  it('(a) N-13 và trang Tuần: cùng so với kế hoạch, với tuần trước hay không so; cùng số', () => {
    let compared = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const w = world(seed);
      const card = n13(ctxOf(w));
      if (!card) continue;
      const ws = weekday(w.today) === 0 ? weekStart(w.today) : addDays(weekStart(w.today), -7);
      const page = w.txs.filter((t) => t.date >= addDays(ws, -112) && t.date <= addDays(ws, 6));
      const r = weeklyReview(ws, page, [], w.plans, startOf(w));
      const cmp = weekCompare(r);
      const why = `seed ${seed}: ${card.text}`;
      expect(card.text.includes('kế hoạch khoảng'), why).toBe(cmp.by === 'plan');
      expect(card.text.includes('tuần trước'), why).toBe(cmp.by === 'prev');
      if (cmp.by === 'plan') {
        compared++;
        expect(card.text, why).toContain(`kế hoạch khoảng ${formatCompact(cmp.plan)}`);
        if (r.flexExpense !== r.expense) expect(card.text, why).toContain(`linh hoạt ${formatCompact(r.flexExpense)}`);
      }
      if (cmp.by === 'prev') {
        compared++;
        const same = Math.round(cmp.change * 100) === 0;
        expect(card.text.includes('bằng tuần trước'), why).toBe(same);
        if (!same) expect(card.text.includes('nhiều hơn tuần trước'), why).toBe(cmp.change > 0);
      }
      if (cmp.by === 'none' && cmp.reason === 'cut') expect(card.why, why).toBe('Chưa ghi trọn tuần trước nên chưa so sánh.');
    }
    // Đủ ca có so sánh để phép kiểm có nghĩa.
    expect(compared).toBeGreaterThan(200);
  });

  it('(b) S-05 và trang Tháng: cùng có so với tháng trước hay không; cùng vượt hay không', () => {
    let compared = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const w = world(seed);
      if (dayOf(w.today) > 7) continue;
      const card = s05(ctxOf(w));
      const prev = addMonths(monthOf(w.today), -1);
      const prev2 = addMonths(prev, -1);
      const p = w.plans.find((x) => x.month === prev);
      const page = w.txs.filter((t) => t.date >= monthStart(prev2) && t.date <= addDays(monthStart(monthOf(w.today)), -1));
      const s = monthSummary(prev, page, p, w.today);
      // Trang Tháng: "So với tháng trước" có câu so sánh khi tháng trước có chi và ghi trọn.
      const pageCompares = s.expenseChange !== null && prevPeriodUsable(s.prevExpense, monthStart(prev2), startOf(w));
      const why = `seed ${seed}: ${card?.text}`;
      if (s.expense > 0 && pageCompares) expect(card, why).not.toBeNull();
      if (!card) continue;
      compared++;
      const cardCompares = card.text.includes(formatMonthShort(prev2));
      expect(cardCompares, why).toBe(pageCompares);
      // So tổng: cùng chiều với trang Tháng.
      if (cardCompares && card.text.includes(`hơn ${formatMonthShort(prev2)}`)) expect(card.text.includes(', ít hơn'), why).toBe(s.expenseChange! < 0);
      // So với kế hoạch: "cao hơn" đúng khi trang Tháng tô thanh chi linh hoạt màu vượt.
      if (!cardCompares) expect(card.text.includes('cao hơn kế hoạch'), why).toBe(s.flexSpent! > s.flexMonth!);
    }
    expect(compared).toBeGreaterThan(100);
  });

  it('(c) chi linh hoạt của tháng = tổng chi linh hoạt từng ngày + phần khoản cố định + góp vượt; lịch tô theo cùng số', () => {
    for (let seed = 1; seed <= SEEDS; seed += 3) {
      const w = world(seed);
      const ids = fixedIdsOf(w.plans);
      for (const p of w.plans) {
        const closed = p.month < monthOf(w.today);
        let days = 0;
        for (let d = 1; d <= daysInMonth(p.month); d++) {
          const date = `${p.month}-${String(d).padStart(2, '0')}`;
          days += flexSpendIn(w.txs, date, date, ids);
        }
        const why = `seed ${seed} ${p.month}`;
        expect(flexSpentOf(p, w.txs, closed), why).toBe(days + fixedOverOf(p, w.txs, closed) + savedOverOf(p, w.txs));
        // Tháng và tuần cũng ghép được: tổng các tuần (cắt theo tháng) bằng tổng các ngày.
        let weeks = 0;
        for (let from = monthStart(p.month); monthOf(from) === p.month; from = addDays(from, 7)) {
          const to = addDays(from, 6);
          weeks += flexSpendIn(w.txs, from, monthOf(to) === p.month ? to : addDays(monthStart(addMonths(p.month, 1)), -1), ids);
        }
        expect(weeks, why).toBe(days);
        // computeBudget (Tổng quan, Tổng kết) dùng đúng phép tính này.
        expect(computeBudget(p, w.txs, w.today).flexSpent, why).toBe(flexSpentOf(p, w.txs, closed));
        // Ô lịch: chi linh hoạt của ngày (không âm), cùng luật.
        const cal = calendarMonth(w.txs, p.month, w.today, { flexMonth: 1, fixedIds: new Set(p.fixedItems.map((f) => f.id)), billDates: new Set() });
        for (const c of cal.cells) expect(c.flex, `${why} ${c.date}`).toBe(Math.max(0, flexSpendIn(w.txs, c.date, c.date, ids)));
      }
    }
  });
});
