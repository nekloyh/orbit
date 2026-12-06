import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { useDragDismiss } from './gestures';
import { useBackClose } from '../app/backStack';
import { useLayer } from './layer';
import { Icon } from './Icon';

/**
 * Bảng trượt từ dưới lên (thiết kế "Chọn tracker"): nền trắng, tay nắm 40×4,
 * tên 22px một dòng (D-53). Không có `footer` thì có nút "Đóng" viền ở cuối; có `footer` thì nút ✕ nằm ở tiêu đề.
 * Đóng thêm được bằng chạm nền tối hoặc kéo tay nắm/tiêu đề xuống.
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  returnFocus,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Nút nhận lại tiêu điểm khi đóng, khi nút mở đã tự bỏ tiêu điểm (ô số tiền). */
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  useBackClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const panel = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useLayer(root, panel, true, returnFocus);
  const drag = useDragDismiss('y', onClose, () => panel.current?.offsetHeight ?? 400);

  return createPortal(
    <div ref={root} className="fixed inset-0 z-40 flex flex-col justify-end">
      <div className="anim-fade-in absolute inset-0 bg-[rgb(23_23_43/0.4)]" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panel}
        style={drag.style}
        className="anim-sheet-in pb-home relative mx-auto outline-none flex max-h-[min(92dvh,calc(100dvh-var(--top)))] w-full max-w-lg flex-col bg-giay"
      >
        <div className="relative touch-none px-4" {...drag.handlers} data-testid="sheet-grab">
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-vien-dut" aria-hidden="true" />
          <header className="flex min-h-11 items-center justify-between gap-2 pt-1">
            <h2 className="ten-muc m-0 min-w-0 truncate">{title}</h2>
            {footer && (
              <button type="button" onClick={onClose} aria-label="Đóng" className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc">
                <Icon name="close" size={24} />
              </button>
            )}
          </header>
        </div>
        {/* -mt/pt 6px: vùng chạm của chip hàng đầu không bị khung cuộn cắt (D-108); phần tay nắm nằm trên (relative) nên vẫn kéo được. */}
        <div className="-mt-1.5 min-h-0 overflow-y-auto overscroll-contain px-4 pt-1.5 pb-4">{children}</div>
        <div className="px-4 pt-1 pb-3">
          {footer ?? (
            <Button variant="secondary" block onClick={onClose}>
              Đóng
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
