import { diffDays, toISODate } from '../dates';
import type { MonthPlan } from '../types';
import type { InsightContext } from './types';

export function planOf(ctx: InsightContext, month: string): MonthPlan | undefined {
  return ctx.plans.find((p) => p.month === month);
}

export function catName(ctx: InsightContext, id: string | null): string {
  return ctx.categories.find((c) => c.id === id)?.name ?? 'Khác';
}

export function installDate(ctx: InsightContext): string {
  return toISODate(new Date(ctx.settings.installedAt));
}

/** Số ngày đã có lịch sử: từ ngày cài hoặc giao dịch sớm nhất (lấy mốc sớm hơn). */
export function historyDays(ctx: InsightContext): number {
  let first = installDate(ctx);
  for (const t of ctx.txs) if (t.date < first) first = t.date;
  return diffDays(ctx.today, first);
}
