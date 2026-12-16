import { type ReactNode, type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { useDragDismiss } from './gestures';
import { useBackClose } from '../app/backStack';
import { Icon } from './Icon';
import { LAYER, holdLayer, isTopLayer, returnFocusLater } from './inert';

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
 * không phải nút đầu tiên: focus() vào ô số là bật bàn phím Android và chọn hết chữ.
 * Bảng là một lớp (M-34, src/ui/inert.ts): suốt lúc mở, mọi thứ bên dưới trơ, dù là tab, trang chồng, màn Ghi hay bảng khác.
 * Lớp là gốc cổng (cả nền tối), không phải khung bảng: nền tối trơ thì chạm nền không đóng được bảng.
 * `opener` lấy lúc vẽ lần đầu, trước khi ô autoFocus bên trong giành tiêu điểm.
 */
function useSheetFocus(panel: RefObject<HTMLDivElement | null>) {
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(() => {
    const el = panel.current;
    const root = el?.parentElement;
    if (!el || !root) return;
    const release = holdLayer(root, LAYER.sheet);
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented || !isTopLayer(root)) return;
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
      release();
      returnFocusLater(opener);
    };
  }, [panel, opener]);
}

/**
 * Thông báo nổi ngay trên mép bảng (v0.17.4): đặt `--toast-bottom` (đọc ở ToastView, src/app/Overlays.tsx) bằng chiều cao
 * khung bảng + 8 px, đo lại khi bảng cao thấp (xóa một dòng). Bảng quá cao thì thông báo dừng dưới mép trên an toàn, đè lên
 * đầu bảng chứ không đè ô nhập. Gỡ biến trong lượt dọn trước khi vẽ (useLayoutEffect): bảng đóng cùng lúc hiện thông báo
 * ("Đã ghi 78,4 kg") thì thông báo hiện ngay ở chỗ thường, không nhảy.
 * `'footer'` (chặng 1, Nhật ký buổi sau khi lưu bản sửa): bảng gần cao kín màn nên "trên mép bảng" là đè lên đầu bảng; thông báo
 * nằm đè đúng hàng nút của chân bảng (đáy thông báo trùng đáy hàng nút, cùng lề 16 px), như trang phác. Đo theo vị trí chân bảng
 * trong khung bảng nên bảng đang trượt vào hay đang bị kéo cũng không lệch.
 */
function useToastAbove(panel: RefObject<HTMLDivElement | null>, foot: RefObject<HTMLDivElement | null>, mode: 'above' | 'footer' | null) {
  useLayoutEffect(() => {
    const el = panel.current;
    const f = foot.current;
    if (!mode || !el) return;
    const root = document.documentElement;
    const lift = () => {
      if (mode === 'footer' && f) {
        // Phần dưới chân bảng: lề dưới của khung (vùng thanh Home) + lề dưới của chân bảng (12 px).
        const below = el.offsetHeight - (f.offsetTop + f.offsetHeight) + (Number.parseFloat(getComputedStyle(f).paddingBottom) || 0);
        root.style.setProperty('--toast-bottom', `${Math.max(0, Math.round(below))}px`);
        return;
      }
      root.style.setProperty('--toast-bottom', `min(${Math.round(el.offsetHeight) + 8}px, calc(100dvh - var(--top) - 64px))`);
    };
    lift();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(lift);
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      root.style.removeProperty('--toast-bottom');
    };
  }, [panel, foot, mode]);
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
 * Bảng trượt từ dưới lên (thiết kế "Chọn tracker"): tay nắm 40×4, tên 20 một dòng (D-53). D-133, hệ soft: nền Nền đất, bo trên 28,
 * nhóm dòng nằm trong thẻ trắng, ô nhập là rãnh lõm; ✕ là núm tròn 40 (vùng chạm 48).
 * Không có `footer` thì có nút "Đóng" (núm) ở cuối; có `footer` thì nút ✕ nằm ở tiêu đề.
 * Đóng thêm được bằng chạm nền tối hoặc kéo tay nắm/tiêu đề xuống. `dirty`: đã nhập khác lúc mở, đóng mà không lưu thì hỏi.
 * `toastAbove`: thông báo hiện lúc bảng đang mở nổi trên mép bảng, không che ô nhập hay dòng cuối (bảng Ghi nhanh của Sức khỏe:
 * "Đã xóa 72,5 kg · Hoàn tác" khi bảng vẫn mở). Tắt thì thông báo ở chỗ thường. `toastOverFooter`: thông báo đè lên hàng nút
 * của chân bảng, cho bảng gần cao kín màn (Nhật ký buổi: "Đã lưu bản sửa · Hoàn tác").
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  dirty,
  toastAbove,
  toastOverFooter,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  dirty?: boolean;
  toastAbove?: boolean;
  toastOverFooter?: boolean;
}) {
  const [close, ask] = useAskClose(dirty, onClose);
  useBackClose(close);
  const panel = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  // Gắn một lần; hàm đóng mới nhất đọc qua useEffectEvent (trước đây gỡ rồi gắn lại sau mỗi lần vẽ). Esc chỉ đóng lớp trên
  // cùng: hai bảng chồng nhau thì một lần Esc không đóng cả hai.
  const onEscape = useEffectEvent(() => close());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && isTopLayer(panel.current?.parentElement) && onEscape();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useSheetFocus(panel);
  useToastAbove(panel, foot, toastOverFooter ? 'footer' : toastAbove ? 'above' : null);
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
            className="anim-sheet-in pb-home relative mx-auto flex max-h-[min(92dvh,calc(100dvh-var(--top)))] w-full max-w-lg flex-col rounded-t-[28px] bg-nen outline-none"
          >
            <div className="relative touch-none px-4" {...drag.handlers} data-testid="sheet-grab">
              <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-vien-dut" aria-hidden="true" />
              <header className="flex min-h-11 items-center justify-between gap-2 pt-1">
                <h2 className="ten-muc m-0 min-w-0 truncate">{title}</h2>
                {footer && (
                  <button type="button" onClick={close} aria-label="Đóng" className="knob press hit flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muc">
                    <Icon name="close" size={22} />
                  </button>
                )}
              </header>
            </div>
            {/* -mt/pt 6px: vùng chạm của chip hàng đầu không bị khung cuộn cắt (D-108); phần tay nắm nằm trên (relative) nên vẫn kéo được. */}
            <div className="-mt-1.5 min-h-0 overflow-y-auto overscroll-contain px-4 pt-1.5 pb-4">{children}</div>
            <div ref={foot} className="px-4 pt-1 pb-3">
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
