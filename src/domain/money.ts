/** Nhập và hiển thị số tiền — SPEC §5 "Nhập số (F-03)". Số tiền lưu là số nguyên đồng. */

export type AmountUnit = '' | 'k' | 'tr';

/** Trạng thái bàn phím số: phần số (có thể có một dấu phẩy thập phân) và đơn vị. */
export interface AmountInput {
  digits: string;
  unit: AmountUnit;
}

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '000' | ',' | 'k' | 'tr' | 'back' | 'clear';

export const EMPTY_AMOUNT: AmountInput = { digits: '', unit: '' };
export const MAX_AMOUNT = 999_999_999_999;
const MAX_INT_DIGITS = 12;
const MAX_DECIMALS = 3;

/**
 * Quy tắc: có đơn vị thì nhân theo đơn vị (k = ×1.000, tr = ×1.000.000).
 * Không có đơn vị: giá trị < 10.000 nhân 1.000 (35 → 35.000đ, 1500 → 1.500.000đ), ≥ 10.000 là đồng.
 */
export function amountFromInput(input: AmountInput): number {
  if (!input.digits) return 0;
  const x = Number(input.digits.replace(',', '.'));
  if (!Number.isFinite(x) || x <= 0) return 0;
  const multiplier = input.unit === 'k' ? 1_000 : input.unit === 'tr' ? 1_000_000 : x < 10_000 ? 1_000 : 1;
  return Math.round(x * multiplier);
}

export function pressKey(input: AmountInput, key: KeypadKey): AmountInput {
  const { digits, unit } = input;
  switch (key) {
    case 'clear':
      return EMPTY_AMOUNT;
    case 'back':
      return unit ? { digits, unit: '' } : { digits: digits.slice(0, -1), unit };
    case 'k':
    case 'tr': {
      if (!digits) return input;
      const next: AmountInput = { digits, unit: unit === key ? '' : key };
      return amountFromInput(next) > MAX_AMOUNT ? input : next;
    }
    case ',':
      if (digits.includes(',')) return input;
      return { digits: digits ? `${digits},` : '0,', unit };
    default: {
      if (!digits && key === '000') return input;
      const nextDigits = digits === '0' ? (key === '000' ? '0' : key) : digits + key;
      const [intPart = '', decPart] = nextDigits.split(',');
      if (intPart.length > MAX_INT_DIGITS) return input;
      if (decPart !== undefined && decPart.length > MAX_DECIMALS) return input;
      const next: AmountInput = { digits: nextDigits, unit };
      return amountFromInput(next) > MAX_AMOUNT ? input : next;
    }
  }
}

/** Đưa số tiền đã lưu về trạng thái bàn phím sao cho amountFromInput trả lại đúng số đó. */
export function inputFromAmount(amount: number): AmountInput {
  if (!Number.isFinite(amount) || amount <= 0) return EMPTY_AMOUNT;
  if (amount >= 10_000) return { digits: String(Math.round(amount)), unit: '' };
  return { digits: String(Math.round(amount) / 1000).replace('.', ','), unit: '' };
}

/** Chuỗi người dùng đã gõ, ví dụ "1,5 tr". */
export function formatInput(input: AmountInput): string {
  if (!input.digits) return '';
  const [intPart = '', decPart] = input.digits.split(',');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const body = decPart !== undefined ? `${grouped},${decPart}` : grouped;
  return input.unit ? `${body} ${input.unit}` : body;
}

export function formatNumber(n: number): string {
  const sign = n < 0 ? '−' : '';
  return sign + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1500000 → "1.500.000đ" */
export function formatVND(n: number): string {
  return `${formatNumber(n)}đ`;
}

function oneDecimal(x: number): string {
  const r = Math.round(x * 10) / 10;
  return (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace('.', ',');
}

/** Dạng gọn: 35000 → "35k", 1500000 → "1,5tr" (long: "1,5 triệu"). Có làm tròn 1 chữ số thập phân. */
export function formatCompact(n: number, opts: { long?: boolean } = {}): string {
  const sign = n < 0 ? '−' : '';
  const a = Math.abs(n);
  if (a < 1_000) return `${sign}${formatNumber(a)}đ`;
  if (a < 1_000_000) {
    const k = oneDecimal(a / 1_000);
    if (k !== '1000') return `${sign}${k}${opts.long ? ' nghìn' : 'k'}`;
  }
  if (a < 1_000_000_000) {
    const m = oneDecimal(a / 1_000_000);
    if (m !== '1000') return `${sign}${m}${opts.long ? ' triệu' : 'tr'}`;
  }
  return `${sign}${oneDecimal(a / 1_000_000_000)} tỷ`;
}

export function floorTo(n: number, step: number): number {
  return Math.floor(n / step) * step;
}

export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
