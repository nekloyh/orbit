/** Nhập và hiển thị số tiền — SPEC §5 "Nhập số (F-03)". Số tiền lưu là số nguyên đồng. */

/** 'd': đã bấm phím 000 nên số gõ là số đồng chính xác (5 + 000 = 5.000đ, không nhân thêm). */
export type AmountUnit = '' | 'k' | 'tr' | 'd';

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
 * Quy tắc: có đơn vị thì nhân theo đơn vị (k = ×1.000, tr = ×1.000.000; 'd' sau phím 000 = đúng số đồng).
 * Không có đơn vị: giá trị < 10.000 nhân 1.000 (35 → 35.000đ, 1500 → 1.500.000đ), ≥ 10.000 là đồng.
 */
export function amountFromInput(input: AmountInput): number {
  if (!input.digits) return 0;
  const x = Number(input.digits.replace(',', '.'));
  if (!Number.isFinite(x) || x <= 0) return 0;
  const multiplier = input.unit === 'k' ? 1_000 : input.unit === 'tr' ? 1_000_000 : input.unit === 'd' || x >= 10_000 ? 1 : 1_000;
  return Math.round(x * multiplier);
}

export function pressKey(input: AmountInput, key: KeypadKey): AmountInput {
  const { digits, unit } = input;
  switch (key) {
    case 'clear':
      return EMPTY_AMOUNT;
    case 'back':
      if (unit === 'd') return digits.length > 1 ? { digits: digits.slice(0, -1), unit } : EMPTY_AMOUNT;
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
      // Phím 000 chuyển sang gõ đúng số đồng (trừ khi đã chọn k/tr hoặc đang có phần thập phân).
      const nextUnit: AmountUnit = key === '000' && unit === '' && decPart === undefined ? 'd' : unit;
      const next: AmountInput = { digits: nextDigits, unit: nextUnit };
      return amountFromInput(next) > MAX_AMOUNT ? input : next;
    }
  }
}

/**
 * D-54 "gõ là thay": số điền sẵn (số cũ khi sửa, số kế hoạch, số còn nợ) coi như đang được chọn, như chữ được bôi đen trên iOS.
 * Khi còn đang chọn: gõ số, 000 hay dấu phẩy thì bắt đầu số mới; ⌫ hay xóa hết thì về 0; k, tr áp lên số đang có.
 * Bấm bất kỳ phím nào thì bỏ chọn, các phím sau gõ tiếp như thường.
 */
export function pressFresh(input: AmountInput, key: KeypadKey, fresh: boolean): AmountInput {
  if (!fresh) return pressKey(input, key);
  if (key === 'back' || key === 'clear') return EMPTY_AMOUNT;
  if (key === 'k' || key === 'tr') return pressKey(input, key);
  return pressKey(EMPTY_AMOUNT, key);
}

/**
 * B-01: số 1.000–9.999 gõ không đơn vị có hai cách hiểu (2500 → 2.500.000 ₫ theo quy tắc ×1.000, hoặc 2.500 ₫).
 * Trả về cách hiểu còn lại để màn hình hiện nút "Hay là …?"; các số khác chỉ có một cách hiểu nên trả null.
 */
export function altInput(input: AmountInput): AmountInput | null {
  if (!/^\d{4}$/.test(input.digits) || input.digits.startsWith('0')) return null;
  if (input.unit === '') return { digits: input.digits, unit: 'd' };
  if (input.unit === 'd') return { digits: input.digits, unit: '' };
  return null;
}

/** Đưa số tiền đã lưu về trạng thái bàn phím sao cho amountFromInput trả lại đúng số đó. */
export function inputFromAmount(amount: number): AmountInput {
  if (!Number.isFinite(amount) || amount <= 0) return EMPTY_AMOUNT;
  if (amount >= 10_000) return { digits: String(Math.round(amount)), unit: '' };
  return { digits: String(Math.round(amount) / 1000).replace('.', ','), unit: '' };
}

/**
 * Ô số đang gõ (màn Ghi, bảng số tiền): phần đã gõ; `fresh`: số điền sẵn còn đang được chọn (D-54); `toggled`: vừa đổi
 * sang cách hiểu còn lại của B-01, nên nút đổi ngược còn hiện tới khi gõ tiếp.
 */
export interface AmountEntry {
  input: AmountInput;
  fresh: boolean;
  toggled: boolean;
}

/** Điền sẵn một số (từ ghi chú, kế hoạch, khoản còn nợ): đang được chọn, gõ là thay. 0 là ô trống. */
export function entryOf(amount: number): AmountEntry {
  return { input: inputFromAmount(amount), fresh: amount > 0, toggled: false };
}

/** Bấm một phím: bỏ chọn số điền sẵn, bỏ nút đổi ngược. */
export function pressEntry(e: AmountEntry, key: KeypadKey): AmountEntry {
  return { input: pressFresh(e.input, key, e.fresh), fresh: false, toggled: false };
}

/** B-01: cách hiểu còn lại để mời đổi ("Hay là 2.500 ₫?"): khi gõ 4 chữ số không bấm 000, hoặc ngay sau khi đã đổi. */
export function entryAlt(e: AmountEntry): AmountInput | null {
  const other = altInput(e.input);
  return other && (e.input.unit === '' || e.toggled) ? other : null;
}

/** Đổi sang cách hiểu còn lại (nếu có). */
export function altEntry(e: AmountEntry): AmountEntry {
  const other = entryAlt(e);
  return other ? { input: other, fresh: false, toggled: true } : e;
}

/** Chuỗi người dùng đã gõ, ví dụ "1,5 tr". */
export function formatInput(input: AmountInput): string {
  if (!input.digits) return '';
  const [intPart = '', decPart] = input.digits.split(',');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const body = decPart !== undefined ? `${grouped},${decPart}` : grouped;
  return input.unit && input.unit !== 'd' ? `${body} ${input.unit}` : body;
}

/** Chỗ của một số không hữu hạn (NaN, vô cực): không bịa số, cũng không hiện "NaN". */
const NOT_A_NUMBER = '—';

/** 1500000 → "1.500.000". Dấu trừ theo số đã làm tròn, nên −0,4 là "0" chứ không phải "−0". */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return NOT_A_NUMBER;
  const r = Math.round(n);
  return (r < 0 ? '−' : '') + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1500000 → "1.500.000 ₫" (thiết kế: ký hiệu ₫ cách số một khoảng). */
export function formatVND(n: number): string {
  return Number.isFinite(n) ? `${formatNumber(n)} ₫` : NOT_A_NUMBER;
}

function oneDecimal(x: number): string {
  const r = Math.round(x * 10) / 10;
  return (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace('.', ',');
}

/** Dạng gọn: 35000 → "35k", 1500000 → "1,5tr" (long: "1,5 triệu"). Có làm tròn 1 chữ số thập phân. */
export function formatCompact(n: number, opts: { long?: boolean } = {}): string {
  if (!Number.isFinite(n)) return NOT_A_NUMBER;
  const sign = n < 0 ? '−' : '';
  const a = Math.abs(n);
  // Dưới 1.000: formatNumber lo dấu theo số đã làm tròn (−0,4 → "0 ₫").
  if (a < 1_000) return `${formatNumber(n)} ₫`;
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

/**
 * Viết gọn trong ô lịch (thiết kế): dưới 1 triệu ghi theo nghìn, làm tròn (520k); từ 1 triệu ghi một chữ số thập phân (1,9tr).
 */
export function formatCell(n: number): string {
  const a = Math.abs(n);
  const k = Math.max(1, Math.round(a / 1_000));
  if (k < 1_000) return `${k}k`;
  if (a < 999_950_000) return `${(Math.round(a / 100_000) / 10).toString().replace('.', ',')}tr`;
  return `${(Math.round(a / 100_000_000) / 10).toString().replace('.', ',')} tỷ`;
}

/** Số trong cột (thiết kế): chi "−55.000" màu Mực, thu "+3.500.000" màu xanh; không lặp ₫. */
export function formatSigned(n: number): string {
  return n > 0 ? `+${formatNumber(n)}` : formatNumber(n);
}

export function floorTo(n: number, step: number): number {
  return Math.floor(n / step) * step;
}

export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
