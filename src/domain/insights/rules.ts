/** Bảng quy tắc insight (E-01): tên hiện cho người dùng, lúc chạy, ưu tiên, thời gian chờ. Nhỏ, nằm trong gói chính. */
import type { RuleId } from './types';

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

/**
 * D-63: thông điệp đang chờ có quan trọng hơn thông điệp mới không (số ưu tiên nhỏ hơn). Thông điệp đã ghi nhật ký là đã hiện
 * (không hiện lại), nên thông điệp mới chỉ thay thông điệp đang chờ khi quan trọng bằng hoặc hơn.
 */
export function outranks(current: RuleId, next: RuleId): boolean {
  return RULES[current].priority < RULES[next].priority;
}
