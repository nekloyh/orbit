import { describe, expect, it } from 'vitest';
import { acceptReview, numbersIn } from '../ai/features';
import { addDays, formatDM } from './dates';
import { type LocalMonthInput, type LocalReview, type LocalReviewInput, type LocalWeekInput, type Slot, TEMPLATES, localReview, monthReviewInput, weekReviewInput } from './localReview';
import { floorTo, formatNumber, formatPercent } from './money';
import { plan, tx } from './testing';
import type { AiTone } from './types';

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
    .map((name) => ({ name, amount: money(chance(0.2) ? 30_000_000 : 3_000_000), prev: money(3_000_000), ...(chance(0.25) ? { limit: money(2_000_000) || 500_000 } : {}) }))
    .filter((c) => c.amount > 0 || c.prev > 0)
    .sort((a, b) => b.amount - a.amount);
  const sum = categories.reduce((a, c) => a + c.amount, 0);
  const expense = chance(0.05) ? 0 : chance(0.03) ? -int(1, 50) * 1000 : sum + (chance(0.3) ? money(500_000) : 0);
  const prevExpense = chance(0.2) ? 0 : categories.reduce((a, c) => a + c.prev, 0) + money(300_000);
  const daysPassed = finished ? daysTotal : int(1, daysTotal);
  const flexMonth = money(15_000_000) || 1_000;
  return {
    kind: 'month',
    month,
    finished,
    income: chance(0.4) ? 0 : money(40_000_000),
    expense,
    prevExpense,
    categories,
    plan: chance(0.5) ? { flexMonth, flexSpent: chance(0.3) ? flexMonth + money(2_000_000) : money(flexMonth), daysLeft: finished ? 0 : daysTotal - daysPassed + 1 } : null,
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
  return {
    kind: 'week',
    weekStart,
    finished,
    daysPassed: finished ? 7 : int(1, 7),
    expense,
    prevExpense: chance(0.2) ? 0 : money(8_000_000),
    topIncrease: chance(0.3) ? null : { name: pick(NAMES), delta: int(1, 2_000) * 1000 },
    top: chance(0.1) || expense <= 0 ? null : { name: pick(NAMES), amount: Math.min(Math.max(expense, 1000), money(5_000_000) || 1000) },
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
      if (x.expense > 0) pct.push(c.amount / x.expense);
    }
    if (x.plan) {
      const p = x.plan;
      add(p.flexMonth, p.flexSpent, p.flexMonth - p.flexSpent, p.daysLeft);
      if (p.daysLeft > 0) add(floorTo((p.flexMonth - p.flexSpent) / p.daysLeft, 10_000));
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
    if (x.topIncrease) (text.push(x.topIncrease.name), add(x.topIncrease.delta));
    if (x.top) (text.push(x.top.name), add(x.top.amount), pct.push(x.top.amount / x.expense));
    if (x.planWeekly !== null) {
      const left = 8 - x.daysPassed;
      add(x.planWeekly, x.planWeekly - x.expense, left, floorTo((x.planWeekly - x.expense) / left, 10_000));
    }
  }
  add(x.noSpendDays);
  if (x.largest) (text.push(x.largest.what, formatDM(x.largest.date)), add(x.largest.amount));
  return new Set(numbersIn([...text, ...money.map(formatNumber), ...pct.map(formatPercent)].join(' ')));
}

function sentences(r: LocalReview): string[] {
  return [r.title, ...r.points, r.suggestion];
}

function check(input: LocalReviewInput, tone: AiTone, trace: Set<string>) {
  const r = localReview(input, tone, trace);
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
        kind: 'month', month: `2026-${String(i).padStart(2, '0')}`, finished: false, income: 0, expense: 123_000 * i, prevExpense: 0, categories: [],
        plan: null, daysPassed: i, daysTotal: 31, limits: [], noSpendDays: 0, largest: null,
      };
      for (const tone of TONES) check(bare, tone, trace);
    }
    // Dựng từ giao dịch thật (qua monthReviewInput, weekReviewInput) cũng vậy.
    for (let seed = 1; seed <= 300; seed++) for (const tone of TONES) for (const input of fromTransactions(seed)) check(input, tone, trace);
    const all = (Object.keys(TEMPLATES) as Slot[]).flatMap((slot) => TONES.flatMap((tone) => TEMPLATES[slot][tone].map((_, i) => `${slot}:${tone}:${i}`)));
    expect(all.filter((id) => !trace.has(id))).toEqual([]);
  });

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
      kind: 'month', month: '2026-12', finished: false, income: 0, expense: 0, prevExpense: 0, categories: [], plan: null,
      daysPassed: 6, daysTotal: 31, limits: [], noSpendDays: 0, largest: null,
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
  const txs = Array.from({ length: int(0, 60) }, () => {
    const kind = pick(['expense', 'expense', 'expense', 'refund', 'income'] as const);
    return tx({
      kind,
      amount: money(2_000_000) || 1000,
      date: `2026-${pick(['10', '11'])}-${String(int(1, 30)).padStart(2, '0')}`,
      categoryId: kind === 'income' ? 'luong' : pick(ids),
      note: pick(['phở', '2 ly trà sữa', 'grab', '', 'tiền nhà tháng 11']),
      ...(chance(0.05) ? { fixedItemId: 'nha' } : {}),
      ...(chance(0.05) ? { goalId: 'quy' } : {}),
    });
  });
  const marks = Array.from({ length: int(0, 5) }, () => ({ date: `2026-11-${String(int(1, 30)).padStart(2, '0')}`, noSpend: true as const }));
  const p = chance(0.5) ? plan({ month, expectedIncome: 15_000_000, categoryLimits: chance(0.5) ? { 'an-uong': 1_500_000 } : {} }) : undefined;
  const today = pick(['2026-11-18', '2026-12-01']);
  const sum = (m: string, k: 'income' | 'expense') =>
    txs.filter((t) => t.date.startsWith(m) && (k === 'income' ? t.kind === 'income' : t.kind === 'expense' || t.kind === 'refund')).reduce((a, t) => a + (t.kind === 'refund' ? -t.amount : t.amount), 0);
  const nameOf = (id: string) => names[id] ?? 'Khác';
  const monthInput = monthReviewInput({ month, today, txs, marks, plan: p, income: sum(month, 'income'), expense: sum(month, 'expense'), prevExpense: sum('2026-10', 'expense'), nameOf });
  const ws = '2026-11-16';
  const inWeek = (from: string) => txs.filter((t) => t.date >= from && t.date <= addDays(from, 6) && (t.kind === 'expense' || t.kind === 'refund')).reduce((a, t) => a + (t.kind === 'refund' ? -t.amount : t.amount), 0);
  const weekInput = weekReviewInput({
    weekStart: ws, today, txs, marks, expense: inWeek(ws), prevExpense: inWeek(addDays(ws, -7)),
    topIncrease: chance(0.5) ? { name: 'Đi lại', delta: int(1, 500) * 1000 } : null, daysLogged: int(0, 7), planWeekly: chance(0.5) ? 1_200_000 : null, nameOf,
  });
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
    const m = monthReviewInput({ month: '2026-11', today: '2026-11-20', txs, marks, plan: plan({ month: '2026-11', expectedIncome: 10_000_000, categoryLimits: { 'an-uong': 200_000 } }), income: 0, expense: 8_150_000, prevExpense: 400_000, nameOf });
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
    const w = weekReviewInput({ weekStart: '2026-11-23', today: '2026-11-25', txs, marks: [], expense: 260_000, prevExpense: 0, topIncrease: null, daysLogged: 3, planWeekly: 0, nameOf });
    expect(w).toMatchObject({ finished: false, daysPassed: 3, top: { name: 'Đi lại', amount: 140_000 }, planWeekly: null, largest: { what: 'bún chả', amount: 120_000 } });
  });
});

// ---------- Câu chốt nguyên văn (viết tay, không dùng snapshot tự động) ----------

/** Tháng đã hết, có kế hoạch và vượt, Cà phê tăng mạnh, có thu. */
const SAMPLE_MONTH_OVER: LocalMonthInput = {
  kind: 'month',
  month: '2026-11',
  finished: true,
  income: 18_000_000,
  expense: 9_450_000,
  prevExpense: 7_800_000,
  categories: [
    { name: 'Ăn uống', amount: 3_900_000, prev: 3_600_000 },
    { name: 'Cà phê/Đồ uống', amount: 1_250_000, prev: 620_000 },
    { name: 'Mua sắm', amount: 1_100_000, prev: 1_400_000 },
  ],
  plan: { flexMonth: 6_000_000, flexSpent: 6_850_000, daysLeft: 0 },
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
  income: 0,
  expense: 3_720_000,
  prevExpense: 9_450_000,
  categories: [
    { name: 'Ăn uống', amount: 1_850_000, prev: 3_900_000, limit: 2_000_000 },
    { name: 'Đi lại', amount: 640_000, prev: 500_000 },
    { name: 'Giải trí', amount: 420_000, prev: 300_000 },
  ],
  plan: { flexMonth: 6_000_000, flexSpent: 3_400_000, daysLeft: 20 },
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
  daysPassed: 7,
  expense: 1_310_000,
  prevExpense: 1_720_000,
  topIncrease: { name: 'Đi lại', delta: 95_000 },
  top: { name: 'Ăn uống', amount: 760_000 },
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
            'Kế hoạch 6.000.000 ₫, đã chi 6.850.000 ₫, vượt 850.000 ₫.',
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
          suggestion: 'Từ nay đến cuối tháng, giữ mỗi ngày quanh 130.000 ₫ là ổn.',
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
          suggestion: 'Từ giờ mỗi ngày quanh 130.000 ₫, ví xin đấy.',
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
      expect(used).toContain('s_cut_top');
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
    const wk: LocalWeekInput = { ...SAMPLE_WEEK, topIncrease: { name: 'Sức khỏe', delta: 400_000, essential: true } };
    for (const tone of TONES) expect(slots(wk, tone).used).not.toContain('s_week_cut');
    const txs = [tx({ amount: 3_000_000, date: '2026-11-24', categoryId: 'di-lai', fixedItemId: 'thue-xe' })];
    const w = weekReviewInput({
      weekStart: '2026-11-23', today: '2026-11-30', txs, marks: [], expense: 3_000_000, prevExpense: 0,
      topIncrease: { name: 'Đi lại', delta: 3_000_000, categoryId: 'di-lai' }, daysLogged: 6, planWeekly: null, nameOf: () => 'Đi lại',
    });
    expect(w.topIncrease).toEqual({ name: 'Đi lại', delta: 3_000_000, essential: true });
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
