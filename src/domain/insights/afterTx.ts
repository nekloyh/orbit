/** Quy tắc chạy ngay sau khi ghi một giao dịch. */
import { categorySpend, computeBudget, DAILY_STEP, fixedTotal, rangeForRemainingDays, rangeLabel, todayLeft, todayShare } from '../budget';
import { addDays, dayOf, daysInMonth, diffDays, formatDM, formatMonthShort, monthOf } from '../dates';
import { floorTo, formatCompact, formatPercent, formatVND } from '../money';
import { detectMonthly, nextOccurrence } from '../recurring';
import { capitalize, median, normalizeText } from '../text';
import type { Transaction } from '../types';
import { catName, planOf } from './helpers';
import type { Insight, InsightContext } from './types';

/** W-03: số tiền > 3 × trung vị 90 ngày của danh mục (cần ≥ 5 khoản). */
export function w03(ctx: InsightContext, t: Transaction): Insight | null {
  if (t.kind !== 'expense' || t.goalId || t.fixedItemId || !t.categoryId) return null;
  const from = addDays(ctx.today, -90);
  const amounts = ctx.txs
    .filter(
      (h) =>
        h.id !== t.id &&
        h.kind === 'expense' &&
        h.categoryId === t.categoryId &&
        !h.goalId &&
        !h.fixedItemId &&
        h.date > from &&
        h.date <= ctx.today,
    )
    .map((h) => h.amount);
  if (amounts.length < 5) return null;
  const m = median(amounts);
  if (m <= 0 || t.amount <= 3 * m) return null;
  const cat = catName(ctx, t.categoryId);
  return {
    ruleId: 'W-03',
    subject: t.id,
    txId: t.id,
    text: `${formatVND(t.amount)} cao gấp ${Math.round(t.amount / m)} lần mức thường cho ${cat}. Đúng chưa?`,
    why: `Mức thường (trung vị) của ${amounts.length} khoản ${cat} trong 90 ngày: ${formatVND(m)}. Cảnh báo khi một khoản lớn hơn 3 lần mức này.`,
    actions: [{ type: 'edit-tx', label: 'Sửa', txId: t.id }],
  };
}

function limitCrossing(ctx: InsightContext, t: Transaction) {
  if (t.kind !== 'expense' || t.goalId || !t.categoryId || monthOf(t.date) !== monthOf(ctx.today)) return null;
  const plan = planOf(ctx, monthOf(t.date));
  const limit = plan?.categoryLimits[t.categoryId] ?? 0;
  if (!plan || limit <= 0) return null;
  const after = categorySpend(ctx.txs, plan.month, t.categoryId);
  return { plan, limit, after, before: after - t.amount, categoryId: t.categoryId };
}

/** W-02: chi của danh mục chạm 80% hoặc 100% hạn mức tháng. Hạn mức danh mục luôn gọi là "hạn mức" (v0.16.3). */
export function w02(ctx: InsightContext, t: Transaction): Insight | null {
  const c = limitCrossing(ctx, t);
  if (!c) return null;
  const cat = catName(ctx, c.categoryId);
  const why = `Hạn mức ${cat} ${formatMonthShort(c.plan.month)}: ${formatVND(c.limit)}. Đã chi ${formatVND(c.after)} (${formatPercent(c.after / c.limit)}).`;
  const base = { ruleId: 'W-02' as const, why, txId: t.id, actions: [] };
  if (c.before < c.limit && c.after >= c.limit) {
    const text =
      c.after > c.limit
        ? `${cat} đã vượt hạn mức ${formatCompact(c.after - c.limit)}`
        : `${cat} đã dùng hết hạn mức`;
    return { ...base, subject: `${c.categoryId}:${c.plan.month}:100`, text };
  }
  if (c.before < 0.8 * c.limit && c.after >= 0.8 * c.limit) {
    return {
      ...base,
      subject: `${c.categoryId}:${c.plan.month}:80`,
      text: `${cat} đã dùng ${formatPercent(c.after / c.limit)} hạn mức`,
    };
  }
  return null;
}

/** N-12: danh mục vượt 100% và danh mục khác còn dư → đề nghị chuyển hạn mức (tổng kế hoạch không đổi). */
export function n12(ctx: InsightContext, t: Transaction): Insight | null {
  const c = limitCrossing(ctx, t);
  if (!c || c.after <= c.limit) return null;
  let donor: { id: string; room: number } | null = null;
  for (const [id, limit] of Object.entries(c.plan.categoryLimits)) {
    if (id === c.categoryId || limit <= 0) continue;
    const room = limit - categorySpend(ctx.txs, c.plan.month, id);
    if (room > 0 && (!donor || room > donor.room)) donor = { id, room };
  }
  if (!donor) return null;
  const over = c.after - c.limit;
  const amount = Math.min(over, donor.room);
  const cat = catName(ctx, c.categoryId);
  const from = catName(ctx, donor.id);
  return {
    ruleId: 'N-12',
    subject: `${c.categoryId}:${c.plan.month}`,
    txId: t.id,
    text: `${cat} vượt ${formatCompact(over)}. Lấy từ ${from} (còn ${formatCompact(donor.room)})?`,
    why: `Hạn mức ${cat}: ${formatVND(c.limit)}, đã chi ${formatVND(c.after)}. ${from} còn ${formatVND(donor.room)} chưa dùng. Chuyển hạn mức không đổi tổng kế hoạch tháng.`,
    actions: [
      { type: 'move-limit', label: `Chuyển ${formatCompact(amount)}`, month: c.plan.month, from: donor.id, to: c.categoryId, amount },
    ],
  };
}

/**
 * W-05: chi linh hoạt hôm nay quá phần của hôm nay. Cùng luật và cùng số với dòng "hôm nay" ở Tổng quan (todayLeft):
 * Tổng quan nói "còn" thì không có W-05; phần chia mỗi ngày dưới 10k thì so với phần chưa làm tròn.
 */
export function w05(ctx: InsightContext, t: Transaction): Insight | null {
  if (t.date !== ctx.today) return null;
  const plan = planOf(ctx, monthOf(ctx.today));
  if (!plan) return null;
  const b = computeBudget(plan, ctx.txs, ctx.today);
  const now = todayLeft(b);
  if (!b.daily || now?.kind !== 'over') return null;
  const next = rangeForRemainingDays(b.flexLeft, ctx.today);
  const rest = next && rangeLabel(next);
  const share = b.daily.upper < DAILY_STEP ? formatVND(todayShare(b) ?? 0) : rangeLabel(b.daily);
  return {
    ruleId: 'W-05',
    subject: ctx.today,
    txId: t.id,
    text: rest
      ? `Hôm nay vượt ${now.label}, các ngày còn lại ${rest.startsWith('dưới') ? rest : `khoảng ${rest}`}/ngày`
      : `Hôm nay vượt ${now.label} so với hạn mức`,
    why: `Hạn mức hôm nay ${share} = tiền linh hoạt còn lại đầu ngày chia ${b.daysLeft} ngày còn lại. Đã chi linh hoạt hôm nay: ${formatVND(b.todayFlexSpent)}.`,
    actions: [],
  };
}

/** W-01: % tiền linh hoạt đã chi > % thời gian đã qua + 15 điểm. */
export function w01(ctx: InsightContext, t: Transaction): Insight | null {
  if (monthOf(t.date) !== monthOf(ctx.today)) return null;
  const plan = planOf(ctx, monthOf(ctx.today));
  if (!plan) return null;
  const b = computeBudget(plan, ctx.txs, ctx.today);
  if (b.pctSpent === null || b.pctSpent <= b.pctTime + 0.15) return null;
  return {
    ruleId: 'W-01',
    subject: plan.month,
    txId: t.id,
    text: `Tháng mới qua ${formatPercent(b.pctTime)} nhưng đã chi ${formatPercent(b.pctSpent)} tiền linh hoạt`,
    why: `Tiền linh hoạt tháng: ${formatVND(b.flexMonth)}, đã chi ${formatVND(b.flexSpent)}. Hôm nay là ngày ${dayOf(ctx.today)}/${daysInMonth(plan.month)} của tháng. Cảnh báo khi phần đã chi vượt phần thời gian hơn 15 điểm.`,
    actions: [],
  };
}

/** S-08: cặp (ghi chú, số tiền) lặp ≥ 3 lần trong 7 ngày → đề xuất nút ghi nhanh. */
export function s08(ctx: InsightContext, t: Transaction): Insight | null {
  if (t.kind !== 'expense' || !t.categoryId || t.goalId || t.fixedItemId) return null;
  const key = normalizeText(t.note);
  if (!key) return null;
  if (ctx.quickAdds.some((q) => normalizeText(q.note) === key && q.amount === t.amount)) return null;
  const from = addDays(t.date, -6);
  const n = ctx.txs.filter(
    (h) => h.kind === 'expense' && h.amount === t.amount && normalizeText(h.note) === key && h.date >= from && h.date <= t.date,
  ).length;
  if (n < 3) return null;
  const label = `${capitalize(t.note)} ${formatCompact(t.amount)}`;
  return {
    ruleId: 'S-08',
    subject: `${key}|${t.amount}`,
    txId: t.id,
    text: `Thêm '${label}' vào nút ghi nhanh?`,
    why: `"${t.note}" ${formatVND(t.amount)} đã ghi ${n} lần trong 7 ngày. Nút ghi nhanh lưu khoản này bằng 1 chạm.`,
    actions: [
      { type: 'create-quickadd', label: 'Thêm nút', quickAdd: { label, amount: t.amount, categoryId: t.categoryId, note: t.note } },
    ],
  };
}

/** S-02: khoản có vẻ hằng tháng (F-61) → đề xuất tạo định kỳ. */
export function s02(ctx: InsightContext, t: Transaction): Insight | null {
  if (t.kind !== 'expense' && t.kind !== 'income') return null;
  const prev = detectMonthly(t, ctx.txs, ctx.recurrings);
  if (!prev) return null;
  const label = `${capitalize(t.note)} ${formatCompact(t.amount)}`;
  const day = dayOf(t.date);
  return {
    ruleId: 'S-02',
    subject: `${normalizeText(t.note)}|${t.amount}`,
    txId: t.id,
    text: `${label} có vẻ là khoản hằng tháng, tạo định kỳ?`,
    why: `Đã ghi "${t.note}" ${formatVND(t.amount)} ngày ${formatDM(prev.date)} và ${formatDM(t.date)}, cách ${diffDays(t.date, prev.date)} ngày.`,
    actions: [
      {
        type: 'create-recurring',
        label: 'Tạo định kỳ',
        recurring: {
          template: { kind: t.kind, amount: t.amount, categoryId: t.categoryId, note: t.note },
          rule: 'monthly',
          dayOfMonth: day,
          nextDate: nextOccurrence('monthly', t.date, day),
        },
        txIds: [prev.id, t.id],
      },
    ],
  };
}

/** S-03: vừa ghi khoản thu ≥ 50% thu nhập dự kiến → để riêng 10% vào quỹ. */
export function s03(ctx: InsightContext, t: Transaction): Insight | null {
  if (t.kind !== 'income') return null;
  const plan = planOf(ctx, monthOf(t.date));
  if (!plan || plan.expectedIncome <= 0 || t.amount < plan.expectedIncome / 2) return null;
  const amount = floorTo(t.amount / 10, 10_000);
  if (amount <= 0) return null;
  const goals = ctx.goals.filter((g) => !g.archived);
  const goal = goals.find((g) => g.template === 'emergency') ?? goals[0];
  const received = formatCompact(t.amount, { long: true });
  const why = `Khoản thu ${formatVND(t.amount)} ≥ 50% thu nhập dự kiến tháng (${formatVND(plan.expectedIncome)}). Để riêng một phần ngay khi nhận giúp tiết kiệm đều hơn.`;
  if (goal) {
    return {
      ruleId: 'S-03',
      subject: t.id,
      txId: t.id,
      text: `Vừa nhận ${received}. Chuyển 10% (${formatCompact(amount)}) vào ${goal.name}?`,
      why,
      actions: [{ type: 'save-to-goal', label: `Chuyển ${formatCompact(amount)}`, goalId: goal.id, amount }],
    };
  }
  const fixed = fixedTotal(plan);
  return {
    ruleId: 'S-03',
    subject: t.id,
    txId: t.id,
    text: `Vừa nhận ${received}. Lập quỹ khẩn cấp và để riêng 10% (${formatCompact(amount)})?`,
    why,
    actions: [
      {
        type: 'create-goal',
        label: 'Lập quỹ',
        template: 'emergency',
        target: 3 * (fixed > 0 ? fixed : plan.expectedIncome),
        initialSave: amount,
      },
    ],
  };
}
