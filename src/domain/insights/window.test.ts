/**
 * Test vi sai cho ngữ cảnh nhận xét nạp theo khoảng ngày (v0.15): với lịch sử sinh ngẫu nhiên có hạt giống, mọi quy tắc
 * phải cho đúng cùng kết quả giữa ngữ cảnh đủ lịch sử (mọi giao dịch, tổng quỹ / khoản vay tính từ chúng) và ngữ cảnh đã
 * cắt (giao dịch của sliceForInsights, tổng quỹ / khoản vay tính từ CẢ lịch sử như ledgerSums giữ sẵn). Các test "lưới
 * bắt được" ở cuối chứng minh test này đủ nhạy: cắt ngắn hơn một tháng, tính tổng quỹ / khoản vay chỉ từ phần đã cắt, bỏ
 * mốc quanh ngày của giao dịch, hay không dùng firstDate đều làm lộ chỗ lệch.
 */
import { describe, expect, it } from 'vitest';
import { addDays, addMonths, dateInMonth, dayOf, diffDays, monthEnd, monthOf, monthStart, toISODate } from '../dates';
import { DEFAULT_CATEGORIES } from '../defaults';
import { type LinkedSums, linkedSumsOf } from '../ledgers';
import type { DayMark, Debt, Goal, MonthPlan, QuickAdd, Recurring, Settings, Transaction, TxKind } from '../types';
import { AFTER_TX_RULES, ON_OPEN_RULES } from './engine';
import { historyDays } from './helpers';
import type { InsightContext, RuleResult } from './types';
import { insightWindowStart, sliceForInsights } from './window';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const ts = (date: string) => new Date(`${date}T08:00:00`).getTime();

interface World {
  seed: number;
  start: string;
  end: string;
  /** Sắp theo khóa chính (id) như db.transactions.toArray(). */
  txs: Transaction[];
  plans: MonthPlan[];
  goals: Goal[];
  debts: Debt[];
  quickAdds: QuickAdd[];
  recurrings: Recurring[];
  dayMarks: DayMark[];
  settings: Settings;
  rand: () => number;
  newId: () => string;
}

const byId = (a: Transaction, b: Transaction) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const EXPENSE_CATS = DEFAULT_CATEGORIES.slice(0, 10).map((c) => c.id);

function genWorld(seed: number): World {
  const r = mulberry32(seed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  let counter = 0;
  // Khóa ngẫu nhiên để thứ tự khóa chính không trùng thứ tự ngày: quy tắc dùng find/sort ổn định sẽ lộ nếu thứ tự lệch.
  const newId = () => `${Math.floor(r() * 0xffffff).toString(16).padStart(6, '0')}-${counter++}`;

  const nMonths = int(14, 30);
  const endMonth = addMonths('2026-12', -int(0, 10));
  const startMonth = addMonths(endMonth, -(nMonths - 1));
  const start = monthStart(startMonth);
  const end = monthEnd(endMonth);
  const txs: Transaction[] = [];
  let seq = 0;
  const add = (p: Partial<Transaction> & Pick<Transaction, 'amount' | 'date' | 'kind'>) => {
    seq += 1;
    const t: Transaction = {
      id: newId(),
      categoryId: null,
      walletId: pick(['cash', 'bank', 'ewallet']),
      note: '',
      createdAt: seq,
      updatedAt: seq,
      ...p,
    };
    txs.push(t);
    return t;
  };

  // Quỹ.
  const goals: Goal[] = [];
  if (r() < 0.6) {
    const n = int(1, 3);
    for (let i = 0; i < n; i++) {
      const template = pick(['emergency', 'tet', undefined, 'emergency'] as const);
      goals.push({
        id: `g${i}`,
        name: template === 'tet' ? 'Quỹ Tết' : template === 'emergency' ? 'Quỹ khẩn cấp' : `Quỹ ${i}`,
        target: pick([6_000_000, 20_000_000, 50_000_000]),
        ...(template === 'tet' ? { deadline: pick(['2026-02-17', '2027-02-06']) } : {}),
        archived: r() < 0.15,
        ...(template ? { template } : {}),
        createdAt: i,
      });
    }
  }

  // Khoản vay: thường tạo ở nửa đầu lịch sử (cũ hơn khoảng nạp), trả dần về sau.
  const debts: Debt[] = [];
  const nDebts = r() < 0.35 ? 0 : int(1, 4);
  for (let i = 0; i < nDebts; i++) {
    const created = addDays(start, int(0, Math.floor(diffDays(end, start) * 0.6)));
    const direction = r() < 0.5 ? 'lent' : 'borrowed';
    const debt: Debt = {
      id: `d${i}`,
      person: pick(['Minh', 'Lan', 'Hùng', 'Trang']),
      direction,
      note: '',
      createdAt: i,
      ...(r() < 0.8 ? { dueDate: addDays(created, int(20, 400)) } : {}),
    };
    debts.push(debt);
    const principal = pick([500_000, 2_000_000, 5_000_000]);
    add({ kind: direction === 'lent' ? 'lend' : 'borrow', amount: principal, date: created, debtId: debt.id });
    let left = principal;
    const nPay = int(0, 3);
    for (let k = 0; k < nPay && left > 0; k++) {
      const amount = r() < 0.3 ? left : Math.min(left, pick([200_000, 500_000, 1_000_000]));
      left -= amount;
      add({
        kind: direction === 'lent' ? 'collect' : 'repay',
        amount,
        date: addDays(created, int(5, 500)),
        debtId: debt.id,
      });
    }
  }

  // Kế hoạch tháng.
  const plans: MonthPlan[] = [];
  for (let m = startMonth; m <= endMonth; m = addMonths(m, 1)) {
    if (r() < 0.15) continue;
    const expectedIncome = pick([0, 8_000_000, 12_000_000, 15_000_000, 15_000_000]);
    const fixedItems = [{ id: 'rent', name: 'Tiền nhà', amount: 4_000_000, dueDay: pick([1, 5, 10, 31]), categoryId: 'hoa-don' }];
    if (r() < 0.5) fixedItems.push({ id: 'net', name: 'Internet', amount: 250_000, dueDay: int(1, 28), categoryId: 'hoa-don' });
    const categoryLimits: Record<string, number> = {};
    if (r() < 0.8) {
      categoryLimits['an-uong'] = pick([1_500_000, 2_500_000, 4_000_000]);
      categoryLimits['ca-phe'] = pick([300_000, 600_000, 1_000_000]);
      if (r() < 0.6) categoryLimits['giai-tri'] = pick([300_000, 800_000]);
      if (r() < 0.6) categoryLimits['mua-sam'] = pick([1_000_000, 3_000_000]);
    }
    plans.push({
      month: m,
      expectedIncome,
      ...(r() < 0.8 ? { incomeDay: pick([1, 5, 10, 25, 31]) } : {}),
      ...(r() < 0.3 ? { incomeWalletId: 'cash' } : {}),
      fixedItems: r() < 0.15 ? [] : fixedItems,
      savingTarget: pick([0, 1_000_000, 2_000_000]),
      categoryLimits,
      carryOver: r() < 0.3 ? pick([200_000, 1_000_000]) : 0,
    });
  }
  const planOf = (m: string) => plans.find((p) => p.month === m);

  const recurrings: Recurring[] = [];
  if (r() < 0.3) {
    recurrings.push({
      id: 'r-netflix',
      template: { kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' },
      rule: 'monthly',
      dayOfMonth: 12,
      nextDate: end,
      active: r() < 0.7,
    });
  }
  const quickAdds: QuickAdd[] = r() < 0.3 ? [{ id: 'q1', label: 'Cà phê 45k', amount: 45_000, categoryId: 'ca-phe', note: 'cà phê', order: 0 }] : [];

  // Giao dịch hằng ngày.
  const dayMarks: DayMark[] = [];
  let gap = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const m = monthOf(d);
    const plan = planOf(m);
    if (gap === 0 && r() < 0.03) gap = int(2, 6);
    const skip = gap > 0 || r() < 0.2;
    if (gap > 0) gap -= 1;
    if (skip) {
      if (r() < 0.3) dayMarks.push({ date: d, noSpend: true });
    } else {
      if (r() < 0.45) add({ kind: 'expense', amount: r() < 0.8 ? 45_000 : 30_000, date: d, categoryId: 'ca-phe', note: pick(['cà phê', 'Cà phê', 'cà phê ']) });
      if (r() < 0.35) add({ kind: 'expense', amount: 35_000, date: d, categoryId: 'an-uong', note: 'cơm trưa' });
      if (r() < 0.25) add({ kind: 'expense', amount: 5_000, date: d, categoryId: 'di-lai', note: 'gửi xe' });
      if (r() < 0.2) add({ kind: 'expense', amount: 50_000, date: d, categoryId: 'an-uong', note: 'phở' });
      const n = int(0, 2);
      for (let i = 0; i < n; i++) {
        add({
          kind: 'expense',
          amount: int(2, 80) * 10_000,
          date: d,
          categoryId: r() < 0.05 ? null : pick(EXPENSE_CATS),
          note: r() < 0.5 ? '' : pick(['siêu thị', 'quà', 'thuốc', 'xăng', 'sách']),
        });
      }
      if (r() < 0.02) add({ kind: 'expense', amount: int(15, 50) * 100_000, date: d, categoryId: pick(['mua-sam', 'an-uong', 'suc-khoe']), note: 'lớn' });
      if (r() < 0.03) add({ kind: 'refund', amount: int(1, 20) * 10_000, date: d, categoryId: pick(EXPENSE_CATS), note: 'hoàn' });
      if (r() < 0.02) add({ kind: 'transfer', amount: 500_000, date: d, walletId: 'bank', toWalletId: 'cash' });
      if (r() < 0.04) add({ kind: 'income', amount: int(2, 30) * 100_000, date: d, categoryId: 'thu-nhap-phu', note: 'làm thêm' });
    }
    // Lương: theo ngày nhận của kế hoạch, có tháng trễ hoặc quên ghi.
    const payDay = dateInMonth(m, plan?.incomeDay ?? 5);
    if (d === addDays(payDay, 0) && r() < 0.8) {
      const late = r() < 0.3 ? int(1, 6) : 0;
      const date = addDays(d, late);
      const base = plan?.expectedIncome || 12_000_000;
      add({
        kind: 'income',
        amount: r() < 0.7 ? base : Math.round(base * (0.5 + r() * 0.3)),
        date,
        walletId: 'bank',
        categoryId: 'luong',
        note: 'lương',
        ...(r() < 0.5 && monthOf(date) === m ? { incomeMonth: m } : {}),
      });
    }
    // Khoản cố định.
    for (const f of plan?.fixedItems ?? []) {
      if (d !== dateInMonth(m, f.dueDay)) continue;
      if (r() < 0.25) continue;
      const date = addDays(d, r() < 0.3 ? -int(0, 4) : 0);
      add({ kind: 'expense', amount: r() < 0.8 ? f.amount : f.amount + 100_000, date, categoryId: f.categoryId, fixedItemId: f.id, note: f.name });
    }
    // Netflix hằng tháng (S-02), điện có recurringId.
    if (dayOf(d) === 12 && r() < 0.85) add({ kind: 'expense', amount: 260_000, date: d, categoryId: 'giai-tri', note: 'Netflix' });
    if (dayOf(d) === 20 && r() < 0.5) add({ kind: 'expense', amount: 600_000, date: d, categoryId: 'hoa-don', note: 'điện', recurringId: 'r-dien' });
    // Góp quỹ, chi từ quỹ.
    const open = goals.filter((g) => !g.archived);
    if (goals.length > 0 && dayOf(d) === 6 && r() < 0.6) add({ kind: 'save', amount: pick([500_000, 1_000_000, 2_000_000]), date: d, goalId: pick(goals).id });
    if (open.length > 0 && r() < 0.005) add({ kind: 'expense', amount: 700_000, date: d, goalId: pick(open).id, categoryId: 'mua-sam' });
  }

  // Một số lịch sử có quãng nghỉ dài (bỏ app rồi cài lại, khôi phục file sao lưu): không có giao dịch thường nào trong
  // 4–7 tháng, ngày cài nằm sau quãng nghỉ. Khi đó phần đã cắt có thể rỗng hoặc rất ngắn dù lịch sử dài.
  let installDate = r() < 0.5 ? start : addDays(start, int(40, diffDays(end, start) - 20));
  if (r() < 0.4) {
    const hiatusEnd = addDays(end, -int(20, 120));
    const hiatusStart = addDays(hiatusEnd, -int(120, 210));
    for (let i = txs.length - 1; i >= 0; i--) {
      const t = txs[i]!;
      if (t.date >= hiatusStart && t.date < hiatusEnd) txs.splice(i, 1);
    }
    for (let i = dayMarks.length - 1; i >= 0; i--) {
      if (dayMarks[i]!.date >= hiatusStart && dayMarks[i]!.date < hiatusEnd) dayMarks.splice(i, 1);
    }
    installDate = addDays(hiatusEnd, -int(0, 20));
  }
  const settings: Settings = {
    id: 'app',
    installedAt: ts(installDate),
    mutedRules: [],
    onboardingDone: true,
    lastKind: 'expense',
    schemaVersion: 4,
    ...(r() < 0.7 ? { lastBackupAt: ts(addDays(start, int(0, Math.min(diffDays(end, start), diffDays(installDate, start) + 30)))) } : {}),
  };
  return { seed, start, end, txs: txs.sort(byId), plans, goals, debts, quickAdds, recurrings, dayMarks, settings, rand: r, newId };
}

function firstDateOf(txs: Transaction[]): string | null {
  let first: string | null = null;
  for (const t of txs) if (first === null || t.date < first) first = t.date;
  return first;
}

function ctxOf(w: World, today: string, txs: Transaction[], firstDate: string | null, linked: LinkedSums = linkedSumsOf(txs)): InsightContext {
  return {
    now: new Date(`${today}T12:00:00`).getTime(),
    today,
    txs,
    linked,
    firstDate,
    plans: w.plans,
    categories: DEFAULT_CATEGORIES,
    goals: w.goals,
    debts: w.debts,
    quickAdds: w.quickAdds,
    recurrings: w.recurrings,
    dayMarks: w.dayMarks,
    settings: w.settings,
    logs: [],
  };
}

/** Cách cắt đang được kiểm; mặc định là đúng cách của loadInsightContext. Các biến thể sai dùng cho test "lưới bắt được". */
interface Variant {
  windowStart: (today: string) => string;
  slice: (txs: Transaction[], from: string) => Transaction[];
  useAround: boolean;
  /** Ngữ cảnh cắt lấy firstDate từ đâu: cả cơ sở dữ liệu (đúng) hay chỉ phần đã cắt (sai). */
  firstDateFromCut: boolean;
  /** Ngữ cảnh cắt lấy tổng quỹ / khoản vay từ đâu: cả lịch sử như ledgerSums (đúng) hay chỉ phần đã cắt (sai). */
  linkedFromCut: boolean;
}

const CORRECT: Variant = { windowStart: insightWindowStart, slice: sliceForInsights, useAround: true, firstDateFromCut: false, linkedFromCut: false };

type RuleFn = (ctx: InsightContext, t: Transaction) => RuleResult;
const ruleId = (fn: { name: string }) => fn.name.toUpperCase().replace(/^([A-Z])(\d)/, '$1-$2');

interface Outcome {
  hits: Record<string, number>;
  mismatches: { rule: string; seed: number; today: string; tDate?: string }[];
  checks: number;
}

const fired = (r: RuleResult) => r !== null && (!Array.isArray(r) || r.length > 0);

/** Lịch sử ứng với thời điểm `today`: đã ghi tới hôm nay, cộng vài khoản ghi trước cho mấy ngày tới. */
const visible = (w: World, today: string) => {
  const limit = addDays(today, 5);
  return w.txs.filter((t) => t.date <= limit);
};

function insertSorted(txs: Transaction[], t: Transaction): Transaction[] {
  let i = txs.findIndex((x) => x.id > t.id);
  if (i < 0) i = txs.length;
  return [...txs.slice(0, i), t, ...txs.slice(i)];
}

function run(worlds: World[], v: Variant): Outcome {
  const out: Outcome = { hits: {}, mismatches: [], checks: 0 };
  const compare = (rule: string, a: RuleResult, b: RuleResult, w: World, today: string, tDate?: string) => {
    out.checks += 1;
    if (fired(a)) out.hits[rule] = (out.hits[rule] ?? 0) + 1;
    if (JSON.stringify(a) !== JSON.stringify(b)) out.mismatches.push({ rule, seed: w.seed, today, ...(tDate ? { tDate } : {}) });
  };
  for (const w of worlds) {
    const r = mulberry32(w.seed * 7 + 1);
    let synth = 0;
    const synthId = () => `${Math.floor(r() * 0xffffff).toString(16).padStart(6, '0')}-s${synth++}`;
    for (let today = addDays(w.start, 1); today <= w.end; today = addDays(today, 1)) {
      // Lấy mẫu dày hơn ở những ngày quy tắc hay đổi kết quả: đầu, cuối tháng và mấy tuần đầu sau ngày cài.
      const isMonthEdge = dayOf(today) <= 7 || today === monthEnd(monthOf(today)) || dayOf(today) >= 25;
      const sinceInstall = diffDays(today, toInstall(w));
      const rate = sinceInstall >= 0 && sinceInstall < 30 ? 0.5 : isMonthEdge ? 0.2 : 0.08;
      if (r() > rate) continue;
      const full = visible(w, today);
      const firstDate = firstDateOf(full);
      const fullCtx = ctxOf(w, today, full, firstDate);

      // Quy tắc khi mở app.
      const cut = v.slice(full, v.windowStart(today));
      const cutCtx = ctxOf(w, today, cut, v.firstDateFromCut ? firstDateOf(cut) : firstDate, linkedSumsOf(v.linkedFromCut ? cut : full));
      for (const rule of ON_OPEN_RULES) compare(ruleId(rule), rule(fullCtx), rule(cutCtx), w, today);
      // historyDays phải đúng bằng cách tính cũ (quét cả lịch sử).
      let oldFirst = toInstall(w);
      for (const t of full) if (t.date < oldFirst) oldFirst = t.date;
      compare('historyDays', diffDays(today, oldFirst) as unknown as RuleResult, historyDays(cutCtx) as unknown as RuleResult, w, today);

      // Quy tắc sau giao dịch: khoản vừa ghi có thể ở hôm nay, tháng trước hay một ngày rất cũ.
      const candidates: Transaction[] = [];
      const todays = full.filter((t) => t.date === today);
      if (todays.length > 0) candidates.push(todays[Math.floor(r() * todays.length)]!);
      const plan = w.plans.find((p) => p.month === monthOf(today));
      const limited = plan ? Object.keys(plan.categoryLimits) : [];
      const cat = limited.length > 0 && r() < 0.7 ? limited[Math.floor(r() * limited.length)]! : EXPENSE_CATS[Math.floor(r() * EXPENSE_CATS.length)]!;
      candidates.push(mk(synthId(), 'expense', (2 + Math.floor(r() * 40)) * 50_000, today, cat, ''));
      if (plan && plan.expectedIncome > 0 && r() < 0.3) candidates.push(mk(synthId(), 'income', Math.round(plan.expectedIncome * 0.6), today, 'luong', 'lương'));
      const oldSpan = diffDays(today, w.start);
      if (oldSpan > 100) {
        const oldDay = addDays(w.start, Math.floor(r() * (oldSpan - 100)));
        const olds = full.filter((t) => t.date === oldDay);
        if (olds.length > 0) candidates.push(olds[Math.floor(r() * olds.length)]!);
        candidates.push(mk(synthId(), 'expense', 45_000, oldDay, 'ca-phe', 'cà phê'));
        candidates.push(mk(synthId(), 'expense', 260_000, dateInMonth(monthOf(oldDay), 12), 'giai-tri', 'Netflix'));
      }
      const prevDay = addDays(monthStart(monthOf(today)), -1 - Math.floor(r() * 20));
      candidates.push(mk(synthId(), 'expense', 35_000, prevDay, 'an-uong', 'cơm trưa'));

      for (const t of candidates) {
        const withT = full.includes(t) ? full : insertSorted(full, t);
        const fd = firstDateOf(withT);
        const fCtx = ctxOf(w, today, withT, fd);
        const from = v.useAround ? minDate(v.windowStart(today), v.windowStart(t.date)) : v.windowStart(today);
        const c = v.slice(withT, from);
        const cCtx = ctxOf(w, today, c, v.firstDateFromCut ? firstDateOf(c) : fd, linkedSumsOf(v.linkedFromCut ? c : withT));
        for (const rule of AFTER_TX_RULES as RuleFn[]) compare(ruleId(rule), rule(fCtx, t), rule(cCtx, t), w, today, t.date);
      }
    }
  }
  return out;
}

const toInstall = (w: World) => toISODate(new Date(w.settings.installedAt));
const minDate = (a: string, b: string) => (a < b ? a : b);

function mk(id: string, kind: TxKind, amount: number, date: string, categoryId: string, note: string): Transaction {
  return { id, kind, amount, date, categoryId, note, walletId: kind === 'income' ? 'bank' : 'cash', createdAt: 0, updatedAt: 0 };
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const worlds = SEEDS.map(genWorld);
const ALL_RULES = [...ON_OPEN_RULES, ...AFTER_TX_RULES].map(ruleId);

describe('insightWindowStart, sliceForInsights', () => {
  it('đầu tháng thứ ba trước tháng của hôm nay, đủ cho W-03 (khoản có ngày > hôm nay − 90)', () => {
    expect(insightWindowStart('2026-12-06')).toBe('2026-09-01');
    expect(insightWindowStart('2026-03-01')).toBe('2025-12-01');
    expect(insightWindowStart('2027-01-31')).toBe('2026-10-01');
    expect(diffDays('2027-05-01', insightWindowStart('2027-05-01'))).toBe(89);
    for (let d = '2024-01-01'; d <= '2027-12-31'; d = addDays(d, 1)) {
      // 01/05 năm không nhuận chỉ cách 89 ngày (2 + 3 + 4 = 28 + 31 + 30), vẫn đủ: W-03 lấy ngày ≥ hôm nay − 89.
      expect(diffDays(d, insightWindowStart(d))).toBeGreaterThanOrEqual(89);
    }
  });

  it('chỉ giữ giao dịch từ mốc (kể cả giao dịch gắn quỹ, khoản vay: số dư lấy từ tổng cộng sẵn), giữ thứ tự', () => {
    const a = mk('a', 'expense', 1, '2026-08-31', 'an-uong', '');
    const b = mk('b', 'expense', 1, '2026-09-01', 'an-uong', '');
    const c = { ...mk('c', 'save', 1, '2025-01-01', 'an-uong', ''), goalId: 'g' };
    const d = { ...mk('d', 'lend', 1, '2025-01-01', 'an-uong', ''), debtId: 'x' };
    const e = { ...mk('e', 'expense', 1, '2025-01-01', 'an-uong', ''), goalId: '' };
    const f = { ...mk('f', 'save', 1, '2026-10-01', 'an-uong', ''), goalId: 'g' };
    expect(sliceForInsights([d, a, f, e, c, b], '2026-09-01')).toEqual([f, b]);
  });
});

describe('test vi sai: ngữ cảnh đã cắt cho đúng kết quả của ngữ cảnh đủ lịch sử', { timeout: 60_000 }, () => {
  it('mọi quy tắc khi mở app và sau giao dịch', () => {
    const out = run(worlds, CORRECT);
    const lines = ALL_RULES.map((id) => `${id}: ${out.hits[id] ?? 0}`).join(', ');
    console.info(`[vi sai] ${out.checks} lần so, số lần trả kết quả theo quy tắc: ${lines}`);
    const byRule: Record<string, number> = {};
    for (const m of out.mismatches) byRule[m.rule] = (byRule[m.rule] ?? 0) + 1;
    expect({ byRule, first: out.mismatches.slice(0, 5) }).toEqual({ byRule: {}, first: [] });
    // Mọi quy tắc đều được kích ít nhất vài lần, để lần so có nghĩa.
    for (const id of ALL_RULES) expect(out.hits[id] ?? 0, id).toBeGreaterThanOrEqual(3);
  });
});

describe('lưới bắt được: cắt sai cách thì test vi sai lộ chỗ lệch', { timeout: 60_000 }, () => {
  const lacking = (v: Partial<Variant>) => {
    const out = run(worlds, { ...CORRECT, ...v });
    return new Set(out.mismatches.map((m) => m.rule));
  };

  it('cắt ngắn đi một tháng thì W-03 (90 ngày) lệch', () => {
    const rules = lacking({ windowStart: (d) => monthStart(addMonths(monthOf(d), -2)) });
    expect(rules).toContain('W-03');
  });

  it('cắt còn hai tháng thì S-05 (so tháng −2) lệch', () => {
    const rules = lacking({ windowStart: (d) => monthStart(addMonths(monthOf(d), -1)) });
    expect(rules).toContain('S-05');
  });

  it('tính tổng quỹ, khoản vay chỉ từ phần đã cắt (không từ cả lịch sử) thì số dư quỹ, khoản vay lệch', () => {
    const rules = lacking({ linkedFromCut: true });
    expect(rules).toContain('W-06');
    expect(rules).toContain('S-07');
  });

  it('không lùi mốc theo ngày của khoản vừa ghi thì S-08, S-02 lệch với khoản ghi cho ngày cũ', () => {
    const rules = lacking({ useAround: false });
    expect(rules).toContain('S-08');
    expect(rules).toContain('S-02');
  });

  it('lấy ngày sớm nhất từ phần đã cắt thay vì cả cơ sở dữ liệu thì historyDays, N-13, S-07 lệch', () => {
    const rules = lacking({ firstDateFromCut: true });
    expect(rules).toContain('historyDays');
    expect(rules).toContain('N-13');
    expect(rules).toContain('S-07');
  });
});

describe('ca biên: lịch sử cũ nằm ngoài khoảng nạp (cài lại rồi khôi phục file sao lưu)', () => {
  const base = (txs: Transaction[]): World => ({
    seed: 0,
    start: '2025-01-01',
    end: '2026-12-06',
    txs: txs.sort(byId),
    // Có cả kế hoạch tháng 11: tuần 30/11–6/12 vắt hai tháng chỉ so với kế hoạch khi cả hai tháng có kế hoạch (v0.16.3).
    plans: [
      { month: '2026-11', expectedIncome: 15_000_000, fixedItems: [], savingTarget: 0, categoryLimits: {}, carryOver: 0 },
      { month: '2026-12', expectedIncome: 15_000_000, fixedItems: [{ id: 'rent', name: 'Tiền nhà', amount: 4_000_000, dueDay: 25, categoryId: 'hoa-don' }], savingTarget: 0, categoryLimits: {}, carryOver: 0 },
    ],
    goals: [],
    debts: [],
    quickAdds: [],
    recurrings: [],
    dayMarks: [],
    settings: { id: 'app', installedAt: ts('2026-12-03'), lastBackupAt: ts('2025-02-01'), mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 4 },
    rand: Math.random,
    newId: () => '',
  });
  const today = '2026-12-06'; // Chủ nhật
  const old = [mk('a1', 'expense', 50_000, '2025-01-10', 'an-uong', ''), mk('a2', 'expense', 80_000, '2025-06-10', 'an-uong', ''), mk('a3', 'expense', 70_000, '2025-11-23', 'an-uong', '')];

  const check = (w: World, broken: string[]) => {
    const full = w.txs;
    const fd = firstDateOf(full);
    const cut = sliceForInsights(full, insightWindowStart(today));
    const fullCtx = ctxOf(w, today, full, fd);
    for (const rule of ON_OPEN_RULES) {
      expect(rule(ctxOf(w, today, cut, fd, linkedSumsOf(full))), ruleId(rule)).toEqual(rule(fullCtx));
      // firstDate lấy từ phần đã cắt thì sai: chứng tỏ quy tắc thật sự cần firstDate.
      if (broken.includes(ruleId(rule))) {
        expect(fired(rule(fullCtx)), ruleId(rule)).toBe(true);
        expect(rule(ctxOf(w, today, cut, firstDateOf(cut), linkedSumsOf(full))), ruleId(rule)).not.toEqual(rule(fullCtx));
      }
    }
  };

  it('khoảng nạp rỗng: W-08 vẫn nhắc sao lưu', () => {
    check(base([...old]), ['W-08']);
  });

  it('chỉ một khoản gần đây: N-13 và S-07 vẫn tính lịch sử từ khoản sớm nhất', () => {
    check(base([...old, mk('b1', 'expense', 60_000, '2026-12-05', 'an-uong', '')]), ['N-13', 'S-07']);
  });
});
