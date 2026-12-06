/**
 * G1 (v0.16): nhận xét tháng và tuần trên máy, theo ba giọng (Dịu, Thẳng, Cà khịa), không cần key AI.
 * Cùng hình dạng với bản AI (A-05): tiêu đề, 1–3 ý, một gợi ý. Mọi số trong câu là số app đã tính ở đây hoặc ở
 * monthSummary/weeklyReview/computeBudget, viết bằng formatNumber/formatPercent; không bịa số, không nói điều dữ liệu
 * không có. Không chắc thì không nói: chỉ so với kỳ trước khi kỳ trước có dữ liệu thật, chỉ so danh mục khi kỳ đã hết.
 * Mỗi loại câu có vài cách nói cho mỗi giọng, chọn theo khóa kỳ (tháng hoặc tuần): cùng một kỳ luôn ra cùng câu.
 * Nạp cùng ReportPages (lười), không vào gói JS khởi đầu.
 */
import { computeBudget, DAILY_STEP, type FixedIdsOf, fixedIdsOf, isFlexSpend, limitStatuses } from './budget';
import { addDays, addMonths, dayOf, daysInMonth, diffDays, formatDM, monthOf } from './dates';
import { floorTo, formatNumber, formatPercent } from './money';
import type { AiTone, DayMark, MonthPlan, Transaction } from './types';
import { prevPeriodUsable } from './summary';

export interface LocalReview {
  title: string;
  points: string[];
  suggestion: string;
}

export interface CategoryChange {
  name: string;
  amount: number;
  prev: number;
  /** Hạn mức tháng của danh mục, nếu có. */
  limit?: number;
  /** Khoản thiết yếu (xem isEssential): vẫn nói số, nhưng không gợi ý cắt bớt hay đặt hạn mức. */
  essential?: true;
}

export interface Largest {
  /** Ghi chú (nếu gọn, không có chữ số) hoặc tên danh mục. */
  what: string;
  amount: number;
  date: string;
}

export interface LocalMonthInput {
  kind: 'month';
  month: string; // YYYY-MM, cũng là khóa chọn câu
  finished: boolean;
  /** Ngày bắt đầu dùng (ngày cài hoặc giao dịch sớm nhất). Tháng trước bắt đầu sớm hơn ngày này thì không so. */
  startDate: string;
  income: number;
  expense: number;
  prevExpense: number;
  /** Số khoản chi (không tính hoàn tiền) trong tháng: phân biệt "chưa có khoản nào" với "hoàn tiền nhiều hơn chi". */
  expenseCount: number;
  /** Mọi danh mục có chi tháng này hoặc tháng trước, chi tháng này giảm dần. */
  categories: CategoryChange[];
  /** Tháng có kế hoạch, kể cả khi tiền để tiêu ≤ 0. */
  hasPlan: boolean;
  /**
   * Chỉ khi có kế hoạch và tiền để tiêu dương. `dailyUpper`: cận trên hạn mức hôm nay đúng như Tổng quan hiện
   * (computeBudget, dailyRangeLabel); null khi Tổng quan không có hạn mức hôm nay.
   */
  plan: { flexMonth: number; flexSpent: number; daysLeft: number; dailyUpper: number | null } | null;
  /** Ngày đã qua của tháng (tính cả hôm nay), để so nhịp tiêu với thời gian. */
  daysPassed: number;
  daysTotal: number;
  limits: { name: string; limit: number; spent: number }[];
  noSpendDays: number;
  largest: Largest | null;
}

export interface LocalWeekInput {
  kind: 'week';
  weekStart: string; // khóa chọn câu
  finished: boolean;
  /** Như ở tháng: tuần trước bắt đầu sớm hơn ngày này thì không so. */
  startDate: string;
  /** Số ngày đã qua của tuần, tính cả hôm nay (1–7). */
  daysPassed: number;
  expense: number;
  prevExpense: number;
  expenseCount: number;
  /** Chi linh hoạt của tuần (bỏ khoản trả cho khoản cố định và chi từ quỹ), để so với kế hoạch tuần cùng loại. */
  flexExpense: number;
  /** Danh mục tăng mạnh nhất; `prev` là chi của nó tuần trước. */
  topIncrease: { name: string; delta: number; prev: number; essential?: true } | null;
  top: { name: string; amount: number } | null;
  /** Tổng các danh mục có chi dương: mẫu số của tỉ trọng (hoàn tiền ở danh mục khác không đẩy tỉ trọng quá 100%). */
  catTotal: number;
  daysLogged: number;
  planWeekly: number | null;
  noSpendDays: number;
  largest: Largest | null;
}

export type LocalReviewInput = LocalMonthInput | LocalWeekInput;

// ---------- Dựng dữ liệu từ giao dịch ----------

/** Ghi chú dùng được trong câu: gọn, không có chữ số (để mọi số trong câu đều là số app tính). */
function cleanNote(note: string): string | null {
  const n = note.replace(/\s+/g, ' ').trim();
  return n.length >= 2 && n.length <= 24 && !/\d/.test(n) && !/["{}]/.test(n) ? n : null;
}

/**
 * Khoản chi linh hoạt lớn nhất trong [from, to] (isFlexSpend: bỏ khoản trả cho khoản cố định và chi từ quỹ, như Phát hiện,
 * D-79). Câu nói rõ "chi linh hoạt" vì tiền nhà có thể lớn hơn mà không được nêu.
 */
function largestIn(txs: Transaction[], from: string, to: string, nameOf: (id: string) => string, fixedIds: FixedIdsOf): Largest | null {
  let best: Transaction | null = null;
  for (const t of txs) {
    if (t.kind !== 'expense' || t.date < from || t.date > to || !isFlexSpend(t, fixedIds(monthOf(t.date)))) continue;
    if (!best || t.amount > best.amount || (t.amount === best.amount && t.date < best.date)) best = t;
  }
  if (!best || best.amount <= 0) return null;
  return { what: cleanNote(best.note) ?? (best.categoryId ? nameOf(best.categoryId) : 'Khác'), amount: best.amount, date: best.date };
}

/** Danh mục mặc định thiết yếu: Hóa đơn & Nhà ở, Sức khỏe, Học tập. Gợi ý "bớt" hay "đặt hạn mức" cho chúng là vô lý. */
const ESSENTIAL_IDS = new Set(['hoa-don', 'suc-khoe', 'hoc-tap']);

/** Thiết yếu: danh mục mặc định ở trên, hoặc danh mục có khoản trả cho khoản cố định trong kỳ (tiền nhà, học phí...). */
function isEssential(id: string, txs: Transaction[], from: string, to: string): boolean {
  return ESSENTIAL_IDS.has(id) || txs.some((t) => t.categoryId === id && t.fixedItemId && t.kind === 'expense' && t.date >= from && t.date <= to);
}

function spendByCategory(txs: Transaction[], from: string, to: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txs) {
    if (t.date < from || t.date > to || !t.categoryId || (t.kind !== 'expense' && t.kind !== 'refund')) continue;
    m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + (t.kind === 'expense' ? t.amount : -t.amount));
  }
  return m;
}

function expenseCountIn(txs: Transaction[], from: string, to: string): number {
  return txs.filter((t) => t.kind === 'expense' && t.date >= from && t.date <= to).length;
}

/** Cận trên như dailyRangeLabel hiện (từ 1tr làm tròn xuống 100k), để câu gợi ý và Tổng quan nói cùng một số. */
function shownUpper(upper: number): number {
  return upper >= 1_000_000 ? floorTo(upper, 100_000) : upper;
}

/**
 * Dữ liệu nhận xét tháng: tổng như monthSummary (đưa vào), cộng các thứ chỉ bản trên máy dùng (hạn mức, ngày không
 * chi, khoản lớn nhất). `txs` phải có cả tháng trước.
 */
export function monthReviewInput(args: {
  month: string;
  today: string;
  txs: Transaction[];
  marks: DayMark[];
  plan: MonthPlan | undefined;
  income: number;
  expense: number;
  prevExpense: number;
  startDate: string;
  nameOf: (id: string) => string;
}): LocalMonthInput {
  const { month, today, txs, marks, plan, nameOf } = args;
  const from = `${month}-01`;
  const to = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  const prevTo = addDays(from, -1);
  const prevFrom = `${monthOf(prevTo)}-01`;
  const cur = spendByCategory(txs, from, to);
  const prev = spendByCategory(txs, prevFrom, prevTo);
  const limitOf = plan?.categoryLimits ?? {};
  const categories = [...new Set([...cur.keys(), ...prev.keys()])]
    .map((id) => ({
      name: nameOf(id),
      amount: Math.max(0, cur.get(id) ?? 0),
      prev: Math.max(0, prev.get(id) ?? 0),
      ...(limitOf[id] > 0 ? { limit: limitOf[id] } : {}),
      ...(isEssential(id, txs, from, to) ? { essential: true as const } : {}),
    }))
    .filter((c) => c.amount > 0 || c.prev > 0)
    .sort((a, b) => b.amount - a.amount || b.prev - a.prev);
  const finished = to < today;
  const budget = plan ? computeBudget(plan, txs, today) : null;
  return {
    kind: 'month',
    month,
    finished,
    startDate: args.startDate,
    income: args.income,
    expense: args.expense,
    prevExpense: args.prevExpense,
    expenseCount: expenseCountIn(txs, from, to),
    categories,
    hasPlan: !!plan,
    plan:
      budget && budget.flexMonth > 0
        ? { flexMonth: budget.flexMonth, flexSpent: budget.flexSpent, daysLeft: budget.daysLeft, dailyUpper: budget.daily ? shownUpper(budget.daily.upper) : null }
        : null,
    daysPassed: finished ? daysInMonth(month) : monthOf(today) === month ? dayOf(today) : 0,
    daysTotal: daysInMonth(month),
    limits: plan ? limitStatuses(plan, txs).map((l) => ({ name: nameOf(l.categoryId), limit: l.limit, spent: l.spent })) : [],
    noSpendDays: new Set(marks.filter((m) => m.date >= from && m.date <= to && m.date <= today).map((m) => m.date)).size,
    largest: largestIn(txs, from, to, nameOf, fixedIdsOf([plan])),
  };
}

/**
 * Dữ liệu nhận xét tuần: số của weeklyReview (đưa vào, kể cả chi linh hoạt và kế hoạch 7 ngày), cộng danh mục lớn nhất,
 * ngày không chi, khoản lớn nhất. `txs` phải có cả tuần trước. `plans`: kế hoạch của các tháng trong tuần, để biết khoản
 * nào là khoản cố định (isFlexSpend); không có thì tin dấu gắn.
 */
export function weekReviewInput(args: {
  weekStart: string;
  today: string;
  txs: Transaction[];
  marks: DayMark[];
  expense: number;
  prevExpense: number;
  topIncrease: { name: string; delta: number; categoryId?: string } | null;
  daysLogged: number;
  /** Chi linh hoạt của tuần (WeeklyReview.flexExpense). */
  flexExpense: number;
  planWeekly: number | null;
  startDate: string;
  nameOf: (id: string) => string;
  plans?: readonly MonthPlan[];
}): LocalWeekInput {
  const { weekStart, today, txs, marks, nameOf } = args;
  const weekEnd = addDays(weekStart, 6);
  let top: LocalWeekInput['top'] = null;
  let catTotal = 0;
  for (const [id, amount] of spendByCategory(txs, weekStart, weekEnd)) {
    if (amount > 0) catTotal += amount;
    if (amount > 0 && (!top || amount > top.amount)) top = { name: nameOf(id), amount };
  }
  const inc = args.topIncrease;
  const incId = inc?.categoryId;
  const finished = weekEnd < today;
  return {
    kind: 'week',
    weekStart,
    finished,
    startDate: args.startDate,
    daysPassed: finished ? 7 : Math.max(1, Math.min(7, diffDays(today, weekStart) + 1)),
    expense: args.expense,
    prevExpense: args.prevExpense,
    expenseCount: expenseCountIn(txs, weekStart, weekEnd),
    flexExpense: args.flexExpense,
    topIncrease: inc && {
      name: inc.name,
      delta: inc.delta,
      prev: incId ? Math.max(0, spendByCategory(txs, addDays(weekStart, -7), addDays(weekStart, -1)).get(incId) ?? 0) : 0,
      ...(incId && isEssential(incId, txs, weekStart, weekEnd) ? { essential: true as const } : {}),
    },
    top,
    catTotal,
    daysLogged: args.daysLogged,
    planWeekly: args.planWeekly && args.planWeekly > 0 ? args.planWeekly : null,
    noSpendDays: new Set(marks.filter((m) => m.date >= weekStart && m.date <= weekEnd && m.date <= today).map((m) => m.date)).size,
    largest: largestIn(txs, weekStart, weekEnd, nameOf, fixedIdsOf(args.plans ?? [])),
  };
}

// ---------- Câu chữ ----------

/**
 * Mẫu câu theo loại và giọng. Chỗ trống trong ngoặc nhọn:
 * {M}/{m} tên kỳ viết hoa/thường ("Tháng 11", "Tuần 23/11–29/11", "Tuần này"), {k} "tháng"/"tuần",
 * {P} kỳ trước ("tháng trước"), {N} kỳ tới ("tháng tới"), {end} "cuối tháng"/"cuối tuần";
 * số tiền đã kèm ₫: {e} tổng chi, {p} kỳ trước, {a} số của danh mục, {d} chênh lệch, {x} phần vượt/dư, ...
 */
type Templates = Record<AiTone, string[]>;

export const TEMPLATES = {
  // Tiêu đề (dưới 60 ký tự)
  t_empty: {
    diu: ['{M} chưa có khoản nào', '{M} chưa ghi khoản nào'],
    thang: ['{M}: chưa có số liệu', '{M}: chưa có khoản nào'],
    khia: ['{M}: sổ trống trơn', '{M} yên ắng lạ thường'],
  },
  t_refund: {
    diu: ['{M}: tiền hoàn về nhiều hơn tiền chi', 'Tiền hoàn về trong {m} nhiều hơn tiền chi'],
    thang: ['{M}: hoàn nhiều hơn chi', '{M}: tổng chi chưa dương'],
    khia: ['{M}: tiền hoàn về lấn cả tiền chi', '{M}: hoàn nhiều hơn chi, sổ đang dư'],
  },
  t_income_only: {
    diu: ['{M} chưa có khoản chi', 'Chưa có khoản chi nào trong {m}'],
    thang: ['{M}: chưa có khoản chi', '{M}: chưa chi'],
    khia: ['{M}: tiền chỉ thấy vào, chưa thấy ra', '{M}: có thu mà chưa có chi, hiếm đấy'],
  },
  t_ongoing: {
    diu: ['{M} tính đến hôm nay: chi {e}', 'Tính đến hôm nay, bạn đã chi {e} trong {m}'],
    thang: ['{M}, tính đến hôm nay: chi {e}', 'Chi {m} tính đến hôm nay: {e}'],
    khia: ['Tính đến hôm nay, {e} đã rời ví', '{M} tính đến hôm nay: đã tiễn {e}'],
  },
  t_over: {
    diu: ['{M} đã chi quá kế hoạch', '{M} chi vượt kế hoạch'],
    thang: ['{M}: vượt kế hoạch', '{M} vượt kế hoạch'],
    khia: ['{M}: kế hoạch hụt hơi phía sau', '{M}: chi chạy nhanh hơn kế hoạch'],
  },
  t_more: {
    diu: ['{M} chi nhiều hơn {P}', 'So với {P}, {m} chi nhiều hơn'],
    thang: ['{M}: chi tăng so với {P}', '{M} chi nhiều hơn {P}'],
    khia: ['{M}: ví phải tăng ca', '{M}: chi mạnh tay hơn {P}'],
  },
  t_less: {
    diu: ['{M} chi ít hơn {P}', '{M} chi gọn hơn {P}'],
    thang: ['{M}: chi giảm so với {P}', '{M} chi ít hơn {P}'],
    khia: ['{M}: ví được nghỉ xả hơi', '{M}: chi nhẹ tay hơn {P}, lạ đấy'],
  },
  t_total: {
    diu: ['{M}, bạn đã chi {e}', 'Nhìn lại {m}: chi {e}'],
    thang: ['{M}: chi {e}', 'Tổng chi {m}: {e}'],
    khia: ['{M}: {e} đã rời ví', '{M}: tiễn {e} lên đường'],
  },

  // Ý (mỗi câu dưới khoảng 110 ký tự)
  p_empty: {
    diu: ['Chưa có khoản thu chi nào để nhìn lại.', 'Chưa có gì để nhìn lại, sổ còn trống.'],
    thang: ['Chưa có khoản nào để nhận xét.', 'Không có khoản thu chi nào.'],
    khia: ['Sổ trắng tinh, chưa có gì để trêu.', 'Không một khoản nào, Orbit đành ngồi chơi.'],
  },
  p_refund: {
    diu: ['Có khoản chi, nhưng tiền được hoàn lại còn nhiều hơn, nên chưa có gì để nhận xét.', 'Tiền hoàn về lớn hơn tiền chi, chưa có gì để nhìn lại về chi tiêu.'],
    thang: ['Tiền hoàn lớn hơn tiền chi. Chưa có gì để so.', 'Hoàn nhiều hơn chi, chưa có số để nhận xét.'],
    khia: ['Tiền hoàn về nhiều hơn tiền chi, chưa có gì để trêu.', 'Chi rồi lại được hoàn nhiều hơn, Orbit đành chờ kỳ sau.'],
  },
  p_income_only: {
    diu: ['Đã thu {i}, chưa có khoản chi nào.', 'Có {i} tiền vào, chưa chi đồng nào.'],
    thang: ['Thu {i}. Chưa có khoản chi.', 'Đã thu {i}, chưa chi.'],
    khia: ['Thu {i} mà chưa chi đồng nào, hiếm có khó tìm.', 'Đã thu {i}, ví vẫn còn nguyên tem.'],
  },
  p_plan_over: {
    diu: ['Kế hoạch là {lim}, ngoài khoản cố định bạn đã chi {s}, vượt {x}.', 'Lần này chi vượt kế hoạch {x}.'],
    thang: ['Vượt kế hoạch {x}.', 'Kế hoạch {lim}, chi ngoài khoản cố định {s}, vượt {x}.'],
    khia: ['Kế hoạch cho {lim}, riêng phần ngoài khoản cố định đã chi hẳn {s}.', 'Vượt kế hoạch {x}, bản kế hoạch chắc đang dỗi.'],
  },
  p_plan_fast: {
    diu: ['{K} mới qua {pt} mà tiền để tiêu đã dùng {pct}.', 'Đã dùng {pct} tiền để tiêu, trong khi {k} mới qua {pt}.'],
    thang: ['Đã dùng {pct} tiền để tiêu, {k} mới qua {pt}.', 'Tiền để tiêu đã dùng {pct}, thời gian mới qua {pt}.'],
    khia: ['{K} mới qua {pt} mà tiền để tiêu đã bay {pct}.', 'Tiền để tiêu chạy trước lịch: vơi {pct} khi {k} mới qua {pt}.'],
  },
  p_plan_left: {
    diu: ['Bạn chi trong kế hoạch, còn dư {x}.', 'Còn dư {x} so với kế hoạch.'],
    thang: ['Trong kế hoạch, dư {x}.', 'Dư {x} so với kế hoạch.'],
    khia: ['Kế hoạch thắng trận này, còn dư {x}.', 'Dư {x} so với kế hoạch, kỷ luật đáng nể.'],
  },
  p_limit_over: {
    diu: ['{cat} đã vượt hạn mức {x}.', 'Hạn mức {cat} là {lim}, đã chi {s}.'],
    thang: ['{cat} vượt hạn mức {x}.', '{cat}: chi {s}, hạn mức {lim}.'],
    khia: ['{cat} vượt rào {x} so với hạn mức.', '{cat} chi tới {s}, hạn mức {lim} thành đồ trang trí.'],
  },
  p_limit_near: {
    diu: ['{cat} đã dùng {pct} hạn mức.', 'Hạn mức {cat} đã dùng {pct}, còn {x}.'],
    thang: ['{cat}: đã dùng {pct} hạn mức.', '{cat} còn {x} trong hạn mức.'],
    khia: ['Hạn mức {cat} sắp cạn, đã dùng {pct}.', '{cat} sắp chạm trần hạn mức, còn {x}.'],
  },
  p_total_up: {
    diu: ['Tổng chi {e}, tăng {d} so với {P}.', 'Tổng chi từ {p} lên {e}, tức tăng {pct}.'],
    thang: ['Tổng chi {e}, tăng {pct} so với {P}.', 'Tổng chi từ {p} lên {e}, tăng {d}.'],
    khia: ['Tổng chi {e}, hơn {P} {d}, đà này hơi hăng.', 'Chi tăng {pct} so với {P}, ví đang toát mồ hôi.'],
  },
  p_total_down: {
    diu: ['Tổng chi {e}, giảm {d} so với {P}.', 'Tổng chi từ {p} xuống {e}, tức giảm {pct}.'],
    thang: ['Tổng chi {e}, giảm {pct} so với {P}.', 'Tổng chi từ {p} xuống {e}, giảm {d}.'],
    khia: ['Tổng chi {e}, ít hơn {P} {d}, ví được dịp thở.', 'Chi giảm {pct} so với {P}, thế này thì khó trêu.'],
  },
  p_cat_up: {
    diu: ['{cat} tăng {d} so với {P}.', '{cat} lên {a}, nhiều hơn {P} {d}.'],
    thang: ['{cat} tăng {d} so với {P}.', '{cat}: từ {p} lên {a}.'],
    khia: ['{cat} lên {a}, hơn {P} {d}, tăng không phanh.', '{cat} lặng lẽ thêm {d} so với {P}.'],
  },
  p_cat_down: {
    diu: ['{cat} giảm {d} so với {P}.', '{cat} bớt được {d} so với {P}, còn {a}.'],
    thang: ['{cat} giảm {d}.', '{cat}: từ {p} xuống {a}.'],
    khia: ['{cat} bớt {d} so với {P}, đáng được ghi công.', '{cat} xuống còn {a}, bớt {d}, ngoan hẳn.'],
  },
  p_cat_none: {
    diu: ['{P} chi {p} cho {cat}, {m} không có khoản nào.', '{cat} không có khoản nào trong {m}, {P} là {p}.'],
    thang: ['{cat}: {P} {p}, {m} không có.', '{cat}: không có khoản nào, {P} {p}.'],
    khia: ['{cat} nghỉ hẳn trong {m}, {P} còn tốn {p}.', '{P} {cat} tốn {p}, {m} vắng bóng hoàn toàn.'],
  },
  p_cat_passed: {
    diu: ['{cat} đã lên {a}, hơn cả {P} ({p}).', 'Chưa hết {k} mà {cat} đã vượt cả {P}: {a} so với {p}.'],
    thang: ['{cat}: {a}, hơn cả {P} ({p}).', 'Chưa hết {k}, {cat} đã vượt {P}: {a} so với {p}.'],
    khia: ['Chưa hết {k}, {cat} đã qua mặt {P}: {a} so với {p}.', '{cat} đã lên {a}, trong khi cả {P} chỉ {p}.'],
  },
  p_week_up: {
    diu: ['{cat} tăng nhiều nhất, thêm {d} so với {P}.', 'So với {P}, {cat} nhiều hơn {d}.'],
    thang: ['Tăng mạnh nhất: {cat}, thêm {d}.', '{cat} tăng {d} so với {P}.'],
    khia: ['{cat} bứt tốc, hơn {P} {d}.', '{cat} tăng một mạch {d} so với {P}.'],
  },
  p_top: {
    diu: ['Chi nhiều nhất là {cat}: {a}, chiếm {pct} tổng chi.', '{cat} chiếm nhiều nhất, {pct} tổng chi ({a}).'],
    thang: ['{cat} nhiều nhất: {a}, {pct} tổng chi.', 'Đứng đầu: {cat}, {a} ({pct}).'],
    khia: ['{cat} giữ ngôi đầu với {a}, {pct} tổng chi.', '{cat} một mình ôm {pct} tổng chi, {a}.'],
  },
  p_nospend: {
    diu: ['Có {n} ngày bạn không chi gì.', 'Bạn có {n} ngày không chi đồng nào.'],
    thang: ['Ngày không chi: {n}.', 'Có {n} ngày không chi.'],
    khia: ['Có {n} ngày ví được ngủ yên.', '{n} ngày không chi đồng nào, quán xá chắc nhớ lắm.'],
  },
  // Chỉ xét chi linh hoạt (largestIn): tiền nhà, chi từ quỹ có thể lớn hơn nên câu nói rõ "chi linh hoạt".
  p_largest: {
    diu: ['Khoản chi linh hoạt lớn nhất là {what}, {a} ngày {dm}.', 'Ngày {dm} có khoản chi linh hoạt lớn nhất: {what}, {a}.'],
    thang: ['Khoản chi linh hoạt lớn nhất: {what}, {a}, ngày {dm}.', 'Chi linh hoạt lớn nhất: {what}, {a} ({dm}).'],
    khia: ['Cú chi linh hoạt đậm nhất: {what}, {a} ngày {dm}.', 'Giải khoản chi linh hoạt to nhất thuộc về {what}: {a}, ngày {dm}.'],
  },
  p_income_plus: {
    diu: ['Thu {i}, chi {e}, còn lại {d}.', 'Thu nhiều hơn chi {d}.'],
    thang: ['Thu {i}, chi {e}, dư {d}.', 'Thu trừ chi: dư {d}.'],
    khia: ['Thu {i}, chi {e}, còn dôi ra {d}, khá đấy.', 'Thu hơn chi {d}, vẫn còn của để dành.'],
  },
  p_income_minus: {
    diu: ['Chi nhiều hơn thu {d}.', 'Thu {i}, chi {e}, hụt {d}.'],
    thang: ['Chi vượt thu {d}.', 'Thu {i}, chi {e}, âm {d}.'],
    khia: ['Chi chạy trước thu {d}.', 'Thu {i}, chi {e}, chi đã vượt mặt thu {d}.'],
  },
  p_avg: {
    diu: ['Trung bình mỗi ngày bạn chi {avg}.', 'Tính ra mỗi ngày bạn chi {avg}.'],
    thang: ['Trung bình {avg} mỗi ngày.', 'Mỗi ngày trung bình {avg}.'],
    khia: ['Mỗi ngày đều đặn tiễn {avg}.', 'Chia đều ra, mỗi ngày {avg}, chăm như đi làm.'],
  },
  p_total: {
    diu: ['Tổng chi của {m} là {e}.', 'Bạn đã chi {e} trong {m}.'],
    thang: ['Tổng chi: {e}.', 'Chi {e}.'],
    khia: ['Tổng cộng {e}, ít đến mức khó trêu.', 'Mới chi {e}, ví gần như chưa mở.'],
  },
  p_logged: {
    diu: ['Mới ghi {n}/7 ngày, nên số có thể còn thiếu.', 'Bạn ghi {n}/7 ngày, số liệu có thể chưa đủ.'],
    thang: ['Chỉ ghi {n}/7 ngày, số có thể thiếu.', 'Đã ghi {n}/7 ngày, chưa đủ.'],
    khia: ['Mới ghi {n}/7 ngày, mấy ngày kia tiền đi đâu không ai hay.', 'Sổ chỉ có {n}/7 ngày, phần còn lại là bí ẩn.'],
  },

  // Gợi ý: một việc làm được
  s_empty: {
    diu: ['Ghi khoản chi đầu tiên ở màn Ghi, chỉ mất vài giây.', 'Có khoản nào thì ghi ngay ở màn Ghi nhé.'],
    thang: ['Ghi khoản đầu tiên ở màn Ghi.', 'Mở màn Ghi và ghi khoản đầu tiên.'],
    khia: ['Ghi vài khoản đi, để Orbit có cái mà nói.', 'Ghi một khoản thôi, Orbit đang buồn tay.'],
  },
  s_allowance: {
    diu: ['Còn {n} ngày, mỗi ngày chi không quá {per} là vừa kế hoạch.', 'Từ nay đến {end}, mỗi ngày không quá {per} là ổn.'],
    thang: ['Còn {n} ngày: mỗi ngày tối đa {per}.', 'Mỗi ngày còn lại không quá {per}.'],
    khia: ['Còn {n} ngày, mỗi ngày tối đa {per} là êm.', 'Từ giờ mỗi ngày không quá {per}, ví xin đấy.'],
  },
  s_hold: {
    diu: ['Còn {n} ngày, ưu tiên các khoản thật cần để không vượt thêm.', 'Những ngày còn lại, chỉ chi cho khoản thật cần nhé.'],
    thang: ['Còn {n} ngày: chỉ chi khoản thật cần.', 'Từ giờ đến {end}, chỉ chi khoản thiết yếu.'],
    khia: ['Còn {n} ngày, món nào chưa cần thì hẹn {N}.', 'Từ giờ đến {end}, ví chỉ mở cho món thật cần.'],
  },
  s_limit: {
    diu: ['Thử đặt hạn mức cho {cat} khoảng {lim}, bằng mức trước khi tăng.', '{N} thử giữ {cat} quanh {lim} như trước.'],
    thang: ['Đặt hạn mức {cat}: {lim}.', '{N}: giữ {cat} dưới {lim}.'],
    khia: ['Đặt cho {cat} hạn mức {lim}, để nó biết điểm dừng.', '{N} kéo {cat} về lại {lim}, xem nó có chịu không.'],
  },
  s_cut_top: {
    diu: ['{N} thử bớt {cat} trước, đây là danh mục chi nhiều nhất ({a}).', 'Muốn về lại kế hoạch, bắt đầu từ {cat}: {a}.'],
    thang: ['{N}: bớt {cat} trước, danh mục chi nhiều nhất ({a}).', 'Cắt từ {cat} trước: {a}.'],
    khia: ['{N} cho {cat} ăn kiêng trước, nó tốn nhất: {a}.', 'Muốn kịp kế hoạch, hỏi chuyện {cat} trước: {a}.'],
  },
  s_cut_flex: {
    diu: ['{N} thử bớt {cat} trước, chi nhiều nhất trong các danh mục bớt được ({a}).', 'Muốn về lại kế hoạch, bắt đầu từ {cat} ({a}), danh mục bớt được lớn nhất.'],
    thang: ['{N}: bớt {cat} trước, lớn nhất trong các danh mục bớt được ({a}).', 'Cắt từ {cat} trước: {a}, lớn nhất ngoài khoản thiết yếu.'],
    khia: ['{N} cho {cat} ăn kiêng trước: {a}, to nhất trong đám bớt được.', 'Khoản thiết yếu để yên, hỏi chuyện {cat} trước: {a}.'],
  },
  s_limit_top: {
    diu: ['Thử đặt hạn mức cho {cat}, khoản này chiếm {pct} tổng chi.', '{cat} chiếm {pct} tổng chi, có hạn mức sẽ dễ để ý hơn.'],
    thang: ['Đặt hạn mức cho {cat}: chiếm {pct} tổng chi.', '{cat} chiếm {pct}. Đặt hạn mức.'],
    khia: ['{cat} chiếm {pct} rồi, đặt hạn mức cho nó đi.', '{cat} ôm {pct} tổng chi, đến lúc có hạn mức rồi.'],
  },
  s_keep: {
    diu: ['{N} thử giữ tổng chi dưới {e} như {m}.', 'Giữ nhịp này, {N} chi dưới {e} là đẹp.'],
    thang: ['{N}: giữ tổng chi dưới {e}.', 'Mục tiêu {N}: dưới {e}.'],
    khia: ['{N} mà vẫn dưới {e} thì xin bái phục.', 'Thêm một {k} dưới {e} nữa xem nào.'],
  },
  s_plan: {
    diu: ['Lập kế hoạch tháng để biết mỗi ngày chi bao nhiêu là vừa.', 'Thử lập kế hoạch tháng, Orbit sẽ tính mức chi mỗi ngày.'],
    thang: ['Lập kế hoạch tháng để có mức chi mỗi ngày.', 'Lập kế hoạch tháng.'],
    khia: ['Lập kế hoạch tháng đi, tiền đang tự do quá rồi.', 'Thử lập kế hoạch tháng, cho ví có luật chơi.'],
  },
  s_plan_zero: {
    diu: ['Kế hoạch tháng chưa còn tiền để tiêu, thử xem lại thu nhập dự kiến và khoản cố định.', 'Mở Kế hoạch tháng, chỉnh thu nhập dự kiến hoặc khoản cố định để có tiền để tiêu.'],
    thang: ['Kế hoạch chưa có tiền để tiêu. Sửa thu nhập dự kiến hoặc khoản cố định.', 'Sửa kế hoạch tháng: chưa còn tiền để tiêu.'],
    khia: ['Kế hoạch tháng chưa chừa đồng nào để tiêu, xem lại thu nhập dự kiến đi.', 'Kế hoạch có rồi mà tiền để tiêu chưa có, chỉnh lại khoản cố định xem.'],
  },
  s_week_cut: {
    diu: ['{N} bớt khoảng {d} ở {cat} là về lại như {P}.', '{N} thử bớt {d} ở {cat}, vậy là về mức {P}.'],
    thang: ['{N}: bớt {d} ở {cat}.', 'Bớt {d} ở {cat} trong {N}.'],
    khia: ['{N} cho {cat} trả lại {d} đã tăng.', '{N} bớt {d} ở {cat} là hòa cả làng.'],
  },
  s_week_plan: {
    diu: ['{N} thử giữ chi ngoài khoản cố định dưới {lim}.', 'Kế hoạch cho 7 ngày là {lim}, {N} thử bám theo nhé.'],
    thang: ['{N}: chi dưới {lim}.', 'Giữ {N} dưới {lim}.'],
    khia: ['{N} giữ dưới {lim}, kế hoạch sẽ bỏ qua chuyện cũ.', '{N} về dưới {lim}, coi như làm hòa với kế hoạch.'],
  },
  s_log_all: {
    diu: ['{N} thử ghi đủ cả 7 ngày, số sẽ sát hơn.', 'Ghi đủ 7 ngày ở {N} để nhìn lại cho đúng.'],
    thang: ['{N}: ghi đủ 7 ngày.', 'Ghi đủ 7 ngày.'],
    khia: ['{N} ghi đủ 7 ngày nhé, đừng để ngày nào thành bí ẩn.', 'Ghi đủ 7 ngày đi, Orbit không giỏi đoán đâu.'],
  },
  s_generic: {
    diu: ['Cứ ghi đều như vậy, lần nhìn lại sau sẽ rõ hơn.', 'Ghi đều mỗi ngày để lần nhìn lại sau sát hơn.'],
    thang: ['Ghi đủ mỗi ngày.', 'Tiếp tục ghi đều.'],
    khia: ['Cứ ghi đều, Orbit còn có chuyện để nói.', 'Ghi đều tay, lần sau trêu cho có số.'],
  },
} satisfies Record<string, Templates>;

export type Slot = keyof typeof TEMPLATES;
type Vars = Record<string, string | number>;

/** FNV-1a: chọn cách nói theo khóa kỳ, không ngẫu nhiên. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const vnd = (n: number) => `${formatNumber(n)} ₫`;

class Writer {
  constructor(
    private tone: AiTone,
    private key: string,
    private base: Vars,
    private trace?: Set<string>,
  ) {}

  say(slot: Slot, vars: Vars = {}): string {
    const list = TEMPLATES[slot][this.tone];
    const i = hash(`${this.key}|${slot}`) % list.length;
    this.trace?.add(`${slot}:${this.tone}:${i}`);
    const all = { ...this.base, ...vars };
    const out = list[i].replace(/\{(\w+)\}/g, (m, name: string) => (name in all ? String(all[name]) : m));
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Ngưỡng coi là thay đổi đáng nói của một danh mục: từ chừng này tiền và từ 20% mức lớn hơn. */
const CAT_MIN = { month: 100_000, week: 30_000 };

/** "Tăng X%" chỉ nói khi X ≤ 999%; lớn hơn thì nói bằng số tiền. */
const MAX_UP = 9.99;

function significant(c: CategoryChange, min: number): boolean {
  const d = Math.abs(c.amount - c.prev);
  return d >= min && d >= 0.2 * Math.max(c.amount, c.prev);
}

/** Câu so tổng chi với kỳ trước (đã biết kỳ trước dùng được, đổi từ 10%). */
function totalChange(w: Writer, expense: number, prevExpense: number, change: number): string | null {
  if (change > MAX_UP) return null;
  const vars = { d: vnd(Math.abs(expense - prevExpense)), pct: formatPercent(Math.abs(change)) };
  return w.say(change > 0 ? 'p_total_up' : 'p_total_down', vars);
}

/** Mức trung bình mỗi ngày; dưới 1 ₫ (kỳ chỉ có vài đồng) thì nói tổng chi, không nói "0 ₫". */
function average(w: Writer, expense: number, days: number): string {
  const avg = Math.round(expense / Math.max(1, days));
  return avg >= 1 ? w.say('p_avg', { avg: vnd(avg) }) : w.say('p_total');
}

/**
 * Nhận xét trên máy. `trace` (chỉ dùng trong test) ghi lại mẫu câu nào đã được dùng.
 */
export function localReview(input: LocalReviewInput, tone: AiTone, trace?: Set<string>): LocalReview {
  return input.kind === 'month' ? monthReview(input, tone, trace) : weekReview(input, tone, trace);
}

function monthReview(m: LocalMonthInput, tone: AiTone, trace?: Set<string>): LocalReview {
  const n = Number(m.month.slice(5, 7));
  const w = new Writer(tone, m.month, { M: `Tháng ${n}`, m: `tháng ${n}`, k: 'tháng', K: 'Tháng', P: 'tháng trước', N: 'tháng tới', end: 'cuối tháng', e: vnd(m.expense), i: vnd(m.income), p: vnd(m.prevExpense) }, trace);
  const noPlan = m.hasPlan ? 's_plan_zero' : 's_plan';

  if (m.expense <= 0) {
    if (m.expenseCount > 0) return { title: w.say('t_refund'), points: [w.say('p_refund')], suggestion: w.say('s_generic') };
    if (m.income <= 0) return { title: w.say('t_empty'), points: [w.say('p_empty')], suggestion: w.say('s_empty') };
    return { title: w.say('t_income_only'), points: [w.say('p_income_only')], suggestion: w.say(m.plan ? 's_generic' : noPlan) };
  }

  const plan = m.plan;
  const over = plan !== null && plan.flexSpent > plan.flexMonth;
  // Tháng trước chỉ dùng được khi có chi và cả tháng nằm sau ngày bắt đầu dùng (tháng bị cắt một phần thì không so).
  const prevOk = prevPeriodUsable(m.prevExpense, `${addMonths(m.month, -1)}-01`, m.startDate);
  const change = prevOk ? (m.expense - m.prevExpense) / m.prevExpense : null;
  const title = !m.finished
    ? w.say('t_ongoing')
    : over
      ? w.say('t_over')
      : change !== null && change >= 0.1
        ? w.say('t_more')
        : change !== null && change <= -0.1
          ? w.say('t_less')
          : w.say('t_total');

  const points: string[] = [];
  const top = (m.categories[0]?.amount ?? 0) > 0 ? m.categories[0] : null;
  // Tỉ trọng trên tổng các danh mục có chi dương (như Thống kê, top_category): không bao giờ quá 100%.
  const catTotal = m.categories.reduce((s, c) => s + c.amount, 0);
  const share = (c: CategoryChange) => c.amount / catTotal;

  // 1. Kế hoạch tháng
  if (plan && over) {
    points.push(w.say('p_plan_over', { lim: vnd(plan.flexMonth), s: vnd(plan.flexSpent), x: vnd(plan.flexSpent - plan.flexMonth) }));
  } else if (plan && !m.finished && m.daysTotal > 0 && m.daysPassed > 0) {
    const used = plan.flexSpent / plan.flexMonth;
    const time = m.daysPassed / m.daysTotal;
    if (used >= 0.3 && used >= time + 0.1) {
      points.push(w.say('p_plan_fast', { pct: formatPercent(used), pt: formatPercent(time) }));
    }
  } else if (plan && m.finished && plan.flexMonth > plan.flexSpent) {
    points.push(w.say('p_plan_left', { x: vnd(plan.flexMonth - plan.flexSpent) }));
  }

  // 2. Hạn mức danh mục: vượt trước, sát (từ 90%) sau, chỉ khi tháng chưa hết.
  const overLimit = [...m.limits].filter((l) => l.spent > l.limit).sort((a, b) => b.spent - b.limit - (a.spent - a.limit))[0];
  const nearLimit = m.finished ? undefined : [...m.limits].filter((l) => l.spent <= l.limit && l.spent >= 0.9 * l.limit).sort((a, b) => b.spent / b.limit - a.spent / a.limit)[0];
  if (overLimit) points.push(w.say('p_limit_over', { cat: overLimit.name, lim: vnd(overLimit.limit), s: vnd(overLimit.spent), x: vnd(overLimit.spent - overLimit.limit) }));
  else if (nearLimit && nearLimit.spent < nearLimit.limit) {
    points.push(w.say('p_limit_near', { cat: nearLimit.name, pct: formatPercent(nearLimit.spent / nearLimit.limit), x: vnd(nearLimit.limit - nearLimit.spent) }));
  }

  // 3. Tổng chi so với tháng trước (chỉ khi tháng đã hết: giữa tháng so với cả tháng trước là so lệch).
  if (m.finished && change !== null && Math.abs(change) >= 0.1) {
    const s = totalChange(w, m.expense, m.prevExpense, change);
    if (s) points.push(s);
  }

  // 4. Danh mục thay đổi mạnh nhất, chỉ danh mục tháng trước có chi. Tháng chưa hết: chỉ nói danh mục đã vượt cả tháng trước.
  let changed: CategoryChange | undefined;
  if (m.finished && prevOk) {
    changed = m.categories.filter((c) => c.prev > 0 && significant(c, CAT_MIN.month)).sort((a, b) => Math.abs(b.amount - b.prev) - Math.abs(a.amount - a.prev))[0];
    if (changed) {
      const vars = { cat: changed.name, a: vnd(changed.amount), p: vnd(changed.prev), d: vnd(Math.abs(changed.amount - changed.prev)) };
      points.push(w.say(changed.amount > changed.prev ? 'p_cat_up' : changed.amount > 0 ? 'p_cat_down' : 'p_cat_none', vars));
    }
  } else if (!m.finished && prevOk) {
    changed = m.categories.filter((c) => c.prev > 0 && c.amount - c.prev >= CAT_MIN.month).sort((a, b) => b.amount - b.prev - (a.amount - a.prev))[0];
    if (changed) points.push(w.say('p_cat_passed', { cat: changed.name, a: vnd(changed.amount), p: vnd(changed.prev) }));
  }

  // 5. Danh mục lớn nhất và tỉ trọng (bỏ nếu vừa nói về chính nó).
  if (top && top !== changed && top !== (overLimit && m.categories.find((c) => c.name === overLimit.name))) {
    points.push(w.say('p_top', { cat: top.name, a: vnd(top.amount), pct: formatPercent(share(top)) }));
  }
  // 6. Ngày không chi, khoản lớn nhất, thu so với chi (thu đúng bằng chi thì không có gì để nói).
  if (m.noSpendDays > 0) points.push(w.say('p_nospend', { n: m.noSpendDays }));
  if (m.largest) points.push(w.say('p_largest', { what: m.largest.what, a: vnd(m.largest.amount), dm: formatDM(m.largest.date) }));
  if (m.income > 0 && m.income !== m.expense) {
    const d = vnd(Math.abs(m.income - m.expense));
    points.push(w.say(m.income > m.expense ? 'p_income_plus' : 'p_income_minus', { d }));
  }

  // Gợi ý
  const passed = !m.finished ? changed : undefined;
  const upLimit = m.finished && changed && changed.amount > changed.prev && !changed.essential ? changed : passed && !passed.essential ? passed : undefined;
  // Gợi ý cắt bớt, đặt hạn mức: danh mục lớn nhất không thiết yếu (tiền nhà lớn nhất thì nói tới danh mục kế tiếp).
  const cutTop = m.categories.find((c) => c.amount > 0 && !c.essential);
  let suggestion: string;
  if (plan && !m.finished && !over && plan.daysLeft >= 2 && plan.dailyUpper !== null && plan.dailyUpper >= DAILY_STEP) {
    // Cùng con số với "hôm nay" ở Tổng quan (cận trên hạn mức mỗi ngày của computeBudget).
    suggestion = w.say('s_allowance', { n: plan.daysLeft, per: vnd(plan.dailyUpper) });
  } else if (plan && !m.finished && over && plan.daysLeft >= 1) {
    suggestion = w.say('s_hold', { n: plan.daysLeft });
  } else if (upLimit && upLimit.limit === undefined && floorTo(upLimit.prev, 10_000) >= 10_000) {
    suggestion = w.say('s_limit', { cat: upLimit.name, lim: vnd(floorTo(upLimit.prev, 10_000)) });
  } else if (m.finished && over && cutTop) {
    // Danh mục lớn nhất là khoản thiết yếu thì nói đúng: lớn nhất trong các danh mục bớt được.
    suggestion = w.say(cutTop === top ? 's_cut_top' : 's_cut_flex', { cat: cutTop.name, a: vnd(cutTop.amount) });
  } else if (cutTop && cutTop.limit === undefined && share(cutTop) >= 0.35 && m.categories.length > 1) {
    suggestion = w.say('s_limit_top', { cat: cutTop.name, pct: formatPercent(share(cutTop)) });
  } else if (m.finished && change !== null && change <= -0.1) {
    suggestion = w.say('s_keep');
  } else if (!plan) {
    suggestion = w.say(noPlan);
  } else {
    suggestion = w.say('s_generic');
  }

  // Không có ý nào đạt ngưỡng: nói mức chi trung bình mỗi ngày.
  if (points.length === 0) points.push(average(w, m.expense, m.daysPassed));
  return { title, points: points.slice(0, 3), suggestion };
}

function weekReview(r: LocalWeekInput, tone: AiTone, trace?: Set<string>): LocalReview {
  const end = addDays(r.weekStart, 6);
  const name = r.finished ? `tuần ${formatDM(r.weekStart)}–${formatDM(end)}` : 'tuần này';
  const w = new Writer(tone, r.weekStart, { M: cap(name), m: name, k: 'tuần', K: 'Tuần', P: 'tuần trước', N: 'tuần tới', end: 'cuối tuần', e: vnd(r.expense), p: vnd(r.prevExpense) }, trace);

  if (r.expense <= 0) {
    if (r.expenseCount > 0) return { title: w.say('t_refund'), points: [w.say('p_refund')], suggestion: w.say('s_generic') };
    return { title: w.say('t_empty'), points: [w.say('p_empty')], suggestion: w.say('s_empty') };
  }

  // Kế hoạch tuần chỉ gồm tiền linh hoạt: so với chi linh hoạt (tiền nhà trả trong tuần không làm "vượt kế hoạch").
  const over = r.planWeekly !== null && r.flexExpense > r.planWeekly;
  // Tuần trước chỉ dùng được khi có chi và cả tuần nằm sau ngày bắt đầu dùng.
  const prevOk = prevPeriodUsable(r.prevExpense, addDays(r.weekStart, -7), r.startDate);
  // Ghi được 3 ngày trở xuống thì "chi ít hơn tuần trước" chỉ là thiếu sổ: không khen, không so giảm.
  const thin = r.finished && r.daysLogged <= 3;
  const rawChange = prevOk ? (r.expense - r.prevExpense) / r.prevExpense : null;
  const change = thin && rawChange !== null && rawChange < 0 ? null : rawChange;
  const title = !r.finished
    ? w.say('t_ongoing')
    : over
      ? w.say('t_over')
      : change !== null && change >= 0.1
        ? w.say('t_more')
        : change !== null && change <= -0.1
          ? w.say('t_less')
          : w.say('t_total');

  const points: string[] = [];
  if (r.planWeekly !== null && over) {
    points.push(w.say('p_plan_over', { lim: vnd(r.planWeekly), s: vnd(r.flexExpense), x: vnd(r.flexExpense - r.planWeekly) }));
  } else if (r.planWeekly !== null && r.finished && r.planWeekly > r.flexExpense) {
    points.push(w.say('p_plan_left', { x: vnd(r.planWeekly - r.flexExpense) }));
  }
  if (r.finished && r.daysLogged <= 3) points.push(w.say('p_logged', { n: r.daysLogged }));
  if (r.finished && change !== null && Math.abs(change) >= 0.1) {
    const s = totalChange(w, r.expense, r.prevExpense, change);
    if (s) points.push(s);
  }
  // So danh mục với tuần trước chỉ khi tuần đã hết, tuần trước dùng được và danh mục đó tuần trước có chi.
  const inc = r.topIncrease;
  const up = r.finished && prevOk && inc && inc.prev > 0 && inc.delta >= CAT_MIN.week ? inc : null;
  if (up) points.push(w.say('p_week_up', { cat: up.name, d: vnd(up.delta) }));
  if (r.top && r.catTotal > 0 && r.top.name !== up?.name) points.push(w.say('p_top', { cat: r.top.name, a: vnd(r.top.amount), pct: formatPercent(r.top.amount / r.catTotal) }));
  if (r.noSpendDays > 0) points.push(w.say('p_nospend', { n: r.noSpendDays }));
  if (r.largest) points.push(w.say('p_largest', { what: r.largest.what, a: vnd(r.largest.amount), dm: formatDM(r.largest.date) }));
  if (r.finished && r.daysLogged > 3 && r.daysLogged < 5) points.push(w.say('p_logged', { n: r.daysLogged }));

  // Không gợi ý mức mỗi ngày ở tuần: con số đó thuộc về kế hoạch tháng (Tổng quan, nhận xét tháng).
  let suggestion: string;
  if (up && !up.essential) {
    suggestion = w.say('s_week_cut', { cat: up.name, d: vnd(up.delta) });
  } else if (r.planWeekly !== null && over) {
    suggestion = w.say('s_week_plan', { lim: vnd(r.planWeekly) });
  } else if (r.finished && r.daysLogged < 5) {
    suggestion = w.say('s_log_all');
  } else if (r.finished && change !== null && change <= -0.1) {
    suggestion = w.say('s_keep');
  } else {
    suggestion = w.say('s_generic');
  }

  if (points.length === 0) points.push(average(w, r.expense, r.daysPassed));
  return { title, points: points.slice(0, 3), suggestion };
}
