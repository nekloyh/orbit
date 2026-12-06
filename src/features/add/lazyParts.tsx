/** Màn Ghi: các phần tải khi cần, không nằm trong gói khởi đầu (B-05; đợt 6, v0.16.3). */
import { type ReactNode, Suspense, lazy } from 'react';
import { ChunkBoundary } from '../../ui/ChunkBoundary';

// Phần AI, trang Kiểm tra và Gõ câu tải khi cần, không nằm trong gói chính (B-05).
export const QuickReviewPage = lazy(() => import('./QuickReviewPage').then((m) => ({ default: m.QuickReviewPage })));
export const TypePage = lazy(() => import('./TypePage').then((m) => ({ default: m.TypePage })));
export const SplitSheet = lazy(() => import('../split/SplitSheet').then((m) => ({ default: m.SplitSheet })));
export const CategorySheet = lazy(() => import('./CategorySheet').then((m) => ({ default: m.CategorySheet })));
// Khối Trăng lúc Nhập nhanh chạy và bảng hỏi trước khi gửi: chỉ có khi đã nhập key, tải sẵn cùng phần AI (Overlays, aiCore).
export const QuickHero = lazy(() => import('./QuickParts').then((m) => ({ default: m.QuickHero })));
export const ConsentSheet = lazy(() => import('./QuickParts').then((m) => ({ default: m.ConsentSheet })));
// Ba loại khoản ít dùng hơn (Chuyển ví, Quỹ, Vay nợ): phần chọn tải khi cần, app tải sẵn khi rảnh (Overlays, kindPanels).
export const TransferPanel = lazy(() => import('./KindPanels').then((m) => ({ default: m.TransferPanel })));
export const GoalPanel = lazy(() => import('./KindPanels').then((m) => ({ default: m.GoalPanel })));
export const DebtPanel = lazy(() => import('./KindPanels').then((m) => ({ default: m.DebtPanel })));
export const DeleteLinkedSheet = lazy(() => import('../transactions/DeleteLinkedSheet').then((m) => ({ default: m.DeleteLinkedSheet })));

/** Lớp tải khi mở: lúc chờ hiện `fallback` (mặc định không gì); tải lỗi thì ChunkBoundary báo và đóng lớp. */
export function Layer({ onClose, fallback = null, children }: { onClose: () => void; fallback?: ReactNode; children: ReactNode }) {
  return (
    <ChunkBoundary onClose={onClose}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </ChunkBoundary>
  );
}
