/**
 * Nhóm cơ phụ của 30 bài trong kho hình (D-130), dùng cho % hồi phục ở Tiến bộ (recovery.ts): mỗi hiệp đã tích trừ 10% của mỗi
 * nhóm phụ, nửa mức của nhóm chính. Thuần, không đụng React, Dexie hay DOM.
 *
 * BẢNG ĐỀ XUẤT, CHỦ DỰ ÁN SOÁT: trợ lý soạn ngày 16/12/2026 theo cách các app tập phổ biến ghi nhóm phụ, chọn ít thay vì nhiều
 * (chỉ nhóm thật sự mỏi theo). Bài nào làm mệt thêm nhóm nào là ý kiến chuyên môn; sửa bảng này không cần đổi dữ liệu nào, vì
 * % hồi phục tính lại từ nhật ký mỗi lần mở màn. Nhóm chính vẫn là trường `group` của kho (catalog.ts), không lặp ở đây.
 *
 * Bài ngoài kho (Claude tự vẽ) không biết nhóm nào, nên không vào hình (Tiến bộ nói số hiệp không tính). Bài trong kho mà bảng
 * chưa có dòng (kho thêm bài sau này) chỉ tính nhóm chính. `muscleSecondary.test.ts` chặn bảng thiếu bài của kho.
 */
import type { Muscle } from './types';

export const SECONDARY: Readonly<Record<string, readonly Muscle[]>> = {
  // Chân
  'dap-dui-may': ['mông', 'đùi sau'],
  'hack-squat-may': ['mông'],
  'da-dui-may': [],
  'moc-dui-may': [],
  'day-ngoi-bap-chan': [],
  'dang-hong-may': [],
  'khep-hong-may': [],
  'smith-squat': ['mông', 'đùi sau'],
  'goblet-squat': ['mông'],
  // Đẩy
  'day-nguc-may': ['vai', 'tay sau'],
  'ep-nguc-may': ['vai'],
  'ep-nguc-cap': ['vai'],
  'day-nguc-ta-don': ['vai', 'tay sau'],
  'hit-dat': ['vai', 'tay sau'],
  'day-vai-may': ['tay sau'],
  'day-vai-ta-don': ['tay sau'],
  'nang-ta-ngang-vai': [],
  'day-tay-sau-cap': [],
  // Kéo
  'keo-xo-may': ['tay trước'],
  'ho-tro-xa-may': ['tay trước'],
  'cheo-may-ngoi': ['tay trước'],
  'cheo-cap-ngoi': ['tay trước'],
  'cheo-ta-don': ['tay trước'],
  'bay-vai-sau-may': ['lưng'],
  'keo-mat-cap': ['lưng'],
  'duoi-lung-may': ['mông', 'đùi sau'],
  'cuon-tay-truoc-cap': [],
  'cuon-tay-ta-don': [],
  // Bụng
  'cuon-bung-may': [],
  plank: [],
};

/** Nhóm phụ của bài kho `catalogId`; bài không có dòng trong bảng thì rỗng (chỉ tính nhóm chính). */
export function secondaryOf(catalogId: string): readonly Muscle[] {
  return Object.prototype.hasOwnProperty.call(SECONDARY, catalogId) ? SECONDARY[catalogId] : [];
}
