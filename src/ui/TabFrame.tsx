/**
 * Khung một tab v0.8 (D-69): khối Trăng bo đáy 36 ở đầu (tên màn, số chính), nội dung nằm trên nền đất bên dưới.
 * Cả hai cùng cuộn; cuối nội dung có khoảng đệm để dòng cuối dừng trên thanh tab nổi.
 * Nền vùng cuộn nửa trên Trăng, nửa dưới nền đất (D-52), nên kéo quá mép trên thấy Trăng, mép dưới thấy nền đất.
 */
import type { ReactNode } from 'react';
import { NavSpacer } from './BottomNav';
import { Paper } from './List';

/**
 * Màu khối đầu màn theo tracker: `scroll` là lớp của vùng cuộn (dải đứng yên --top và nền, để kéo quá mép trên không lộ màu
 * khác), `band` là lớp của khối đầu. Mặc định Trăng (Tài chính, Thói quen); Sức khỏe truyền màu của nó (HEALTH_TONE ở
 * src/features/health/tone.ts, D-120), để chữ lớp của tracker đó không nằm trong gói chính.
 */
export interface TabTone {
  scroll: string;
  band: string;
}
const TRANG: TabTone = { scroll: 'band-top-vang nen-vang-tren', band: 'hero' };

export function TabScroll({
  band,
  children,
  testId,
  paperClassName = '',
  bandClassName = '',
  flush = false,
  tone = TRANG,
}: {
  /** Phần trong khối Trăng. */
  band: ReactNode;
  /** Phần trên nền đất. */
  children: ReactNode;
  testId: string;
  paperClassName?: string;
  /** Lớp thêm cho khối Trăng (đổi khoảng đệm dưới). */
  bandClassName?: string;
  /** Phần nền đất không có lề ngang: các khối bên trong tự đặt lề (dòng danh sách lề 20). */
  flush?: boolean;
  tone?: TabTone;
}) {
  return (
    <div className={`${tone.scroll} scroll-pb-nav flex h-full flex-col overflow-y-auto overscroll-none`} data-testid={testId}>
      <div className={`${tone.band} relative z-[1] flex shrink-0 flex-col px-4 pb-6 ${bandClassName}`} data-testid="tab-band">
        {band}
      </div>
      {/* Nền đất chạy lên dưới khối Trăng 36 pt, để sau hai góc bo là nền đất chứ không phải nền vùng cuộn. */}
      <div className="-mt-9 flex flex-1 flex-col bg-nen pt-9">
        <Paper className={`${flush ? '' : 'px-4'} ${paperClassName}`} testId="tab-paper">
          {children}
          <NavSpacer />
        </Paper>
      </div>
    </div>
  );
}
