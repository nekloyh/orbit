import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDragDismiss } from './gestures';
import { Icon } from './Icon';

/** Trang toàn màn hình trượt từ phải sang, có nút quay lại. */
export function Page({
  title,
  onBack,
  right,
  children,
}: {
  title: string;
  onBack: () => void;
  right?: ReactNode;
  children: ReactNode;
}) {
  const drag = useDragDismiss('x', onBack, () => window.innerWidth, true);
  return createPortal(
    <div className="anim-page-in fixed inset-0 z-30 flex flex-col bg-bg shadow-2xl" role="region" aria-label={title} style={drag.style}>
      <header className="pt-safe border-b border-line bg-bg">
        <div className="grid h-12 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-1 px-2">
          <button type="button" onClick={onBack} className="flex items-center gap-0.5 justify-self-start rounded-lg py-1 pr-2 text-[16px] whitespace-nowrap text-primary">
            <Icon name="back" size={22} />
            Quay lại
          </button>
          <h1 className="min-w-0 truncate text-center text-[17px] font-semibold">{title}</h1>
          <div className="justify-self-end">{right}</div>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        <main className="pb-safe h-full overflow-y-auto overscroll-contain px-4 pt-4">
          <div className="mx-auto max-w-lg pb-8">{children}</div>
        </main>
        {/* Vùng mép trái: vuốt sang phải để quay lại, như iOS. */}
        <div className="absolute inset-y-0 left-0 z-10 w-5 touch-none" {...drag.handlers} data-testid="page-edge" aria-hidden="true" />
      </div>
    </div>,
    document.body,
  );
}
