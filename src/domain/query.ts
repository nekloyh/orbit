/**
 * Hỏi đáp chi tiêu (SPEC-v0.3 §2.1). Q-01: hàm truy vấn chạy trên máy, mọi con số do app tính.
 * Q-02: hiểu câu hỏi bằng quy tắc, không cần AI. AI (Q-04) chỉ chọn hàm và diễn đạt từ `facts`.
 * Chi = chi − hoàn tiền; thu = thu nhập (như Thống kê, SPEC F-24). Không tính vay nợ, góp quỹ, chuyển ví.
 * v0.16 (gói H): thêm loại câu chỉ trả lời trên máy (kỳ mới, so hai kỳ bất kỳ, theo ghi chú, ngân sách, quỹ, vay nợ);
 * bộ định tuyến AI không biết các loại này nên không được gọi cho chúng.
 */
import { categorySpend, computeBudget, dailyRangeLabel, flexMonthOf, monthTotals, todayLeft } from './budget';
import { addDays, addMonths, diffDays, monthEnd, monthOf, monthStart, weekStart } from './dates';
import { debtStatuses, goalBalance, personKey } from './ledgers';
import { formatNumber, formatPercent, formatVND } from './money';
import { guessCategory } from './parseLine';
import { normalizeText } from './text';
import type { Category, Debt, Goal, MonthPlan, Transaction } from './types';
import { DEFAULT_WALLETS, allWallets, walletBalances } from './wallets';

/** Kỳ bộ định tuyến AI biết (lược đồ của nó dùng đúng danh sách này). */
export const PERIODS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'month', 'this_year'] as const;
export type PeriodKey = (typeof PERIODS)[number];
/** Kỳ chỉ quy tắc trên máy hiểu (gói H): hôm kia, N ngày qua, năm ngoái. */
export const LOCAL_PERIODS = ['day_before_yesterday', 'last_days', 'last_year'] as const;
export type AskPeriodKey = PeriodKey | (typeof LOCAL_PERIODS)[number];
/** "N ngày qua": N từ 2 đến 90. */
export const MIN_DAYS = 2;
export const MAX_DAYS = 90;

/** Hàm bộ định tuyến AI chọn được. */
export const QUERY_FNS = ['total_expense', 'total_income', 'top_category', 'largest_expense', 'daily_average', 'compare', 'wallet_balance'] as const;
export type QueryFn = (typeof QUERY_FNS)[number];
/** Hàm chỉ chạy theo quy tắc trên máy (gói H). */
export const LOCAL_FNS = ['note_total', 'budget_left', 'fund_balance', 'debt_balance'] as const;
export type AskFn = QueryFn | (typeof LOCAL_FNS)[number];

/** Mô tả hàm cho AI chọn (Q-04) và cho "Vì sao?". */
export const QUERY_FN_INFO: Record<QueryFn, string> = {
  total_expense: 'tổng chi trong kỳ, có thể theo một danh mục chi',
  total_income: 'tổng thu trong kỳ, có thể theo một danh mục thu',
  top_category: 'danh mục chi nhiều nhất trong kỳ',
  largest_expense: 'khoản chi lớn nhất trong kỳ',
  daily_average: 'chi trung bình mỗi ngày trong kỳ',
  compare: 'so sánh tổng chi kỳ này với kỳ liền trước',
  wallet_balance: 'số dư hiện tại của một ví hoặc mọi ví',
};

/** Mô tả mọi hàm cho "Vì sao?". */
export const ASK_FN_INFO: Record<AskFn, string> = {
  ...QUERY_FN_INFO,
  note_total: 'tổng tiền và số khoản có ghi chú chứa một cụm từ',
  budget_left: 'phần còn tiêu được theo kế hoạch tháng',
  fund_balance: 'số dư một quỹ hoặc mọi quỹ',
  debt_balance: 'số còn phải thu, phải trả trong sổ vay nợ',
};

/** Một kỳ nêu trong câu hỏi. */
export interface PeriodSpec {
  period: AskPeriodKey;
  month?: number;
  /** Số ngày khi period = 'last_days'. */
  days?: number;
}

/** Cụm từ tìm trong ghi chú: key đã chuẩn hóa để so, label giữ dấu như người dùng gõ để hiện. */
export interface NotePhrase {
  key: string;
  label: string;
  /** Câu hỏi có dấu dù cụm này không có dấu ("Lan", "hoa"): coi cụm là viết đúng dấu khi so ghi chú. */
  accented?: true;
}

export interface Query {
  fn: AskFn;
  period: AskPeriodKey;
  /** Tháng 1–12 khi period = 'month'. */
  month?: number;
  /** Số ngày khi period = 'last_days'. */
  days?: number;
  categoryId?: string;
  walletId?: string;
  /** compare: kỳ để so khi không phải kỳ liền trước. */
  against?: PeriodSpec;
  /** note_total: các cụm tìm trong ghi chú, thử lần lượt, cụm đầu tiên có khoản khớp được dùng. */
  notes?: NotePhrase[];
  /** note_total: câu hỏi số lần ("mấy lần"). */
  count?: true;
  /** note_total: chỉ tìm khoản chi hoặc khoản thu; không nêu thì tìm khoản chi trước. */
  kind?: 'expense' | 'income';
  /** fund_balance: quỹ được hỏi. */
  goalId?: string;
  /** fund_balance: tên quỹ người dùng nêu nhưng không có quỹ nào như vậy. */
  goalName?: string;
  /** fund_balance: hỏi quỹ còn thiếu bao nhiêu so với mục tiêu. */
  shortfall?: true;
  /** debt_balance: người khác nợ mình, mình nợ người khác, hay cả hai. */
  direction?: 'lent' | 'borrowed' | 'both';
}

export interface Period {
  key: AskPeriodKey;
  from: string;
  to: string;
  /** "tháng này", "tuần trước", "tháng 11", "tháng 11/2025", "7 ngày qua". */
  label: string;
}

export interface QueryAnswer {
  query: Query;
  period: Period;
  /** Câu trả lời trên máy (dùng khi không có AI hoặc câu AI sai số). */
  headline: string;
  /** Số lớn hiện dưới câu trả lời; null nếu không có (ví dụ chưa có khoản chi). */
  big: number | null;
  /** Bảng số liệu bên dưới. */
  rows: { label: string; value: string }[];
  /**
   * Số tổng hợp gửi cho AI diễn đạt, và hiện ở "Vì sao?". Chỉ số và tên danh mục, không có ghi chú.
   * Loại câu chỉ trên máy (isLocalQuery, hỏi theo ghi chú) không bao giờ gửi facts đi; vay nợ để trống vì có tên người.
   */
  facts: { label: string; value: string }[];
}

/** Câu hỏi thuộc loại chỉ trả lời trên máy: không gọi bộ định tuyến AI, không gửi số liệu cho AI diễn đạt. */
export function isLocalQuery(q: Query): boolean {
  return !(QUERY_FNS as readonly string[]).includes(q.fn) || !(PERIODS as readonly string[]).includes(q.period) || !!q.against;
}

const pad = (n: number) => String(n).padStart(2, '0');

function monthPeriod(key: AskPeriodKey, month: string, today: string, label?: string): Period {
  const n = Number(month.slice(5, 7));
  const sameYear = month.slice(0, 4) === today.slice(0, 4);
  return { key, from: monthStart(month), to: monthEnd(month), label: label ?? (sameYear ? `tháng ${n}` : `tháng ${n}/${month.slice(0, 4)}`) };
}

const clampDays = (n: number | undefined) => Math.min(MAX_DAYS, Math.max(MIN_DAYS, Math.round(n ?? 7)));

/** Khoảng ngày của một kỳ. "Tháng N" lớn hơn tháng hiện tại là tháng N của năm trước. "N ngày qua" gồm cả hôm nay. */
export function resolvePeriod(key: AskPeriodKey, today: string, month?: number, days?: number): Period {
  switch (key) {
    case 'day_before_yesterday': {
      const d = addDays(today, -2);
      return { key, from: d, to: d, label: 'hôm kia' };
    }
    case 'last_days': {
      const n = clampDays(days);
      return { key, from: addDays(today, -(n - 1)), to: today, label: `${n} ngày qua` };
    }
    case 'last_year': {
      const y = String(Number(today.slice(0, 4)) - 1);
      return { key, from: `${y}-01-01`, to: `${y}-12-31`, label: `năm ${y}` };
    }
    case 'today':
      return { key, from: today, to: today, label: 'hôm nay' };
    case 'yesterday': {
      const d = addDays(today, -1);
      return { key, from: d, to: d, label: 'hôm qua' };
    }
    case 'this_week': {
      const ws = weekStart(today);
      return { key, from: ws, to: addDays(ws, 6), label: 'tuần này' };
    }
    case 'last_week': {
      const ws = addDays(weekStart(today), -7);
      return { key, from: ws, to: addDays(ws, 6), label: 'tuần trước' };
    }
    case 'this_month':
      return monthPeriod(key, monthOf(today), today, 'tháng này');
    case 'last_month':
      return monthPeriod(key, addMonths(monthOf(today), -1), today, 'tháng trước');
    case 'month': {
      const current = Number(today.slice(5, 7));
      const n = month && Number.isInteger(month) && month >= 1 && month <= 12 ? month : current;
      const year = Number(today.slice(0, 4)) - (n > current ? 1 : 0);
      return monthPeriod(key, `${year}-${pad(n)}`, today);
    }
    case 'this_year': {
      const y = today.slice(0, 4);
      return { key, from: `${y}-01-01`, to: `${y}-12-31`, label: `năm ${y}` };
    }
  }
}

const isYear = (k: AskPeriodKey) => k === 'this_year' || k === 'last_year';

/** Kỳ liền trước, cùng loại: hôm qua của hôm nay, tuần trước của tuần này, tháng trước của tháng N. */
export function previousPeriod(p: Period, today: string): Period {
  if (p.key === 'last_days') {
    const n = diffDays(p.to, p.from) + 1;
    return { key: p.key, from: addDays(p.from, -n), to: addDays(p.from, -1), label: `${n} ngày trước đó` };
  }
  if (p.from === p.to) {
    const d = addDays(p.from, -1);
    return { key: p.key, from: d, to: d, label: diffDays(today, d) === 1 ? 'hôm qua' : `ngày ${Number(d.slice(8))}/${Number(d.slice(5, 7))}` };
  }
  if (p.key === 'this_week' || p.key === 'last_week') {
    const from = addDays(p.from, -7);
    return { key: p.key, from, to: addDays(from, 6), label: p.key === 'this_week' ? 'tuần trước' : 'tuần trước nữa' };
  }
  if (isYear(p.key)) {
    const y = String(Number(p.from.slice(0, 4)) - 1);
    return { key: p.key, from: `${y}-01-01`, to: `${y}-12-31`, label: `năm ${y}` };
  }
  const prev = addMonths(monthOf(p.from), -1);
  return monthPeriod(p.key, prev, today, p.key === 'this_month' ? 'tháng trước' : undefined);
}

/** Ngày cuối đã qua của kỳ (kỳ đang chạy tính đến hôm nay); null nếu kỳ chưa bắt đầu. */
function lastElapsed(p: Period, today: string): string | null {
  if (p.from > today) return null;
  return p.to < today ? p.to : today;
}

function inRange(t: Transaction, from: string, to: string): boolean {
  return t.date >= from && t.date <= to;
}

function expenseOf(t: Transaction): number {
  return t.kind === 'expense' ? t.amount : t.kind === 'refund' ? -t.amount : 0;
}

function sumExpense(txs: Transaction[], from: string, to: string, categoryId?: string): number {
  let s = 0;
  for (const t of txs) if (inRange(t, from, to) && (!categoryId || t.categoryId === categoryId)) s += expenseOf(t);
  return Math.max(0, s);
}

function sumIncome(txs: Transaction[], from: string, to: string, categoryId?: string): number {
  let s = 0;
  for (const t of txs) if (t.kind === 'income' && inRange(t, from, to) && (!categoryId || t.categoryId === categoryId)) s += t.amount;
  return s;
}

function byCategory(txs: Transaction[], from: string, to: string): { categoryId: string; amount: number }[] {
  const by = new Map<string, number>();
  for (const t of txs) {
    if (!inRange(t, from, to) || !t.categoryId) continue;
    const v = expenseOf(t);
    if (v) by.set(t.categoryId, (by.get(t.categoryId) ?? 0) + v);
  }
  return [...by]
    .filter(([, a]) => a > 0)
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Dữ liệu cho runQuery. txs chỉ cần phủ các khoảng ngày queryNeeds trả về (và khoản gắn quỹ/khoản vay khi hỏi quỹ, vay nợ).
 * walletBalances: số dư ví đọc sẵn (ledgerSums); không có thì tính từ txs và walletOpening.
 */
export interface QueryContext {
  txs: Transaction[];
  categories: Category[];
  walletOpening?: Record<string, number>;
  walletBalances?: Record<string, number>;
  today: string;
  /** Kế hoạch tháng này (budget_left); null là chưa có. */
  plan?: MonthPlan | null;
  goals?: Goal[];
  debts?: Debt[];
}

/** Q-01: chạy một truy vấn. Mọi số trong câu trả lời đến từ đây. */
export function runQuery(q: Query, ctx: QueryContext): QueryAnswer {
  const { txs, categories, today } = ctx;
  const period = resolvePeriod(q.period, today, q.month, q.days);
  const name = (id: string | undefined) => categories.find((c) => c.id === id)?.name ?? 'Khác';
  const end = lastElapsed(period, today);
  const ongoing = end !== null && end < period.to;
  const upTo = ongoing ? ` (tính đến hôm nay)` : '';
  const base = { query: q, period };
  /** Danh mục chi đang lọc (largest_expense, daily_average, compare): luôn nêu trong câu và nhãn số liệu. */
  const forCat = q.categoryId ? ` cho ${name(q.categoryId)}` : '';

  switch (q.fn) {
    case 'total_expense':
    case 'total_income': {
      const income = q.fn === 'total_income';
      const cat = q.categoryId ? name(q.categoryId) : null;
      const v = income ? sumIncome(txs, period.from, period.to, q.categoryId) : sumExpense(txs, period.from, period.to, q.categoryId);
      const what = income ? (cat ? `thu từ ${cat}` : 'thu') : cat ? `chi cho ${cat}` : 'chi';
      const rows = [{ label: income ? 'Tổng thu' : 'Tổng chi', value: formatVND(v) }];
      if (cat) rows.push({ label: income ? 'Tổng thu mọi nguồn' : 'Tổng chi mọi danh mục', value: formatVND(income ? sumIncome(txs, period.from, period.to) : sumExpense(txs, period.from, period.to)) });
      return {
        ...base,
        headline: `${cap(period.label)} ${what} ${formatVND(v)}${upTo}.`,
        big: v,
        rows,
        facts: [{ label: `${cap(what)} ${period.label}${upTo}`, value: formatVND(v) }, ...(cat ? [{ label: rows[1]!.label, value: rows[1]!.value }] : [])],
      };
    }
    case 'top_category': {
      const cats = byCategory(txs, period.from, period.to);
      // Tỷ trọng tính trên các danh mục có chi (như Thống kê); "Tổng chi" giống total_expense (chi − hoàn tiền).
      const shareBase = cats.reduce((s, c) => s + c.amount, 0);
      const total = sumExpense(txs, period.from, period.to);
      const top = cats[0];
      if (!top) return { ...base, headline: `${cap(period.label)} chưa có khoản chi nào.`, big: null, rows: [], facts: [{ label: `Tổng chi ${period.label}`, value: formatVND(total) }] };
      const rows = cats.slice(0, 3).map((c) => ({ label: name(c.categoryId), value: `${formatVND(c.amount)} · ${formatPercent(c.amount / shareBase)}` }));
      return {
        ...base,
        headline: `${cap(period.label)} chi nhiều nhất cho ${name(top.categoryId)}: ${formatVND(top.amount)}, ${formatPercent(top.amount / shareBase)} tổng chi${upTo}.`,
        big: top.amount,
        rows,
        facts: [{ label: `Tổng chi ${period.label}`, value: formatVND(total) }, ...rows.map((r) => ({ label: `Chi ${r.label}`, value: r.value }))],
      };
    }
    case 'largest_expense': {
      let best: Transaction | null = null;
      for (const t of txs) {
        if (t.kind !== 'expense' || !inRange(t, period.from, period.to) || (q.categoryId && t.categoryId !== q.categoryId)) continue;
        if (!best || t.amount > best.amount) best = t;
      }
      const what = `Khoản chi${forCat} lớn nhất ${period.label}`;
      if (!best) return { ...base, headline: `${cap(period.label)} chưa có khoản chi${forCat} nào.`, big: null, rows: [], facts: [] };
      const day = `${Number(best.date.slice(8))}/${Number(best.date.slice(5, 7))}`;
      return {
        ...base,
        headline: `${what} là ${formatVND(best.amount)}${forCat ? '' : ` cho ${name(best.categoryId ?? undefined)}`}, ngày ${day}${best.note ? ` (${best.note})` : ''}.`,
        big: best.amount,
        rows: [
          { label: 'Danh mục', value: name(best.categoryId ?? undefined) },
          { label: 'Ngày', value: day },
          ...(best.note ? [{ label: 'Ghi chú', value: best.note }] : []),
        ],
        // Q-04: chỉ gửi số tiền của khoản lớn nhất; danh mục, ngày, ghi chú của nó chỉ hiện trên máy.
        facts: [{ label: what, value: formatVND(best.amount) }],
      };
    }
    case 'daily_average': {
      if (!end) return { ...base, headline: `${cap(period.label)} chưa bắt đầu.`, big: null, rows: [], facts: [] };
      const days = diffDays(end, period.from) + 1;
      const total = sumExpense(txs, period.from, end, q.categoryId);
      const avg = Math.round(total / days);
      return {
        ...base,
        headline: `${cap(period.label)} chi${forCat} trung bình ${formatVND(avg)} mỗi ngày (${formatVND(total)} trong ${days} ngày).`,
        big: avg,
        rows: [
          { label: `Tổng chi${forCat}`, value: formatVND(total) },
          { label: 'Số ngày', value: `${days} ngày${ongoing ? ', tính đến hôm nay' : ''}` },
        ],
        facts: [
          { label: `Chi${forCat} trung bình mỗi ngày ${period.label}`, value: formatVND(avg) },
          { label: `Tổng chi${forCat}`, value: formatVND(total) },
          { label: 'Số ngày', value: `${days} ngày` },
        ],
      };
    }
    case 'compare': {
      const prev = q.against ? resolvePeriod(q.against.period, today, q.against.month, q.against.days) : previousPeriod(period, today);
      if (!end) return { ...base, headline: `${cap(period.label)} chưa bắt đầu.`, big: null, rows: [], facts: [] };
      // Kỳ đang chạy so với cùng số ngày của kỳ trước, để công bằng; năm thì so tới cùng ngày, cùng tháng năm trước.
      const days = diffDays(end, period.from) + 1;
      const prevEnd = !ongoing ? prev.to : isYear(period.key) ? prev.from.slice(0, 4) + end.slice(4) : addDays(prev.from, days - 1);
      const now = sumExpense(txs, period.from, end, q.categoryId);
      const before = sumExpense(txs, prev.from, prevEnd < prev.to ? prevEnd : prev.to, q.categoryId);
      const whole = sumExpense(txs, prev.from, prev.to, q.categoryId);
      const prevLabel = ongoing ? `cùng kỳ ${prev.label}` : prev.label;
      const change = before > 0 ? (now - before) / before : null;
      const spent = `${cap(period.label)} chi${forCat} ${formatVND(now)}`;
      const headline =
        change === null
          ? `${spent}${upTo}; ${prevLabel} chưa có khoản chi${forCat} để so${ongoing && whole > 0 ? ` (cả ${prev.label} ${formatVND(whole)})` : ''}.`
          : now === before
            ? `${spent}, bằng ${prevLabel}.`
            : `${spent}, ${now > before ? 'nhiều' : 'ít'} hơn ${prevLabel} ${formatPercent(Math.abs(change))} (${formatVND(before)}).`;
      const rows = [
        { label: cap(period.label) + (ongoing ? ' (đến hôm nay)' : ''), value: formatVND(now) },
        { label: cap(prevLabel), value: formatVND(before) },
        ...(ongoing ? [{ label: `Cả ${prev.label}`, value: formatVND(whole) }] : []),
      ];
      return {
        ...base,
        headline,
        big: now,
        rows,
        facts: [
          ...(q.categoryId ? [{ label: 'Danh mục', value: name(q.categoryId) }] : []),
          ...rows,
          ...(change === null ? [] : [{ label: 'Chênh lệch', value: `${now >= before ? '+' : '−'}${formatPercent(Math.abs(change))}` }]),
        ],
      };
    }
    case 'wallet_balance': {
      const balances = ctx.walletBalances ?? walletBalances(txs, ctx.walletOpening);
      const list = allWallets();
      const wallet = list.find((w) => w.id === q.walletId);
      const fmt = (v: number) => `${v < 0 ? '−' : ''}${formatNumber(Math.abs(v))} ₫`;
      // Số liệu gửi cho AI chỉ nêu tên gốc của ba ví có sẵn (kể cả khi đã đổi tên); ví tự thêm gọi chung "Ví n" (D-59, D-60).
      const factName = (w: { id: string; name: string }) =>
        DEFAULT_WALLETS.find((d) => d.id === w.id)?.name ?? `Ví ${list.findIndex((x) => x.id === w.id) + 1}`;
      if (wallet) {
        const v = balances[wallet.id] ?? 0;
        return { ...base, headline: `${wallet.name} còn ${fmt(v)}.`, big: v, rows: [], facts: [{ label: `Số dư ${factName(wallet)}`, value: fmt(v) }] };
      }
      const rows = list.map((w) => ({ label: w.name, value: fmt(balances[w.id] ?? 0) }));
      const total = list.reduce((s, w) => s + (balances[w.id] ?? 0), 0);
      return {
        ...base,
        headline: `Tổng các ví còn ${fmt(total)}.`,
        big: total,
        rows,
        facts: [...list.map((w) => ({ label: `Số dư ${factName(w)}`, value: fmt(balances[w.id] ?? 0) })), { label: 'Tổng các ví', value: fmt(total) }],
      };
    }
    case 'note_total':
      return noteAnswer(q, period, ctx, upTo);
    case 'budget_left':
      return budgetAnswer(q, period, ctx);
    case 'fund_balance':
      return fundAnswer(q, period, ctx);
    case 'debt_balance':
      return debtAnswer(q, period, ctx);
  }
}

// ---------- Gói H: hàm chỉ chạy trên máy ----------

const hasMarks = (s: string) => /[\u0300-\u036f]/.test(s.normalize('NFD')) || /đ/i.test(s);

/** Các từ của một chuỗi (NFC, giữ chữ hoa để nhận chỗ nối kiểu "GrabBike"). */
const wordsOf = (s: string) => s.normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

type WordMatch = 'exact' | 'plain' | null;

/**
 * So một từ ghi chú (đã chữ thường) với một từ của cụm hỏi. accented: câu hỏi có dấu, nên từ hỏi được coi là viết đúng dấu
 * kể cả khi nó không có dấu ("hoa", "Lan"). Khi đó từ ghi chú có dấu phải trùng cả dấu ("hoa" không khớp "hóa"); từ ghi chú
 * không dấu thì so bỏ dấu (người gõ ghi chú không dấu). Câu hỏi không dấu thì so bỏ dấu. 'exact': trùng nguyên văn.
 */
function wordMatch(n: string, q: string, accented: boolean): WordMatch {
  if (n === q) return 'exact';
  if (accented && hasMarks(n)) return null;
  return normalizeText(n) === normalizeText(q) ? 'plain' : null;
}

/**
 * Cách ghi chú chứa cụm: so theo từng từ, nguyên từ ("tra" không khớp "trang", "nhẫn" không khớp "nhanh"). Riêng từ cuối
 * được khớp phần đầu của một từ viết liền mà chữ kế tiếp là chữ hoa ("grab" khớp "GrabBike", không khớp "grabfood").
 * 'exact' khi mọi từ trùng nguyên văn; 'plain' khi có từ chỉ trùng sau khi bỏ dấu; null khi không chứa.
 */
export function noteMatchKind(note: string, phrase: NotePhrase): WordMatch {
  const accented = !!phrase.accented || phrase.label !== phrase.key;
  const q = accented ? wordsOf(phrase.label.toLowerCase()) : phrase.key.split(' ').filter(Boolean);
  const raw = wordsOf(note);
  const n = raw.map((w) => w.toLowerCase());
  if (!q.length) return null;
  let best: WordMatch = null;
  for (let i = 0; i + q.length <= n.length; i++) {
    let kind: WordMatch = 'exact';
    for (let j = 0; j < q.length && kind; j++) {
      let m = wordMatch(n[i + j]!, q[j]!, accented);
      if (!m && j === q.length - 1) {
        // Chỗ nối kiểu "GrabBike": phần đầu của từ trùng từ hỏi, chữ ngay sau là chữ hoa.
        const w = raw[i + j]!;
        const len = q[j]!.length;
        if (len >= 3 && w.length > len && /\p{Lu}/u.test(w.charAt(len))) m = wordMatch(n[i + j]!.slice(0, len), q[j]!, accented);
      }
      kind = !m ? null : m === 'plain' ? 'plain' : kind;
    }
    if (kind === 'exact') return 'exact';
    best ??= kind;
  }
  return best;
}

/** Ghi chú có chứa cụm không (xem noteMatchKind). */
export function noteHas(note: string, phrase: NotePhrase): boolean {
  return noteMatchKind(note, phrase) !== null;
}

interface NoteHit {
  phrase: NotePhrase;
  kind: 'expense' | 'income';
  items: Transaction[];
  /** Hoàn tiền có cùng cụm ghi chú (chỉ nêu, không trừ). */
  refunds: number;
  /** Có ít nhất một khoản khớp nguyên văn, không chỉ khớp sau khi bỏ dấu. */
  exact: boolean;
}

const sumAmount = (xs: Transaction[]) => xs.reduce((s, t) => s + t.amount, 0);
const dayMonth = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** Cụm đầu tiên có khoản khớp trong các khoản của kỳ; khoản chi được thử trước khoản thu. */
function noteMatch(q: Pick<Query, 'notes' | 'kind'>, inPeriod: Transaction[]): NoteHit | null {
  const kinds: ('expense' | 'income')[] = q.kind ? [q.kind] : ['expense', 'income'];
  for (const phrase of q.notes ?? []) {
    for (const kind of kinds) {
      const kinds = inPeriod.filter((t) => t.kind === kind).map((t) => [t, noteMatchKind(t.note, phrase)] as const);
      const items = kinds.filter(([, m]) => m).map(([t]) => t);
      if (!items.length) continue;
      const refunds = kind === 'expense' ? sumAmount(inPeriod.filter((t) => t.kind === 'refund' && noteHas(t.note, phrase))) : 0;
      return { phrase, kind, items, refunds, exact: kinds.some(([, m]) => m === 'exact') };
    }
  }
  return null;
}

/**
 * Câu tổng chi/thu có danh mục đoán theo từ khóa ("uống trà sữa" → Cà phê/Đồ uống): nếu trong kỳ có khoản mà ghi chú
 * chứa đúng cụm người dùng nói thì trả lời theo ghi chú (sát câu hỏi hơn); không có thì null, giữ câu hỏi theo danh mục.
 * Chỉ khớp sau khi bỏ dấu (không khoản nào trùng nguyên văn) thì chưa chắc, cũng giữ câu hỏi theo danh mục.
 */
export function noteQueryFor(query: Query, noteAlt: NotePhrase[], txs: Transaction[], today: string): Query | null {
  if (query.fn !== 'total_expense' && query.fn !== 'total_income') return null;
  const period = resolvePeriod(query.period, today, query.month, query.days);
  const q: Query = {
    fn: 'note_total',
    period: query.period,
    ...(query.month ? { month: query.month } : {}),
    ...(query.days ? { days: query.days } : {}),
    notes: noteAlt,
    kind: query.fn === 'total_income' ? 'income' : 'expense',
  };
  return noteMatch(q, txs.filter((t) => inRange(t, period.from, period.to)))?.exact ? q : null;
}

function noteAnswer(q: Query, period: Period, ctx: QueryContext, upTo: string): QueryAnswer {
  const inPeriod = ctx.txs.filter((t) => inRange(t, period.from, period.to));
  const name = (id: string | undefined) => ctx.categories.find((c) => c.id === id)?.name ?? 'Khác';
  const P = cap(period.label);
  const base = { query: q, period };
  const detail = (items: Transaction[], income: boolean, refunds: number) => {
    const top = items.reduce((a, b) => (b.amount > a.amount ? b : a));
    return [
      { label: income ? 'Tổng thu' : 'Tổng chi', value: formatVND(sumAmount(items)) },
      { label: 'Số khoản', value: `${items.length} khoản` },
      { label: income ? 'Khoản thu lớn nhất' : 'Khoản chi lớn nhất', value: `${formatVND(top.amount)} · ngày ${dayMonth(top.date)}` },
      ...(refunds ? [{ label: 'Hoàn tiền (chưa trừ ở trên)', value: formatVND(refunds) }] : []),
    ];
  };

  const hit = noteMatch(q, inPeriod);
  if (hit) {
    const total = sumAmount(hit.items);
    const n = hit.items.length;
    const label = hit.phrase.label;
    const income = hit.kind === 'income';
    const headline = q.count
      ? `${P} có ${n} khoản ${income ? 'thu' : 'chi'} có ghi chú "${label}", tổng ${formatVND(total)}${upTo}.`
      : income
        ? `${P} thu ${formatVND(total)} từ ${n} khoản có ghi chú "${label}"${upTo}.`
        : `${P} chi ${formatVND(total)} cho ${n} khoản có ghi chú "${label}"${upTo}.`;
    const rows = [{ label: 'Ghi chú có', value: `"${label}"` }, ...detail(hit.items, income, hit.refunds)];
    return { ...base, headline, big: total, rows, facts: rows };
  }

  // Không thấy ghi chú nào khớp: nói rõ, không trả 0 như thể đã tính.
  const notes = q.notes ?? [];
  const broadest = notes[notes.length - 1]?.label;
  if (broadest !== undefined && !q.categoryId) {
    const what = q.kind === 'expense' ? 'khoản chi nào' : q.kind === 'income' ? 'khoản thu nào' : 'khoản nào';
    const seen = inPeriod.filter((t) => t.kind === 'expense' || t.kind === 'income').length;
    return {
      ...base,
      headline: `${P} không thấy ${what} có ghi chú "${broadest}".`,
      big: null,
      rows: [{ label: `Đã xem các khoản thu, chi ${period.label}`, value: `${seen} khoản` }],
      facts: [],
    };
  }
  // Đếm theo danh mục (hoặc mọi khoản chi), nói rõ là theo danh mục khi đã tìm ghi chú mà không thấy.
  const income = q.kind === 'income';
  const word = income ? 'thu' : 'chi';
  const ofCat = (t: Transaction) => !q.categoryId || t.categoryId === q.categoryId;
  const items = inPeriod.filter((t) => t.kind === (income ? 'income' : 'expense') && ofCat(t));
  const refunds = income ? 0 : sumAmount(inPeriod.filter((t) => t.kind === 'refund' && ofCat(t)));
  const forCat = q.categoryId ? ` ${income ? 'từ' : 'cho'} ${name(q.categoryId)}` : '';
  const missed = broadest !== undefined ? `${P} không thấy khoản nào có ghi chú "${broadest}"` : null;
  if (!items.length) {
    return {
      ...base,
      headline: missed ? `${missed}, cũng chưa có khoản ${word}${forCat} nào.` : `${P} chưa có khoản ${word}${forCat} nào.`,
      big: null,
      rows: [],
      facts: [],
    };
  }
  const total = sumAmount(items);
  const headline = missed
    ? `${missed}; ${name(q.categoryId)} có ${items.length} khoản ${word}, tổng ${formatVND(total)}${upTo}.`
    : `${P} có ${items.length} khoản ${word}${forCat}, tổng ${formatVND(total)}${upTo}.`;
  const rows = [...(q.categoryId ? [{ label: 'Danh mục', value: name(q.categoryId) }] : []), ...detail(items, income, refunds)];
  return { ...base, headline, big: total, rows, facts: rows };
}

function budgetAnswer(q: Query, period: Period, ctx: QueryContext): QueryAnswer {
  const { today } = ctx;
  const base = { query: q, period };
  const month = monthOf(today);
  const monthTxs = ctx.txs.filter((t) => monthOf(t.date) === month);
  const plan = ctx.plan ?? null;
  if (q.categoryId) {
    const cat = ctx.categories.find((c) => c.id === q.categoryId)?.name ?? 'Khác';
    const spent = categorySpend(monthTxs, month, q.categoryId);
    const limit = plan?.categoryLimits[q.categoryId] ?? 0;
    if (limit <= 0) {
      return { ...base, headline: `${cat} chưa có hạn mức tháng này.`, big: null, rows: [{ label: `Đã chi cho ${cat} tháng này`, value: formatVND(spent) }], facts: [] };
    }
    const left = limit - spent;
    const rows = [
      { label: 'Hạn mức tháng này', value: formatVND(limit) },
      { label: 'Đã chi', value: formatVND(spent) },
      { label: left >= 0 ? 'Còn lại' : 'Vượt hạn mức', value: formatVND(Math.abs(left)) },
    ];
    return {
      ...base,
      headline:
        left > 0
          ? `${cat} tháng này còn ${formatVND(left)} trong hạn mức ${formatVND(limit)}.`
          : left === 0
            ? `${cat} tháng này đã dùng hết hạn mức ${formatVND(limit)}.`
            : `${cat} tháng này đã vượt hạn mức ${formatVND(-left)}.`,
      big: left,
      rows,
      facts: rows,
    };
  }
  // Như Tổng quan (D-58): kế hoạch có tiền để tiêu thì mới có "còn để tiêu".
  if (!plan || flexMonthOf(plan) <= 0) {
    const t = monthTotals(monthTxs, month);
    return {
      ...base,
      headline: `Tháng này chưa có kế hoạch chi tiêu, nên chưa tính được ${period.key === 'today' ? 'hôm nay ' : ''}còn tiêu được bao nhiêu.`,
      big: null,
      rows: [
        { label: 'Tổng thu tháng này', value: formatVND(t.income) },
        { label: 'Tổng chi tháng này', value: formatVND(t.expense) },
        { label: 'Thu trừ chi', value: formatVND(t.income - t.expense) },
      ],
      facts: [],
    };
  }
  const b = computeBudget(plan, monthTxs, today);
  const leftRow = { label: b.flexLeft >= 0 ? 'Tháng này còn' : 'Tháng này vượt kế hoạch', value: formatVND(Math.abs(b.flexLeft)) };
  const over = b.flexLeft < 0 ? `Tháng này đã chi vượt kế hoạch ${formatVND(-b.flexLeft)}` : 'Tháng này đã tiêu hết tiền để tiêu theo kế hoạch';
  if (period.key === 'today') {
    const r = todayLeft(b);
    const headline = !r
      ? `${over}, nên hôm nay không còn phần để tiêu.`
      : r.kind === 'left'
        ? `Hôm nay còn tiêu được ${r.label}.`
        : r.kind === 'over'
          ? `Hôm nay đã tiêu quá ${r.label}.`
          : 'Đã tiêu hết phần của hôm nay.';
    const rows = [
      ...(b.daily ? [{ label: 'Hạn mức hôm nay', value: dailyRangeLabel(b) }] : []),
      { label: 'Đã tiêu hôm nay', value: formatVND(Math.max(0, b.todayFlexSpent)) },
      leftRow,
    ];
    return { ...base, headline, big: null, rows, facts: rows };
  }
  const rows = [
    { label: 'Tiền để tiêu cả tháng', value: formatVND(b.flexMonth) },
    { label: 'Đã chi', value: formatVND(b.flexSpent) },
    leftRow,
    { label: 'Số ngày còn lại', value: `${b.daysLeft} ngày, tính cả hôm nay` },
    ...(b.daily ? [{ label: 'Hôm nay tiêu được', value: dailyRangeLabel(b) }] : []),
  ];
  return {
    ...base,
    headline: b.flexLeft > 0 ? `Tháng này còn ${formatVND(b.flexLeft)} để tiêu theo kế hoạch.` : `${over}.`,
    big: b.flexLeft,
    rows,
    facts: rows,
  };
}

function fundAnswer(q: Query, period: Period, ctx: QueryContext): QueryAnswer {
  const base = { query: q, period };
  const goals = ctx.goals ?? [];
  const goal = q.goalId ? goals.find((g) => g.id === q.goalId) : undefined;
  if (goal) {
    const bal = goalBalance(goal.id, ctx.txs);
    const rows = [
      { label: 'Số dư', value: formatVND(bal) },
      ...(goal.target > 0 ? [{ label: 'Mục tiêu', value: formatVND(goal.target) }] : []),
      ...(goal.target > bal ? [{ label: 'Còn thiếu', value: formatVND(goal.target - bal) }] : []),
      ...(goal.deadline ? [{ label: 'Hạn', value: `${dayMonth(goal.deadline)}/${goal.deadline.slice(0, 4)}` }] : []),
    ];
    const headline = q.shortfall
      ? goal.target <= 0
        ? `${goal.name} chưa đặt mục tiêu; hiện có ${formatVND(bal)}.`
        : goal.target > bal
          ? `${goal.name} còn thiếu ${formatVND(goal.target - bal)} để đạt mục tiêu ${formatVND(goal.target)}.`
          : `${goal.name} đã đủ mục tiêu ${formatVND(goal.target)} (đang có ${formatVND(bal)}).`
      : goal.target > 0
        ? `${goal.name} có ${formatVND(bal)}, ${formatPercent(bal / goal.target)} mục tiêu ${formatVND(goal.target)}.`
        : `${goal.name} có ${formatVND(bal)}.`;
    return {
      ...base,
      headline,
      big: bal,
      rows,
      facts: rows,
    };
  }
  const active = goals.filter((g) => !g.archived);
  const list = active.map((g) => ({ label: g.name, value: formatVND(goalBalance(g.id, ctx.txs)) }));
  if (q.goalName || q.goalId) {
    return { ...base, headline: `Không thấy quỹ nào tên "${q.goalName ?? ''}".`, big: null, rows: list, facts: [] };
  }
  if (!active.length) return { ...base, headline: 'Chưa có quỹ nào.', big: null, rows: [], facts: [] };
  const total = active.reduce((s, g) => s + goalBalance(g.id, ctx.txs), 0);
  return { ...base, headline: `${active.length} quỹ có tổng ${formatVND(total)}.`, big: total, rows: list, facts: list };
}

/**
 * Số còn phải thu (lent) và phải trả (borrowed) theo từng người, cùng cách tính với debtNetTotals (D-60):
 * khoản vay thường tính từng khoản, khoản chia tiền bù trừ theo người. Tổng các dòng bằng debtNetTotals.
 */
export function debtsByPerson(debts: Debt[], txs: Transaction[], today: string): { person: string; lent: number; borrowed: number }[] {
  const by = new Map<string, { person: string; lent: number; borrowed: number }>();
  const entry = (name: string) => {
    const key = personKey(name);
    let e = by.get(key);
    if (!e) by.set(key, (e = { person: name.trim() || 'Chưa đặt tên', lent: 0, borrowed: 0 }));
    return e;
  };
  const net = new Map<string, number>();
  for (const s of debtStatuses(debts, txs, today)) {
    const e = entry(s.debt.person);
    if (s.debt.split) {
      const key = personKey(s.debt.person);
      net.set(key, (net.get(key) ?? 0) + (s.debt.direction === 'lent' ? 1 : -1) * (s.principal - s.paid));
    } else if (s.debt.direction === 'lent') e.lent += s.remaining;
    else e.borrowed += s.remaining;
  }
  for (const [key, v] of net) {
    const e = by.get(key)!;
    if (v > 0) e.lent += v;
    else e.borrowed -= v;
  }
  return [...by.values()];
}

function debtAnswer(q: Query, period: Period, ctx: QueryContext): QueryAnswer {
  const base = { query: q, period };
  const people = debtsByPerson(ctx.debts ?? [], ctx.txs, ctx.today);
  const lenders = people.filter((p) => p.lent > 0).sort((a, b) => b.lent - a.lent);
  const owed = people.filter((p) => p.borrowed > 0).sort((a, b) => b.borrowed - a.borrowed);
  const lent = lenders.reduce((s, p) => s + p.lent, 0);
  const borrowed = owed.reduce((s, p) => s + p.borrowed, 0);
  // Tên người chỉ hiện trên máy: facts để trống.
  if (q.direction === 'lent') {
    if (!lenders.length) return { ...base, headline: 'Hiện không ai nợ bạn.', big: null, rows: [], facts: [] };
    const rows = lenders.map((p) => ({ label: p.person, value: formatVND(p.lent) }));
    return { ...base, headline: `${lenders.length} người đang nợ bạn, tổng ${formatVND(lent)}.`, big: lent, rows, facts: [] };
  }
  if (q.direction === 'borrowed') {
    if (!owed.length) return { ...base, headline: 'Hiện bạn không nợ ai.', big: null, rows: [], facts: [] };
    const rows = owed.map((p) => ({ label: p.person, value: formatVND(p.borrowed) }));
    return { ...base, headline: `Bạn đang nợ ${owed.length} người, tổng ${formatVND(borrowed)}.`, big: borrowed, rows, facts: [] };
  }
  if (!lenders.length && !owed.length) return { ...base, headline: 'Sổ vay nợ không còn khoản nào chưa xong.', big: null, rows: [], facts: [] };
  return {
    ...base,
    headline: `Người khác đang nợ bạn ${formatVND(lent)}; bạn đang nợ người khác ${formatVND(borrowed)}.`,
    big: null,
    rows: [
      ...lenders.map((p) => ({ label: `${p.person} nợ bạn`, value: formatVND(p.lent) })),
      ...owed.map((p) => ({ label: `Bạn nợ ${p.person}`, value: formatVND(p.borrowed) })),
    ],
    facts: [],
  };
}

/** Dữ liệu một câu hỏi cần đọc: các khoảng ngày (chỉ mục date), kế hoạch tháng, quỹ, vay nợ, số dư ví. */
export interface QueryNeeds {
  ranges: [string, string][];
  /** Tháng cần đọc kế hoạch (budget_left). */
  plan: string | null;
  goals: boolean;
  debts: boolean;
  wallets: boolean;
}

export function queryNeeds(q: Query, today: string): QueryNeeds {
  const none: QueryNeeds = { ranges: [], plan: null, goals: false, debts: false, wallets: false };
  switch (q.fn) {
    case 'wallet_balance':
      return { ...none, wallets: true };
    case 'budget_left': {
      const m = monthOf(today);
      return { ...none, ranges: [[monthStart(m), monthEnd(m)]], plan: m };
    }
    case 'fund_balance':
      return { ...none, goals: true };
    case 'debt_balance':
      return { ...none, debts: true };
    default: {
      const p = resolvePeriod(q.period, today, q.month, q.days);
      const ranges: [string, string][] = [[p.from, p.to]];
      if (q.fn === 'compare') {
        const o = q.against ? resolvePeriod(q.against.period, today, q.against.month, q.against.days) : previousPeriod(p, today);
        ranges.push([o.from, o.to]);
      }
      return { ...none, ranges };
    }
  }
}

// ---------- Q-02 hiểu câu hỏi trên máy ----------

/** Câu mẫu (chip ở trang Hỏi Orbit). */
export const SAMPLE_QUESTIONS = [
  'Tháng này ăn uống bao nhiêu?',
  'Tuần trước chi bao nhiêu?',
  'Chi nhiều nhất vào đâu?',
  'Khoản lớn nhất tháng này',
  'So với tháng trước',
  'Tiền mặt còn bao nhiêu?',
  'Hôm nay còn tiêu được bao nhiêu?',
];

type Found = { at: number; period: AskPeriodKey; month?: number; days?: number };

const PERIOD_RULES: [RegExp, AskPeriodKey][] = [
  [/ hom nay(?= )/g, 'today'],
  [/ hom qua(?= )/g, 'yesterday'],
  [/ hom kia(?= )/g, 'day_before_yesterday'],
  [/ tuan (?:truoc|roi|vua roi|qua|vua qua)(?= )/g, 'last_week'],
  [/ tuan nay(?= )/g, 'this_week'],
  [/ thang (?:truoc|roi|vua roi|qua|vua qua)(?= )/g, 'last_month'],
  [/ thang nay(?= )/g, 'this_month'],
  [/ nam nay(?= )/g, 'this_year'],
  // "năm qua" hiểu như "tuần qua", "tháng qua": năm dương lịch trước; câu trả lời nêu rõ năm nào.
  [/ nam (?:ngoai|truoc|qua|vua qua|roi)(?= )/g, 'last_year'],
];

/** Số đếm viết bằng chữ (đã bỏ dấu) cho "N ngày qua": "hai ngày nay", "mười ngày qua". "Vài", "mấy" thì không rõ số. */
const DAY_WORDS: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };
const DAY_COUNT = `(?:\\d{1,3}|${Object.keys(DAY_WORDS).join('|')})`;
const dayCount = (s: string) => DAY_WORDS[s] ?? Number(s);
/** "N ngày qua / gần đây": luôn tính tới hôm nay. "N ngày trước" thì mơ hồ (một ngày hay N ngày?) nên không nhận. */
const LAST_DAYS = new RegExp(` (${DAY_COUNT}) ngay (?:qua|gan day|gan nhat|vua qua|vua roi|nay)(?= )`, 'g');

/** Mọi kỳ nhắc tới trong câu (chữ đã bỏ dấu, có khoảng trắng hai đầu), theo thứ tự xuất hiện. */
function periodsIn(k: string): Found[] {
  const out: Found[] = [];
  for (const m of k.matchAll(/ thang (\d{1,2})(?= )/g)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 12) out.push({ at: m.index, period: 'month', month: n });
  }
  for (const m of k.matchAll(LAST_DAYS)) {
    const n = dayCount(m[1]!);
    if (n >= MIN_DAYS && n <= MAX_DAYS) out.push({ at: m.index, period: 'last_days', days: n });
  }
  for (const [re, period] of PERIOD_RULES) for (const m of k.matchAll(re)) out.push({ at: m.index, period });
  return out.sort((a, b) => a.at - b.at);
}

const sameFound = (a: Found, b: Found) => a.period === b.period && a.month === b.month && a.days === b.days;
const specOf = (f: Found): PeriodSpec => ({ period: f.period, ...(f.month ? { month: f.month } : {}), ...(f.days ? { days: f.days } : {}) });

/** Loại kỳ: chỉ so hai kỳ cùng loại (ngày với ngày, tháng với tháng, 7 ngày với 7 ngày). */
function kindOf(f: Found): string {
  switch (f.period) {
    case 'today':
    case 'yesterday':
    case 'day_before_yesterday':
      return 'day';
    case 'this_week':
    case 'last_week':
      return 'week';
    case 'this_year':
    case 'last_year':
      return 'year';
    case 'last_days':
      return `days-${f.days}`;
    default:
      return 'month';
  }
}

/** Kỳ b có đúng là kỳ liền trước kỳ a không (cái compare sẽ so). Không có `today` thì so theo tên kỳ. */
function isPrevious(a: Found, b: Found, today?: string): boolean {
  if (today) {
    const p = previousPeriod(resolvePeriod(a.period, today, a.month, a.days), today);
    const q = resolvePeriod(b.period, today, b.month, b.days);
    return p.from === q.from && p.to === q.to;
  }
  const PREV: Partial<Record<AskPeriodKey, AskPeriodKey>> = {
    today: 'yesterday',
    yesterday: 'day_before_yesterday',
    this_week: 'last_week',
    this_month: 'last_month',
    this_year: 'last_year',
  };
  if (a.period === 'month' && b.period === 'month') return b.month === ((a.month! + 10) % 12) + 1;
  return PREV[a.period] === b.period;
}

/** Kỳ b kết thúc trước khi kỳ a bắt đầu. */
function isEarlier(b: Found, a: Found, today: string): boolean {
  return resolvePeriod(b.period, today, b.month, b.days).to < resolvePeriod(a.period, today, a.month, a.days).from;
}

/** Kỳ chính khi câu chỉ nói kỳ để so: "so với tuần trước" → tuần này, "so với tháng 9" → tháng này. */
const NEXT: Partial<Record<AskPeriodKey, AskPeriodKey>> = {
  yesterday: 'today',
  day_before_yesterday: 'today',
  last_week: 'this_week',
  last_month: 'this_month',
  month: 'this_month',
  last_year: 'this_year',
};

/** Tên danh mục và các phần của nó ("Cà phê/Đồ uống" → "ca phe", "do uong"), dài trước; danh mục đã ẩn xếp sau. */
function categoryAliases(categories: Category[]): { key: string; id: string; type: Category['type'] }[] {
  const out: { key: string; id: string; type: Category['type']; archived: boolean }[] = [];
  for (const c of categories) {
    const full = normalizeText(c.name);
    if (full === 'khac') continue;
    // Danh mục đã ẩn vẫn hỏi được: giao dịch cũ vẫn mang danh mục đó.
    out.push({ key: full, id: c.id, type: c.type, archived: !!c.archived });
    for (const part of full.split(/\s*[/&,]\s*/)) if (part && part !== full) out.push({ key: part, id: c.id, type: c.type, archived: !!c.archived });
  }
  return out.sort((a, b) => b.key.length - a.key.length || Number(a.archived) - Number(b.archived));
}

/** Chữ chỉ kỳ, bỏ đi trước khi tìm danh mục ("hôm qua" không phải danh mục "Quà"). */
const PERIOD_WORDS =
  / (?:ca )?(?:hom (?:nay|qua|kia)|tuan (?:nay|truoc|roi|vua roi|qua|vua qua)|thang (?:nay|truoc|roi|vua roi|qua|vua qua|\d{1,2})|nam (?:nay|ngoai|qua|truoc|roi|vua qua)|(?:\d{1,3}|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi) ngay (?:qua|gan day|gan nhat|vua qua|vua roi|nay))(?= )/g;

/**
 * Chữ mất dấu trùng với tên hay từ khóa danh mục: câu gõ có dấu thì chỉ nhận đúng dạng có dấu.
 * "quá"/"qua" không phải "quà", "trả" không phải "trà", "tăng" không phải "tặng", "thường" không phải "thưởng".
 */
const TRAPS: Record<string, string[]> = {
  qua: ['quà'],
  tra: ['trà'],
  tang: ['tặng'],
  thuong: ['thưởng'],
  luong: ['lương'],
  rang: ['răng'],
  nha: ['nhà'],
  mang: ['mạng'],
  dien: ['điện'],
  dep: ['dép'],
  ao: ['áo'],
  tui: ['túi'],
  giay: ['giày'],
  be: ['be'],
  mua: ['mua'],
  choi: ['chơi'],
  cuoi: ['cưới'],
  mung: ['mừng'],
  tau: ['tàu'],
  nuoc: ['nước'],
  sach: ['sách'],
  hoc: ['học'],
};

/** Chữ thường dùng trong câu hỏi, bỏ đi trước khi đoán danh mục theo từ khóa. */
const QUESTION_WORDS =
  / (?:toi|minh|da|het|ton|tieu|chi|vao|bao nhieu|bao nhiu|nhieu|la|the nao|ra sao|duoc|co|khong|ko|a|vay|ha|nhe|nhi|oi|tong|cong|thu|nhap|(?:kiem|nhan) duoc|kiem)(?= )/g;
/** Chữ đệm còn lại không nói gì về danh mục; còn chữ khác mà không ra danh mục thì coi là chưa hiểu. */
const FILLER =
  / (?:tien|cho|roi|chua|the|xem|biet|hoi|giup|cua|trong|tat ca|cac|nhung|moi|khoan|xai|tieu xai|mat|dung|hien|hien tai|vua|tuan|thang|ngay|nam|hom|nay|may|gi|nao|dau|bao|sao|vi|bay gio)(?= )/g;
/** Chữ của câu hỏi ngân sách ("còn tiêu được", "kế hoạch còn"), bỏ đi trước khi tìm danh mục của hạn mức. */
const BUDGET_WORDS = / (?:con|lai|du|nua|de|ngan sach|ke hoach|han muc)(?= )/g;

const strip = (s: string, re: RegExp) => ` ${s.replace(re, ' ').replace(/\s+/g, ' ').trim()} `;

/**
 * Chữ không thuộc đối tượng khi tìm trong ghi chú (dạng có dấu; câu không dấu so bản bỏ dấu).
 * "chợ" không nằm ở đây dù "cho" thì có: câu có dấu giữ được "đi chợ".
 */
const NOTE_STOP_MARKED = new Set(
  (
    'tôi mình tui tớ đã hết tốn tiêu chi xài mất dùng vào bao nhiêu nhiu bn là thế nào ra sao được có không ko à vậy hả nhé nhỉ ơi ' +
    'tổng cộng thu nhập kiếm nhận cho rồi chưa xem biết hỏi giúp của trong ở tất cả các những mọi khoản lần bữa hiện tại vừa tuần tháng ' +
    'ngày năm hôm nay mấy gì nào đâu vì bây giờ thì đó này hả còn để nữa'
  ).split(' '),
);
const NOTE_STOP_PLAIN = new Set([...NOTE_STOP_MARKED].map(normalizeText));
/** Chữ chỉ đứng một mình mới bỏ: "hết bao nhiêu tiền" bỏ "tiền", "tiền nước" thì giữ. */
const NOTE_SOFT = new Set(['tien']);
/** Động từ đứng đầu cụm, thử bỏ đi nếu cụm đầy đủ không khớp: "uống trà sữa" → "trà sữa", "đi grab" → "grab". */
const NOTE_VERBS = new Set(['uong', 'an', 'di', 'mua', 'nap', 'dong', 'goi', 'dat']);
const NOTE_MAX_WORDS = 4;

/**
 * Cụm đối tượng để tìm trong ghi chú: phần còn lại sau khi bỏ chữ chỉ kỳ và chữ của câu hỏi. Chỉ nhận khi còn đúng một cụm
 * liền nhau, tối đa 4 chữ (nhiều cụm rời thì không biết người dùng hỏi cụm nào). Trả các cách thử, cụm dài trước.
 */
function notePhrases(kw: string[], lw: string[], marked: boolean, skip: (i: number) => boolean): NotePhrase[] {
  const aligned = lw.length === kw.length;
  const runs: number[][] = [];
  let run: number[] = [];
  for (let i = 0; i < kw.length; i++) {
    const stop = skip(i) || (marked && aligned ? NOTE_STOP_MARKED.has(lw[i]!) : NOTE_STOP_PLAIN.has(kw[i]!));
    if (!stop) run.push(i);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  const real = runs.filter((r) => !r.every((i) => NOTE_SOFT.has(kw[i]!)));
  if (real.length !== 1 || real[0]!.length > NOTE_MAX_WORDS) return [];
  const out: NotePhrase[] = [];
  for (let r = real[0]!; r.length; r = r.slice(1)) {
    const key = r.map((i) => kw[i]).join(' ');
    const label = r.map((i) => (aligned ? lw[i] : kw[i])).join(' ');
    if (key.length >= 3) out.push({ key, label, ...(marked && label === key ? { accented: true as const } : {}) });
    if (!NOTE_VERBS.has(kw[r[0]!]!)) break;
  }
  return out;
}

/** Chữ chỉ thời gian (đã bỏ dấu) còn sót sau khi bóc kỳ. */
const TIME_WORDS = new Set(['tuan', 'thang', 'nam', 'ngay', 'hom', 'quy', 'tet']);
/** Số đếm bằng chữ: câu có dấu so dạng có dấu; câu không dấu chỉ dùng các chữ ít trùng nghĩa khác ("tu" có thể là "tủ"). */
const COUNT_MARKED = new Set(['một', 'hai', 'ba', 'bốn', 'tư', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười', 'mươi', 'nửa', 'vài']);
const COUNT_PLAIN = new Set(['mot', 'hai', 'ba', 'bon', 'muoi', 'nua', 'vai']);
/** Đơn vị đếm (đã bỏ dấu) đứng sau số. */
const COUNT_UNITS = new Set(['lan', 'bua', 'khoan', 'cai', 'chiec', 'nguoi', 'trieu', 'nghin', 'ngan', 'k', 'tr', 'dong']);
/** Chữ của câu hỏi và chữ đệm (QUESTION_WORDS, FILLER) dạng bỏ dấu, và dạng có dấu đúng nghĩa đệm của chúng. */
const FUNCTION_PLAIN = new Set(
  (
    'toi minh da het ton tieu chi vao bao nhieu nhiu la the nao ra sao duoc co khong ko a vay ha nhe nhi oi tong cong thu nhap kiem nhan ' +
    'tien cho roi chua xem biet hoi giup cua trong o tat ca cac nhung moi khoan xai mat dung hien tai vua tuan thang ngay nam hom nay may gi dau vi bay gio'
  ).split(' '),
);
const FUNCTION_MARKED = new Set(
  (
    'tôi mình đã hết tốn tiêu chi vào bao nhiêu nhiu nhiều là thế nào ra sao được có không ko à á ạ a vậy hả há nhé nhe nhỉ ơi tổng cộng thu nhập kiếm nhận ' +
    'tiền cho rồi chưa xem biết hỏi giúp của trong ở tất cả các những mọi mỗi mới khoản xài mất dùng hiện tại vừa tuần tháng ngày năm hôm nay này mấy gì đâu vì bây giờ'
  ).split(' '),
);

/** Bỏ dấu một mẫu regex viết có dấu, giữ nguyên khoảng trắng (normalizeText thì cắt khoảng trắng hai đầu). */
const plainSource = (src: string) => src.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

const TEXT_UNSUPPORTED = {
  debt: 'Hỏi Orbit chưa trả lời về vay nợ theo kỳ hay theo từng người, tiết kiệm, góp quỹ hay chuyển tiền giữa các ví. Hỏi được: "Ai đang nợ tôi?", "Tôi còn nợ bao nhiêu?", "Các quỹ có bao nhiêu?".',
  period:
    'Orbit trả lời được các kỳ: hôm nay, hôm qua, hôm kia, tuần này, tuần trước, tháng này, tháng trước, tháng 1–12 (trong 12 tháng gần nhất), năm nay, năm ngoái và N ngày qua (N từ 2 đến 90).',
  compare: 'Orbit so được hai kỳ cùng loại, kỳ để so phải đã qua: ví dụ tháng 11 với tháng 9, tuần này với tuần trước, năm nay với năm ngoái.',
  income: 'Orbit mới xếp hạng, tìm khoản lớn nhất, tính trung bình và so sánh cho khoản chi. Với khoản thu, hãy hỏi tổng thu, ví dụ "Tháng này thu bao nhiêu?".',
  budget: 'Orbit tính phần còn tiêu được cho tháng này và hôm nay, theo kế hoạch tháng.',
} as const;

export interface Understood {
  query: Query | null;
  /** Câu hỏi thuộc loại Orbit không trả lời (nói rõ vì sao); khi đó không hỏi AI. */
  unsupported: string | null;
  /**
   * Danh mục đoán theo từ khóa, không phải tên danh mục ("uống trà sữa" → Cà phê/Đồ uống): các cụm để thử tìm trong ghi chú
   * trước (noteQueryFor). Chỉ có khi query là tổng chi hoặc tổng thu.
   */
  noteAlt?: NotePhrase[];
}

/** Quỹ dùng để hiểu câu hỏi: chỉ cần id, tên và đã ẩn chưa. */
export type GoalName = Pick<Goal, 'id' | 'name' | 'archived'>;

function understand(text: string, categories: Category[], today?: string, goals: readonly GoalName[] = []): Understood {
  const none = (unsupported: string | null = null): Understood => ({ query: null, unsupported });
  // k: bỏ dấu, để so quy tắc. low: giữ dấu, để phân biệt chữ trùng khi bỏ dấu ("thu"/"thứ", "nợ"/"nó").
  const k = ` ${normalizeText(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `.replace(/\s+/g, ' ');
  const low = ` ${text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `.replace(/\s+/g, ' ');
  if (!k.trim()) return none();
  const marked = low !== k;
  const has = (accented: RegExp, plain: RegExp) => (marked ? accented.test(low) : plain.test(k));
  /** Một mẫu viết có dấu; câu gõ không dấu so bằng bản bỏ dấu của chính mẫu đó. */
  const says = (src: string) => has(new RegExp(src), new RegExp(plainSource(src)));

  // "Quý này", "quý 3" là kỳ chưa hỗ trợ, không phải quỹ.
  if (marked ? / quý /.test(low) : / quy (?:nay|truoc|toi|sau|\d+)(?= )/.test(k)) return none(TEXT_UNSUPPORTED.period);

  const UNSUPPORTED_PERIOD =
    / (?:(?:thang \d{1,2}|nam|\d{1,2}) (?:19|20)\d{2}|thang \d{1,2} nam (?:ngoai|truoc|qua|vua qua|kia|roi)|nam (?:ngoai|truoc|qua|vua qua|kia|roi) thang \d{1,2}|(?<!thu )\d+ (?:tuan|thang|nam) (?:qua|gan day|gan nhat|vua qua|truoc)|nam (?:kia|sau|toi)|(?:tuan|thang) (?:truoc nua|sau|toi)|ngay mai|(?:\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi) ngay (?:truoc|toi|sau)|(?:may|vai) ngay (?:qua|nay|gan day|truoc))(?= )/;
  // "Hai tuần qua", "nửa tháng qua", "mấy tháng nay"; thứ trong tuần ("thứ 7 tuần trước", "chủ nhật"): chưa hỗ trợ.
  const countedPeriod =
    says(' (?:một|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười|nửa|vài|mấy) (?:tuần|tháng|năm) (?:qua|nay|này|gần đây|gần nhất|vừa qua|vừa rồi|trước|rồi) ') ||
    / \d+ (?:tuan|thang) nay /.test(k) ||
    (marked ? / (?:thứ (?:\d|hai|ba|tư|năm|sáu|bảy)|chủ nhật) /.test(low) : / (?:thu (?:[2-7]|hai|ba|tu|sau|bay)|chu nhat) /.test(k));
  const mentions = periodsIn(k);
  const lastDaysOut = [...k.matchAll(LAST_DAYS)].some((m) => dayCount(m[1]!) < MIN_DAYS || dayCount(m[1]!) > MAX_DAYS);
  const timeless = !mentions.length && !lastDaysOut && !countedPeriod && !UNSUPPORTED_PERIOD.test(k);

  // Quỹ: số dư hiện tại, hoặc còn thiếu so với mục tiêu. Góp, rút, theo kỳ thì chưa có hàm. Câu có "quỹ" xét quỹ trước
  // vay nợ: "Quỹ Tết mình còn thiếu bao nhiêu" không phải câu hỏi nợ.
  if (timeless && says(' quỹ ') && !says(' (?:góp|nạp|bỏ|rút|thêm|tiết kiệm) ')) {
    const named = goals
      .map((g) => ({ g, key: plainKey(g.name) }))
      .filter((x) => x.key.trim().length >= 2 && k.includes(x.key))
      .sort((a, b) => b.key.length - a.key.length || Number(a.g.archived) - Number(b.g.archived))[0]?.g;
    const shortfall = says(' thiếu ') ? ({ shortfall: true } as const) : {};
    if (named) return { query: { fn: 'fund_balance', period: 'today', goalId: named.id, ...shortfall }, unsupported: null };
    // "quỹ mua xe" mà không có quỹ nào tên như vậy: nói không thấy, không trả lời bằng tổng các quỹ.
    const fk = k.trim().split(' ');
    const at = fk.indexOf('quy');
    const after = notePhrases(fk, low.trim().split(' '), marked, (i) => i <= at || /^(?:con|so|du|tong|cac|moi|nhung|thieu)$/.test(fk[i]!));
    const first = after[0];
    if (first && fk.slice(at + 1).join(' ').startsWith(first.key)) {
      return { query: { fn: 'fund_balance', period: 'today', goalName: first.label }, unsupported: null };
    }
    // "Các quỹ còn thiếu bao nhiêu": chưa có câu trả lời gộp.
    return 'shortfall' in shortfall ? none() : { query: { fn: 'fund_balance', period: 'today' }, unsupported: null };
  }

  // Vay nợ: số còn lại hiện tại (không theo kỳ, không theo một người cụ thể).
  if (timeless) {
    const me = '(?:tôi|mình|tui|tớ|em)';
    const lent =
      says(` ai (?:đang |còn |vẫn )?(?:nợ|mượn tiền|vay tiền|mượn|vay) ${me} `) ||
      says(` (?:người ta|mọi người) (?:đang |còn |vẫn )?nợ ${me} `) ||
      says(` ai chưa trả (?:tiền |nợ )?${me} `) ||
      says(` (?:đang |còn )?cho (?:vay|mượn) (?:còn )?(?:bao nhiêu|ai|những ai) `);
    const borrowed =
      says(` ${me} (?:đang |còn |vẫn )?nợ (?:ai|những ai|người nào|bao nhiêu|tất cả bao nhiêu|tổng cộng bao nhiêu) `) ||
      // "thiếu ai" là nợ; "thiếu bao nhiêu" thì không ("thiếu bao nhiêu tiền nữa để mua xe").
      says(` ${me} (?:đang |còn |vẫn )?thiếu (?:ai|những ai|người nào) `) ||
      says(`^ (?:còn|đang|vẫn) nợ (?:ai|bao nhiêu) `) ||
      says(` ${me} (?:đang |còn )?(?:vay|mượn)(?: tiền)? (?:ai|của ai|những ai|bao nhiêu) `);
    const bothWays = says(` (?:tình hình|sổ|tổng) (?:vay )?nợ `) || says(' nợ nần ');
    const direction = lent && !borrowed ? 'lent' : borrowed && !lent ? 'borrowed' : lent || bothWays ? 'both' : null;
    if (direction) return { query: { fn: 'debt_balance', period: 'today', direction }, unsupported: null };
  }

  // "Thiếu … bao nhiêu" không nêu quỹ: không phải câu hỏi nợ, cũng chưa có hàm.
  if (says(' thiếu (?:[^ ]+ ){0,2}bao nhiêu ')) return none();
  // Vay nợ theo kỳ hay theo người, tiết kiệm, góp quỹ, chuyển ví không nằm trong chi/thu (SPEC F-24): chưa có hàm.
  if (has(/ (?:nợ|vay|mượn|thiếu|tiết kiệm|góp quỹ|quỹ|chuyển (?:khoản|tiền|ví)) /, / (?:no|vay|thieu|tiet kiem|gop quy|quy|chuyen (?:khoan|tien|vi)) /)) {
    return none(TEXT_UNSUPPORTED.debt);
  }
  // Kỳ chưa hỗ trợ: năm cụ thể, tháng của năm ngoái, năm kia, kỳ trước nữa, kỳ tới, "N ngày trước", N ngoài 2–90.
  if (UNSUPPORTED_PERIOD.test(k) || lastDaysOut || countedPeriod) return none(TEXT_UNSUPPORTED.period);

  const compareAsked = / (?:so voi|so sanh|tang hay giam|hon hay|nhieu hon|it hon|hon (?:khong|ko|chua)) /.test(k);
  let main: Found | undefined = mentions[0];
  let against: PeriodSpec | undefined;
  if (compareAsked) {
    // Kỳ chính đứng trước "với"/"hơn"; kỳ để so đứng sau, hoặc là kỳ thứ hai được nhắc tới.
    const cut = k.search(/ (?:voi|hon) /);
    const before = cut >= 0 ? mentions.filter((m) => m.at < cut) : mentions;
    main = before[0];
    const target = mentions.find((m) => m !== main && (cut < 0 || m.at > cut) && !(main && sameFound(m, main)));
    if (!main && target) {
      const next = NEXT[target.period];
      if (!next) return none(TEXT_UNSUPPORTED.compare);
      main = { at: target.at, period: next };
    }
    if (main && target && !isPrevious(main, target, today)) {
      // Hai kỳ bất kỳ: phải cùng loại, và kỳ để so đã qua trước kỳ chính.
      if (kindOf(main) !== kindOf(target) || (today && !isEarlier(target, main, today))) return none(TEXT_UNSUPPORTED.compare);
      against = specOf(target);
    }
  }
  const period = main?.period ?? 'this_month';
  const month = main?.month;
  const days = main?.days;
  const withPeriod = (q: Omit<Query, 'period'>, extra: Partial<Understood> = {}): Understood => ({
    query: { ...q, period, ...(month ? { month } : {}), ...(days ? { days } : {}), ...(against && q.fn === 'compare' ? { against } : {}) },
    unsupported: null,
    ...extra,
  });

  // Số dư ví. Tên ví người dùng đặt khớp trước ("MoMo" là ví MoMo tự thêm, không phải Ví điện tử), rồi mới tới tên gọi chung.
  const wallet =
    walletNamedIn(text) ??
    [
      { id: 'cash', re: / tien mat / },
      { id: 'bank', re: / (?:ngan hang|tai khoan) / },
      { id: 'ewallet', re: / (?:vi dien tu|momo|zalopay|vi momo) / },
    ].find((w) => w.re.test(k));
  if (wallet && / (?:con|so du|du|bao nhieu) /.test(k)) return { query: { fn: 'wallet_balance', period: 'today', walletId: wallet.id }, unsupported: null };
  if (/ so du /.test(k) || / (?:cac|tat ca|moi) vi /.test(k)) return { query: { fn: 'wallet_balance', period: 'today' }, unsupported: null };

  // Phần còn lại của câu (bỏ chữ chỉ kỳ, bỏ chữ trùng khi mất dấu) để tìm danh mục.
  const kw = k.trim().split(' ');
  const lw = low.trim().split(' ');
  const masked = k.replace(PERIOD_WORDS, (m) => m.replace(/[^ ]+/g, '_')).trim().split(' ');
  // "cả tháng này" là kỳ; "cá tháng này" thì "cá" là đối tượng.
  if (marked && lw.length === kw.length) masked.forEach((w, i) => w === '_' && kw[i] === 'ca' && lw[i] !== 'cả' && (masked[i] = 'ca'));
  const aligned = lw.length === kw.length;
  const kept = (w: string, i: number) => w !== '_' && !(marked && aligned && TRAPS[w] && !TRAPS[w].includes(lw[i]!));
  const body = ` ${masked.filter(kept).join(' ')} `;
  // Bản để bỏ chữ của câu hỏi: câu có dấu thì chữ trùng chữ đệm khi bỏ dấu mà dấu khác ("nhẫn"/"nhận", "cá"/"cả", "dầu"/"đâu")
  // giữ dạng có dấu, để không bị bỏ đi rồi trả lời bằng tổng chi.
  const guarded = ` ${masked
    .map((w, i) => (!kept(w, i) ? '' : marked && aligned && FUNCTION_PLAIN.has(w) && !FUNCTION_MARKED.has(lw[i]!) ? lw[i]! : w))
    .filter(Boolean)
    .join(' ')} `;
  const aliases = categoryAliases(categories);
  const aliasOf = (type: Category['type']) => aliases.find((a) => a.type === type && body.includes(` ${a.key} `));
  const expenseAlias = aliasOf('expense');
  const rest = strip(guarded, QUESTION_WORDS);
  const guessIn = (words: string, kind: Category['type']) => {
    if (!words.trim()) return undefined;
    const pool = categories.filter((c) => c.type === kind);
    const guess = guessCategory(words, pool, []) ?? guessCategory(words, pool.map((c) => ({ ...c, archived: false })), []);
    return guess && normalizeText(categories.find((c) => c.id === guess)?.name ?? '') !== 'khac' ? guess : undefined;
  };

  // Ngân sách: "còn tiêu được bao nhiêu" (tháng này, hôm nay), "ăn uống còn bao nhiêu" (hạn mức danh mục).
  // "tiêu được bao nhiêu" không có "còn" là hỏi đã tiêu, để phần tổng chi bên dưới trả lời.
  const budgetAsked =
    / con (?:duoc )?(?:tieu|xai|chi|dung)(?: duoc)? (?:bao nhieu|bao nhiu|nhieu khong|nua khong) /.test(k) ||
    / con (?:bao nhieu|bao nhiu)(?: tien)? (?:de|duoc) (?:tieu|xai|chi|dung) /.test(k) ||
    (/ (?:ngan sach|ke hoach|han muc) /.test(k) && / con /.test(k));
  const leftAsked = / con (?:bao nhieu|bao nhiu|lai|du) /.test(k);
  if (budgetAsked || leftAsked) {
    const budgetRest = strip(rest, BUDGET_WORDS);
    const budgetCat = expenseAlias?.id ?? guessIn(budgetRest, 'expense');
    // "Còn bao nhiêu tiền?" không kèm kỳ hay danh mục: tổng các ví (như trước).
    if (!budgetAsked && !main && !budgetCat) return strip(budgetRest, FILLER).trim() ? none() : { query: { fn: 'wallet_balance', period: 'today' }, unsupported: null };
    if (!budgetCat && strip(budgetRest, FILLER).trim()) return none();
    const current = !main || main.period === 'this_month' || (main.period === 'month' && !!today && resolvePeriod('month', today, main.month).from === monthStart(monthOf(today)));
    if (budgetCat && (current || main?.period === 'today')) return { query: { fn: 'budget_left', period: 'this_month', categoryId: budgetCat }, unsupported: null };
    if (main?.period === 'today') return { query: { fn: 'budget_left', period: 'today' }, unsupported: null };
    if (current) return { query: { fn: 'budget_left', period: 'this_month' }, unsupported: null };
    return none(TEXT_UNSUPPORTED.budget);
  }

  const spending = has(/ (?:chi|tiêu|tốn|xài) /, / (?:chi|tieu|ton|xai) /);
  const incomeWord = has(/ (?:thu|kiếm|nhận được) /, / (?:thu|kiem|nhan duoc) /);
  const incomeAlias = aliasOf('income');
  const income = !spending && (!!incomeAlias || (incomeWord && !expenseAlias));
  const ranked = / (?:lon nhat|to nhat|dat nhat|nhieu nhat|vao dau|vao cai gi|danh muc nao|trung binh|binh quan|moi ngay) /.test(k);
  // Các hàm xếp hạng, trung bình, so sánh chỉ tính khoản chi: hỏi về thu thì nói rõ, không trả lời bằng số chi.
  if (income && (ranked || compareAsked)) return none(TEXT_UNSUPPORTED.income);

  const kind = income ? 'income' : 'expense';
  const alias = (income ? incomeAlias : expenseAlias)?.id;
  const guessed = alias ? undefined : guessIn(rest, kind);
  const categoryId = alias ?? guessed;
  const cat = categoryId ? { categoryId } : {};

  if (/ (?:danh muc nao|vao dau|vao cai gi) /.test(k)) return withPeriod({ fn: 'top_category' });
  if (/ (?:lon nhat|to nhat|dat nhat) /.test(k)) return withPeriod({ fn: 'largest_expense', ...cat });
  if (/ nhieu nhat /.test(k)) return withPeriod({ fn: 'top_category' });
  if (/ (?:trung binh|binh quan|moi ngay) /.test(k)) return withPeriod({ fn: 'daily_average', ...cat });
  if (compareAsked) return withPeriod({ fn: 'compare', ...cat });

  // Hỏi theo ghi chú: cụm đối tượng còn lại khi bỏ chữ chỉ kỳ và chữ của câu hỏi.
  // Phần còn lại mà còn chữ chỉ thời gian hay số đếm (kỳ chưa nhận ra, "chị Hai", "2 cái"): không đem đi tìm ghi chú.
  // Số đếm chỉ tính khi đứng trước chữ chỉ thời gian hay đơn vị đếm ("hai tuần", "2 cái"); "hải sản", "chị Hai" thì không.
  const counted = (w: string, i: number) =>
    (/^\d+$/.test(w) || (marked && aligned ? COUNT_MARKED.has(lw[i]!) : COUNT_PLAIN.has(w))) && (masked[i + 1] === '_' || TIME_WORDS.has(kw[i + 1] ?? '') || COUNT_UNITS.has(kw[i + 1] ?? ''));
  const timeLeft = masked.some((w, i) => w !== '_' && (TIME_WORDS.has(w) || counted(w, i)));
  const phrases = alias || timeLeft ? [] : notePhrases(kw, lw, marked, (i) => masked[i] === '_');
  const incomeKind = income ? ({ kind: 'income' } as const) : {};
  // "mấy lần", "bao nhiêu khoản": luôn trả lời trên máy, theo ghi chú; không khớp thì đếm theo danh mục.
  if (/ (?:may|bao nhieu|bao nhiu) (?:lan|khoan|bua) /.test(k)) {
    if (timeLeft) return none();
    // Không ra cụm ghi chú hay danh mục: chỉ đếm mọi khoản khi câu không còn nói tới thứ gì khác ("Tháng này chi mấy lần");
    // "thang nay Lan may lan" (tên trùng chữ "lần") thì chưa hiểu, không đếm mọi khoản chi.
    const other = strip(rest.replace(/ (?:may )?(?:lan|khoan|bua) /, ' '), FILLER).trim();
    if (!phrases.length && !categoryId && (other || !(spending || incomeWord))) return none();
    return withPeriod({ fn: 'note_total', count: true, ...cat, ...incomeKind, ...(phrases.length ? { notes: phrases } : {}) });
  }

  const asksAmount = / (?:bao nhieu|bao nhiu|het|tong|nhieu khong) /.test(k);
  // Còn chữ nói về một thứ không khớp danh mục nào ("nuôi mèo", "cắt tóc"): tìm trong ghi chú của kỳ đó. Không hỏi tiền
  // ("thời tiết hôm nay", "tôi bao nhiêu tuổi") thì vẫn là chưa hiểu, không trả lời bằng tổng chi.
  if (!categoryId && strip(rest, FILLER).trim()) {
    const moneyAsked = asksAmount && (!!main || spending || has(/ (?:hết|mất) /, / (?:het|mat) /));
    if (!phrases.length || !moneyAsked) return none();
    return withPeriod({ fn: 'note_total', notes: phrases, ...(spending ? { kind: 'expense' as const } : incomeWord ? { kind: 'income' as const } : {}) });
  }
  const noteAlt = guessed && phrases.length ? { noteAlt: phrases } : {};
  if (income && (asksAmount || main)) return withPeriod({ fn: 'total_income', ...cat }, noteAlt);
  if (categoryId || spending || (main && asksAmount)) return withPeriod({ fn: 'total_expense', ...cat }, noteAlt);
  return none();
}

const plainKey = (s: string) => ` ${normalizeText(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `.replace(/\s+/g, ' ');

/** Ví (kể cả đã ẩn) có tên nằm trong câu; tên dài khớp trước để "MoMo 2" thắng "MoMo". */
export function walletNamedIn(text: string): { id: string; name: string } | undefined {
  const k = plainKey(text);
  return allWallets()
    .map((w) => ({ w, key: plainKey(w.name) }))
    .filter((x) => x.key.trim().length >= 2 && k.includes(x.key))
    .sort((a, b) => b.key.length - a.key.length)[0]?.w;
}

/** Câu có tên ví do người dùng tự đặt (ví tự thêm, hoặc ví có sẵn đã đổi tên): chỉ trả lời trên máy, không gửi AI (D-60). */
export function mentionsOwnWallet(text: string): boolean {
  const w = walletNamedIn(text);
  return !!w && !DEFAULT_WALLETS.some((d) => d.id === w.id && d.name === w.name);
}

/** Q-02: hiểu câu hỏi bằng quy tắc. `today` giúp kiểm tra hai kỳ khi so sánh; `goals` để nhận tên quỹ. */
export function understandQuestion(text: string, categories: Category[], today?: string, goals: readonly GoalName[] = []): Understood {
  return understand(text, categories, today, goals);
}

/** Q-02: chọn hàm và tham số bằng quy tắc; null nếu chưa hiểu. */
export function parseQuestion(text: string, categories: Category[], today?: string, goals: readonly GoalName[] = []): Query | null {
  return understand(text, categories, today, goals).query;
}

/** Câu hỏi Orbit không trả lời được (vay nợ theo kỳ, kỳ chưa hỗ trợ, so hai kỳ khác loại, xếp hạng khoản thu…): lời giải thích. */
export function unsupportedReason(text: string, categories: Category[], today?: string, goals: readonly GoalName[] = []): string | null {
  return understand(text, categories, today, goals).unsupported;
}
