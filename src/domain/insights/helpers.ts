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

/**
 * Số ngày đã có lịch sử: từ ngày cài hoặc giao dịch sớm nhất (lấy mốc sớm hơn). Giao dịch sớm nhất lấy từ ctx.firstDate
 * (cả cơ sở dữ liệu), không từ ctx.txs vì ctx.txs chỉ gồm khoảng ngày gần đây (v0.15).
 */
export function historyDays(ctx: InsightContext): number {
  const install = installDate(ctx);
  const first = ctx.firstDate !== null && ctx.firstDate < install ? ctx.firstDate : install;
  return diffDays(ctx.today, first);
}
