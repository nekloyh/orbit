import { type ReactNode, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDragDismiss } from './gestures';
import { useBackClose } from '../app/backStack';
import { Icon } from './Icon';
import { LAYER, useLayer } from './inert';
import { useAskClose } from './Sheet';

/**
 * Trang toàn màn hình trượt từ phải sang (thiết kế "Cài đặt"): mũi tên quay lại và tên 40px canh trái.
 * `dirty`: đã nhập khác lúc mở, quay lại (nút, vuốt mép, Quay lại của Android) mà không lưu thì hỏi "Bỏ thay đổi?".
 * Trang là một lớp (src/ui/inert.ts, v0.17.4): trang mở chồng lên trang khác thì trang dưới trơ, VoiceOver và phím Tab chỉ đi
 * trong trang trên cùng. Mở thì tiêu điểm vào khung trang (VoiceOver đọc tên trang), đóng thì về nút đã mở trang.
 */
export function Page({
  title,
  onBack,
  right,
  children,
  dirty,
}: {
  title: string;
  onBack: () => void;
  right?: ReactNode;
  children: ReactNode;
  dirty?: boolean;
}) {
  const [back, ask] = useAskClose(dirty, onBack);
  const drag = useDragDismiss('x', back, () => window.innerWidth, true, dirty);
  useBackClose(back);
  const root = useRef<HTMLDivElement>(null);
  useLayer(root, LAYER.page, true);
  return (
    <>
      {createPortal(
        <div ref={root} tabIndex={-1} className="anim-page-in fixed inset-0 z-30 flex flex-col bg-giay outline-none" role="region" aria-label={title} style={drag.style}>
          <header className="pt-safe shrink-0 bg-giay px-4">
            <div className="flex h-11 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center">
                <button type="button" onClick={back} aria-label="Quay lại" className="press hit -ml-3 flex h-11 w-10 shrink-0 items-center justify-center text-muc">
                  <Icon name="back" size={24} />
                </button>
                <h1 className="ten-man m-0 truncate">{title}</h1>
              </div>
              {right && <div className="flex shrink-0 items-center">{right}</div>}
            </div>
          </header>
          <div className="relative min-h-0 flex-1">
            <main className="pb-home h-full overflow-y-auto overscroll-contain px-4 pt-3">
              <div className="mx-auto max-w-lg pb-8">{children}</div>
            </main>
            {/* Vùng mép trái: vuốt sang phải để quay lại, như iOS. */}
            <div className="absolute inset-y-0 left-0 z-10 w-5 touch-none" {...drag.handlers} data-testid="page-edge" aria-hidden="true" />
          </div>
        </div>,
        document.body,
      )}
      {ask}
    </>
  );
}
