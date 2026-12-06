/** Quy tắc chạy khi mở app (khởi động, quay lại tiền cảnh, sang ngày mới). */
import { billsOf, computeBudget, fixedTotal, incomeStatus, monthTotals } from '../budget';
import {
  addDays,
  addMonths,
  dayOf,
  formatDM,
  formatDue,
  formatMonthShort,
  monthEnd,
  monthOf,
  monthStart,
  weekStart,
  weekday,
} from '../dates';
import { debtStatusesFrom, goalBalanceFrom, openDebts } from '../ledgers';
import { floorTo, formatCompact, formatPercent, formatVND } from '../money';
import { walletName } from '../wallets';
import { prevPeriodUsable, weekCompare, weeklyReview } from '../summary';
import { capitalize, normalizeText } from '../text';
import type { MonthPlan } from '../types';
import { catName, historyDays, installDate, planOf, startDate } from './helpers';
import type { Insight, InsightContext } from './types';

const DAY_MS = 86_400_000;

/** W-08 / F-33: ≥ 7 ngày chưa xuất file sao lưu. */
export function w08(ctx: InsightContext): Insight | null {
  // Chưa có giao dịch nào trong cả cơ sở dữ liệu (ctx.txs chỉ là khoảng ngày gần đây nên có thể rỗng dù có lịch sử).
  if (ctx.firstDate === null) return null;
  const ref = ctx.settings.lastBackupAt ?? ctx.settings.installedAt;
  const days = Math.floor((ctx.now - ref) / DAY_MS);
  if (days < 7) return null;
  return {
    ruleId: 'W-08',
    subject: 'backup',
    text: ctx.settings.lastBackupAt ? `Đã ${days} ngày chưa sao lưu dữ liệu` : `Đã ${days} ngày dùng app mà chưa sao lưu lần nào`,
    why: 'Dữ liệu chỉ nằm trên iPhone này. Safari có thể xóa dữ liệu web khi máy thiếu dung lượng; file sao lưu trong Tệp/iCloud Drive giúp khôi phục.',
    actions: [{ type: 'backup', label: 'Sao lưu ngay' }],
  };
}

/** W-04: khoản cố định chưa trả xong (chưa trả hoặc trả một phần), còn ≤ 3 ngày đến hạn (kể cả đã quá hạn). */
export function w04(ctx: InsightContext): Insight[] {
  const plan = planOf(ctx, monthOf(ctx.today));
  if (!plan) return [];
  return billsOf(plan, ctx.txs, ctx.today)
    .filter((b) => b.status !== 'paid' && b.daysUntilDue <= 3)
    .map((b) => {
      const due = formatDue(b.dueDate, ctx.today);
      const when = b.daysUntilDue < 0 ? due : `đến hạn ${due}`;
      const part = b.status === 'partial';
      return {
        ruleId: 'W-04' as const,
        subject: `${b.item.id}:${plan.month}`,
        text: part ? `${b.item.name} còn ${formatCompact(b.remaining)} ${when}` : `${b.item.name} khoảng ${formatCompact(b.item.amount)} ${when}`,
        why: part
          ? `Khoản cố định trong kế hoạch ${formatMonthShort(plan.month)}: ${formatVND(b.item.amount)}, đến hạn ngày ${formatDM(b.dueDate)}, đã trả ${formatVND(b.paidAmount ?? 0)}, còn ${formatVND(b.remaining)}.`
          : `Khoản cố định trong kế hoạch ${formatMonthShort(plan.month)}: ${formatVND(b.item.amount)}, đến hạn ngày ${formatDM(b.dueDate)}, chưa ghi "Đã trả".`,
        actions: [
          part
            ? { type: 'pay-bill' as const, label: 'Trả tiếp', month: plan.month, fixedItemId: b.item.id, amount: b.remaining }
            : { type: 'pay-bill' as const, label: 'Đã trả', month: plan.month, fixedItemId: b.item.id },
        ],
      };
    });
}

/**
 * W-10: tới hoặc đã qua ngày nhận thu nhập dự kiến mà chưa ghi. Thôi nhắc khi đã ghi "Đã nhận", đã gõ tay khoản thu từ
 * 80% dự kiến, hoặc ngày nhận trước ngày bắt đầu dùng Orbit (số dư ví nhập lúc đầu đã gồm khoản đó). Không tự cộng (D-40).
 */
export function w10(ctx: InsightContext): Insight | null {
  const plan = planOf(ctx, monthOf(ctx.today));
  if (!plan) return null;
  const start = installDate(ctx);
  const s = incomeStatus(plan, ctx.txs, ctx.today, start);
  if (!s || !s.date || s.covered || s.daysUntil === null || s.daysUntil > 0) return null;
  const firstDay = s.date === start ? ' Nếu số dư ví nhập hôm nay đã gồm khoản này thì không cần bấm, chỉ cần Đóng.' : '';
  return {
    ruleId: 'W-10',
    subject: plan.month,
    text: s.daysUntil === 0 ? `Hôm nay là ngày nhận thu nhập dự kiến ${formatCompact(s.amount)}` : `Thu nhập dự kiến ${formatCompact(s.amount)} (ngày ${formatDM(s.date)}) chưa ghi đã nhận`,
    why: `Kế hoạch ${formatMonthShort(plan.month)}: thu nhập dự kiến ${formatVND(s.amount)}, nhận ngày ${formatDM(s.date)} vào ${walletName(s.walletId)}. Orbit không tự cộng vào ví; bấm "Đã nhận" để ghi đúng số thực nhận.${firstDay}`,
    actions: [{ type: 'receive-income', label: 'Đã nhận', month: plan.month }],
  };
}

/** W-06: khoản vay quá ngày hẹn trả. */
export function w06(ctx: InsightContext): Insight[] {
  return openDebts(debtStatusesFrom(ctx.debts, ctx.linked, ctx.today))
    .filter((s) => s.overdueDays !== null)
    .sort((a, b) => (b.overdueDays ?? 0) - (a.overdueDays ?? 0))
    .map((s) => ({
      ruleId: 'W-06' as const,
      subject: s.debt.id,
      text:
        s.debt.direction === 'lent'
          ? `${s.debt.person} hẹn trả ${formatCompact(s.remaining)} từ ${s.overdueDays} ngày trước`
          : `Hẹn trả ${s.debt.person} ${formatCompact(s.remaining)} từ ${s.overdueDays} ngày trước`,
      why: `Ngày hẹn trả: ${formatDM(s.debt.dueDate!)}. Còn lại ${formatVND(s.remaining)} trên tổng ${formatVND(s.principal)}.`,
      actions: [{ type: 'open-debt' as const, label: 'Xem khoản vay', debtId: s.debt.id }],
    }));
}

/** W-07: từ 2 ngày liền trở lên không có giao dịch và không đánh dấu "không tiêu". */
export function w07(ctx: InsightContext): Insight | null {
  const installed = installDate(ctx);
  const logged = new Set<string>([...ctx.txs.map((t) => t.date), ...ctx.dayMarks.map((m) => m.date)]);
  let missing = 0;
  let earliest = '';
  for (let i = 1; i <= 7; i++) {
    const d = addDays(ctx.today, -i);
    if (d < installed || logged.has(d)) break;
    missing += 1;
    earliest = d;
  }
  if (missing < 2) return null;
  return {
    ruleId: 'W-07',
    subject: earliest,
    text: `${missing} ngày chưa ghi gì, ghi bù nhanh?`,
    why: `Không có giao dịch hay đánh dấu "Hôm nay không tiêu gì" từ ${formatDM(earliest)} đến ${formatDM(addDays(ctx.today, -1))}.`,
    actions: [{ type: 'backfill', label: `Ghi bù ${formatDM(earliest)}`, date: earliest }],
  };
}

/** W-09: từ ngày 25, tổng thu < 80% thu nhập dự kiến. */
export function w09(ctx: InsightContext): Insight | null {
  if (dayOf(ctx.today) < 25) return null;
  const plan = planOf(ctx, monthOf(ctx.today));
  if (!plan || plan.expectedIncome <= 0) return null;
  const income = monthTotals(ctx.txs, plan.month).income;
  if (income >= 0.8 * plan.expectedIncome) return null;
  // Ngày nhận trước ngày bắt đầu dùng Orbit: khoản thu đã nằm trong số dư ví nhập lúc đầu, không phải thu thấp (D-40).
  if (incomeStatus(plan, ctx.txs, ctx.today, installDate(ctx))?.beforeStart) return null;
  return {
    ruleId: 'W-09',
    subject: plan.month,
    text: `Thu tháng này đang thấp hơn kế hoạch ${formatPercent(1 - income / plan.expectedIncome)}`,
    why: `Đã ghi thu ${formatVND(income)} so với dự kiến ${formatVND(plan.expectedIncome)}. Nếu thu thực tế thấp hơn, nên giảm chi linh hoạt hoặc sửa kế hoạch.`,
    actions: [{ type: 'open-plan', label: 'Sửa kế hoạch', month: plan.month }],
  };
}

/**
 * N-13: Chủ nhật xem lại tuần này; ngày khác (lần mở đầu tiên sau Chủ nhật) xem lại tuần trước. So với gì (kế hoạch, tuần
 * trước hay không so) theo weekCompare, cùng kết luận với trang Tuần.
 */
export function n13(ctx: InsightContext): Insight | null {
  const ws = weekday(ctx.today) === 0 ? weekStart(ctx.today) : addDays(weekStart(ctx.today), -7);
  const we = addDays(ws, 6);
  if (installDate(ctx) > we) return null;
  const r = weeklyReview(ws, ctx.txs, ctx.dayMarks, ctx.plans, startDate(ctx));
  if (r.daysLogged === 0) return null;
  const cmp = weekCompare(r);
  let compare = '';
  // Kế hoạch tuần chỉ gồm tiền linh hoạt: tuần có tiền nhà, hóa đơn cố định thì nêu riêng phần linh hoạt (D-107).
  if (cmp.by === 'plan') {
    const flex = r.flexExpense === r.expense ? '' : `, trong đó linh hoạt ${formatCompact(r.flexExpense)}`;
    compare = `${flex}, kế hoạch khoảng ${formatCompact(cmp.plan)}`;
  } else if (cmp.by === 'prev') {
    compare = Math.round(cmp.change * 100) === 0 ? ', bằng tuần trước' : `, ${cmp.change > 0 ? 'nhiều' : 'ít'} hơn tuần trước ${formatPercent(Math.abs(cmp.change))}`;
  }
  const why =
    cmp.by === 'plan'
      ? 'Chưa đủ 3 tuần lịch sử nên so với phần tiền linh hoạt của 7 ngày theo kế hoạch tháng.'
      : cmp.by === 'none' && cmp.reason === 'cut'
        ? 'Chưa ghi trọn tuần trước nên chưa so sánh.'
        : `Tuần trước (${formatDM(addDays(ws, -7))}–${formatDM(addDays(ws, -1))}) chi ${formatVND(r.prevExpense)}.`;
  return {
    ruleId: 'N-13',
    subject: ws,
    text: `Tuần ${formatDM(ws)}–${formatDM(we)}: chi ${formatCompact(r.expense)}${compare} · ghi ${r.daysLogged}/7 ngày`,
    why,
    actions: [{ type: 'open-review', label: 'Xem lại tuần', weekStart: ws }],
  };
}

function monthEndLeftover(ctx: InsightContext): { plan: MonthPlan; left: number; unsaved: number } | null {
  if (ctx.today !== monthEnd(monthOf(ctx.today))) return null;
  const plan = planOf(ctx, monthOf(ctx.today));
  if (!plan) return null;
  const b = computeBudget(plan, ctx.txs, ctx.today);
  if (b.flexLeft <= 0) return null;
  const saved = ctx.txs.filter((t) => t.kind === 'save' && monthOf(t.date) === plan.month).reduce((s, t) => s + t.amount, 0);
  return { plan, left: b.flexLeft, unsaved: Math.max(0, plan.savingTarget - saved) };
}

/**
 * S-04: ngày cuối tháng còn tiền linh hoạt và có quỹ → chuyển vào quỹ.
 * Số chuyển gồm cả phần tiết kiệm kế hoạch chưa góp, để phần dư thật sự trừ khỏi tiền linh hoạt (không bị dời sang tháng sau lần nữa).
 */
export function s04(ctx: InsightContext): Insight | null {
  const m = monthEndLeftover(ctx);
  const goals = ctx.goals.filter((g) => !g.archived);
  if (!m || goals.length === 0) return null;
  const amount = floorTo(m.left + m.unsaved, 10_000);
  if (amount <= 0) return null;
  const goal =
    goals.find((g) => g.template === 'tet' && (!g.deadline || g.deadline >= ctx.today)) ??
    [...goals].sort((a, b) => b.target - goalBalanceFrom(ctx.linked, b.id) - (a.target - goalBalanceFrom(ctx.linked, a.id)))[0]!;
  const unsavedNote = m.unsaved > 0 ? ` (gồm ${formatCompact(m.unsaved)} tiết kiệm kế hoạch chưa góp)` : '';
  return {
    ruleId: 'S-04',
    subject: m.plan.month,
    text: `Tháng này dư ${formatCompact(m.left, { long: true })}. Chuyển ${formatCompact(amount)} vào ${goal.name}?`,
    why: `Tiền linh hoạt còn lại cuối ${formatMonthShort(m.plan.month)}: ${formatVND(m.left)}${unsavedNote}. Nếu không chuyển, tiền linh hoạt còn lại được cộng vào kế hoạch tháng sau.`,
    actions: [{ type: 'save-to-goal', label: `Chuyển ${formatCompact(amount)}`, goalId: goal.id, amount }],
  };
}

/** S-09: cuối tháng còn dư và không có quỹ → báo số dư sẽ được cộng vào tháng sau. */
export function s09(ctx: InsightContext): Insight | null {
  const m = monthEndLeftover(ctx);
  if (!m || ctx.goals.some((g) => !g.archived)) return null;
  return {
    ruleId: 'S-09',
    subject: m.plan.month,
    text: `Số dư ${formatCompact(m.left)} sẽ được cộng vào ${formatMonthShort(addMonths(m.plan.month, 1))}`,
    why: `Tiền linh hoạt chưa dùng của ${formatMonthShort(m.plan.month)} được dời sang kế hoạch tháng sau (mục "Tiền dư tháng trước").`,
    actions: [],
  };
}

/**
 * S-05: những ngày đầu tháng mới, so tháng vừa qua với tháng trước nữa. Tháng trước nữa chưa có chi hoặc chưa ghi trọn
 * (cài app giữa tháng đó, prevPeriodUsable như trang Tháng) thì so với kế hoạch.
 */
export function s05(ctx: InsightContext): Insight | null {
  if (dayOf(ctx.today) > 7) return null;
  const prev = addMonths(monthOf(ctx.today), -1);
  const prev2 = addMonths(prev, -1);
  const a = monthTotals(ctx.txs, prev);
  const b = monthTotals(ctx.txs, prev2);
  if (a.expense <= 0) return null;
  const action = { type: 'open-summary' as const, label: 'Xem tổng kết', month: prev };
  const base = { ruleId: 'S-05' as const, subject: prev, actions: [action] };
  const head = capitalize(formatMonthShort(prev));
  if (prevPeriodUsable(b.expense, monthStart(prev2), startDate(ctx))) {
    let best: { id: string; ch: number } | null = null;
    for (const [id, cur] of Object.entries(a.byCategory)) {
      const old = b.byCategory[id] ?? 0;
      if (cur < 100_000 || old < 100_000) continue;
      const ch = (cur - old) / old;
      if (!best || Math.abs(ch) > Math.abs(best.ch)) best = { id, ch };
    }
    if (best && Math.abs(best.ch) >= 0.1) {
      const cat = catName(ctx, best.id);
      return {
        ...base,
        text: `${head} chi ${cat} ${best.ch < 0 ? 'ít' : 'nhiều'} hơn ${formatPercent(Math.abs(best.ch))} so với ${formatMonthShort(prev2)}`,
        why: `${cat}: ${formatVND(a.byCategory[best.id]!)} (${formatMonthShort(prev)}) so với ${formatVND(b.byCategory[best.id]!)} (${formatMonthShort(prev2)}).`,
      };
    }
    const ch = (a.expense - b.expense) / b.expense;
    return {
      ...base,
      text: `${head} chi ${formatCompact(a.expense)}, ${ch < 0 ? 'ít' : 'nhiều'} hơn ${formatMonthShort(prev2)} ${formatPercent(Math.abs(ch))}`,
      why: `Tổng chi ${formatMonthShort(prev)}: ${formatVND(a.expense)}; ${formatMonthShort(prev2)}: ${formatVND(b.expense)}.`,
    };
  }
  const plan = planOf(ctx, prev);
  if (!plan) return null;
  const bud = computeBudget(plan, ctx.txs, ctx.today);
  if (bud.flexMonth <= 0) return null;
  const ch = (bud.flexSpent - bud.flexMonth) / bud.flexMonth;
  return {
    ...base,
    text: `${head} chi linh hoạt ${formatCompact(bud.flexSpent)}, ${ch <= 0 ? 'thấp' : 'cao'} hơn kế hoạch ${formatPercent(Math.abs(ch))}`,
    why: `${b.expense > 0 ? 'Chưa ghi trọn' : 'Chưa có số liệu'} ${formatMonthShort(prev2)} nên so với tiền linh hoạt kế hoạch: ${formatVND(bud.flexMonth)}.`,
  };
}

/** S-07: quỹ khẩn cấp dưới 3 tháng chi cố định (hoặc chưa có). */
export function s07(ctx: InsightContext): Insight | null {
  if (historyDays(ctx) < 7) return null;
  const plan = planOf(ctx, monthOf(ctx.today));
  if (!plan) return null;
  const fixed = fixedTotal(plan);
  if (fixed <= 0) return null;
  const why = `Chi cố định mỗi tháng theo kế hoạch: ${formatVND(fixed)}. Quỹ khẩn cấp nên đủ 3–6 tháng chi cố định.`;
  const goal = ctx.goals.find((g) => !g.archived && g.template === 'emergency');
  if (!goal) {
    return {
      ruleId: 'S-07',
      subject: 'emergency',
      text: `Chưa có quỹ khẩn cấp. Nên có ${formatCompact(3 * fixed)}–${formatCompact(6 * fixed)} (3–6 tháng chi cố định)`,
      why,
      actions: [{ type: 'create-goal', label: 'Lập quỹ', template: 'emergency', target: 3 * fixed }],
    };
  }
  const months = goalBalanceFrom(ctx.linked, goal.id) / fixed;
  if (months >= 3) return null;
  return {
    ruleId: 'S-07',
    subject: 'emergency',
    text: `Quỹ khẩn cấp đủ dùng ${months.toFixed(1).replace('.', ',')} tháng, mục tiêu là 3–6 tháng`,
    why,
    actions: [{ type: 'open-goal', label: 'Xem quỹ', goalId: goal.id }],
  };
}

/** S-01: một ghi chú (hoặc danh mục) nhỏ ≤ 100k lặp ≥ 8 lần trong 30 ngày. */
export function s01(ctx: InsightContext): Insight | null {
  const from = addDays(ctx.today, -29);
  const small = ctx.txs.filter(
    (t) => t.kind === 'expense' && !t.goalId && !t.fixedItemId && t.amount <= 100_000 && t.date >= from && t.date <= ctx.today,
  );
  const groups = new Map<string, { label: string; n: number; total: number }>();
  const add = (key: string, label: string, amount: number) => {
    const g = groups.get(key) ?? { label, n: 0, total: 0 };
    g.n += 1;
    g.total += amount;
    groups.set(key, g);
  };
  for (const t of small) {
    const k = normalizeText(t.note);
    if (k) add(`note:${k}`, capitalize(t.note), t.amount);
  }
  let best = [...groups.entries()].filter(([, g]) => g.n >= 8).sort((a, b) => b[1].n - a[1].n)[0];
  if (!best) {
    groups.clear();
    for (const t of small) if (t.categoryId) add(`cat:${t.categoryId}`, catName(ctx, t.categoryId), t.amount);
    best = [...groups.entries()].filter(([, g]) => g.n >= 8).sort((a, b) => b[1].n - a[1].n)[0];
  }
  if (!best) return null;
  const [key, g] = best;
  return {
    ruleId: 'S-01',
    subject: key,
    text: `${g.label} ${g.n} lần = ${formatCompact(g.total)}/tháng, khoảng ${formatCompact(g.total * 12, { long: true })}/năm`,
    why: `${g.n} khoản "${g.label}" từ 100k trở xuống trong 30 ngày qua, tổng ${formatVND(g.total)}. Khoản nhỏ lặp lại cộng dồn đáng kể theo năm.`,
    actions: [],
  };
}
