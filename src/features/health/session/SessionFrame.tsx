/**
 * Khung toàn màn hình của màn Đang tập, cùng cách dựng với ui/Page (trượt từ phải, vuốt mép trái để quay lại, Quay lại của
 * Android) nhưng thanh trên khác: ✕ · "Bài 2/5" · ⋯, rồi hàng thanh tiến độ mỗi bài một đoạn. Đóng không cần hỏi: buổi vẫn đang
 * tập, mở lại từ Hôm nay là tiếp tục. Chân màn (viên nghỉ, nút Đêm) nằm ngoài vùng cuộn nên không che gì.
 * Là một lớp tầng trang như ui/Page (src/ui/inert.ts, v0.17.4): mọi thứ bên dưới trơ, trừ thanh thông báo; vùng đọc "Hết giờ
 * nghỉ" nằm trong màn nên luôn đọc được. Các bảng của màn (số lần, tùy chọn bài) là lớp bảng, nằm trên màn.
 */
import { type ReactNode, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackClose } from '../../../app/backStack';
import { useDragDismiss } from '../../../ui/gestures';
import { Icon } from '../../../ui/Icon';
import { LAYER, useLayer } from '../../../ui/inert';

export type SegmentState = 'xong' | 'hiện tại' | 'chưa' | 'bỏ';

/**
 * Đoạn tiến độ cũng là nút nên cần tương phản 3:1 với nền trắng (WCAG 1.4.11, v0.17.2). Rãnh chỉ đạt 1,37:1 nên đoạn "chưa"
 * giữ nền Rãnh và có viền trong 1px màu chữ phụ 70% (vẽ trên Rãnh ra #7f7e8a, 4,0:1), như vòng hiệp chưa tích; "bỏ" từ Đêm 35%
 * (2,21:1) lên 50% (#8b8b95, 3,37:1).
 */
const SEG: Record<SegmentState, string> = {
  xong: 'bg-muc',
  'hiện tại': 'bg-thu',
  chưa: 'bg-ranh ring-1 ring-chu-phu/70 ring-inset',
  bỏ: 'bg-muc/50',
};

export function SessionFrame({
  title,
  segments,
  onBack,
  onMenu,
  onJump,
  scrollKey,
  footer,
  children,
}: {
  title: string;
  segments: { state: SegmentState; label: string }[];
  onBack: () => void;
  onMenu: () => void;
  onJump: (pos: number) => void;
  /** Đổi bài thì vùng cuộn dựng lại từ đầu trang. */
  scrollKey: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  const drag = useDragDismiss('x', onBack, () => window.innerWidth, true);
  useBackClose(onBack);
  const root = useRef<HTMLDivElement>(null);
  useLayer(root, LAYER.page, true);
  return createPortal(
    <div ref={root} tabIndex={-1} className="anim-page-in fixed inset-0 z-30 flex flex-col bg-giay outline-none" role="region" aria-label="Đang tập" style={drag.style}>
      <header className="pt-safe shrink-0 bg-giay px-4">
        <div className="mx-auto max-w-lg">
          <div className="flex h-11 items-center justify-between">
            <button type="button" onClick={onBack} aria-label="Quay lại" className="press hit -ml-3 flex h-11 w-11 items-center justify-center text-muc">
              <Icon name="close" size={24} />
            </button>
            <h1 className="m-0 text-[15px] leading-5 font-semibold tabular" data-testid="session-title">
              {title}
            </h1>
            <button type="button" onClick={onMenu} aria-label="Tùy chọn bài này" aria-haspopup="dialog" className="press hit -mr-3 flex h-11 w-11 items-center justify-center text-muc" data-testid="session-menu">
              <Icon name="more" size={24} />
            </button>
          </div>
          <ol className="m-0 flex list-none gap-1.5 p-0" aria-label="Các bài trong buổi">
            {segments.map((s, i) => (
              <li key={i} className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onJump(i)}
                  aria-label={`${s.label}${s.state === 'xong' ? ', đã xong' : s.state === 'bỏ' ? ', đã bỏ' : ''}`}
                  aria-current={s.state === 'hiện tại' ? 'step' : undefined}
                  className="press hit flex h-5 w-full items-center [--hit-h:44px] [--hit-w:0px]"
                  data-testid="session-seg"
                  data-state={s.state}
                >
                  <span className={`block h-1 w-full rounded-full ${SEG[s.state]}`} />
                </button>
              </li>
            ))}
          </ol>
        </div>
      </header>
      <main key={scrollKey} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3" data-testid="session-scroll">
        <div className="mx-auto max-w-lg pb-4">{children}</div>
      </main>
      <footer className="pb-home shrink-0 bg-giay px-4 pt-2">
        <div className="mx-auto max-w-lg pb-2">{footer}</div>
      </footer>
      {/* Vùng mép trái: vuốt sang phải để quay lại, như iOS. */}
      <div className="absolute inset-y-0 left-0 z-10 w-5 touch-none" {...drag.handlers} data-testid="page-edge" aria-hidden="true" />
    </div>,
    document.body,
  );
}
