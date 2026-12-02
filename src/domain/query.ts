/**
 * Hỏi đáp chi tiêu (SPEC-v0.3 §2.1). Q-01: hàm truy vấn chạy trên máy, mọi con số do app tính.
 * Q-02: hiểu câu hỏi bằng quy tắc, không cần AI. AI (Q-04) chỉ chọn hàm và diễn đạt từ `facts`.
 * Chi = chi − hoàn tiền; thu = thu nhập (như Thống kê, SPEC F-24). Không tính vay nợ, góp quỹ, chuyển ví.
 */
import { addDays, addMonths, diffDays, monthEnd, monthOf, monthStart, weekStart } from './dates';
import { formatNumber, formatPercent, formatVND } from './money';
import { guessCategory } from './parseLine';
import { normalizeText } from './text';
import type { Category, Transaction } from './types';
import { DEFAULT_WALLETS, allWallets, walletBalances } from './wallets';

export const PERIODS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'month', 'this_year'] as const;
export type PeriodKey = (typeof PERIODS)[number];

export const QUERY_FNS = ['total_expense', 'total_income', 'top_category', 'largest_expense', 'daily_average', 'compare', 'wallet_balance'] as const;
export type QueryFn = (typeof QUERY_FNS)[number];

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

export interface Query {
  fn: QueryFn;
  period: PeriodKey;
  /** Tháng 1–12 khi period = 'month'. */
  month?: number;
  categoryId?: string;
  walletId?: string;
}

export interface Period {
  key: PeriodKey;
  from: string;
  to: string;
  /** "tháng này", "tuần trước", "tháng 11", "tháng 11/2025". */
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
  /** Số tổng hợp gửi cho AI diễn đạt, và hiện ở "Vì sao?". Chỉ số và tên danh mục, không có ghi chú. */
  facts: { label: string; value: string }[];
}

const pad = (n: number) => String(n).padStart(2, '0');

function monthPeriod(key: PeriodKey, month: string, today: string, label?: string): Period {
  const n = Number(month.slice(5, 7));
  const sameYear = month.slice(0, 4) === today.slice(0, 4);
  return { key, from: monthStart(month), to: monthEnd(month), label: label ?? (sameYear ? `tháng ${n}` : `tháng ${n}/${month.slice(0, 4)}`) };
}

/** Khoảng ngày của một kỳ. "Tháng N" lớn hơn tháng hiện tại là tháng N của năm trước. */
export function resolvePeriod(key: PeriodKey, today: string, month?: number): Period {
  switch (key) {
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

/** Kỳ liền trước, cùng loại: hôm qua của hôm nay, tuần trước của tuần này, tháng trước của tháng N. */
export function previousPeriod(p: Period, today: string): Period {
  if (p.from === p.to) {
    const d = addDays(p.from, -1);
    return { key: p.key, from: d, to: d, label: diffDays(today, d) === 1 ? 'hôm qua' : `ngày ${Number(d.slice(8))}/${Number(d.slice(5, 7))}` };
  }
  if (p.key === 'this_week' || p.key === 'last_week') {
    const from = addDays(p.from, -7);
    return { key: p.key, from, to: addDays(from, 6), label: p.key === 'this_week' ? 'tuần trước' : 'tuần trước nữa' };
  }
  if (p.key === 'this_year') {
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

/** Q-01: chạy một truy vấn. Mọi số trong câu trả lời đến từ đây. */
export function runQuery(
  q: Query,
  ctx: { txs: Transaction[]; categories: Category[]; walletOpening?: Record<string, number>; today: string },
): QueryAnswer {
  const { txs, categories, today } = ctx;
  const period = resolvePeriod(q.period, today, q.month);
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
      const prev = previousPeriod(period, today);
      if (!end) return { ...base, headline: `${cap(period.label)} chưa bắt đầu.`, big: null, rows: [], facts: [] };
      // Kỳ đang chạy so với cùng số ngày của kỳ trước, để công bằng; năm thì so tới cùng ngày, cùng tháng năm trước.
      const days = diffDays(end, period.from) + 1;
      const prevEnd = !ongoing ? prev.to : period.key === 'this_year' ? prev.from.slice(0, 4) + end.slice(4) : addDays(prev.from, days - 1);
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
      const balances = walletBalances(txs, ctx.walletOpening);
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
];

type Found = { at: number; period: PeriodKey; month?: number };

const PERIOD_RULES: [RegExp, PeriodKey][] = [
  [/ hom nay(?= )/g, 'today'],
  [/ hom qua(?= )/g, 'yesterday'],
  [/ tuan (?:truoc|roi|vua roi|qua|vua qua)(?= )/g, 'last_week'],
  [/ tuan nay(?= )/g, 'this_week'],
  [/ thang (?:truoc|roi|vua roi|qua|vua qua)(?= )/g, 'last_month'],
  [/ thang nay(?= )/g, 'this_month'],
  [/ nam nay(?= )/g, 'this_year'],
];

/** Mọi kỳ nhắc tới trong câu (chữ đã bỏ dấu, có khoảng trắng hai đầu), theo thứ tự xuất hiện. */
function periodsIn(k: string): Found[] {
  const out: Found[] = [];
  for (const m of k.matchAll(/ thang (\d{1,2})(?= )/g)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 12) out.push({ at: m.index, period: 'month', month: n });
  }
  for (const [re, period] of PERIOD_RULES) for (const m of k.matchAll(re)) out.push({ at: m.index, period });
  return out.sort((a, b) => a.at - b.at);
}

const sameFound = (a: Found, b: Found) => a.period === b.period && a.month === b.month;

/** Kỳ b có đúng là kỳ liền trước kỳ a không (cái compare sẽ so). Không có `today` thì so theo tên kỳ. */
function isPrevious(a: Found, b: Found, today?: string): boolean {
  if (today) {
    const p = previousPeriod(resolvePeriod(a.period, today, a.month), today);
    const q = resolvePeriod(b.period, today, b.month);
    return p.from === q.from && p.to === q.to;
  }
  const PREV: Partial<Record<PeriodKey, PeriodKey>> = { today: 'yesterday', this_week: 'last_week', this_month: 'last_month' };
  if (a.period === 'month' && b.period === 'month') return b.month === ((a.month! + 10) % 12) + 1;
  return PREV[a.period] === b.period;
}

/** Kỳ chính khi câu chỉ nói kỳ để so: "so với tuần trước" → tuần này. */
const NEXT: Partial<Record<PeriodKey, PeriodKey>> = { yesterday: 'today', last_week: 'this_week', last_month: 'this_month' };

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
  / (?:hom (?:nay|qua|kia)|tuan (?:nay|truoc|roi|vua roi|qua|vua qua)|thang (?:nay|truoc|roi|vua roi|qua|vua qua|\d{1,2})|nam (?:nay|ngoai|qua))(?= )/g;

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
  / (?:toi|minh|da|het|ton|tieu|chi|vao|bao nhieu|bao nhiu|nhieu|la|the nao|ra sao|duoc|co|khong|ko|a|vay|ha|nhe|nhi|oi|tong|cong|thu|nhap|kiem|nhan)(?= )/g;
/** Chữ đệm còn lại không nói gì về danh mục; còn chữ khác mà không ra danh mục thì coi là chưa hiểu. */
const FILLER =
  / (?:tien|cho|roi|chua|the|xem|biet|hoi|giup|cua|trong|o|tat ca|ca|cac|nhung|moi|khoan|xai|tieu xai|mat|dung|hien|hien tai|vua|tuan|thang|ngay|nam|hom|nay|may|gi|nao|dau|bao|sao|vi|bay gio)(?= )/g;

const strip = (s: string, re: RegExp) => ` ${s.replace(re, ' ').replace(/\s+/g, ' ').trim()} `;

const TEXT_UNSUPPORTED = {
  debt: 'Hỏi Orbit chưa trả lời về vay nợ, tiết kiệm, góp quỹ hay chuyển tiền giữa các ví (các khoản này không tính vào chi tiêu).',
  period: 'Orbit trả lời được các kỳ: hôm nay, hôm qua, tuần này, tuần trước, tháng này, tháng trước, tháng 1–12 (trong 12 tháng gần nhất) và năm nay.',
  compare: 'Orbit chỉ so một kỳ với kỳ liền trước nó, ví dụ tháng này với tháng trước, tuần này với tuần trước.',
  income: 'Orbit mới xếp hạng, tìm khoản lớn nhất, tính trung bình và so sánh cho khoản chi. Với khoản thu, hãy hỏi tổng thu, ví dụ "Tháng này thu bao nhiêu?".',
} as const;

interface Understood {
  query: Query | null;
  /** Câu hỏi thuộc loại Orbit không trả lời (nói rõ vì sao); khi đó không hỏi AI. */
  unsupported: string | null;
}

function understand(text: string, categories: Category[], today?: string): Understood {
  const none = (unsupported: string | null = null): Understood => ({ query: null, unsupported });
  // k: bỏ dấu, để so quy tắc. low: giữ dấu, để phân biệt chữ trùng khi bỏ dấu ("thu"/"thứ", "nợ"/"nó").
  const k = ` ${normalizeText(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `.replace(/\s+/g, ' ');
  const low = ` ${text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `.replace(/\s+/g, ' ');
  if (!k.trim()) return none();
  const marked = low !== k;
  const has = (accented: RegExp, plain: RegExp) => (marked ? accented.test(low) : plain.test(k));

  // Vay nợ, tiết kiệm, góp quỹ, chuyển ví không nằm trong chi/thu (SPEC F-24): chưa có hàm.
  if (has(/ (?:nợ|vay|mượn|thiếu|tiết kiệm|góp quỹ|quỹ|chuyển (?:khoản|tiền|ví)) /, / (?:no|vay|thieu|tiet kiem|gop quy|quy|chuyen (?:khoan|tien|vi)) /)) {
    return none(TEXT_UNSUPPORTED.debt);
  }
  // Kỳ chưa hỗ trợ: năm cụ thể, năm ngoái, hôm kia, kỳ trước nữa, N ngày qua, kỳ tới, quý.
  if (
    / (?:(?:thang \d{1,2}|nam|\d{1,2}) (?:19|20)\d{2}|nam (?:ngoai|truoc|kia|qua)|hom kia|(?:tuan|thang) (?:truoc nua|sau|toi)|ngay mai|\d+ ngay (?:qua|gan day|truoc))(?= )/.test(k) ||
    (marked && / quý /.test(low))
  ) {
    return none(TEXT_UNSUPPORTED.period);
  }

  const compareAsked = / (?:so voi|so sanh|tang hay giam|hon hay|nhieu hon|it hon|hon (?:khong|ko|chua)) /.test(k);
  const mentions = periodsIn(k);
  let main: Found | undefined = mentions[0];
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
    } else if (main && target && !isPrevious(main, target, today)) {
      return none(TEXT_UNSUPPORTED.compare);
    }
  }
  const period = main?.period ?? 'this_month';
  const month = main?.month;
  const withPeriod = (q: Omit<Query, 'period'>): Understood => ({ query: { ...q, period, ...(month ? { month } : {}) }, unsupported: null });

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
  const aligned = lw.length === kw.length;
  const body = ` ${masked.filter((w, i) => w !== '_' && !(marked && aligned && TRAPS[w] && !TRAPS[w].includes(lw[i]!))).join(' ')} `;

  // "Còn bao nhiêu tiền?" không kèm kỳ, ví hay danh mục: tổng các ví. Còn lại của tháng, của ngân sách: chưa có hàm.
  const aliases = categoryAliases(categories);
  const aliasOf = (type: Category['type']) => aliases.find((a) => a.type === type && body.includes(` ${a.key} `));
  const expenseAlias = aliasOf('expense');
  if (/ con (?:bao nhieu|lai|du) /.test(k)) {
    return !main && !expenseAlias ? { query: { fn: 'wallet_balance', period: 'today' }, unsupported: null } : none();
  }

  const spending = has(/ (?:chi|tiêu|tốn|xài) /, / (?:chi|tieu|ton|xai) /);
  const incomeWord = has(/ (?:thu|kiếm|nhận được) /, / (?:thu|kiem duoc|nhan duoc) /);
  const incomeAlias = aliasOf('income');
  const income = !spending && (!!incomeAlias || (incomeWord && !expenseAlias));
  const ranked = / (?:lon nhat|to nhat|dat nhat|nhieu nhat|vao dau|vao cai gi|danh muc nao|trung binh|binh quan|moi ngay) /.test(k);
  // Các hàm xếp hạng, trung bình, so sánh chỉ tính khoản chi: hỏi về thu thì nói rõ, không trả lời bằng số chi.
  if (income && (ranked || compareAsked)) return none(TEXT_UNSUPPORTED.income);

  const kind = income ? 'income' : 'expense';
  let categoryId = (income ? incomeAlias : expenseAlias)?.id;
  const rest = strip(body, QUESTION_WORDS);
  if (!categoryId && rest.trim()) {
    const pool = categories.filter((c) => c.type === kind);
    const guess = guessCategory(rest, pool, []) ?? guessCategory(rest, pool.map((c) => ({ ...c, archived: false })), []);
    if (guess && normalizeText(categories.find((c) => c.id === guess)?.name ?? '') !== 'khac') categoryId = guess;
  }
  const cat = categoryId ? { categoryId } : {};

  if (/ (?:danh muc nao|vao dau|vao cai gi) /.test(k)) return withPeriod({ fn: 'top_category' });
  if (/ (?:lon nhat|to nhat|dat nhat) /.test(k)) return withPeriod({ fn: 'largest_expense', ...cat });
  if (/ nhieu nhat /.test(k)) return withPeriod({ fn: 'top_category' });
  if (/ (?:trung binh|binh quan|moi ngay) /.test(k)) return withPeriod({ fn: 'daily_average', ...cat });
  if (compareAsked) return withPeriod({ fn: 'compare', ...cat });

  // Còn chữ nói về một thứ không khớp danh mục nào ("nuôi mèo", "thời tiết"): chưa hiểu, không trả lời bằng tổng chi.
  if (!categoryId && strip(rest, FILLER).trim()) return none();
  const asksAmount = / (?:bao nhieu|bao nhiu|het|tong|nhieu khong) /.test(k);
  if (income && (asksAmount || main)) return withPeriod({ fn: 'total_income', ...cat });
  if (categoryId || spending || (main && asksAmount)) return withPeriod({ fn: 'total_expense', ...cat });
  return none();
}

/** Q-02: chọn hàm và tham số bằng quy tắc; null nếu chưa hiểu. `today` giúp kiểm tra "tháng N so với tháng M". */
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

export function parseQuestion(text: string, categories: Category[], today?: string): Query | null {
  return understand(text, categories, today).query;
}

/** Câu hỏi Orbit không trả lời được (vay nợ, kỳ chưa hỗ trợ, so hai kỳ không liền nhau, xếp hạng khoản thu): lời giải thích. */
export function unsupportedReason(text: string, categories: Category[], today?: string): string | null {
  return understand(text, categories, today).unsupported;
}
