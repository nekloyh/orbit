/**
 * E-01 bộ máy insight:
 * 1. Tối đa 1 thông điệp sau mỗi giao dịch; 2. tối đa 1 thẻ mỗi lần mở app;
 * 3. không lặp cùng quy tắc + đối tượng trong thời gian chờ (tối thiểu 24 giờ); 5. tắt được từng loại;
 * 7. ưu tiên: lỗi nhập > vượt ngân sách > nhịp chi > gợi ý.
 * D-63: bộ máy (các quy tắc) tải sau, không nằm trong gói chính; tên và ưu tiên của quy tắc ở rules.ts dùng chung.
 */
import type { Transaction } from '../types';
import { n12, s02, s03, s08, w01, w02, w03, w05 } from './afterTx';
import { n13, s01, s04, s05, s07, s09, w04, w06, w07, w08, w09, w10 } from './onOpen';
import { RULES } from './rules';
import type { Insight, InsightContext, RuleResult } from './types';

export { RULES, type RuleInfo } from './rules';

export const AFTER_TX_RULES = [w03, n12, w02, w05, w01, s08, s02, s03];
export const ON_OPEN_RULES = [w08, w04, w10, w06, w07, w09, n13, s04, s09, s05, s07, s01];

export function inCooldown(insight: Insight, ctx: InsightContext): boolean {
  const cooldown = RULES[insight.ruleId].cooldown;
  return ctx.logs.some(
    (l) => l.ruleId === insight.ruleId && l.subject === insight.subject && ctx.now - l.shownAt < cooldown,
  );
}

/** Chọn đúng 1 thông điệp: bỏ loại đã tắt, bỏ loại đang trong thời gian chờ, lấy ưu tiên cao nhất. */
export function pick(results: RuleResult[], ctx: InsightContext): Insight | null {
  const muted = new Set(ctx.settings.mutedRules);
  const candidates = results
    .flatMap((r) => (r === null ? [] : Array.isArray(r) ? r : [r]))
    .filter((i) => !muted.has(i.ruleId) && !inCooldown(i, ctx));
  candidates.sort((a, b) => RULES[a.ruleId].priority - RULES[b.ruleId].priority);
  return candidates[0] ?? null;
}

export function afterTxInsight(ctx: InsightContext, t: Transaction): Insight | null {
  return pick(
    AFTER_TX_RULES.map((rule) => rule(ctx, t)),
    ctx,
  );
}

export function openInsight(ctx: InsightContext): Insight | null {
  return pick(
    ON_OPEN_RULES.map((rule) => rule(ctx)),
    ctx,
  );
}
