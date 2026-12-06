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
export const LOCAL_FNS = ['note_total', 'budget_left', 'fund_balance', 'debt_balance', 'top_day', 'top_month'] as const;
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
  top_day: 'ngày chi nhiều nhất trong kỳ',
  top_month: 'tháng chi nhiều nhất trong năm',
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
  /**
   * Cụm có được sau khi bỏ động từ đầu ("mua sữa" → "sữa"): chỉ khớp khi cụm đứng đầu ghi chú, hoặc chỉ có số lượng, từ đếm,
   * động từ, buổi đứng trước ("2 ly trà sữa", "đi grab"). "sữa" không khớp "trà sữa", "cafe sữa đá".
   */
  head?: true;
  /** Câu gõ không dấu, cụm còn một chữ ngắn ("hoa": hoa hay hóa?): khớp được thì không đoán, xin gõ có dấu. */
  ambiguous?: true;
}

export interface Query {
  fn: AskFn;
  period: AskPeriodKey;
  /** Tháng 1–12 khi period = 'month'. */
  month?: number;
  /** Số ngày khi period = 'last_days'. */
  days?: number;
  categoryId?: string;
  /** total_expense, total_income: hai danh mục trở lên ("mua sắm và học tập"), trả từng danh mục và tổng cộng. */
  categoryIds?: string[];
  walletId?: string;
  /** compare: kỳ để so khi không phải kỳ liền trước. */
  against?: PeriodSpec;
  /** note_total: các cụm tìm trong ghi chú, thử lần lượt, cụm đầu tiên có khoản khớp được dùng. */
  notes?: NotePhrase[];
  /** note_total: câu hỏi số lần ("mấy lần"). */
  count?: true;
  /**
   * note_total: chỉ tìm khoản chi hoặc khoản thu; không nêu thì tìm khoản chi trước.
   * compare: 'income' là so tổng thu ("thu nhập tháng trước so với tháng 10"); không nêu là so tổng chi.
   */
  kind?: 'expense' | 'income';
  /** fund_balance: quỹ được hỏi. */
  goalId?: string;
  /** fund_balance: tên quỹ người dùng nêu nhưng không có quỹ nào như vậy. */
  goalName?: string;
  /** fund_balance: hỏi quỹ còn thiếu bao nhiêu so với mục tiêu. */
  shortfall?: true;
  /** fund_balance: hỏi quỹ đã góp được bao nhiêu (tổng các lần góp; nêu cả số dư khi đã chi từ quỹ). */
  saved?: true;
  /**
   * debt_balance: người khác nợ mình, mình nợ người khác, hay cả hai. Có `person` thì là chiều câu hỏi nói tới ("Tuấn còn nợ"
   * là lent, "còn nợ chị Hà" là borrowed); câu trả lời theo sổ, nói rõ khi sổ ngược chiều câu hỏi.
   */
  direction?: 'lent' | 'borrowed' | 'both';
  /** debt_balance: tên một người trong sổ vay nợ, như sổ ghi ("chị Hà"). */
  person?: string;
  /** budget_left: câu hỏi có vượt hay chưa ("mua sắm có vượt hạn mức không"); câu trả lời nói rõ vượt hay chưa. */
  check?: true;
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
  /** Không phải câu trả lời mà là lời xin hỏi lại (câu không dấu không biết chữ nào): trang coi như chưa hiểu. */
  unclear?: true;
}

/** Câu hỏi thuộc loại chỉ trả lời trên máy: không gọi bộ định tuyến AI, không gửi số liệu cho AI diễn đạt. */
export function isLocalQuery(q: Query): boolean {
  return !(QUERY_FNS as readonly string[]).includes(q.fn) || !(PERIODS as readonly string[]).includes(q.period) || !!q.against || !!q.categoryIds || !!q.kind;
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
  /**
   * note_total: tên khoản cố định theo id (đọc từ kế hoạch các tháng `queryNeeds().fixedMonths`, xem fixedNamesOf). Khoản trả
   * cho khoản cố định "Tiền nhà" khớp "tiền nhà" dù ghi chú để trống hay ghi khác.
   */
  fixedNames?: Record<string, string>;
}

/** Tên khoản cố định theo id, từ kế hoạch của các tháng (tháng sau ghi đè tháng trước). */
export function fixedNamesOf(plans: readonly (MonthPlan | undefined | null)[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of [...plans].filter((x): x is MonthPlan => !!x).sort((a, b) => a.month.localeCompare(b.month))) {
    for (const f of p.fixedItems) if (f.name.trim()) out[f.id] = f.name.trim();
  }
  return out;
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
      if (q.categoryIds && q.categoryIds.length > 1) return manyCategories(q, period, ctx, upTo);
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
      // So tổng thu khi câu hỏi về thu nhập; còn lại so tổng chi.
      const income = q.kind === 'income';
      const sum = (from: string, to: string) => (income ? sumIncome(txs, from, to, q.categoryId) : sumExpense(txs, from, to, q.categoryId));
      const verb = income ? 'thu' : 'chi';
      const ofCat = q.categoryId ? ` ${income ? 'từ' : 'cho'} ${name(q.categoryId)}` : '';
      // Kỳ đang chạy so với cùng số ngày của kỳ trước, để công bằng; năm thì so tới cùng ngày, cùng tháng năm trước.
      const days = diffDays(end, period.from) + 1;
      const prevEnd = !ongoing ? prev.to : isYear(period.key) ? prev.from.slice(0, 4) + end.slice(4) : addDays(prev.from, days - 1);
      const now = sum(period.from, end);
      const before = sum(prev.from, prevEnd < prev.to ? prevEnd : prev.to);
      const whole = sum(prev.from, prev.to);
      const prevLabel = ongoing ? `cùng kỳ ${prev.label}` : prev.label;
      const change = before > 0 ? (now - before) / before : null;
      const spent = `${cap(period.label)} ${verb}${ofCat} ${formatVND(now)}`;
      const headline =
        change === null
          ? `${spent}${upTo}; ${prevLabel} chưa có khoản ${verb}${ofCat} để so${ongoing && whole > 0 ? ` (cả ${prev.label} ${formatVND(whole)})` : ''}.`
          : now === before
            ? `${spent}, bằng ${prevLabel}.`
            : `${spent}, ${prevLabel} ${formatVND(before)}: ${now > before ? 'nhiều' : 'ít'} hơn ${formatVND(Math.abs(now - before))} (${formatPercent(Math.abs(change))}).`;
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
          ...(change === null
            ? []
            : [
                { label: 'Chênh lệch', value: `${now >= before ? '+' : '−'}${formatPercent(Math.abs(change))}` },
                { label: 'Chênh lệch số tiền', value: `${now >= before ? '+' : '−'}${formatVND(Math.abs(now - before))}` },
              ]),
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
      // Nêu từng ví rồi tổng, như các quỹ: "Tiền mặt 7.502.000 ₫, Ngân hàng … và Ví điện tử …; tổng …". Ví đã ẩn mà hết tiền
      // thì không nêu (vẫn có ở bảng số liệu).
      const named = list.filter((w) => !w.archived || balances[w.id]).map((w) => `${w.name} ${fmt(balances[w.id] ?? 0)}`);
      return {
        ...base,
        headline: named.length > 1 ? `${spokenList(named, 'ví')}; tổng ${fmt(total)}.` : `Tổng các ví còn ${fmt(total)}.`,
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
    case 'top_day':
      return topDayAnswer(q, period, ctx, upTo);
    case 'top_month':
      return topMonthAnswer(q, period, ctx, upTo);
  }
}

/** Tổng chi (thu) của từng danh mục được nêu và tổng cộng: "Tháng này chi cho Mua sắm 1.811.000 ₫ và Học tập 2.000.000 ₫". */
function manyCategories(q: Query, period: Period, ctx: QueryContext, upTo: string): QueryAnswer {
  const income = q.fn === 'total_income';
  const name = (id: string) => ctx.categories.find((c) => c.id === id)?.name ?? 'Khác';
  const parts = q.categoryIds!.map((id) => ({
    label: name(id),
    v: income ? sumIncome(ctx.txs, period.from, period.to, id) : sumExpense(ctx.txs, period.from, period.to, id),
  }));
  const total = parts.reduce((s, p) => s + p.v, 0);
  const list = parts.map((p) => `${p.label} ${formatVND(p.v)}`);
  const said = `${list.slice(0, -1).join(', ')} và ${list[list.length - 1]}`;
  const rows = [...parts.map((p) => ({ label: p.label, value: formatVND(p.v) })), { label: 'Cộng', value: formatVND(total) }];
  return {
    query: q,
    period,
    headline: `${cap(period.label)} ${income ? 'thu từ' : 'chi cho'} ${said}; cộng ${formatVND(total)}${upTo}.`,
    big: total,
    rows,
    facts: rows,
  };
}

/** Ngày có tổng chi (chi − hoàn tiền) lớn nhất trong kỳ, có thể theo một danh mục. Hai ngày bằng nhau thì lấy ngày sau. */
function topDayAnswer(q: Query, period: Period, ctx: QueryContext, upTo: string): QueryAnswer {
  const by = new Map<string, number>();
  for (const t of ctx.txs) {
    if (!inRange(t, period.from, period.to) || (q.categoryId && t.categoryId !== q.categoryId)) continue;
    const v = expenseOf(t);
    if (v) by.set(t.date, (by.get(t.date) ?? 0) + v);
  }
  const days = [...by].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]));
  const forCat = q.categoryId ? ` cho ${ctx.categories.find((c) => c.id === q.categoryId)?.name ?? 'Khác'}` : '';
  const base = { query: q, period };
  const top = days[0];
  if (!top) return { ...base, headline: `${cap(period.label)} chưa có khoản chi${forCat} nào.`, big: null, rows: [], facts: [] };
  const rows = days.slice(0, 3).map(([d, v]) => ({ label: `Ngày ${dayMonth(d)}`, value: formatVND(v) }));
  return {
    ...base,
    headline: `${cap(period.label)} chi${forCat} nhiều nhất vào ngày ${dayMonth(top[0])}: ${formatVND(top[1])}${upTo}.`,
    big: top[1],
    rows,
    facts: rows,
  };
}

/** Tháng có tổng chi lớn nhất trong năm (năm nay tính tới hôm nay). */
function topMonthAnswer(q: Query, period: Period, ctx: QueryContext, upTo: string): QueryAnswer {
  const by = new Map<string, number>();
  for (const t of ctx.txs) {
    if (!inRange(t, period.from, period.to)) continue;
    const v = expenseOf(t);
    if (v) by.set(monthOf(t.date), (by.get(monthOf(t.date)) ?? 0) + v);
  }
  const months = [...by].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]));
  const base = { query: q, period };
  const top = months[0];
  if (!top) return { ...base, headline: `${cap(period.label)} chưa có khoản chi nào.`, big: null, rows: [], facts: [] };
  const rows = months.slice(0, 3).map(([m, v]) => ({ label: `Tháng ${Number(m.slice(5))}`, value: formatVND(v) }));
  return {
    ...base,
    headline: `${cap(period.label)}, tháng ${Number(top[0].slice(5))} chi nhiều nhất: ${formatVND(top[1])}${upTo}.`,
    big: top[1],
    rows,
    facts: rows,
  };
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
    if (phrase.head && !n.slice(0, i).every((w) => HEAD_PREFIX.has(normalizeText(w)) || /^\d+$/.test(w))) continue;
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

/** Chữ được đứng trước cụm `head` trong ghi chú: từ đếm, động từ, buổi ("2 ly trà sữa", "đi grab", "sáng ăn phở"). */
const HEAD_PREFIX = new Set([
  ...['ly', 'coc', 'to', 'bat', 'dia', 'chai', 'lon', 'hop', 'goi', 'phan', 'suat', 'cai', 'chiec', 've', 'kg', 'tui', 'bich', 'qua', 'trai', 'bo', 'doi'],
  ...['uong', 'an', 'di', 'mua', 'nap', 'dong', 'goi', 'dat', 'do', 'tien'],
  ...['sang', 'trua', 'chieu', 'toi', 'dem'],
]);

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
  /** Khớp nhờ cụm một chữ ngắn của câu không dấu: không đoán. */
  ambiguous: boolean;
}

const sumAmount = (xs: Transaction[]) => xs.reduce((s, t) => s + t.amount, 0);
const dayMonth = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/**
 * Cụm đầu tiên có khoản khớp trong các khoản của kỳ (cụm đầy đủ trước, rồi cụm bỏ động từ: "uống trà sữa", "trà sữa");
 * khoản chi được thử trước khoản thu. Không gộp các cụm: "tiền nhà" đã khớp thì không cộng thêm "nhà sách".
 */
function noteMatch(q: Pick<Query, 'notes' | 'kind'>, inPeriod: Transaction[], fixedNames: Record<string, string> = {}): NoteHit | null {
  const kinds: ('expense' | 'income')[] = q.kind ? [q.kind] : ['expense', 'income'];
  // Khoản trả cho khoản cố định khớp theo ghi chú, hoặc theo tên khoản cố định ("Tiền nhà" dù ghi chú để trống).
  const has = (t: Transaction, phrase: NotePhrase) => {
    const fixed = t.fixedItemId ? fixedNames[t.fixedItemId] : undefined;
    return noteHas(t.note, phrase) || (!!fixed && noteHas(fixed, phrase));
  };
  for (const phrase of q.notes ?? []) {
    for (const kind of kinds) {
      const items = inPeriod.filter((t) => t.kind === kind && has(t, phrase));
      if (!items.length) continue;
      const refunds = kind === 'expense' ? sumAmount(inPeriod.filter((t) => t.kind === 'refund' && has(t, phrase))) : 0;
      return { phrase, kind, items, refunds, ambiguous: !!phrase.ambiguous };
    }
  }
  return null;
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

  const hit = noteMatch(q, inPeriod, ctx.fixedNames);
  if (hit?.ambiguous) {
    // "thang nay mua hoa": "hoa" của câu không dấu khớp cả "hóa đơn". Không đoán chữ nào, xin gõ có dấu.
    return {
      ...base,
      headline: `Câu gõ không dấu nên Orbit chưa biết "${hit.phrase.label}" là chữ nào. Gõ có dấu để tìm đúng ghi chú.`,
      big: null,
      rows: [],
      facts: [],
      unclear: true,
    };
  }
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

  // Không thấy ghi chú nào khớp: nói rõ, không trả 0 như thể đã tính, cũng không trả lời bằng tổng của danh mục đoán được
  // ("mua hoa" không phải cả Mua sắm). Tổng của danh mục đó chỉ hiện ở bảng số liệu.
  const notes = q.notes ?? [];
  const broadest = notes[notes.length - 1]?.label;
  // Cụm bỏ động từ chỉ khớp ở đầu ghi chú ("mua sữa" không cộng "trà sữa"). Có ghi chú chứa cụm đó ở chỗ khác ("ăn trưa" và
  // "cơm trưa") thì không nói "không thấy" mà nêu điều đã thấy và xin hỏi đúng chữ.
  const loose = noteMatch({ ...q, notes: notes.map(({ head: _, ...p }) => p) }, inPeriod, ctx.fixedNames);
  if (loose && broadest !== undefined) {
    const sample = loose.items[loose.items.length - 1]!.note;
    return {
      ...base,
      headline: `${P} không thấy khoản nào ghi "${notes[0]!.label}"; có ${loose.items.length} khoản có chữ "${loose.phrase.label}", như "${sample}". Hỏi đúng chữ trong ghi chú để Orbit cộng.`,
      big: null,
      rows: [],
      facts: [],
      unclear: true,
    };
  }
  if (broadest !== undefined) {
    const what = q.kind === 'expense' ? 'khoản chi nào' : q.kind === 'income' ? 'khoản thu nào' : 'khoản nào';
    const seen = inPeriod.filter((t) => t.kind === 'expense' || t.kind === 'income').length;
    const rows = [{ label: `Đã xem các khoản thu, chi ${period.label}`, value: `${seen} khoản` }];
    if (q.categoryId) {
      const income = q.kind === 'income';
      const v = income ? sumIncome(inPeriod, period.from, period.to, q.categoryId) : sumExpense(inPeriod, period.from, period.to, q.categoryId);
      rows.push({ label: `${income ? 'Thu từ' : 'Chi cho'} ${name(q.categoryId)} ${period.label}`, value: formatVND(v) });
    }
    return { ...base, headline: `${P} không thấy ${what} có ghi chú "${broadest}".`, big: null, rows, facts: [] };
  }
  // Đếm theo danh mục (hoặc mọi khoản chi), nói rõ là theo danh mục khi đã tìm ghi chú mà không thấy.
  const income = q.kind === 'income';
  const word = income ? 'thu' : 'chi';
  const ofCat = (t: Transaction) => !q.categoryId || t.categoryId === q.categoryId;
  const items = inPeriod.filter((t) => t.kind === (income ? 'income' : 'expense') && ofCat(t));
  const refunds = income ? 0 : sumAmount(inPeriod.filter((t) => t.kind === 'refund' && ofCat(t)));
  const forCat = q.categoryId ? ` ${income ? 'từ' : 'cho'} ${name(q.categoryId)}` : '';
  if (!items.length) return { ...base, headline: `${P} chưa có khoản ${word}${forCat} nào.`, big: null, rows: [], facts: [] };
  const total = sumAmount(items);
  const headline = `${P} có ${items.length} khoản ${word}${forCat}, tổng ${formatVND(total)}${upTo}.`;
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
      headline: q.check
        ? left > 0
          ? `${cat} tháng này chưa vượt hạn mức: đã chi ${formatVND(spent)} trong ${formatVND(limit)}, còn ${formatVND(left)}.`
          : left === 0
            ? `${cat} tháng này chưa vượt hạn mức nhưng đã dùng hết ${formatVND(limit)}.`
            : `${cat} tháng này đã vượt hạn mức ${formatVND(-left)} (đã chi ${formatVND(spent)}, hạn mức ${formatVND(limit)}).`
        : left > 0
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
    headline:
      b.flexLeft > 0
        ? q.check
          ? `Tháng này chưa vượt kế hoạch: còn ${formatVND(b.flexLeft)} để tiêu.`
          : `Tháng này còn ${formatVND(b.flexLeft)} để tiêu theo kế hoạch.`
        : `${over}.`,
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
    const saved = sumAmount(ctx.txs.filter((t) => t.goalId === goal.id && t.kind === 'save'));
    const target = goal.target > 0 ? `, ${formatPercent(bal / goal.target)} mục tiêu ${formatVND(goal.target)}` : '';
    const rows = [
      ...(q.saved ? [{ label: 'Đã góp', value: formatVND(saved) }] : []),
      { label: 'Số dư', value: formatVND(bal) },
      ...(goal.target > 0 ? [{ label: 'Mục tiêu', value: formatVND(goal.target) }] : []),
      ...(goal.target > bal ? [{ label: 'Còn thiếu', value: formatVND(goal.target - bal) }] : []),
      ...(goal.deadline ? [{ label: 'Hạn', value: `${dayMonth(goal.deadline)}/${goal.deadline.slice(0, 4)}` }] : []),
    ];
    const headline = q.saved
      ? `${goal.name} đã góp ${formatVND(saved)}${saved !== bal ? `, đã chi từ quỹ ${formatVND(saved - bal)}, còn ${formatVND(bal)}` : target}.`
      : q.shortfall
        ? goal.target <= 0
          ? `${goal.name} chưa đặt mục tiêu; hiện có ${formatVND(bal)}.`
          : goal.target > bal
            ? `${goal.name} còn thiếu ${formatVND(goal.target - bal)} để đạt mục tiêu ${formatVND(goal.target)}.`
            : `${goal.name} đã đủ mục tiêu ${formatVND(goal.target)} (đang có ${formatVND(bal)}).`
        : `${goal.name} có ${formatVND(bal)}${target}.`;
    return {
      ...base,
      headline,
      big: q.saved ? saved : bal,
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
  // Nêu từng quỹ kèm số dư rồi tổng: "Quỹ khẩn cấp 7.300.000 ₫ và Đi Đà Lạt 1.190.000 ₫; tổng 8.490.000 ₫."
  const headline =
    list.length === 1 ? `${list[0]!.label} có ${list[0]!.value}.` : `${spokenList(list.map((r) => `${r.label} ${r.value}`), 'quỹ')}; tổng ${formatVND(total)}.`;
  return { ...base, headline, big: total, rows: list, facts: list };
}

/** Câu liệt kê: "A, B và C"; quá 5 mục thì "A, …, E và 3 <loại> khác" (đủ cả ở bảng số liệu). */
function spokenList(items: string[], what: string): string {
  const shown = items.length > 5 ? [...items.slice(0, 5), `${items.length - 5} ${what} khác`] : items;
  return shown.length === 1 ? shown[0]! : `${shown.slice(0, -1).join(', ')} và ${shown[shown.length - 1]}`;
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
  // Tên người chỉ hiện trên máy: facts để trống. Câu trả lời nêu tên kèm số của từng người.
  const named = (xs: typeof people, f: 'lent' | 'borrowed') => spokenList(xs.map((p) => `${p.person} ${formatVND(p[f])}`), 'người');
  if (q.person) return personDebtAnswer(q, period, people);
  if (q.direction === 'lent') {
    if (!lenders.length) return { ...base, headline: 'Hiện không ai nợ bạn.', big: null, rows: [], facts: [] };
    const rows = lenders.map((p) => ({ label: p.person, value: formatVND(p.lent) }));
    const headline =
      lenders.length === 1
        ? `${cap(lenders[0]!.person)} đang nợ bạn ${formatVND(lent)}.`
        : `${lenders.length} người đang nợ bạn, tổng ${formatVND(lent)}: ${named(lenders, 'lent')}.`;
    return { ...base, headline, big: lent, rows, facts: [] };
  }
  if (q.direction === 'borrowed') {
    if (!owed.length) return { ...base, headline: 'Hiện bạn không nợ ai.', big: null, rows: [], facts: [] };
    const rows = owed.map((p) => ({ label: p.person, value: formatVND(p.borrowed) }));
    const headline =
      owed.length === 1
        ? `Bạn đang nợ ${owed[0]!.person} ${formatVND(borrowed)}.`
        : `Bạn đang nợ ${owed.length} người, tổng ${formatVND(borrowed)}: ${named(owed, 'borrowed')}.`;
    return { ...base, headline, big: borrowed, rows, facts: [] };
  }
  if (!lenders.length && !owed.length) return { ...base, headline: 'Sổ vay nợ không còn khoản nào chưa xong.', big: null, rows: [], facts: [] };
  const theyOwe = !lenders.length
    ? 'Không ai nợ bạn'
    : lenders.length === 1
      ? `${cap(lenders[0]!.person)} nợ bạn ${formatVND(lent)}`
      : `${lenders.length} người nợ bạn, tổng ${formatVND(lent)} (${named(lenders, 'lent')})`;
  const iOwe = !owed.length
    ? 'bạn không nợ ai'
    : owed.length === 1
      ? `bạn nợ ${owed[0]!.person} ${formatVND(borrowed)}`
      : `bạn nợ ${owed.length} người, tổng ${formatVND(borrowed)} (${named(owed, 'borrowed')})`;
  return {
    ...base,
    headline: `${theyOwe}; ${iOwe}.`,
    big: null,
    rows: [
      ...lenders.map((p) => ({ label: `${p.person} nợ bạn`, value: formatVND(p.lent) })),
      ...owed.map((p) => ({ label: `Bạn nợ ${p.person}`, value: formatVND(p.borrowed) })),
    ],
    facts: [],
  };
}

/**
 * Vay nợ với một người ("Tuấn còn nợ bao nhiêu", "còn nợ chị Hà bao nhiêu"): nói theo sổ. Sổ ngược chiều câu hỏi thì nói rõ
 * ("Chị Hà không nợ bạn; bạn đang nợ chị Hà …"), không trả lời số của chiều kia như thể đúng chiều đã hỏi.
 */
function personDebtAnswer(q: Query, period: Period, people: { person: string; lent: number; borrowed: number }[]): QueryAnswer {
  const base = { query: q, period };
  const p = people.find((x) => personKey(x.person) === personKey(q.person!));
  const who = p?.person ?? q.person!;
  const Who = cap(who);
  const lent = p?.lent ?? 0;
  const borrowed = p?.borrowed ?? 0;
  const rows = [
    ...(lent ? [{ label: `${Who} nợ bạn`, value: formatVND(lent) }] : []),
    ...(borrowed ? [{ label: `Bạn nợ ${who}`, value: formatVND(borrowed) }] : []),
  ];
  if (!lent && !borrowed) return { ...base, headline: `${Who} không còn khoản vay nợ nào chưa xong với bạn.`, big: null, rows, facts: [] };
  if (lent && borrowed) {
    return { ...base, headline: `${Who} đang nợ bạn ${formatVND(lent)}; bạn đang nợ ${who} ${formatVND(borrowed)}.`, big: null, rows, facts: [] };
  }
  if (lent) {
    const headline = q.direction === 'borrowed' ? `Bạn không nợ ${who}; ${who} đang nợ bạn ${formatVND(lent)}.` : `${Who} còn nợ bạn ${formatVND(lent)}.`;
    return { ...base, headline, big: lent, rows, facts: [] };
  }
  const headline = q.direction === 'lent' ? `${Who} không nợ bạn; bạn đang nợ ${who} ${formatVND(borrowed)}.` : `Bạn còn nợ ${who} ${formatVND(borrowed)}.`;
  return { ...base, headline, big: borrowed, rows, facts: [] };
}

/** Dữ liệu một câu hỏi cần đọc: các khoảng ngày (chỉ mục date), kế hoạch tháng, quỹ, vay nợ, số dư ví. */
export interface QueryNeeds {
  ranges: [string, string][];
  /** Tháng cần đọc kế hoạch (budget_left). */
  plan: string | null;
  goals: boolean;
  debts: boolean;
  wallets: boolean;
  /** Tháng cần đọc tên khoản cố định (note_total, xem QueryContext.fixedNames). */
  fixedMonths: string[];
}

export function queryNeeds(q: Query, today: string): QueryNeeds {
  const none: QueryNeeds = { ranges: [], plan: null, goals: false, debts: false, wallets: false, fixedMonths: [] };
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
      const fixedMonths: string[] = [];
      if (q.fn === 'note_total') for (let m = monthOf(p.from); m <= monthOf(p.to); m = addMonths(m, 1)) fixedMonths.push(m);
      return { ...none, ranges, fixedMonths };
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
function categoryAliases(categories: Category[]): { key: string; id: string; type: Category['type']; part: boolean }[] {
  const out: { key: string; id: string; type: Category['type']; archived: boolean; part: boolean }[] = [];
  for (const c of categories) {
    const full = normalizeText(c.name);
    if (full === 'khac') continue;
    // Danh mục đã ẩn vẫn hỏi được: giao dịch cũ vẫn mang danh mục đó.
    out.push({ key: full, id: c.id, type: c.type, archived: !!c.archived, part: false });
    for (const part of full.split(/\s*[/&,]\s*/)) if (part && part !== full) out.push({ key: part, id: c.id, type: c.type, archived: !!c.archived, part: true });
  }
  return out.sort((a, b) => b.key.length - a.key.length || Number(a.archived) - Number(b.archived));
}

/**
 * Chữ ngắn mà câu gõ không dấu đọc được hai nghĩa, một nghĩa là chữ thường gặp trong câu hỏi: "qua" (hôm qua, tuần qua / quà),
 * "tang" (tăng / tặng). Câu không dấu không lấy chúng làm tên danh mục ("hum qua tieu bn" không phải Hiếu hỉ/Quà).
 */
const PLAIN_TWO_WAY = new Set(['qua', 'tang']);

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
  / (?:toi|minh|em|tui|da|het|ton|tieu|chi|vao|bao nhieu|bao nhiu|nhieu|la|the nao|ra sao|duoc|co|khong|ko|a|vay|ha|nhe|nhi|oi|tong|cong|thu|nhap|(?:kiem|nhan) duoc|kiem)(?= )/g;
/** Chữ đệm còn lại không nói gì về danh mục; còn chữ khác mà không ra danh mục thì coi là chưa hiểu. */
const FILLER =
  / (?:tien|cho|roi|chua|the|xem|biet|hoi|giup|cua|trong|tat ca|cac|nhung|moi|khoan|xai|tieu xai|mat|dung|hien|hien tai|vua|tuan|thang|ngay|nam|hom|nay|may|gi|nao|dau|bao|sao|vi|bay gio)(?= )/g;
/** Chữ của câu hỏi ngân sách ("còn tiêu được", "kế hoạch còn"), bỏ đi trước khi tìm danh mục của hạn mức. */
const BUDGET_WORDS = / (?:con|lai|du|nua|de|ngan sach|ke hoach|han muc|vuot|lo)(?= )/g;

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
/**
 * Động từ đứng đầu cụm, thử bỏ đi nếu cụm đầy đủ không khớp: "uống trà sữa" → "trà sữa", "đi grab" → "grab",
 * "trả tiền nhà" → "tiền nhà". Câu không dấu không bỏ "tra" (có thể là "trà").
 */
const NOTE_VERBS = new Set(['uong', 'an', 'di', 'mua', 'nap', 'dong', 'nop', 'goi', 'dat', 'xem']);
/** Câu có dấu so động từ đúng dấu ("đồ ăn" không phải "đổ"). */
const NOTE_VERBS_MARKED = new Set(['uống', 'ăn', 'đi', 'mua', 'nạp', 'đóng', 'nộp', 'gọi', 'đặt', 'đổ', 'trả', 'xem']);
/**
 * "tiền X" là tên một khoản riêng (tiền nhà, tiền điện…): không bỏ "tiền", vì "nhà" một mình khớp "grab về nhà", "nhà hàng".
 * Các cụm khác bỏ được: "tiền cafe" → "cafe".
 */
const MONEY_COMPOUND = new Set(['nha', 'dien', 'nuoc', 'hoc', 'phong', 'mang', 'rac', 'lai', 'coc', 'thue', 'gas', 'ga', 'wifi', 'net', 'internet']);
/** Người hay cho tiền, đứng trước "cho" ("mẹ cho", "bố cho"): "cho" thuộc cụm ghi chú. */
const NOTE_GIVERS = new Set(['me', 'ma', 'bo', 'ba', 'cha', 'ong', 'ba', 'chi', 'anh', 'em', 'co', 'chu', 'di', 'cau', 'bac', 'sep', 'vo', 'chong']);
const NOTE_MAX_WORDS = 4;

/**
 * Cụm đối tượng để tìm trong ghi chú: phần còn lại sau khi bỏ chữ chỉ kỳ và chữ của câu hỏi. Chỉ nhận khi còn đúng một cụm
 * liền nhau, tối đa 4 chữ (nhiều cụm rời thì không biết người dùng hỏi cụm nào). Trả các cách thử, cụm dài trước.
 */
function notePhrases(kw: string[], lw: string[], marked: boolean, skip: (i: number) => boolean): NotePhrase[] {
  const aligned = lw.length === kw.length;
  const isStop = (i: number) => skip(i) || (marked && aligned ? NOTE_STOP_MARKED.has(lw[i]!) : NOTE_STOP_PLAIN.has(kw[i]!));
  const runs: number[][] = [];
  let run: number[] = [];
  for (let i = 0; i < kw.length; i++) {
    // "cho" nối hai chữ của cùng một cụm ("sữa cho con"), hoặc đứng sau người cho ("mẹ cho"): giữ trong cụm.
    // "xem" trước một chữ của cụm là một phần của cụm ("đi xem phim"); "xem" một mình ("cho tôi xem") thì bỏ.
    const glue =
      (kw[i] === 'cho' && !skip(i) && run.length > 0 && (i + 1 < kw.length && !isStop(i + 1) ? true : NOTE_GIVERS.has(kw[i - 1]!) && run.length === 1)) ||
      (kw[i] === 'xem' && !skip(i) && i + 1 < kw.length && !isStop(i + 1));
    if (!isStop(i) || glue) run.push(i);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  const real = runs.filter((r) => !r.every((i) => NOTE_SOFT.has(kw[i]!)));
  if (real.length !== 1 || real[0]!.length > NOTE_MAX_WORDS) return [];
  const out: NotePhrase[] = [];
  // Động từ, hoặc chữ "tiền" ("tiền cafe" → "cafe"), đứng đầu cụm thì thử bỏ đi.
  const isVerb = (i: number) =>
    (kw[i] === 'tien' && !MONEY_COMPOUND.has(kw[i + 1] ?? '')) || (marked && aligned ? NOTE_VERBS_MARKED.has(lw[i]!) : NOTE_VERBS.has(kw[i]!));
  for (let r = real[0]!; r.length; r = r.slice(1)) {
    const key = r.map((i) => kw[i]).join(' ');
    const label = r.map((i) => (aligned ? lw[i] : kw[i])).join(' ');
    const stripped = out.length > 0;
    const short = !marked && r.length === 1 && key.length < 4;
    if (key.length >= 3) {
      out.push({ key, label, ...(marked && label === key ? { accented: true as const } : {}), ...(stripped ? { head: true as const } : {}), ...(stripped && short ? { ambiguous: true as const } : {}) });
    }
    if (!isVerb(r[0]!)) break;
  }
  return out;
}

/** Chữ chỉ thời gian (đã bỏ dấu) còn sót sau khi bóc kỳ. */
const TIME_WORDS = new Set(['tuan', 'thang', 'nam', 'ngay', 'hom', 'quy', 'tet']);
/**
 * Chữ chỉ kỳ mà không thuộc kỳ nào đã nhận ra ("tuầm trước", "hôm trước", "tuần sau"): câu có dấu so dạng có dấu; câu không
 * dấu bỏ "nam" (tên Nam), "toi" (tôi), "sau" (sáu).
 */
const STRAY_TIME_MARKED = new Set(['tuần', 'tháng', 'năm', 'hôm', 'ngày', 'quý', 'trước', 'tới', 'sau']);
const STRAY_TIME_PLAIN = new Set(['tuan', 'thang', 'hom', 'ngay', 'truoc']);
/** Chữ đếm sau "mấy", "bao nhiêu" của câu hỏi số lần: "mấy lần", "mấy ly", "bao nhiêu đơn". */
const COUNT_ASK_MARKED = new Set(['lần', 'khoản', 'bữa', 'ly', 'cốc', 'tô', 'bát', 'chai', 'lon', 'gói', 'cuốc', 'chuyến', 'vé', 'cái', 'hộp', 'suất', 'đơn']);
const COUNT_ASK_UNITS = new Set([...COUNT_ASK_MARKED].map(normalizeText));
/** Số đếm bằng chữ: câu có dấu so dạng có dấu; câu không dấu chỉ dùng các chữ ít trùng nghĩa khác ("tu" có thể là "tủ"). */
const COUNT_MARKED = new Set(['một', 'hai', 'ba', 'bốn', 'tư', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười', 'mươi', 'nửa', 'vài']);
const COUNT_PLAIN = new Set(['mot', 'hai', 'ba', 'bon', 'muoi', 'nua', 'vai']);
/** Đơn vị đếm (đã bỏ dấu) đứng sau số. */
const COUNT_UNITS = new Set(['lan', 'bua', 'khoan', 'cai', 'chiec', 'nguoi', 'trieu', 'nghin', 'ngan', 'k', 'tr', 'dong']);
/** Chữ của câu hỏi và chữ đệm (QUESTION_WORDS, FILLER) dạng bỏ dấu, và dạng có dấu đúng nghĩa đệm của chúng. */
const FUNCTION_PLAIN = new Set(
  (
    'toi minh em tui da het ton tieu chi vao bao nhieu nhiu la the nao ra sao duoc co khong ko a vay ha nhe nhi oi tong cong thu nhap kiem nhan ' +
    'tien cho roi chua xem biet hoi giup cua trong o tat ca cac nhung moi khoan xai mat dung hien tai vua tuan thang ngay nam hom nay may gi dau vi bay gio'
  ).split(' '),
);
const FUNCTION_MARKED = new Set(
  (
    'tôi mình em tui đã hết tốn tiêu chi vào bao nhiêu nhiu nhiều là thế nào ra sao được có không ko à á ạ a vậy hả há nhé nhe nhỉ ơi tổng cộng thu nhập kiếm nhận ' +
    'tiền cho rồi chưa xem biết hỏi giúp của trong ở tất cả các những mọi mỗi mới khoản xài mất dùng hiện tại vừa tuần tháng ngày năm hôm nay này mấy gì đâu vì bây giờ'
  ).split(' '),
);

/** Bỏ dấu một mẫu regex viết có dấu, giữ nguyên khoảng trắng (normalizeText thì cắt khoảng trắng hai đầu). */
const plainSource = (src: string) => src.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

const TEXT_UNSUPPORTED = {
  debt: 'Hỏi Orbit chưa trả lời về vay nợ theo kỳ hay với người không có trong sổ vay nợ, tiết kiệm, góp quỹ hay chuyển tiền giữa các ví. Hỏi được: "Ai đang nợ tôi?", "Ai nợ ai?", "Tôi còn nợ bao nhiêu?", "Các quỹ có bao nhiêu?".',
  period:
    'Orbit trả lời được các kỳ: hôm nay, hôm qua, hôm kia, tuần này, tuần trước, tháng này, tháng trước, tháng 1–12 (trong 12 tháng gần nhất), năm nay, năm ngoái và N ngày qua (N từ 2 đến 90).',
  compare: 'Orbit so được hai kỳ cùng loại: ví dụ tháng 11 với tháng 9, tuần này với tuần trước, năm nay với năm ngoái.',
  income: 'Orbit mới xếp hạng, tìm khoản lớn nhất và tính trung bình cho khoản chi. Với khoản thu, hãy hỏi tổng thu hoặc so hai kỳ, ví dụ "Tháng này thu bao nhiêu?".',
  budget: 'Orbit tính phần còn tiêu được cho tháng này và hôm nay, theo kế hoạch tháng.',
} as const;

/** Lời của cổng ý định (intentGate): câu không phải câu hỏi về số liệu đã ghi. */
const NOT_A_QUESTION = {
  command: 'Hỏi Orbit chỉ trả lời câu hỏi. Ghi khoản mới ở nút Ghi; sửa hay xóa khoản ở tab Giao dịch.',
  other: 'Orbit chỉ biết các khoản bạn ghi, không biết người khác tiêu hay kiếm bao nhiêu.',
  when: 'Orbit trả lời số liệu đã ghi, chưa trả lời câu hỏi bao giờ, khi nào.',
  secret: 'Orbit không lưu mật khẩu, mã PIN hay số tài khoản. Hỏi Orbit chỉ trả lời về các khoản thu, chi đã ghi.',
  unit: 'Orbit tính trung bình theo ngày ("trung bình mỗi ngày"), chưa tính theo giờ, tuần hay tháng.',
  month: (n: number) => `Không có tháng ${n}. Hỏi từ tháng 1 đến tháng 12, ví dụ "Tháng 11 tiêu bao nhiêu?".`,
  date: 'Orbit chưa hỏi được theo một ngày cụ thể như 15/11; hỏi hôm nay, hôm qua, hôm kia hoặc N ngày qua.',
} as const;

/**
 * Cổng ý định, xét trước mọi nhánh trả lời: câu có phải câu hỏi về số liệu đã ghi không. Trả `undefined` khi cho qua; chuỗi
 * là lời nói vì sao không trả lời (không hỏi AI); `null` là chưa hiểu, không có lời riêng.
 * - Câu ra lệnh (ghi, xóa, sửa, thêm…) không kèm dấu hiệu hỏi số liệu.
 * - Câu hỏi về người khác: chủ ngữ là hàng xóm, vợ, chồng, "bạn tôi", "mẹ tôi"… rồi tới động từ tiêu, kiếm.
 * - Câu hỏi thời điểm ("bao giờ", "khi nào"), mật khẩu và thông tin không có trong sổ.
 * - Đơn vị thời gian không hỗ trợ khi tính trung bình (giờ, phút; mỗi tuần, mỗi tháng); tháng ngoài 1–12; ngày "d/m".
 * - Không có dấu hiệu hỏi số liệu (QUESTION_SIGNAL) và không nêu kỳ: chưa hiểu. Câu gọn có kỳ ("cafe tháng này") thì qua.
 */
function intentGate(raw: string, k: string, low: string, marked: boolean, mentions: Found[]): string | null | undefined {
  const says = (src: string) => (marked ? new RegExp(src).test(low) : new RegExp(plainSource(src)).test(k));
  const signal = says(QUESTION_SIGNAL);
  if (!signal && says(COMMAND)) return NOT_A_QUESTION.command;
  if (OTHER_SUBJECT.test(subjectOf(marked ? low : k))) return NOT_A_QUESTION.other;
  if (says(' (?:bao giờ|khi nào|lúc nào|bao lâu) ')) return NOT_A_QUESTION.when;
  if (says(' (?:mật khẩu|password|mã pin|mã otp|otp|mã bảo mật|số tài khoản|stk|số thẻ|tên đăng nhập) ')) return NOT_A_QUESTION.secret;
  const avg = / (?:trung binh|binh quan) /.test(k);
  if (
    / (?:moi|mot|1|tung|hang|theo|may|\d+) (?:gio|tieng|phut|giay)(?= )/.test(k) ||
    // "hàng tháng" (hằng tháng); "ngân hàng tháng này", "nhà hàng tháng này" thì không.
    / (?<!(?:ngan|cua|nha|don|mat|khach|giao|tien|ban|mua|chu|hang) )(?:moi|hang) (?:tuan|thang|nam)(?= )/.test(k) ||
    (avg && / (?<!(?:thang|ngay|thu|tuan|nam) )(?:mot|1) (?:tuan|thang|nam)(?= )/.test(k))
  ) {
    return NOT_A_QUESTION.unit;
  }
  for (const m of k.matchAll(/ thang (\d{1,3})(?= )/g)) {
    const n = Number(m[1]);
    if (n < 1 || n > 12) return NOT_A_QUESTION.month(n);
  }
  if (/(?<![\d/])\d{1,2}\/\d{1,2}(?![\d/])/.test(raw)) return NOT_A_QUESTION.date;
  if (!signal && !mentions.length) return null;
  return undefined;
}

/**
 * Dấu hiệu hỏi số liệu (mẫu viết có dấu, câu không dấu so bản bỏ dấu): bao nhiêu, mấy, tổng, hết, tốn, nhất, so với, hơn,
 * trung bình, số dư, còn, dư, vượt, lố, nào, đâu, ai, không, chưa, thế nào, ra sao, tình hình, "vào/cho/chi … gì".
 */
const QUESTION_SIGNAL =
  ' (?:bao nhiêu|bao nhiu|mấy|tổng|hết|tốn|nhất|so với|so sánh|hơn|trung bình|bình quân|số dư|còn|dư|vượt|lố|nào|đâu|ai|không|ko|chưa|thế nào|ra sao|tình hình|nợ nần|(?:vào|cho|chi|tiêu|xài) (?:cái )?gì) ';
/** Động từ ra lệnh đứng đầu câu (có thể sau "hãy", "giúp tôi"…). */
const COMMAND =
  '^ (?:(?:hãy|làm ơn|giúp|giúp tôi|giúp mình|nhờ|cho tôi|cho mình) )?(?:ghi|xóa|xoá|sửa|thêm|nhập|tạo|lưu|hủy|huỷ|chỉnh|đổi|cập nhật|đặt|nhắc) ';
/**
 * Chủ ngữ là người khác, rồi tới động từ tiêu, kiếm: "hàng xóm tôi tiêu", "vợ tôi tháng này tiêu", "bạn tôi xài". Người thân
 * phải có "tôi/mình" đi kèm ("em tiêu", "con tiêu" có thể là chính người hỏi). Câu không dấu chỉ dùng chữ ít lẫn.
 */
const OTHER_SUBJECT = new RegExp(
  '^ (?:hàng xóm|người ta|mọi người|đồng nghiệp|người yêu|bạn bè|nhà bên|vợ|chồng|bồ|hang xom|nguoi ta|moi nguoi|dong nghiep|nguoi yeu|ban be|vo|chong|' +
    '(?:bạn|anh|chị|em|bố|mẹ|ba|má|ông|bà|cô|chú|dì|cậu|bác|con|cháu|ban|anh|chi|em|bo|me|ong|ba|co|chu|cau|bac)(?: \\S+)? (?:tôi|mình|tui|tớ|toi|minh|tui))' +
    '(?: (?:của )?(?:tôi|mình|tui|toi|minh))?(?: (?:đã|đang|vừa|có|da|dang|vua))? (?:tiêu|chi|xài|tốn|mua|kiếm|tiết kiệm|tieu|xai|ton|kiem|tiet kiem|thu nhập|thu nhap|lương|luong) ',
);
/** Câu bỏ chữ chỉ kỳ ("tháng này vợ tôi tiêu", "vợ tôi tháng này tiêu" → "vợ tôi tiêu"), để xét chủ ngữ. */
function subjectOf(s: string): string {
  return s.replace(/ (?:hôm|hom|tuần|tuan|tháng|thang|năm|nam) (?:nay|này|qua|kia|trước|truoc|rồi|roi|ngoái|ngoai|\d{1,2})(?= )/g, '');
}

export interface Understood {
  query: Query | null;
  /** Câu hỏi thuộc loại Orbit không trả lời (nói rõ vì sao); khi đó không hỏi AI. */
  unsupported: string | null;
}

/** Quỹ dùng để hiểu câu hỏi: chỉ cần id, tên và đã ẩn chưa. */
export type GoalName = Pick<Goal, 'id' | 'name' | 'archived'>;

/** Chữ viết tắt hay gặp khi gõ nhanh, đổi thành chữ đủ: [viết tắt, dạng có dấu, dạng không dấu]. */
const ABBREVIATIONS: [string, string, string][] = [
  ['trc', 'trước', 'truoc'],
  ['hnay', 'hôm nay', 'hom nay'],
  ['hqua', 'hôm qua', 'hom qua'],
  ['bn', 'bao nhiêu', 'bao nhieu'],
  ['bnhiu', 'bao nhiêu', 'bao nhieu'],
  ['bnhieu', 'bao nhiêu', 'bao nhieu'],
  ['thg', 'tháng', 'thang'],
  ['tb', 'trung bình', 'trung binh'],
  ['dc', 'được', 'duoc'],
  ['đc', 'được', 'duoc'],
];

/** Mở chữ viết tắt; câu gõ không dấu thì mở thành chữ không dấu, để câu không đổi từ không dấu sang có dấu. */
function expandAbbreviations(text: string): string {
  const marked = hasMarks(text);
  let out = text.normalize('NFC');
  for (const [short, accented, plain] of ABBREVIATIONS) {
    out = out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${short}(?![\\p{L}\\p{N}])`, 'giu'), `$1${marked ? accented : plain}`);
  }
  // Gõ sai hay gặp: "hum qua", "hum nay" (hôm); "hôm wa" (qua).
  out = out.replace(/(^|[^\p{L}\p{N}])hum(?=\s+(?:nay|qua|kia|wa)(?![\p{L}\p{N}]))/giu, `$1${marked ? 'hôm' : 'hom'}`);
  out = out.replace(/(^|[^\p{L}\p{N}])(hôm|hom)\s+wa(?![\p{L}\p{N}])/giu, '$1$2 qua');
  return out;
}

/**
 * Người trong sổ vay nợ được nêu trong câu: tên đầy đủ ("chị Hà", "chi ha"), hoặc tên gọi bỏ danh xưng ("Hà"). Câu có dấu so
 * đúng dấu với chữ có dấu ("mình" không phải Minh); câu không dấu chỉ nhận tên gọi dài từ 3 chữ cái và không trùng đại từ.
 * Trả tên như sổ ghi và vị trí (chỉ số từ) trong câu; tên xuất hiện trước được chọn.
 */
function personIn(kw: string[], lw: string[], marked: boolean, people: readonly string[]): { person: string; at: number } | null {
  const aligned = kw.length === lw.length;
  const same = (i: number, name: string) => {
    const q = aligned ? lw[i]! : kw[i]!;
    const n = name.normalize('NFC').toLowerCase();
    return q === n || (!hasMarks(q) && normalizeText(q) === normalizeText(n));
  };
  const at = (words: string[]) => {
    for (let i = 0; i + words.length <= kw.length; i++) if (words.every((w, j) => same(i + j, w))) return i;
    return -1;
  };
  let best: { person: string; at: number } | null = null;
  for (const p of people) {
    const words = wordsOf(p.toLowerCase());
    if (!words.length) continue;
    const given = words.filter((w) => !PERSON_TITLES.has(normalizeText(w)));
    let i = words.length > 1 || normalizeText(words[0]!).length >= 2 ? at(words) : -1;
    if (i < 0 && given.length && given.length < words.length) {
      const g = normalizeText(given.join(' '));
      if (marked || (g.length >= 3 && !PRONOUNS.has(g))) i = at(given);
    }
    if (i >= 0 && !marked && words.length === 1 && PRONOUNS.has(normalizeText(words[0]!))) i = -1;
    if (i >= 0 && (!best || i < best.at)) best = { person: p.trim(), at: i };
  }
  return best;
}
/** Danh xưng đứng trước tên trong sổ ("chị Hà", "anh Tuấn"). */
const PERSON_TITLES = new Set(['anh', 'chi', 'em', 'co', 'chu', 'bac', 'ong', 'ba', 'cau', 'di', 'mo', 'thim', 'ban', 'sep', 'thay', 'chau']);
/** Chữ không dấu trùng đại từ, tiểu từ: câu không dấu không coi là tên ("minh" là "mình", "ha" là "hả"). */
const PRONOUNS = new Set(['minh', 'toi', 'tui', 'to', 'ta', 'em', 'anh', 'chi', 'ban', 'con', 'ha', 'nhe', 'nha', 'a']);

function understand(raw: string, categories: Category[], today?: string, goals: readonly GoalName[] = [], people: readonly string[] = []): Understood {
  const none = (unsupported: string | null = null): Understood => ({ query: null, unsupported });
  const text = expandAbbreviations(raw);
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

  // Cổng ý định: trước mọi nhánh trả lời (intentGate).
  const gate = intentGate(text, k, low, marked, mentions);
  if (gate !== undefined) return none(gate);

  // Quỹ: số dư hiện tại, còn thiếu so với mục tiêu, đã góp được bao nhiêu. Góp theo kỳ, rút thì chưa có hàm. Câu có "quỹ" xét
  // quỹ trước vay nợ: "Quỹ Tết mình còn thiếu bao nhiêu" không phải câu hỏi nợ.
  const goalKeys = goals.map((g) => ({ g, key: plainKey(g.name) }));
  const byLength = (a: { g: GoalName; key: string }, b: { g: GoalName; key: string }) =>
    b.key.length - a.key.length || Number(a.g.archived) - Number(b.g.archived);
  const namedGoal = goalKeys.filter((x) => x.key.trim().length >= 2 && k.includes(x.key)).sort(byLength)[0]?.g;
  // "Đà Lạt đã góp được bao nhiêu", "máy giặt góp được bao nhiêu rồi": số đã góp của một quỹ nêu cả tên hay hai từ liền nhau
  // của tên, có hay không có chữ "quỹ". Không nêu quỹ nào thì chưa có hàm; "trả góp" là trả dần, không phải góp quỹ.
  if (timeless && says(' góp ') && !says(' trả góp ')) {
    const pairIn = (key: string) => key.trim().split(' ').some((w, i, all) => i > 0 && k.includes(` ${all[i - 1]} ${w} `));
    const goal = namedGoal ?? goalKeys.filter((x) => pairIn(x.key)).sort(byLength)[0]?.g;
    if (goal) return { query: { fn: 'fund_balance', period: 'today', goalId: goal.id, saved: true }, unsupported: null };
  }
  if (timeless && says(' quỹ ') && !says(' (?:góp|nạp|bỏ|rút|thêm|tiết kiệm) ')) {
    const shortfall = says(' thiếu ') ? ({ shortfall: true } as const) : {};
    if (namedGoal) return { query: { fn: 'fund_balance', period: 'today', goalId: namedGoal.id, ...shortfall }, unsupported: null };
    const fk = k.trim().split(' ');
    const at = fk.indexOf('quy');
    // "dư" chỉ khi đứng sau "số", "còn" ("số dư", "còn dư"); "quỹ du lịch", "quỹ du học" thì "du" thuộc tên quỹ.
    const du = (i: number) => fk[i] === 'du' && /^(?:so|con)$/.test(fk[i - 1] ?? '');
    // Tên nêu sau "quỹ" (tới chữ hỏi đầu tiên) là các từ liền nhau có trong tên quỹ, so bỏ dấu: "quỹ Đà Lạt" là quỹ "Đi Đà Lạt".
    const tail = at >= 0 ? fk.slice(at + 1) : [];
    const stop = tail.findIndex((w, j) => du(at + 1 + j) || /^(?:con|co|so|bao|nhieu|nhiu|roi|duoc|thieu|tong|la|het|hien|tai|bay|gio|may|nua)$/.test(w));
    const asked = (stop < 0 ? tail : tail.slice(0, stop)).join(' ');
    const byWords = asked.length >= 2 ? goalKeys.filter((x) => x.key.includes(` ${asked} `)).sort(byLength)[0]?.g : undefined;
    if (byWords) return { query: { fn: 'fund_balance', period: 'today', goalId: byWords.id, ...shortfall }, unsupported: null };
    const after = notePhrases(fk, low.trim().split(' '), marked, (i) => i <= at || du(i) || /^(?:con|so|tong|cac|moi|nhung|thieu)$/.test(fk[i]!));
    const first = after[0];
    if (first && fk.slice(at + 1).join(' ').startsWith(first.key)) {
      // "quỹ mua xe" mà không có quỹ nào tên như vậy: nói không thấy, không trả lời bằng tổng các quỹ.
      return { query: { fn: 'fund_balance', period: 'today', goalName: first.label }, unsupported: null };
    }
    // "Các quỹ còn thiếu bao nhiêu": chưa có câu trả lời gộp.
    return 'shortfall' in shortfall ? none() : { query: { fn: 'fund_balance', period: 'today' }, unsupported: null };
  }

  // Vay nợ: số còn lại hiện tại (không theo kỳ), của mọi người hoặc của một người trong sổ.
  if (timeless) {
    // Một người trong sổ: "Tuấn còn nợ bao nhiêu" (người đó nợ mình), "còn nợ chị Hà bao nhiêu" (mình nợ người đó).
    const words = k.trim().split(' ');
    const lws = low.trim().split(' ');
    const debtAt = (marked && lws.length === words.length ? lws : words).findIndex((w) => (marked ? /^(?:nợ|vay|mượn)$/ : /^(?:no|vay|muon)$/).test(w));
    const who = debtAt >= 0 && !says(' ai ') ? personIn(words, lws, marked, people) : null;
    if (who) {
      return { query: { fn: 'debt_balance', period: 'today', person: who.person, direction: debtAt < who.at ? 'borrowed' : 'lent' }, unsupported: null };
    }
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
    const bothWays = says(` (?:tình hình|sổ|tổng) (?:vay )?nợ `) || says(' nợ nần ') || says(' ai (?:đang |còn |vẫn )?nợ ai ');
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
      // Hai kỳ bất kỳ: phải cùng loại. Kỳ nói sau là kỳ sau ("tháng 9 so với tháng 11", "tháng trước so với tháng này") thì
      // so kỳ sau với kỳ trước, để kỳ đang chạy so với cùng số ngày của kỳ kia; hai kỳ chồng nhau thì không so.
      if (kindOf(main) !== kindOf(target)) return none(TEXT_UNSUPPORTED.compare);
      if (!today || isEarlier(target, main, today)) against = specOf(target);
      else if (isEarlier(main, target, today)) {
        const earlier = main;
        main = target;
        if (!isPrevious(main, earlier, today)) against = specOf(earlier);
      } else return none(TEXT_UNSUPPORTED.compare);
    }
  }
  const period = main?.period ?? 'this_month';
  const month = main?.month;
  const days = main?.days;
  const withPeriod = (q: Omit<Query, 'period'>): Understood => ({
    query: { ...q, period, ...(month ? { month } : {}), ...(days ? { days } : {}), ...(against && q.fn === 'compare' ? { against } : {}) },
    unsupported: null,
  });

  // Số dư ví. Tên ví người dùng đặt khớp trước ("MoMo" là ví MoMo tự thêm, không phải Ví điện tử), rồi mới tới tên gọi chung.
  const wallet =
    walletNamedIn(text) ??
    [
      { id: 'cash', re: / tien mat / },
      { id: 'bank', re: / (?:ngan hang|tai khoan) / },
      { id: 'ewallet', re: / (?:vi dien tu|momo|zalopay|vi momo) / },
    ].find((w) => w.re.test(k));
  if (wallet && (says(' còn ') || / (?:so du|du|bao nhieu) /.test(k))) return { query: { fn: 'wallet_balance', period: 'today', walletId: wallet.id }, unsupported: null };
  if (/ so du /.test(k) || / (?:cac|tat ca|moi|tung) vi /.test(k)) return { query: { fn: 'wallet_balance', period: 'today' }, unsupported: null };

  // Phần còn lại của câu (bỏ chữ chỉ kỳ, bỏ chữ trùng khi mất dấu) để tìm danh mục.
  const kw = k.trim().split(' ');
  const lw = low.trim().split(' ');
  const masked = k.replace(PERIOD_WORDS, (m) => m.replace(/[^ ]+/g, '_')).trim().split(' ');
  // "cả tháng này" là kỳ; "cá tháng này" thì "cá" là đối tượng.
  if (marked && lw.length === kw.length) masked.forEach((w, i) => w === '_' && kw[i] === 'ca' && lw[i] !== 'cả' && (masked[i] = 'ca'));
  const aligned = lw.length === kw.length;
  // Chữ chỉ thời gian còn sót sau khi bóc kỳ ("tuầm trước", "ngày 5", "tháng tới"): không đoán là tháng này.
  // "mỗi ngày", "hằng ngày" (trung bình), "ngày nào", "tháng nào" (ngày, tháng chi nhiều nhất), "trước đó" (kỳ liền trước,
  // câu so sánh) thì không phải kỳ. Câu hỏi trung bình: "trung bình ngày", "một ngày", "1 ngày" cũng không phải kỳ.
  const avgAsked = / (?:trung binh|binh quan) /.test(k);
  const stray = masked.some(
    (w, i) =>
      w !== '_' &&
      (marked && aligned ? STRAY_TIME_MARKED.has(lw[i]!) : STRAY_TIME_PLAIN.has(w)) &&
      kw[i + 1] !== 'nao' &&
      !(w === 'truoc' && kw[i + 1] === 'do') &&
      !/^(?:moi|hang|trong|tung)$/.test(kw[i - 1] ?? '') &&
      !(avgAsked && kw[i] === 'ngay' && /^(?:binh|quan|mot|1)$/.test(kw[i - 1] ?? '')),
  );
  if (stray) return none(TEXT_UNSUPPORTED.period);
  // Câu xin lời khuyên hay hỏi giá cả, không hỏi số liệu trong sổ: "có nên mua xe không", "giá vàng hôm nay".
  if (says(' nên ') || (says(' giá ') && !says(' (?:mua|ăn) giá '))) return none();

  const kept = (w: string, i: number) => w !== '_' && !(marked && aligned && TRAPS[w] && !TRAPS[w].includes(lw[i]!));
  const body = ` ${masked.filter(kept).join(' ')} `;
  // Bản để bỏ chữ của câu hỏi: câu có dấu thì chữ trùng chữ đệm khi bỏ dấu mà dấu khác ("nhẫn"/"nhận", "cá"/"cả", "dầu"/"đâu")
  // giữ dạng có dấu, để không bị bỏ đi rồi trả lời bằng tổng chi.
  const guarded = ` ${masked
    .map((w, i) => (!kept(w, i) ? '' : marked && aligned && FUNCTION_PLAIN.has(w) && !FUNCTION_MARKED.has(lw[i]!) ? lw[i]! : w))
    .filter(Boolean)
    .join(' ')} `;
  const aliases = categoryAliases(categories);
  /** Các danh mục được nêu tên, theo thứ tự trong câu; tên dài khớp trước ("hóa đơn" không còn là "đơn"). */
  const aliasIds = (type: Category['type']): string[] => {
    let b = body;
    const found: { id: string; at: number }[] = [];
    for (const a of aliases) {
      const at = b.indexOf(` ${a.key} `);
      if (a.type !== type || at < 0 || (!marked && a.part && PLAIN_TWO_WAY.has(a.key))) continue;
      if (!found.some((f) => f.id === a.id)) found.push({ id: a.id, at });
      b = b.slice(0, at) + ` ${a.key.replace(/[^ ]+/g, '_')} ` + b.slice(at + a.key.length + 2);
    }
    return found.sort((x, y) => x.at - y.at).map((f) => f.id);
  };
  const expenseIds = aliasIds('expense');
  const expenseAlias = expenseIds[0];
  const rest = strip(guarded, QUESTION_WORDS);
  const guessIn = (words: string, kind: Category['type']): string | undefined => {
    if (!words.trim()) return undefined;
    const pool = categories.filter((c) => c.type === kind);
    const guess = guessCategory(words, pool, []) ?? guessCategory(words, pool.map((c) => ({ ...c, archived: false })), []);
    if (!guess || normalizeText(categories.find((c) => c.id === guess)?.name ?? '') === 'khac') return undefined;
    // Câu không dấu: danh mục chỉ đoán được nhờ chữ hai nghĩa ("qua") thì không lấy.
    const clean = words.replace(/ (?:qua|tang)(?= )/g, ' ');
    return marked || clean === words || guessIn(clean, kind) === guess ? guess : undefined;
  };

  // Ngân sách: "còn tiêu được bao nhiêu" (tháng này, hôm nay), "ăn uống còn bao nhiêu" (hạn mức danh mục), "mua sắm có
  // vượt hạn mức không". "tiêu được bao nhiêu" không có "còn" là hỏi đã tiêu, để phần tổng chi bên dưới trả lời.
  // "còn" so đúng dấu: "sữa cho con bao nhiêu", "tiền học của con" không phải câu hỏi còn lại. Câu không dấu thì "con" ngay
  // sau "cho", "của", "bé" là đứa con.
  const childCon = !marked && / (?:cho|cua|be|voi) con /.test(k);
  const budgetAsked =
    says(' còn (?:được )?(?:tiêu|xài|chi|dùng)(?: được)? (?:bao nhiêu|bao nhiu|nhiều không|nữa không) ') ||
    says(' còn (?:bao nhiêu|bao nhiu)(?: tiền)? (?:để|được) (?:tiêu|xài|chi|dùng) ') ||
    (says(' (?:ngân sách|kế hoạch|hạn mức) ') && says(' còn ') && !childCon);
  const leftAsked = says(' còn (?:được )?(?:bao nhiêu|bao nhiu|lại|dư) ') && !childCon;
  const overAsked = says(' (?:vượt|lố) ') && mentions.length <= 1 && !compareAsked;
  if (budgetAsked || leftAsked || overAsked) {
    const check = overAsked ? ({ check: true } as const) : {};
    const budgetRest = strip(rest, BUDGET_WORDS);
    const budgetCat = expenseAlias ?? guessIn(budgetRest, 'expense');
    if (expenseIds.length > 1) return none();
    // "Còn bao nhiêu tiền?" không kèm kỳ hay danh mục: tổng các ví (như trước).
    if (!budgetAsked && !overAsked && !main && !budgetCat) return strip(budgetRest, FILLER).trim() ? none() : { query: { fn: 'wallet_balance', period: 'today' }, unsupported: null };
    if (!budgetCat && strip(budgetRest, FILLER).trim()) return none();
    const current = !main || main.period === 'this_month' || (main.period === 'month' && !!today && resolvePeriod('month', today, main.month).from === monthStart(monthOf(today)));
    if (budgetCat && (current || main?.period === 'today')) return { query: { fn: 'budget_left', period: 'this_month', categoryId: budgetCat, ...check }, unsupported: null };
    if (main?.period === 'today') return { query: { fn: 'budget_left', period: 'today', ...check }, unsupported: null };
    if (current) return { query: { fn: 'budget_left', period: 'this_month', ...check }, unsupported: null };
    return none(TEXT_UNSUPPORTED.budget);
  }

  const spending = has(/ (?:chi|tiêu|tốn|xài) /, / (?:chi|tieu|ton|xai) /);
  const incomeWord = has(/ (?:thu|kiếm|nhận được) /, / (?:thu|kiem|nhan duoc) /);
  const incomeIds = aliasIds('income');
  const incomeAlias = incomeIds[0];
  const income = !spending && (!!incomeAlias || (incomeWord && !expenseAlias));
  // "khoản nào tốn nhất", "khoản nhiều tiền nhất": khoản chi lớn nhất.
  const largest = / (?:lon nhat|to nhat|dat nhat) /.test(k) || (/ khoan /.test(k) && / (?:ton|nhieu|nhieu tien) nhat /.test(k));
  const ranked = largest || / (?:nhieu nhat|vao dau|vao cai gi|danh muc nao|trung binh|binh quan|moi ngay) /.test(k);
  // Ngày, tháng chi nhiều nhất ("tháng này tiêu nhiều nhất vào ngày nào", "tháng nào tiêu nhiều nhất"). Hỏi ít nhất,
  // hỏi về thu, hay kỳ không chứa nhiều ngày/tháng thì chưa có hàm: nói chưa hiểu, không trả lời bằng danh mục.
  // Hai kỳ và "tháng nào … hơn" ("tháng 10 với tháng 11 tháng nào tiêu nhiều hơn") là so hai kỳ.
  const whichDay = says(' (?:ngày|hôm) nào ');
  const whichMonth = says(' tháng nào ');
  if ((whichDay || whichMonth) && !(compareAsked && mentions.length >= 2)) {
    if (!says(' (?:nhiều|lớn|cao|tốn|đắt)(?: tiền)? nhất ') || income || compareAsked || expenseIds.length > 1) return none();
    if (whichMonth) {
      const year = !main ? 'this_year' : isYear(main.period) ? main.period : null;
      return year ? { query: { fn: 'top_month', period: year }, unsupported: null } : none();
    }
    if (main && kindOf(main) === 'day') return none();
    return withPeriod({ fn: 'top_day', ...(expenseAlias ? { categoryId: expenseAlias } : {}) });
  }
  // Các hàm xếp hạng, trung bình chỉ tính khoản chi: hỏi về thu thì nói rõ, không trả lời bằng số chi. So hai kỳ thì so được
  // tổng thu.
  if (income && ranked) return none(TEXT_UNSUPPORTED.income);

  const kind = income ? 'income' : 'expense';
  // Hai danh mục trở lên ("mua sắm và học tập"): chỉ trả lời tổng chi, tổng thu của từng danh mục.
  const named = income ? incomeIds : expenseIds;
  if (named.length > 1) {
    if (ranked || compareAsked || says(' (?:mấy|bao nhiêu|bao nhiu) (?:lần|khoản|bữa) ')) return none();
    return withPeriod({ fn: income ? 'total_income' : 'total_expense', categoryIds: named });
  }
  const alias = named[0];
  const guessed = alias ? undefined : guessIn(rest, kind);
  const categoryId = alias ?? guessed;
  const cat = categoryId ? { categoryId } : {};

  if (/ (?:danh muc nao|vao dau|vao cai gi) /.test(k)) return withPeriod({ fn: 'top_category' });
  if (largest) return withPeriod({ fn: 'largest_expense', ...cat });
  if (/ nhieu nhat /.test(k)) return withPeriod({ fn: 'top_category' });
  if (/ (?:trung binh|binh quan|moi ngay) /.test(k)) return withPeriod({ fn: 'daily_average', ...cat });
  if (compareAsked) return withPeriod({ fn: 'compare', ...cat, ...(income ? { kind: 'income' as const } : {}) });

  // Hỏi số lần: "mấy lần", "bao nhiêu khoản", "mấy ly". Chữ đếm sau "mấy" không thuộc cụm tìm trong ghi chú.
  const countAt = kw.findIndex(
    (w, i) =>
      i > 0 &&
      (kw[i - 1] === 'may' || (/^(?:nhieu|nhiu)$/.test(kw[i - 1]!) && kw[i - 2] === 'bao')) &&
      COUNT_ASK_UNITS.has(w) &&
      (!marked || !aligned || COUNT_ASK_MARKED.has(lw[i]!)),
  );
  const countAsked = countAt > 0 && (kw[countAt - 1] !== 'may' || !marked || !aligned || lw[countAt - 1] === 'mấy');

  // Hỏi theo ghi chú: cụm đối tượng còn lại khi bỏ chữ chỉ kỳ và chữ của câu hỏi.
  // Phần còn lại mà còn chữ chỉ thời gian hay số đếm (kỳ chưa nhận ra, "chị Hai", "2 cái"): không đem đi tìm ghi chú.
  // Số đếm chỉ tính khi đứng trước chữ chỉ thời gian hay đơn vị đếm ("hai tuần", "2 cái"); "hải sản", "chị Hai" thì không.
  const counted = (w: string, i: number) =>
    (/^\d+$/.test(w) || (marked && aligned ? COUNT_MARKED.has(lw[i]!) : COUNT_PLAIN.has(w))) && (masked[i + 1] === '_' || TIME_WORDS.has(kw[i + 1] ?? '') || COUNT_UNITS.has(kw[i + 1] ?? ''));
  const timeLeft = masked.some((w, i) => w !== '_' && i !== countAt && (TIME_WORDS.has(w) || counted(w, i)));
  const phrases = alias || timeLeft ? [] : notePhrases(kw, lw, marked, (i) => masked[i] === '_' || (countAsked && i === countAt));
  const incomeKind = income ? ({ kind: 'income' } as const) : {};
  // Hỏi số lần: luôn trả lời trên máy, theo ghi chú; danh mục nêu tên thì đếm theo danh mục.
  if (countAsked) {
    if (timeLeft) return none();
    // Không ra cụm ghi chú hay danh mục: chỉ đếm mọi khoản khi câu không còn nói tới thứ gì khác ("Tháng này chi mấy lần");
    // "thang nay Lan may lan" (tên trùng chữ "lần") thì chưa hiểu, không đếm mọi khoản chi. Danh mục đoán theo từ khóa mà
    // không ra cụm ghi chú ("mua mấy cái áo") thì không đếm cả danh mục.
    const other = strip(` ${kw.filter((_, i) => i !== countAt).join(' ')} `.replace(PERIOD_WORDS, ' '), QUESTION_WORDS);
    if (!phrases.length && (guessed || (!categoryId && (strip(other, FILLER).trim() || !(spending || incomeWord))))) return none();
    return withPeriod({ fn: 'note_total', count: true, ...cat, ...incomeKind, ...(phrases.length ? { notes: phrases } : {}) });
  }

  const asksAmount = / (?:bao nhieu|bao nhiu|het|tong|nhieu khong) /.test(k);
  // Còn chữ nói về một thứ không khớp danh mục nào ("nuôi mèo", "cắt tóc"): tìm trong ghi chú của kỳ đó. Không hỏi tiền
  // ("thời tiết hôm nay", "tôi bao nhiêu tuổi") thì vẫn là chưa hiểu, không trả lời bằng tổng chi.
  // Câu gọn "tiền … + kỳ" không có chữ hỏi ("tiền thuê xe tháng 11") cũng là hỏi số tiền.
  if (!categoryId && strip(rest, FILLER).trim()) {
    const moneyAsked = (asksAmount && (!!main || spending || has(/ (?:hết|mất) /, / (?:het|mat) /))) || (!!main && / tien /.test(k));
    if (!phrases.length || !moneyAsked) return none();
    return withPeriod({ fn: 'note_total', notes: phrases, ...(spending ? { kind: 'expense' as const } : incomeWord ? { kind: 'income' as const } : {}) });
  }
  // Danh mục chỉ đoán theo từ khóa ("uống trà sữa" → Cà phê/Đồ uống): trả lời theo ghi chú có đúng cụm người dùng nói, không
  // thấy thì nói không thấy (kèm tổng của danh mục đoán được ở bảng số liệu), không trả lời bằng tổng của cả danh mục.
  if (guessed && phrases.length) return withPeriod({ fn: 'note_total', notes: phrases, kind, categoryId: guessed });
  if (income && (asksAmount || main)) return withPeriod({ fn: 'total_income', ...cat });
  if (categoryId || spending || (main && asksAmount)) return withPeriod({ fn: 'total_expense', ...cat });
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

export const NOT_UNDERSTOOD = 'Orbit chưa hiểu câu hỏi này. Thử hỏi theo một câu mẫu ở trên.';

/**
 * Trả lời trên máy, không AI (trang Hỏi Orbit khi không có key, và bộ chấm bench/hoi-dap). `ctx`: dữ liệu đã nạp theo
 * queryNeeds(u.query); null khi chưa hiểu câu hỏi. answer null: câu chưa hiểu hoặc chưa hỗ trợ, `text` nói vì sao.
 */
export function askOnDevice(u: Understood, ctx: QueryContext | null): { text: string; answer: QueryAnswer | null } {
  if (u.unsupported) return { text: u.unsupported, answer: null };
  if (!u.query || !ctx) return { text: NOT_UNDERSTOOD, answer: null };
  const answer = runQuery(u.query, ctx);
  return { text: answer.headline, answer: answer.unclear ? null : answer };
}

/**
 * Q-02: hiểu câu hỏi bằng quy tắc. `today` giúp kiểm tra hai kỳ khi so sánh; `goals` để nhận tên quỹ; `people` (tên trong sổ
 * vay nợ) để nhận câu hỏi vay nợ với một người.
 */
export function understandQuestion(text: string, categories: Category[], today?: string, goals: readonly GoalName[] = [], people: readonly string[] = []): Understood {
  return understand(text, categories, today, goals, people);
}

/** Q-02: chọn hàm và tham số bằng quy tắc; null nếu chưa hiểu. */
export function parseQuestion(text: string, categories: Category[], today?: string, goals: readonly GoalName[] = [], people: readonly string[] = []): Query | null {
  return understand(text, categories, today, goals, people).query;
}

/** Câu hỏi Orbit không trả lời được (vay nợ theo kỳ, kỳ chưa hỗ trợ, câu ra lệnh, hỏi về người khác…): lời giải thích. */
export function unsupportedReason(text: string, categories: Category[], today?: string, goals: readonly GoalName[] = [], people: readonly string[] = []): string | null {
  return understand(text, categories, today, goals, people).unsupported;
}
