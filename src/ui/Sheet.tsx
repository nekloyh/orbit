import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDragDismiss } from './gestures';
import { Icon } from './Icon';

/** Bảng trượt từ dưới lên; đóng bằng nút ✕, chạm nền tối, hoặc kéo tay nắm/tiêu đề xuống. */
export function Sheet({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useDragDismiss('y', onClose, () => panel.current?.offsetHeight ?? 400);

  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <div className="anim-fade-in absolute inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panel}
        style={drag.style}
        className="anim-sheet-in pb-safe relative mx-auto flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-bg"
      >
        <div className="touch-none" {...drag.handlers} data-testid="sheet-grab">
          <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line" aria-hidden="true" />
          <header className="flex items-center justify-between px-4 pt-2 pb-2">
            <h2 className="text-[17px] font-semibold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Đóng" className="-mr-1 rounded-full p-1.5 text-muted active:bg-surface-2">
              <Icon name="close" size={20} />
            </button>
          </header>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-4 pt-3 pb-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
