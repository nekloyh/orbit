/**
 * Kiểm số tiền ở tầng ghi (v0.16.3). Số tiền lưu là số nguyên đồng; file sao lưu (src/db/backup.ts) chỉ nhận số nguyên,
 * nên một số lẻ lọt vào kho làm file xuất ra bị từ chối cả file. Mọi đường ghi tiền của repo gọi hai hàm dưới đây.
 */

/** Số tiền không ghi được: không phải số nguyên đồng, hoặc số tiền giao dịch không dương. */
export class InvalidAmountError extends Error {
  constructor(
    readonly field: string,
    readonly value: unknown,
    rule: string,
  ) {
    super(`${field} không hợp lệ (${String(value)}): ${rule}`);
    this.name = 'InvalidAmountError';
  }
}

/** Số tiền của giao dịch, nút ghi nhanh, khoản định kỳ: số nguyên đồng lớn hơn 0. */
export function checkAmount(value: number, field = 'Số tiền'): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new InvalidAmountError(field, value, 'phải là số nguyên đồng lớn hơn 0');
  return value;
}

/** Số tiền được âm hoặc bằng 0 (số dư đầu của ví, kế hoạch tháng, mục tiêu quỹ): số nguyên đồng. */
export function checkMoney(value: number, field = 'Số tiền'): number {
  if (!Number.isSafeInteger(value)) throw new InvalidAmountError(field, value, 'phải là số nguyên đồng');
  return value;
}
