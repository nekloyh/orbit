/**
 * E-01 bộ máy insight:
 * 1. Tối đa 1 thông điệp sau mỗi giao dịch; 2. tối đa 1 thẻ mỗi lần mở app;
 * 3. không lặp cùng quy tắc + đối tượng trong thời gian chờ (tối thiểu 24 giờ); 5. tắt được từng loại;
 * 7. ưu tiên: lỗi nhập > vượt ngân sách > nhịp chi > gợi ý.
 */
import type { Transaction } from '../types';
import { n12, s02, s03, s08, w01, w02, w03, w05 } from './afterTx';
import { n13, s01, s04, s05, s07, s09, w04, w06, w07, w08, w09, w10 } from './onOpen';
import type { Insight, InsightContext, RuleId, RuleResult } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface RuleInfo {
  name: string;
  when: 'after-tx' | 'open';
  /** Nhỏ hơn = ưu tiên hơn. */
  priority: number;
  /** Không hiện lại cùng quy tắc + đối tượng trong khoảng này. Infinity = mỗi đối tượng một lần. */
  cooldown: number;
}

export const RULES: Record<RuleId, RuleInfo> = {
  'W-03': { name: 'Khoản lớn bất thường', when: 'after-tx', priority: 10, cooldown: Infinity },
  'N-12': { name: 'Gợi ý chuyển hạn mức', when: 'after-tx', priority: 20, cooldown: DAY },
  'W-02': { name: 'Sắp vượt hạn mức danh mục', when: 'after-tx', priority: 21, cooldown: Infinity },
  'W-05': { name: 'Vượt hạn mức hôm nay', when: 'after-tx', priority: 22, cooldown: Infinity },
  'W-01': { name: 'Nhịp chi nhanh', when: 'after-tx', priority: 30, cooldown: DAY },
  'S-08': { name: 'Gợi ý nút ghi nhanh', when: 'after-tx', priority: 40, cooldown: 7 * DAY },
  'S-02': { name: 'Gợi ý tạo khoản định kỳ', when: 'after-tx', priority: 41, cooldown: 30 * DAY },
  'S-03': { name: 'Trả cho mình trước', when: 'after-tx', priority: 42, cooldown: Infinity },
  'W-08': { name: 'Nhắc sao lưu', when: 'open', priority: 10, cooldown: DAY },
  'W-04': { name: 'Hóa đơn sắp đến hạn', when: 'open', priority: 11, cooldown: DAY },
  'W-10': { name: 'Tới ngày nhận thu nhập', when: 'open', priority: 11, cooldown: DAY },
  'W-06': { name: 'Khoản vay quá hạn', when: 'open', priority: 12, cooldown: DAY },
  'W-07': { name: 'Nhắc ghi bù', when: 'open', priority: 13, cooldown: DAY },
  'W-09': { name: 'Thu thấp hơn dự kiến', when: 'open', priority: 14, cooldown: 3 * DAY },
  'N-13': { name: 'Xem lại tuần', when: 'open', priority: 20, cooldown: Infinity },
  'S-04': { name: 'Tiền dư cuối tháng vào quỹ', when: 'open', priority: 30, cooldown: Infinity },
  'S-09': { name: 'Dời tiền dư sang tháng sau', when: 'open', priority: 31, cooldown: Infinity },
  'S-05': { name: 'So với tháng trước', when: 'open', priority: 32, cooldown: Infinity },
  'S-07': { name: 'Quỹ khẩn cấp', when: 'open', priority: 33, cooldown: 7 * DAY },
  'S-01': { name: 'Khoản nhỏ tích lũy', when: 'open', priority: 34, cooldown: 30 * DAY },
};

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
