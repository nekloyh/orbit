/**
 * Xác nhận "Xóa toàn bộ dữ liệu" (v0.16.3): gõ chữ tiếng Việt thay cho "DELETE". File riêng để chỉ gói Cài đặt mang nó,
 * gói khởi đầu không phải chở.
 */
import { normalizeText } from './text';

/** Chữ phải gõ, hiện ở nhãn ô. */
export const WIPE_PHRASE = 'xóa dữ liệu';

/** Đã gõ đúng chữ xác nhận: có dấu hay không dấu, hoa hay thường, khoảng trắng thừa đều nhận. */
export function isWipePhrase(s: string): boolean {
  return normalizeText(s) === normalizeText(WIPE_PHRASE);
}
