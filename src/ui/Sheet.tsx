import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

/** Bảng trượt từ dưới lên; chạm nền tối để đóng. */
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

  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <div className="anim-fade-in absolute inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="anim-sheet-in pb-safe relative mx-auto flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-bg"
      >
        <header className="flex items-center justify-between px-4 pt-4 pb-2">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="-mr-1 rounded-full p-1.5 text-muted active:bg-surface-2">
            <Icon name="close" size={20} />
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
        {footer && <div className="border-t border-line px-4 pt-3 pb-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
