import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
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
  return createPortal(
    <div className="anim-page-in fixed inset-0 z-30 flex flex-col bg-bg" role="region" aria-label={title}>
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
      <main className="pb-safe flex-1 overflow-y-auto overscroll-contain px-4 pt-4">
        <div className="mx-auto max-w-lg pb-8">{children}</div>
      </main>
    </div>,
    document.body,
  );
}
