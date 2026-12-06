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
 * Ngày bắt đầu dùng: ngày cài hoặc giao dịch sớm nhất (lấy mốc sớm hơn), như trang Tuần, trang Tháng. Giao dịch sớm nhất
 * lấy từ ctx.firstDate (cả cơ sở dữ liệu), không từ ctx.txs vì ctx.txs chỉ gồm khoảng ngày gần đây (v0.15).
 */
export function startDate(ctx: InsightContext): string {
  const install = installDate(ctx);
  return ctx.firstDate !== null && ctx.firstDate < install ? ctx.firstDate : install;
}

/** Số ngày đã có lịch sử, tính từ ngày bắt đầu dùng tới hôm nay. */
export function historyDays(ctx: InsightContext): number {
  return diffDays(ctx.today, startDate(ctx));
}
