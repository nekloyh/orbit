/**
 * Điều hướng trong tracker Sức khỏe (D-120): tên tab, props chung của màn tab, và cách mở trang/bảng.
 * Trang và bảng đăng ký ở src/app/ui.tsx (PageRoute, SheetRoute) và src/app/Overlays.tsx như mọi trang khác, nên Quay lại
 * của Android, vuốt mép và thứ tự chồng lớp tự đúng. Màn nào cũng mở qua các hàm dưới đây, không tự dựng route.
 */
import type { useUI } from '../../app/ui';
import type { HealthState } from './store';

export type HealthTab = 'homnay' | 'lich' | 'tienbo' | 'kehoach';

/** Props HealthShell truyền cho mọi màn tab. */
export interface HealthTabProps {
  /** Dữ liệu của lịch đang dùng (useHealth). Màn tab không gọi useHealth lần nữa. */
  health: HealthState;
  /** Chuyển tab (ví dụ "Tạo lịch với Claude" ở Hôm nay sang Kế hoạch). */
  goTab: (tab: HealthTab) => void;
}

type Nav = Pick<ReturnType<typeof useUI>, 'push' | 'openSheet'>;

/** Màn Đang tập (toàn màn hình) của một buổi đã bắt đầu (healthStore.startSession). */
export function openSession(ui: Nav, sessionId: string): void {
  ui.push({ name: 'health-session', sessionId });
}

/** Trang Nhập lịch tập (dán chữ từ Claude, chọn file). */
export function openImport(ui: Nav): void {
  ui.push({ name: 'health-import' });
}

/** Bảng Ghi nhanh (cân nặng); nút + của tracker. */
export function openQuickLog(ui: Nav): void {
  ui.openSheet({ name: 'health-quick-log' });
}
