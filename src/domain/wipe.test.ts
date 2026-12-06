import { describe, expect, it } from 'vitest';
import { isWipePhrase } from './wipe';

describe('v0.16.3 xác nhận xóa toàn bộ dữ liệu', () => {
  it('nhận "xóa dữ liệu" có dấu hay không dấu, hoa hay thường, khoảng trắng thừa', () => {
    for (const ok of ['xóa dữ liệu', 'xoa du lieu', 'XÓA DỮ LIỆU', '  Xóa   dữ  liệu ', 'Xoá dữ liệu', 'XOA DU LIEU']) expect(isWipePhrase(ok)).toBe(true);
  });

  it('không nhận chữ khác, chữ thiếu, hay chữ tiếng Anh cũ', () => {
    for (const bad of ['', 'xóa', 'xóa dữ liệu đi', 'DELETE', 'delete', 'xóa dữ liệ']) expect(isWipePhrase(bad)).toBe(false);
  });
});
