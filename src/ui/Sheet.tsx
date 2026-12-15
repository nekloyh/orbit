import { type ReactNode, type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { useDragDismiss } from './gestures';
import { useBackClose } from '../app/backStack';
import { Icon } from './Icon';
import { holdBackground, isTextEntry } from './inert';

/** Bảng đang mở, bảng mở sau cùng ở cuối: chỉ bảng trên cùng giữ phím Tab. */
const openPanels: HTMLElement[] = [];

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]';

/** Phần tử Tab đi qua được trong bảng, theo thứ tự tài liệu: bỏ phần tử tắt, ẩn, tabindex âm, hay nằm trong vùng trơ. */
function tabbables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0 && !el.closest('[inert]'),
  );
}

/**
 * Tiêu điểm của bảng (v0.17.2): mở thì tiêu điểm vào khung bảng (trừ khi phần bên trong đã tự focus một ô, như ô tên có
 * autoFocus), Tab và Shift+Tab đi vòng trong bảng trên cùng, đóng thì về lại nút đã mở bảng. Khung bảng nhận tiêu điểm chứ
 * không phải nút đầu tiên: focus() vào ô số là bật bàn phím Android và chọn hết chữ. Nền (tab, thanh tab) trơ suốt lúc mở.
 * `opener` lấy lúc vẽ lần đầu, trước khi ô autoFocus bên trong giành tiêu điểm.
 */
function useSheetFocus(panel: RefObject<HTMLDivElement | null>) {
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const release = holdBackground();
    openPanels.push(el);
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented || openPanels[openPanels.length - 1] !== el) return;
      const items = tabbables(el);
      const active = document.activeElement;
      const first = items[0] ?? el;
      const last = items[items.length - 1] ?? el;
      if (!el.contains(active) || active === el || (e.shiftKey ? active === first : active === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openPanels.splice(openPanels.indexOf(el), 1);
      release();
      // Chờ hết lượt dọn của lần vẽ này: bảng hỏi "Bỏ thay đổi?" đóng cùng lúc thì nền mới hết trơ. Tiêu điểm đã được đặt chỗ
      // khác (màn tự focus một ô, hay StrictMode gắn lại bảng) thì thôi.
      queueMicrotask(() => {
        const now = document.activeElement;
        if (now && now !== document.body) return;
        if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected && !isTextEntry(opener)) opener.focus({ preventScroll: true });
      });
    };
  }, [panel, opener]);
}

/**
 * Hỏi trước khi bỏ dữ liệu đang nhập (v0.16.3). Trả về hàm đóng cho mọi đường đóng không phải nút Lưu (chạm nền, kéo,
 * Quay lại, Esc, ✕) và lớp hỏi để vẽ kèm. `dirty` tắt thì đóng ngay. Lớp hỏi là một bảng trượt nên Quay lại, chạm nền
 * hay Esc ở đó nghĩa là "Tiếp tục sửa"; đang hỏi thì hàm đóng không làm gì.
 */
export function useAskClose(dirty: boolean | undefined, close: () => void, question = 'Bỏ thay đổi?') {
  const [asking, setAsking] = useState(false);
  const keep = () => setAsking(false);
  return [
    () => asking || (dirty ? setAsking(true) : close()),
    asking && (
      <Sheet
        title={question}
        onClose={keep}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" block onClick={keep}>
              Tiếp tục sửa
            </Button>
            <Button variant="danger" block onClick={close}>
              Bỏ
            </Button>
          </div>
        }
      >
        {null}
      </Sheet>
    ),
  ] as const;
}

/**
 * Bảng trượt từ dưới lên (thiết kế "Chọn tracker"): nền trắng, tay nắm 40×4,
 * tên 22px một dòng (D-53). Không có `footer` thì có nút "Đóng" viền ở cuối; có `footer` thì nút ✕ nằm ở tiêu đề.
 * Đóng thêm được bằng chạm nền tối hoặc kéo tay nắm/tiêu đề xuống. `dirty`: đã nhập khác lúc mở, đóng mà không lưu thì hỏi.
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  dirty,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  dirty?: boolean;
}) {
  const [close, ask] = useAskClose(dirty, onClose);
  useBackClose(close);
  // Gắn một lần; hàm đóng mới nhất đọc qua useEffectEvent (trước đây gỡ rồi gắn lại sau mỗi lần vẽ).
  const onEscape = useEffectEvent(() => close());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onEscape();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const panel = useRef<HTMLDivElement>(null);
  useSheetFocus(panel);
  const drag = useDragDismiss('y', close, () => panel.current?.offsetHeight ?? 400, false, dirty);

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-40 flex flex-col justify-end">
          <div className="anim-fade-in absolute inset-0 bg-[rgb(23_23_43/0.4)]" onClick={close} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            ref={panel}
            tabIndex={-1}
            style={drag.style}
            className="anim-sheet-in pb-home relative mx-auto flex max-h-[min(92dvh,calc(100dvh-var(--top)))] w-full max-w-lg flex-col bg-giay outline-none"
          >
            <div className="relative touch-none px-4" {...drag.handlers} data-testid="sheet-grab">
              <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-vien-dut" aria-hidden="true" />
              <header className="flex min-h-11 items-center justify-between gap-2 pt-1">
                <h2 className="ten-muc m-0 min-w-0 truncate">{title}</h2>
                {footer && (
                  <button type="button" onClick={close} aria-label="Đóng" className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc">
                    <Icon name="close" size={24} />
                  </button>
                )}
              </header>
            </div>
            {/* -mt/pt 6px: vùng chạm của chip hàng đầu không bị khung cuộn cắt (D-108); phần tay nắm nằm trên (relative) nên vẫn kéo được. */}
            <div className="-mt-1.5 min-h-0 overflow-y-auto overscroll-contain px-4 pt-1.5 pb-4">{children}</div>
            <div className="px-4 pt-1 pb-3">
              {footer ?? (
                <Button variant="secondary" block onClick={close}>
                  Đóng
                </Button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
      {ask}
    </>
  );
}
