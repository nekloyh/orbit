import { describe, expect, it } from 'vitest';
import { acceptReview, numbersIn } from '../ai/features';
import { addDays, formatDM } from './dates';
import { type LocalMonthInput, type LocalReview, type LocalReviewInput, type LocalWeekInput, type Slot, TEMPLATES, localReview, monthReviewInput, weekReviewInput } from './localReview';
import { computeBudget, dailyRangeLabel } from './budget';
import { floorTo, formatCompact, formatNumber, formatPercent } from './money';
import { monthSummary, planWeeklyOf, weeklyReview } from './summary';
import { plan, tx } from './testing';
import type { AiTone, MonthPlan, Transaction } from './types';

const TONES: AiTone[] = ['diu', 'thang', 'khia'];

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

const NAMES = ['Ăn uống', 'Cà phê/Đồ uống', 'Đi lại', 'Mua sắm', 'Hóa đơn & Nhà ở', 'Sức khỏe', 'Giải trí', 'Học tập', 'Xe 2 bánh'];
const NOTES = ['đổ xăng', 'tiền nhà', 'quà sinh nhật', 'khám răng', 'giày chạy', 'Khác'];

function gen(seed: number) {
  const r = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T,>(xs: T[]) => xs[int(0, xs.length - 1)];
  const chance = (p: number) => r() < p;
  /** Số tiền kiểu người dùng ghi: tròn nghìn, đôi khi lẻ, từ 0 tới vài chục triệu. */
  const money = (hi: number) => (chance(0.1) ? 0 : chance(0.15) ? int(1, hi) : int(1, Math.ceil(hi / 1000)) * 1000);
  return { int, pick, chance, money };
}

function randomMonth(seed: number): LocalMonthInput {
  const { int, pick, chance, money } = gen(seed);
  const month = `${int(2025, 2027)}-${String(int(1, 12)).padStart(2, '0')}`;
  const daysTotal = 28 + int(0, 3);
  const finished = chance(0.6);
  const names = [...NAMES].sort(() => (chance(0.5) ? 1 : -1)).slice(0, int(0, 6));
  const categories = names
    .map((name) => ({
      name,
      amount: money(chance(0.2) ? 30_000_000 : 3_000_000),
      prev: money(3_000_000),
      ...(chance(0.25) ? { limit: money(2_000_000) || 500_000 } : {}),
      ...(chance(0.15) ? { essential: true as const } : {}),
    }))
    .filter((c) => c.amount > 0 || c.prev > 0)
    .sort((a, b) => b.amount - a.amount);
  const sum = categories.reduce((a, c) => a + c.amount, 0);
  // Có lúc hoàn tiền làm tổng chi nhỏ hơn tổng các danh mục dương (tỉ trọng vẫn không được quá 100%).
  const expense = chance(0.05) ? 0 : chance(0.03) ? -int(1, 50) * 1000 : chance(0.1) ? Math.max(1, sum - money(sum)) : sum + (chance(0.3) ? money(500_000) : 0);
  const prevExpense = chance(0.2) ? 0 : categories.reduce((a, c) => a + c.prev, 0) + money(300_000);
  const daysPassed = finished ? daysTotal : int(1, daysTotal);
  const flexMonth = money(15_000_000) || 1_000;
  const flexSpent = chance(0.3) ? flexMonth + money(2_000_000) : money(flexMonth);
  const daysLeft = finished ? 0 : daysTotal - daysPassed + 1;
  const plan = chance(0.5)
    ? { flexMonth, flexSpent, daysLeft, dailyUpper: finished || flexSpent >= flexMonth || chance(0.1) ? null : floorTo((flexMonth - flexSpent) / daysLeft, 10_000) }
    : null;
  return {
    kind: 'month',
    month,
    finished,
    // Tháng đầu dùng app (bắt đầu giữa tháng này) hoặc tháng trước bị cắt (bắt đầu giữa tháng trước): không so.
    startDate: pick(['2020-01-01', '2020-01-01', `${month}-15`, `${addDays(`${month}-01`, -10)}`]),
    income: chance(0.4) ? 0 : money(40_000_000),
    expense,
    prevExpense,
    expenseCount: expense > 0 ? int(1, 40) : chance(0.5) ? int(1, 3) : 0,
    categories,
    hasPlan: plan !== null || chance(0.3),
    plan,
    daysPassed,
    daysTotal,
    limits: categories.filter((c) => c.limit !== undefined).map((c) => ({ name: c.name, limit: c.limit!, spent: chance(0.3) ? Math.round(c.limit! * (0.85 + int(0, 20) / 100)) : c.amount })),
    noSpendDays: chance(0.5) ? 0 : int(1, 12),
    largest: chance(0.2) ? null : { what: pick([...NOTES, ...NAMES]), amount: money(20_000_000) || 1_000, date: `${month}-${String(int(1, daysTotal)).padStart(2, '0')}` },
  };
}

function randomWeek(seed: number): LocalWeekInput {
  const { int, pick, chance, money } = gen(seed);
  const weekStart = addDays('2026-01-05', 7 * int(-60, 60));
  const finished = chance(0.7);
  const expense = chance(0.06) ? 0 : chance(0.02) ? -20_000 : money(8_000_000);
  const top = chance(0.1) || expense <= 0 ? null : { name: pick(NAMES), amount: Math.min(Math.max(expense, 1000), money(5_000_000) || 1000) };
  return {
    kind: 'week',
    weekStart,
    finished,
    // Tuần đầu dùng app, tuần trước bị cắt, hoặc đã dùng lâu.
    startDate: pick(['2020-01-01', '2020-01-01', weekStart, addDays(weekStart, -3)]),
    daysPassed: finished ? 7 : int(1, 7),
    expense,
    prevExpense: chance(0.2) ? 0 : money(8_000_000),
    expenseCount: expense > 0 ? int(1, 20) : chance(0.5) ? int(1, 3) : 0,
    // Chi linh hoạt: tổng chi trừ khoản cố định (tiền nhà) có lúc lớn.
    flexExpense: chance(0.3) ? Math.max(0, expense - money(5_000_000)) : expense,
    topIncrease: chance(0.3) ? null : { name: pick(NAMES), delta: int(1, 2_000) * 1000, prev: money(1_000_000), ...(chance(0.15) ? { essential: true as const } : {}) },
    top,
    catTotal: top ? top.amount + (chance(0.5) ? money(3_000_000) : 0) : 0,
    daysLogged: int(0, 7),
    planWeekly: chance(0.5) ? null : money(4_000_000) || 50_000,
    noSpendDays: chance(0.5) ? 0 : int(1, 4),
    largest: chance(0.2) ? null : { what: pick([...NOTES, ...NAMES]), amount: money(5_000_000) || 1_000, date: addDays(weekStart, int(0, 6)) },
  };
}

/**
 * Bộ số được phép, tính độc lập với bộ sinh câu: số trong dữ liệu đưa vào, viết bằng formatNumber/formatPercent,
 * cộng các số suy ra mà nhận xét được phép nói (chênh lệch, tỉ trọng, phần trăm, mức mỗi ngày làm tròn 10k).
 */
function allowedNumbers(x: LocalReviewInput): Set<string> {
  const money: number[] = [];
  const pct: number[] = [];
  const text: string[] = [];
  const add = (...ns: number[]) => money.push(...ns.map(Math.abs));
  if (x.kind === 'month') {
    text.push(`Tháng ${Number(x.month.slice(5, 7))}`);
    add(x.income, x.expense, x.prevExpense, x.income - x.expense, x.expense - x.prevExpense, Math.round(x.expense / Math.max(1, x.daysPassed)));
    if (x.prevExpense > 0) pct.push(Math.abs(x.expense - x.prevExpense) / x.prevExpense);
    for (const c of x.categories) {
      text.push(c.name);
      add(c.amount, c.prev, c.amount - c.prev, floorTo(c.prev, 10_000));
    }
    const catTotal = x.categories.reduce((a, c) => a + c.amount, 0);
    if (catTotal > 0) for (const c of x.categories) pct.push(c.amount / catTotal);
    if (x.plan) {
      const p = x.plan;
      add(p.flexMonth, p.flexSpent, p.flexMonth - p.flexSpent, p.daysLeft);
      if (p.dailyUpper !== null) add(p.dailyUpper);
      pct.push(p.flexSpent / p.flexMonth, x.daysPassed / x.daysTotal);
    }
    for (const l of x.limits) {
      text.push(l.name);
      add(l.limit, l.spent, l.spent - l.limit);
      pct.push(l.spent / l.limit);
    }
  } else {
    text.push(formatDM(x.weekStart), formatDM(addDays(x.weekStart, 6)), '7');
    add(x.expense, x.prevExpense, x.expense - x.prevExpense, x.daysLogged, Math.round(x.expense / x.daysPassed));
    if (x.prevExpense > 0) pct.push(Math.abs(x.expense - x.prevExpense) / x.prevExpense);
    if (x.topIncrease) {
      text.push(x.topIncrease.name);
      add(x.topIncrease.delta);
    }
    if (x.top) {
      text.push(x.top.name);
      add(x.top.amount);
      pct.push(x.top.amount / x.catTotal);
    }
    // Tuần không nêu mức mỗi ngày: chỉ kế hoạch, chi linh hoạt và chênh lệch giữa hai số.
    if (x.planWeekly !== null) add(x.planWeekly, x.flexExpense, x.planWeekly - x.flexExpense);
  }
  add(x.noSpendDays);
  if (x.largest) {
    text.push(x.largest.what, formatDM(x.largest.date));
    add(x.largest.amount);
  }
  return new Set(numbersIn([...text, ...money.map(formatNumber), ...pct.map(formatPercent)].join(' ')));
}

function sentences(r: LocalReview): string[] {
  return [r.title, ...r.points, r.suggestion];
}

/** Kỳ trước dùng được (tính độc lập): có chi và cả kỳ nằm sau ngày bắt đầu dùng. */
function prevUsable(x: LocalReviewInput): boolean {
  const prevStart = x.kind === 'month' ? `${addDays(`${x.month}-01`, -1).slice(0, 7)}-01` : addDays(x.weekStart, -7);
  return x.prevExpense > 0 && x.startDate <= prevStart;
}

function check(input: LocalReviewInput, tone: AiTone, trace: Set<string>) {
  const own = new Set<string>();
  const r = localReview(input, tone, own);
  for (const t of own) trace.add(t);
  const used = [...own].map((t) => t.split(':')[0]);
  const where = `${JSON.stringify(input)} · ${tone}`;
  // Đúng bộ kiểm của bản AI, và bộ kiểm không phải cắt bớt gì.
  expect(acceptReview(r), where).toEqual(r);
  expect(r.points.length, where).toBeGreaterThanOrEqual(1);
  expect(r.points.length, where).toBeLessThanOrEqual(3);
  expect(r.suggestion, where).not.toBe('');
  expect(r.title.length, where).toBeLessThanOrEqual(60);
  const allowed = allowedNumbers(input);
  for (const s of sentences(r)) {
    expect(s.length, `${s} · ${where}`).toBeLessThanOrEqual(110);
    expect(s, where).not.toMatch(/[{}!]|undefined|NaN|Infinity|−/);
    expect(s.charAt(0), where).toBe(s.charAt(0).toUpperCase());
    for (const n of numbersIn(s)) expect(allowed.has(n), `"${n}" trong "${s}" · ${where}`).toBe(true);
  }
  // G9: không phần trăm nào trên 100, trừ "tăng X%" khi kỳ trước có chi và X ≤ 999; không câu nào nói "0 ₫".
  for (const s of sentences(r)) {
    for (const m of s.matchAll(/(tăng )?(\d+)%/g)) {
      const x = Number(m[2]);
      if (m[1] && input.prevExpense > 0) expect(x, `${s} · ${where}`).toBeLessThanOrEqual(999);
      else expect(x, `${s} · ${where}`).toBeLessThanOrEqual(100);
    }
    expect(s, where).not.toMatch(/(^|[^\d.])0 ₫/);
  }
  // G1: kỳ trước không dùng được thì không câu nào so với kỳ trước.
  if (!prevUsable(input)) expect(sentences(r).join(' '), where).not.toMatch(/tháng trước|tuần trước|như trước/);
  // G2, G4: tuần không nêu mức mỗi ngày; tuần chưa hết không so danh mục, không gợi ý bớt.
  if (input.kind === 'week') {
    expect(used, where).not.toContain('s_allowance');
    if (!input.finished) for (const slot of ['p_week_up', 's_week_cut']) expect(used, where).not.toContain(slot);
  }
  // G9: không gợi ý nào đưa một danh mục về 0 (bớt đúng phần tăng thêm, chỉ khi kỳ trước danh mục đó có chi).
  if (used.includes('s_week_cut') && input.kind === 'week') expect(input.topIncrease!.prev, where).toBeGreaterThan(0);
  // Không lặp cùng một câu trong một nhận xét.
  expect(new Set(r.points).size, where).toBe(r.points.length);
  if (input.finished === false && input.expense > 0) expect(sentences(r).join(' ').toLowerCase(), where).toContain('tính đến hôm nay');
  return r;
}

describe('G1 nhận xét trên máy: mọi câu qua bộ kiểm của bản AI, không có số ngoài số app tính', () => {
  it('dữ liệu ngẫu nhiên có hạt giống × ba giọng; mọi mẫu câu đều được dùng tới', () => {
    const trace = new Set<string>();
    for (let seed = 1; seed <= 4000; seed++) {
      const input = seed % 2 ? randomMonth(seed) : randomWeek(seed);
      for (const tone of TONES) check(input, tone, trace);
    }
    // Ít gặp: có chi mà không ý nào đạt ngưỡng (chi chưa gắn danh mục), đủ 12 tháng để đi qua mọi cách nói.
    for (let i = 1; i <= 12; i++) {
      const bare: LocalMonthInput = {
        kind: 'month', month: `2026-${String(i).padStart(2, '0')}`, finished: false, startDate: '2020-01-01', income: 0, expense: 123_000 * i, prevExpense: 0,
        expenseCount: 1, categories: [], hasPlan: false, plan: null, daysPassed: i, daysTotal: 31, limits: [], noSpendDays: 0, largest: null,
      };
      for (const tone of TONES) check(bare, tone, trace);
      // Chi vài đồng: trung bình mỗi ngày dưới 1 ₫ thì nói tổng chi, không nói "0 ₫".
      for (const tone of TONES) check({ ...bare, expense: 1, daysPassed: 5 + i }, tone, trace);
    }
    // Dựng từ giao dịch thật (qua monthReviewInput, weekReviewInput) cũng vậy.
    for (let seed = 1; seed <= 300; seed++) for (const tone of TONES) for (const input of fromTransactions(seed)) check(input, tone, trace);
    const all = (Object.keys(TEMPLATES) as Slot[]).flatMap((slot) => TONES.flatMap((tone) => TEMPLATES[slot][tone].map((_, i) => `${slot}:${tone}:${i}`)));
    expect(all.filter((id) => !trace.has(id))).toEqual([]);
  }, 30_000); // 12.000 lượt sinh và kiểm: máy CI chậm có lúc vượt 5 giây mặc định

  it('mỗi loại câu có 2–3 cách nói cho mỗi giọng; mẫu không có dấu chấm than, không dài quá', () => {
    for (const [slot, byTone] of Object.entries(TEMPLATES)) {
      for (const tone of TONES) {
        const list = byTone[tone];
        expect(list.length, `${slot}:${tone}`).toBeGreaterThanOrEqual(2);
        expect(list.length, `${slot}:${tone}`).toBeLessThanOrEqual(3);
        expect(new Set(list).size, `${slot}:${tone}`).toBe(list.length);
        // Chữ số duy nhất được viết sẵn trong mẫu là 7 (số ngày của tuần).
        for (const t of list) expect(t, `${slot}:${tone}`).not.toMatch(/!|[0-689]|7\d|\d7/);
      }
    }
  });

  it('cùng một kỳ luôn ra cùng câu; kỳ khác thì đổi cách nói', () => {
    const base = randomMonth(7);
    const a = localReview({ ...base, month: '2026-11' }, 'khia');
    expect(localReview({ ...base, month: '2026-11' }, 'khia')).toEqual(a);
    const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
    const titles = new Set(months.map((month) => localReview({ ...base, month, finished: true }, 'diu').points.join('|').replace(/\d+/g, '')));
    expect(titles.size).toBeGreaterThan(1);
  });

  it('kỳ không có dữ liệu: một câu nhẹ, không bịa số', () => {
    const empty: LocalMonthInput = {
      kind: 'month', month: '2026-12', finished: false, startDate: '2026-12-01', income: 0, expense: 0, prevExpense: 0, expenseCount: 0, categories: [],
      hasPlan: false, plan: null, daysPassed: 6, daysTotal: 31, limits: [], noSpendDays: 0, largest: null,
    };
    for (const tone of TONES) {
      const r = localReview(empty, tone);
      expect(r.points).toHaveLength(1);
      expect(numbersIn(sentences(r).join(' ')).filter((n) => n !== '12')).toEqual([]);
    }
  });
});

/** Giao dịch ngẫu nhiên trong hai tháng, rồi dựng dữ liệu nhận xét như ReportPages. */
function fromTransactions(seed: number): LocalReviewInput[] {
  const { int, pick, chance, money } = gen(seed * 7919);
  const month = '2026-11';
  const ids = ['an-uong', 'di-lai', 'mua-sam', 'cafe'];
  const names: Record<string, string> = { 'an-uong': 'Ăn uống', 'di-lai': 'Đi lại', 'mua-sam': 'Mua sắm', cafe: 'Cà phê/Đồ uống' };
  // Biên: một giao dịch duy nhất, kỳ chỉ có thu, kỳ chỉ có hoàn tiền.
  const pool = pick([['expense', 'expense', 'expense', 'refund', 'income'], ['expense', 'expense', 'expense', 'refund', 'income'], ['income'], ['refund'], ['expense', 'refund', 'refund']] as const);
  const txs = Array.from({ length: chance(0.1) ? 1 : int(0, 60) }, () => {
    const kind = pick([...pool]);
    return tx({
      kind,
      amount: money(2_000_000) || 1000,
      date: chance(0.1) ? pick(['2026-10-01', '2026-10-31', '2026-11-01', '2026-11-30']) : `2026-${pick(['10', '11'])}-${String(int(1, 30)).padStart(2, '0')}`,
      categoryId: kind === 'income' ? 'luong' : pick(ids),
      note: pick(['phở', '2 ly trà sữa', 'grab', '', 'tiền nhà tháng 11']),
      ...(chance(0.05) ? { fixedItemId: 'nha' } : {}),
      ...(chance(0.05) ? { goalId: 'quy' } : {}),
    });
  });
  const marks = Array.from({ length: int(0, 5) }, () => ({ date: `2026-11-${String(int(1, 30)).padStart(2, '0')}`, noSpend: true as const }));
  // Kế hoạch có tiền để tiêu, kế hoạch 0 (thu nhập dự kiến 0), hoặc không có kế hoạch.
  const p = chance(0.5) ? plan({ month, expectedIncome: pick([15_000_000, 15_000_000, 0]), categoryLimits: chance(0.5) ? { 'an-uong': 1_500_000 } : {} }) : undefined;
  // Ngày đầu, giữa, cuối tháng và sau khi tháng hết.
  const today = pick(['2026-11-01', '2026-11-18', '2026-11-22', '2026-11-30', '2026-12-01']);
  // Đã dùng lâu, tháng trước bị cắt, tháng đầu, tuần đầu.
  const startDate = pick(['2026-01-01', '2026-01-01', '2026-10-12', '2026-11-01', '2026-11-16']);
  const sum = (m: string, k: 'income' | 'expense') =>
    txs.filter((t) => t.date.startsWith(m) && (k === 'income' ? t.kind === 'income' : t.kind === 'expense' || t.kind === 'refund')).reduce((a, t) => a + (t.kind === 'refund' ? -t.amount : t.amount), 0);
  const nameOf = (id: string) => names[id] ?? 'Khác';
  const monthInput = monthReviewInput({ month, today, txs, marks, plan: p, income: sum(month, 'income'), expense: sum(month, 'expense'), prevExpense: sum('2026-10', 'expense'), startDate, nameOf });
  const ws = pick(['2026-11-16', '2026-11-23']);
  // Như WeekReviewPage: số của weeklyReview, danh mục tăng mạnh nhất kèm id.
  const plans = p ? [p] : [];
  const r = weeklyReview(ws, txs, marks, plans, startDate);
  const inc = r.topIncrease ? { name: nameOf(r.topIncrease.categoryId), delta: r.topIncrease.delta, categoryId: r.topIncrease.categoryId } : null;
  const weekInput = weekReviewInput({ weekStart: ws, today, txs, marks, expense: r.expense, prevExpense: r.prevExpense, topIncrease: inc, daysLogged: r.daysLogged, flexExpense: r.flexExpense, planWeekly: r.planWeekly, startDate, nameOf, plans });
  return [monthInput, weekInput];
}

describe('G1 dựng dữ liệu nhận xét từ giao dịch', () => {
  const nameOf = (id: string) => ({ 'an-uong': 'Ăn uống', 'di-lai': 'Đi lại', 'mua-sam': 'Mua sắm' })[id] ?? 'Khác';

  it('tháng: danh mục cả tháng trước, hạn mức, ngày không tiêu, khoản lớn nhất bỏ khoản cố định và chi từ quỹ', () => {
    const txs = [
      tx({ amount: 300_000, date: '2026-11-03', categoryId: 'an-uong', note: 'lẩu' }),
      tx({ amount: 50_000, date: '2026-11-03', kind: 'refund', categoryId: 'an-uong' }),
      tx({ amount: 5_000_000, date: '2026-11-05', categoryId: 'mua-sam', note: 'tiền nhà', fixedItemId: 'nha' }),
      tx({ amount: 2_000_000, date: '2026-11-07', categoryId: 'mua-sam', note: 'quỹ du lịch', goalId: 'g' }),
      tx({ amount: 900_000, date: '2026-11-09', categoryId: 'mua-sam', note: '2 đôi giày' }),
      tx({ amount: 400_000, date: '2026-10-20', categoryId: 'di-lai' }),
    ];
    const marks = [{ date: '2026-11-10', noSpend: true as const }, { date: '2026-11-10', noSpend: true as const }, { date: '2026-11-25', noSpend: true as const }];
    const nha = { id: 'nha', name: 'Tiền nhà', amount: 5_000_000, dueDay: 5, categoryId: 'mua-sam' };
    const m = monthReviewInput({ month: '2026-11', today: '2026-11-20', txs, marks, plan: plan({ month: '2026-11', expectedIncome: 15_000_000, fixedItems: [nha], categoryLimits: { 'an-uong': 200_000 } }), income: 0, expense: 8_150_000, prevExpense: 400_000, startDate: '2026-01-01', nameOf });
    expect(m.finished).toBe(false);
    expect(m.daysPassed).toBe(20);
    expect(m.categories).toEqual([
      { name: 'Mua sắm', amount: 7_900_000, prev: 0, essential: true }, // có khoản trả cho khoản cố định
      { name: 'Ăn uống', amount: 250_000, prev: 0, limit: 200_000 },
      { name: 'Đi lại', amount: 0, prev: 400_000 },
    ]);
    expect(m.limits).toEqual([{ name: 'Ăn uống', limit: 200_000, spent: 250_000 }]);
    expect(m.noSpendDays).toBe(1); // ngày 25 chưa tới
    // Ghi chú có chữ số thì dùng tên danh mục.
    expect(m.largest).toEqual({ what: 'Mua sắm', amount: 900_000, date: '2026-11-09' });
    expect(m.plan).not.toBeNull();
  });

  it('tuần: danh mục lớn nhất của tuần, kỳ đang chạy', () => {
    const txs = [
      tx({ amount: 120_000, date: '2026-11-23', categoryId: 'an-uong', note: 'bún chả' }),
      tx({ amount: 80_000, date: '2026-11-24', categoryId: 'di-lai', note: 'grab' }),
      tx({ amount: 60_000, date: '2026-11-25', categoryId: 'di-lai' }),
    ];
    const w = weekReviewInput({ weekStart: '2026-11-23', today: '2026-11-25', txs, marks: [], expense: 260_000, prevExpense: 0, topIncrease: null, daysLogged: 3, flexExpense: 260_000, planWeekly: 0, startDate: '2026-01-01', nameOf });
    expect(w).toMatchObject({ finished: false, daysPassed: 3, top: { name: 'Đi lại', amount: 140_000 }, planWeekly: null, largest: { what: 'bún chả', amount: 120_000 } });
  });
});

// ---------- Câu chốt nguyên văn (viết tay, không dùng snapshot tự động) ----------

/** Tháng đã hết, có kế hoạch và vượt, Cà phê tăng mạnh, có thu. */
const SAMPLE_MONTH_OVER: LocalMonthInput = {
  kind: 'month',
  month: '2026-11',
  finished: true,
  startDate: '2026-01-01',
  income: 18_000_000,
  expense: 9_450_000,
  prevExpense: 7_800_000,
  expenseCount: 42,
  hasPlan: true,
  categories: [
    { name: 'Ăn uống', amount: 3_900_000, prev: 3_600_000 },
    { name: 'Cà phê/Đồ uống', amount: 1_250_000, prev: 620_000 },
    { name: 'Mua sắm', amount: 1_100_000, prev: 1_400_000 },
  ],
  plan: { flexMonth: 6_000_000, flexSpent: 6_850_000, daysLeft: 0, dailyUpper: null },
  daysPassed: 30,
  daysTotal: 30,
  limits: [],
  noSpendDays: 3,
  largest: { what: 'giày chạy', amount: 1_100_000, date: '2026-11-14' },
};

/** Tháng đang chạy (ngày 12/12), có kế hoạch, tiêu nhanh hơn lịch, Ăn uống sát hạn mức. */
const SAMPLE_MONTH_ONGOING: LocalMonthInput = {
  kind: 'month',
  month: '2026-12',
  finished: false,
  startDate: '2026-01-01',
  income: 0,
  expense: 3_720_000,
  prevExpense: 9_450_000,
  expenseCount: 18,
  hasPlan: true,
  categories: [
    { name: 'Ăn uống', amount: 1_850_000, prev: 3_900_000, limit: 2_000_000 },
    { name: 'Đi lại', amount: 640_000, prev: 500_000 },
    { name: 'Giải trí', amount: 420_000, prev: 300_000 },
  ],
  plan: { flexMonth: 6_000_000, flexSpent: 3_400_000, daysLeft: 20, dailyUpper: 130_000 },
  daysPassed: 12,
  daysTotal: 31,
  limits: [{ name: 'Ăn uống', limit: 2_000_000, spent: 1_850_000 }],
  noSpendDays: 1,
  largest: { what: 'vé xem phim', amount: 360_000, date: '2026-12-06' },
};

/** Tuần đã hết, không có kế hoạch, ít hơn tuần trước, Đi lại tăng. */
const SAMPLE_WEEK: LocalWeekInput = {
  kind: 'week',
  weekStart: '2026-11-23',
  finished: true,
  startDate: '2026-01-01',
  daysPassed: 7,
  expense: 1_310_000,
  prevExpense: 1_720_000,
  expenseCount: 14,
  flexExpense: 1_310_000,
  topIncrease: { name: 'Đi lại', delta: 95_000, prev: 200_000 },
  top: { name: 'Ăn uống', amount: 760_000 },
  catTotal: 1_310_000,
  daysLogged: 6,
  planWeekly: null,
  noSpendDays: 1,
  largest: { what: 'đổ xăng', amount: 150_000, date: '2026-11-26' },
};

describe('G1 câu chốt nguyên văn: ba kỳ mẫu × ba giọng', () => {
  const cases: [string, LocalReviewInput, Record<AiTone, LocalReview>][] = [
    [
      'tháng đã hết, vượt kế hoạch',
      SAMPLE_MONTH_OVER,
      {
        diu: {
          title: 'Tháng 11 chi vượt kế hoạch',
          points: [
            'Lần này chi vượt kế hoạch 850.000 ₫.',
            'Tổng chi từ 7.800.000 ₫ lên 9.450.000 ₫, tức tăng 21%.',
            'Cà phê/Đồ uống lên 1.250.000 ₫, nhiều hơn tháng trước 630.000 ₫.',
          ],
          suggestion: 'Tháng tới thử giữ Cà phê/Đồ uống quanh 620.000 ₫ như trước.',
        },
        thang: {
          title: 'Tháng 11 vượt kế hoạch',
          points: [
            'Kế hoạch 6.000.000 ₫, chi ngoài khoản cố định 6.850.000 ₫, vượt 850.000 ₫.',
            'Tổng chi từ 7.800.000 ₫ lên 9.450.000 ₫, tăng 1.650.000 ₫.',
            'Cà phê/Đồ uống: từ 620.000 ₫ lên 1.250.000 ₫.',
          ],
          suggestion: 'Tháng tới: giữ Cà phê/Đồ uống dưới 620.000 ₫.',
        },
        khia: {
          title: 'Tháng 11: chi chạy nhanh hơn kế hoạch',
          points: [
            'Vượt kế hoạch 850.000 ₫, bản kế hoạch chắc đang dỗi.',
            'Chi tăng 21% so với tháng trước, ví đang toát mồ hôi.',
            'Cà phê/Đồ uống lặng lẽ thêm 630.000 ₫ so với tháng trước.',
          ],
          suggestion: 'Tháng tới kéo Cà phê/Đồ uống về lại 620.000 ₫, xem nó có chịu không.',
        },
      },
    ],
    [
      'tháng đang chạy, tiêu nhanh hơn lịch, sát hạn mức',
      SAMPLE_MONTH_ONGOING,
      {
        diu: {
          title: 'Tính đến hôm nay, bạn đã chi 3.720.000 ₫ trong tháng 12',
          points: [
            'Tháng mới qua 39% mà tiền để tiêu đã dùng 57%.',
            'Ăn uống đã dùng 93% hạn mức.',
            'Chưa hết tháng mà Đi lại đã vượt cả tháng trước: 640.000 ₫ so với 500.000 ₫.',
          ],
          suggestion: 'Từ nay đến cuối tháng, mỗi ngày không quá 130.000 ₫ là ổn.',
        },
        thang: {
          title: 'Chi tháng 12 tính đến hôm nay: 3.720.000 ₫',
          points: ['Đã dùng 57% tiền để tiêu, tháng mới qua 39%.', 'Ăn uống: đã dùng 93% hạn mức.', 'Chưa hết tháng, Đi lại đã vượt tháng trước: 640.000 ₫ so với 500.000 ₫.'],
          suggestion: 'Mỗi ngày còn lại không quá 130.000 ₫.',
        },
        khia: {
          title: 'Tháng 12 tính đến hôm nay: đã tiễn 3.720.000 ₫',
          points: [
            'Tháng mới qua 39% mà tiền để tiêu đã bay 57%.',
            'Hạn mức Ăn uống sắp cạn, đã dùng 93%.',
            'Đi lại đã lên 640.000 ₫, trong khi cả tháng trước chỉ 500.000 ₫.',
          ],
          suggestion: 'Từ giờ mỗi ngày không quá 130.000 ₫, ví xin đấy.',
        },
      },
    ],
    [
      'tuần đã hết, ít hơn tuần trước',
      SAMPLE_WEEK,
      {
        diu: {
          title: 'Tuần 23/11–29/11 chi ít hơn tuần trước',
          points: [
            'Tổng chi 1.310.000 ₫, giảm 410.000 ₫ so với tuần trước.',
            'So với tuần trước, Đi lại nhiều hơn 95.000 ₫.',
            'Chi nhiều nhất là Ăn uống: 760.000 ₫, chiếm 58% tổng chi.',
          ],
          suggestion: 'Tuần tới thử bớt 95.000 ₫ ở Đi lại, vậy là về mức tuần trước.',
        },
        thang: {
          title: 'Tuần 23/11–29/11: chi giảm so với tuần trước',
          points: ['Tổng chi 1.310.000 ₫, giảm 24% so với tuần trước.', 'Đi lại tăng 95.000 ₫ so với tuần trước.', 'Ăn uống nhiều nhất: 760.000 ₫, 58% tổng chi.'],
          suggestion: 'Bớt 95.000 ₫ ở Đi lại trong tuần tới.',
        },
        khia: {
          title: 'Tuần 23/11–29/11: ví được nghỉ xả hơi',
          points: [
            'Tổng chi 1.310.000 ₫, ít hơn tuần trước 410.000 ₫, ví được dịp thở.',
            'Đi lại tăng một mạch 95.000 ₫ so với tuần trước.',
            'Ăn uống giữ ngôi đầu với 760.000 ₫, 58% tổng chi.',
          ],
          suggestion: 'Tuần tới bớt 95.000 ₫ ở Đi lại là hòa cả làng.',
        },
      },
    ],
  ];
  it.each(cases)('%s', (_, input, want) => {
    for (const tone of TONES) expect(localReview(input, tone)).toEqual(want[tone]);
  });
});

describe('G1 gợi ý không đụng khoản thiết yếu, tuần ghi thiếu không được khen', () => {
  const slots = (input: LocalReviewInput, tone: AiTone) => {
    const trace = new Set<string>();
    const r = localReview(input, tone, trace);
    return { r, used: [...trace].map((t) => t.split(':')[0]) };
  };

  it('tháng: tiền nhà lớn nhất thì gợi ý cắt và đặt hạn mức nói tới danh mục kế tiếp', () => {
    const over: LocalMonthInput = {
      ...SAMPLE_MONTH_OVER,
      categories: [
        { name: 'Hóa đơn & Nhà ở', amount: 5_000_000, prev: 5_000_000, essential: true },
        { name: 'Ăn uống', amount: 3_000_000, prev: 3_000_000 },
      ],
    };
    for (const tone of TONES) {
      const { r, used } = slots(over, tone);
      expect(used).toContain('s_cut_flex');
      expect(r.suggestion).toContain('Ăn uống');
      expect(r.suggestion).not.toContain('Nhà ở');
    }
    const big: LocalMonthInput = { ...over, plan: null, categories: [{ name: 'Sức khỏe', amount: 8_000_000, prev: 8_000_000, essential: true }, over.categories[1]] };
    for (const tone of TONES) expect(slots(big, tone).r.suggestion).not.toContain('Sức khỏe');
  });

  it('tháng: danh mục thiết yếu tăng mạnh vẫn được nói, nhưng không gợi ý đặt hạn mức cho nó', () => {
    const up: LocalMonthInput = {
      ...SAMPLE_MONTH_OVER,
      plan: null,
      categories: [{ name: 'Học tập', amount: 4_000_000, prev: 1_000_000, essential: true }, { name: 'Ăn uống', amount: 3_000_000, prev: 3_000_000 }],
    };
    for (const tone of TONES) {
      const { r, used } = slots(up, tone);
      expect(used).toContain('p_cat_up');
      expect(used).not.toContain('s_limit');
      expect(r.suggestion).not.toContain('Học tập');
    }
  });

  it('tuần: danh mục tăng là thiết yếu thì không gợi ý bớt; dựng từ giao dịch: khoản cố định làm danh mục thành thiết yếu', () => {
    const wk: LocalWeekInput = { ...SAMPLE_WEEK, topIncrease: { name: 'Sức khỏe', delta: 400_000, prev: 100_000, essential: true } };
    for (const tone of TONES) expect(slots(wk, tone).used).not.toContain('s_week_cut');
    const txs = [tx({ amount: 3_000_000, date: '2026-11-24', categoryId: 'di-lai', fixedItemId: 'thue-xe' })];
    const w = weekReviewInput({
      weekStart: '2026-11-23', today: '2026-11-30', txs, marks: [], expense: 3_000_000, prevExpense: 0,
      topIncrease: { name: 'Đi lại', delta: 3_000_000, categoryId: 'di-lai' }, daysLogged: 6, flexExpense: 0, planWeekly: null, startDate: '2026-01-01', nameOf: () => 'Đi lại',
    });
    expect(w.topIncrease).toEqual({ name: 'Đi lại', delta: 3_000_000, prev: 0, essential: true });
  });

  it('tuần ghi 3 ngày trở xuống: chi ít hơn tuần trước không thành lời khen hay ý "giảm"', () => {
    const thin: LocalWeekInput = { ...SAMPLE_WEEK, daysLogged: 2 };
    for (const tone of TONES) {
      const { used } = slots(thin, tone);
      expect(used).not.toContain('t_less');
      expect(used).not.toContain('p_total_down');
      expect(used).toContain('p_logged');
    }
  });
});

// ---------- Bản soát v0.16, phần G: câu sai về tiền của người dùng (mỗi ví dụ là một trường hợp người soát tái hiện) ----------

const DEFAULT_NAMES: Record<string, string> = {
  'an-uong': 'Ăn uống', 'ca-phe': 'Cà phê/Đồ uống', 'di-lai': 'Đi lại', 'mua-sam': 'Mua sắm', 'hoa-don': 'Hóa đơn & Nhà ở', 'giai-tri': 'Giải trí',
};
const nameOfDefault = (id: string) => DEFAULT_NAMES[id] ?? 'Khác';
const ex = (date: string, amount: number, categoryId: string, extra: Partial<Transaction> = {}) => tx({ date, amount, categoryId, note: '', ...extra });

/** Dựng nhận xét tháng như SummaryPage. */
function monthFrom(m: string, today: string, txs: Transaction[], p: MonthPlan | undefined, startDate: string) {
  const s = monthSummary(m, txs, p, today);
  return monthReviewInput({ month: m, today, txs, marks: [], plan: p, income: s.income, expense: s.expense, prevExpense: s.prevExpense, startDate, nameOf: nameOfDefault });
}

/** Dựng nhận xét tuần như WeekReviewPage: so với kế hoạch hay không do weeklyReview quyết theo ngày bắt đầu dùng. */
function weekFrom(ws: string, today: string, txs: Transaction[], plans: MonthPlan[], startDate: string) {
  const r = weeklyReview(ws, txs, [], plans, startDate);
  const inc = r.topIncrease ? { name: nameOfDefault(r.topIncrease.categoryId), delta: r.topIncrease.delta, categoryId: r.topIncrease.categoryId } : null;
  return weekReviewInput({ weekStart: ws, today, txs, marks: [], expense: r.expense, prevExpense: r.prevExpense, topIncrease: inc, daysLogged: r.daysLogged, flexExpense: r.flexExpense, planWeekly: r.planWeekly, startDate, nameOf: nameOfDefault, plans });
}

function allTones(input: LocalReviewInput) {
  return TONES.map((tone) => {
    const trace = new Set<string>();
    const r = localReview(input, tone, trace);
    return { r, text: sentences(r).join(' | '), used: [...trace].map((t) => t.split(':')[0]) };
  });
}

describe('v0.16 bản soát, phần G', () => {
  it('G1 tháng đầu dùng app: không so với tháng trước, không "từ 0 ₫", không gợi ý "như trước"', () => {
    const txs = [ex('2026-11-05', 2_000_000, 'an-uong'), ex('2026-11-10', 800_000, 'di-lai'), ex('2026-11-12', 300_000, 'giai-tri')];
    for (const { text } of allTones(monthFrom('2026-11', '2026-12-06', txs, undefined, '2026-11-05'))) {
      expect(text).not.toMatch(/tháng trước|như trước|(^|[^\d.])0 ₫/);
    }
  });

  it('G1 tháng trước bị cắt bởi ngày bắt đầu (cài 28/10): không "tăng 2500%", không giữ Ăn uống quanh 150.000 ₫', () => {
    const txs = [ex('2026-10-29', 150_000, 'an-uong'), ex('2026-11-04', 3_000_000, 'an-uong'), ex('2026-11-14', 900_000, 'di-lai')];
    for (const { text } of allTones(monthFrom('2026-11', '2026-12-06', txs, undefined, '2026-10-28'))) {
      expect(text).not.toMatch(/tháng trước|2500%|150\.000/);
    }
  });

  it('G1 tuần đầu dùng app: không gợi ý bớt 850.000 ₫ "về mức tuần trước"', () => {
    const txs = [ex('2026-11-23', 300_000, 'an-uong'), ex('2026-11-24', 250_000, 'an-uong'), ex('2026-11-25', 100_000, 'di-lai'), ex('2026-11-26', 100_000, 'an-uong'), ex('2026-11-27', 100_000, 'an-uong'), ex('2026-11-28', 100_000, 'an-uong')];
    for (const plans of [[plan({ month: '2026-11', expectedIncome: 10_000_000 })], []]) {
      for (const { text } of allTones(weekFrom('2026-11-23', '2026-12-06', txs, plans, '2026-11-23'))) {
        expect(text).not.toMatch(/tuần trước|về mức/);
      }
    }
  });

  it('G2 nhận xét tuần không nêu mức mỗi ngày; nhận xét tháng nêu đúng cận trên của Tổng quan', () => {
    const p = plan({ month: '2026-12', expectedIncome: 10_000_000 });
    const txs = [ex('2026-12-01', 3_000_000, 'mua-sam'), ex('2026-12-03', 3_000_000, 'mua-sam'), ex('2026-12-05', 600_000, 'an-uong'), ex('2026-12-07', 150_000, 'an-uong'), ex('2026-12-08', 150_000, 'an-uong')];
    for (const { r } of allTones(weekFrom('2026-12-07', '2026-12-08', txs, [p], '2026-12-01'))) expect(r.suggestion).not.toMatch(/mỗi ngày (khoảng|quanh|tối đa|không quá)|320\.000/);
    const b = computeBudget(p, txs, '2026-12-08');
    expect(dailyRangeLabel(b)).toBe('110k–130k');
    for (const { r, used } of allTones(monthFrom('2026-12', '2026-12-08', txs, p, '2026-01-01'))) {
      expect(used).toContain('s_allowance');
      expect(r.suggestion).toContain('130.000 ₫');
    }
    // Hai nơi cùng một nguồn ở mọi ngày trong tháng, kể cả ngày đã tiêu nhiều.
    for (let d = 1; d <= 31; d++) {
      const today = `2026-12-${String(d).padStart(2, '0')}`;
      const bb = computeBudget(p, txs, today);
      const input = monthFrom('2026-12', today, txs, p, '2026-01-01');
      const r = localReview(input, 'thang');
      if (r.suggestion.includes('Mỗi ngày còn lại') || r.suggestion.includes('mỗi ngày tối đa')) {
        const per = Number(numbersIn(r.suggestion).at(-1));
        expect(dailyRangeLabel(bb).endsWith(formatCompact(per)), `${today}: ${r.suggestion} / ${dailyRangeLabel(bb)}`).toBe(true);
      }
    }
  });

  it('G3 hoàn tiền ở danh mục khác: tỉ trọng không vượt 100%', () => {
    const txs = [ex('2026-10-17', 3_000_000, 'mua-sam'), ex('2026-11-03', 600_000, 'an-uong'), ex('2026-11-24', 500_000, 'mua-sam', { kind: 'refund' })];
    for (const { text } of allTones(monthFrom('2026-11', '2026-12-06', txs, undefined, '2026-01-01'))) expect(text).not.toMatch(/600%/);
    const wk = [ex('2026-11-16', 500_000, 'mua-sam'), ex('2026-11-17', 200_000, 'an-uong'), ex('2026-11-23', 300_000, 'an-uong'), ex('2026-11-24', 250_000, 'mua-sam', { kind: 'refund' })];
    for (const { text } of allTones(weekFrom('2026-11-23', '2026-12-06', wk, [], '2026-01-01'))) {
      for (const pct of text.match(/\d+%/g) ?? []) expect(Number(pct.slice(0, -1)), text).toBeLessThanOrEqual(100);
    }
  });

  it('G4 tuần đang chạy (thứ Ba): không so danh mục với cả tuần trước, không gợi ý bớt', () => {
    const txs = [ex('2026-11-24', 100_000, 'an-uong'), ex('2026-11-26', 900_000, 'mua-sam'), ex('2026-11-30', 150_000, 'an-uong'), ex('2026-12-01', 50_000, 'ca-phe')];
    for (const { text, used } of allTones(weekFrom('2026-11-30', '2026-12-01', txs, [], '2026-01-01'))) {
      expect(text).not.toMatch(/tuần trước/);
      expect(used).not.toContain('s_week_cut');
      expect(used).not.toContain('p_week_up');
    }
  });

  it('G5 danh mục được gợi ý cắt không phải lớn nhất: không gọi nó là lớn nhất', () => {
    const txs = [ex('2026-10-03', 5_000_000, 'hoa-don'), ex('2026-10-05', 1_000_000, 'an-uong'), ex('2026-11-03', 9_000_000, 'hoa-don'), ex('2026-11-05', 2_500_000, 'an-uong')];
    for (const { r, used } of allTones(monthFrom('2026-11', '2026-12-06', txs, plan({ month: '2026-11', expectedIncome: 10_000_000 }), '2026-01-01'))) {
      expect(used).toContain('s_cut_flex');
      expect(r.suggestion).toContain('Ăn uống');
      expect(r.suggestion).not.toMatch(/khoản lớn nhất|chi nhiều nhất \(|tốn nhất/);
    }
  });

  it('G6 tuần có tiền nhà (khoản cố định): so tiền linh hoạt với kế hoạch linh hoạt, không "vượt 3.400.000 ₫"', () => {
    const p = plan({ month: '2026-11', expectedIncome: 10_000_000, fixedItems: [{ id: 'f1', name: 'Nhà', amount: 4_000_000, dueDay: 1, categoryId: 'hoa-don' }] });
    const txs = [ex('2026-12-01', 4_000_000, 'hoa-don', { fixedItemId: 'f1' }), ...['02', '03', '04', '05'].map((d) => ex(`2026-12-${d}`, 200_000, 'an-uong'))];
    // Tuần vắt hai tháng (v0.16.3): kế hoạch 7 ngày lấy từng ngày theo kế hoạch của tháng chứa nó; tiền nhà ngày 1/12 thuộc kế hoạch tháng 12.
    const plans = [p, { ...p, month: '2026-12' }];
    const planWeekly = planWeeklyOf('2026-11-30', plans)!;
    for (const { text, used } of allTones(weekFrom('2026-11-30', '2026-12-08', txs, plans, '2026-11-20'))) {
      expect(text).not.toMatch(/3\.400\.000|vượt kế hoạch/);
      expect(used).not.toContain('t_over');
      expect(used).toContain('p_plan_left');
      expect(text).toContain(formatNumber(planWeekly - 800_000));
    }
  });

  it('G7 kế hoạch có tiền để tiêu ≤ 0 không bị coi là chưa có kế hoạch; hoàn nhiều hơn chi không phải sổ trống', () => {
    const p = plan({ month: '2026-12', expectedIncome: 0, categoryLimits: { 'an-uong': 500_000 } });
    const txs = [ex('2026-12-03', 600_000, 'an-uong'), ex('2026-12-04', 100_000, 'di-lai')];
    for (const { text, used } of allTones(monthFrom('2026-12', '2026-12-06', txs, p, '2026-01-01'))) {
      expect(used).not.toContain('s_plan');
      expect(used).toContain('s_plan_zero');
      expect(text).not.toMatch(/Lập kế hoạch/);
    }
    const refund = [ex('2026-10-17', 3_000_000, 'mua-sam'), ex('2026-11-03', 100_000, 'an-uong'), ex('2026-11-24', 500_000, 'mua-sam', { kind: 'refund' })];
    for (const { text, used } of allTones(monthFrom('2026-11', '2026-12-06', refund, undefined, '2026-01-01'))) {
      expect(used).not.toContain('t_empty');
      expect(used).not.toContain('p_empty');
      expect(text).not.toMatch(/trống|chưa có khoản|chưa ghi/);
    }
  });

  it('v0.16.3 mục 9: khoản lớn nhất chỉ xét chi linh hoạt nên câu nói rõ "chi linh hoạt", hai cách nói mỗi giọng', () => {
    for (const tone of TONES) {
      expect(TEMPLATES.p_largest[tone]).toHaveLength(2);
      for (const t of TEMPLATES.p_largest[tone]) expect(t).toMatch(/[Cc]hi linh hoạt/);
    }
    // Tiền nhà 5tr nằm trong kế hoạch: khoản chi linh hoạt lớn nhất là lẩu 500k, câu không gọi nó là khoản lớn nhất.
    const p = plan({ month: '2026-11', expectedIncome: 15_000_000, fixedItems: [{ id: 'nha', name: 'Nhà', amount: 5_000_000, dueDay: 5, categoryId: 'hoa-don' }] });
    const txs = [ex('2026-11-05', 5_000_000, 'hoa-don', { fixedItemId: 'nha', note: 'tiền nhà' }), ex('2026-11-08', 500_000, 'an-uong', { note: 'lẩu' })];
    const input = monthFrom('2026-11', '2026-12-06', txs, p, '2026-01-01');
    expect(input.largest).toMatchObject({ what: 'lẩu', amount: 500_000 });
    const said = allTones(input).filter(({ used }) => used.includes('p_largest'));
    expect(said.length).toBeGreaterThan(0);
    for (const { text } of said) expect(text).toMatch(/[Cc]hi linh hoạt (lớn|to|đậm)/);
  });
});
