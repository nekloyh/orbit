import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls';
import { useDragDismiss } from './gestures';
import { useBackClose } from '../app/backStack';
import { Icon } from './Icon';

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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  const panel = useRef<HTMLDivElement>(null);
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
            style={drag.style}
            className="anim-sheet-in pb-home relative mx-auto flex max-h-[min(92dvh,calc(100dvh-var(--top)))] w-full max-w-lg flex-col bg-giay"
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
