/**
 * Khung một tab v0.7 (D-63, bản final mục 6): dải Trăng phẳng ở đầu (tên màn, số chính), rồi một tờ giấy trắng liền
 * bo 28 gối lên dải và kéo tới đáy. Cả hai cùng cuộn; cuối tờ có khoảng đệm để dòng cuối dừng trên thanh tab nổi.
 * Nền vùng cuộn nửa trên Trăng, nửa dưới trắng (D-52), nên kéo quá mép trên thấy Trăng, mép dưới thấy trắng.
 */
import type { ReactNode } from 'react';
import { NavSpacer } from './BottomNav';
import { Paper } from './List';

export function TabScroll({
  band,
  children,
  testId,
  paperClassName = '',
  flush = false,
}: {
  /** Phần trên dải Trăng. */
  band: ReactNode;
  /** Phần trên tờ giấy. */
  children: ReactNode;
  testId: string;
  paperClassName?: string;
  /** Tờ giấy không có lề ngang: các khối bên trong tự đặt lề (dòng danh sách lề 20, lịch lề 12). */
  flush?: boolean;
}) {
  return (
    <div className="band-top-vang nen-vang-tren scroll-pb-nav flex h-full flex-col overflow-y-auto overscroll-none" data-testid={testId}>
      <div className="flex shrink-0 flex-col bg-vang px-4 pb-10" data-testid="tab-band">
        {band}
      </div>
      <Paper className={`${flush ? '' : 'px-4'} ${paperClassName}`} testId="tab-paper">
        {children}
        <NavSpacer />
      </Paper>
    </div>
  );
}
