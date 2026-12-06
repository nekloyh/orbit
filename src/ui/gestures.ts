import { type CSSProperties, type PointerEvent, useRef, useState } from 'react';

/**
 * Kéo để đóng kiểu iOS: bảng trượt kéo xuống (y), trang con vuốt từ mép trái sang phải (x).
 * Mặc định chỉ bắt ngón tay sau khi kéo quá 6px, nên chạm thường (nút Đóng) vẫn hoạt động.
 * `captureOnDown` dùng cho vùng không chứa nút (dải mép trái), để kéo nhanh ra khỏi dải vẫn theo tay.
 * `held` (đang có dữ liệu chưa lưu, v0.16.3): kéo đủ xa thì bật về chỗ cũ rồi gọi `onDismiss` để hỏi, không trượt ra.
 */
export function useDragDismiss(axis: 'x' | 'y', onDismiss: () => void, size: () => number, captureOnDown = false, held?: boolean) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ p: number; t: number; id: number } | null>(null);
  const active = useRef(false);
  const leaving = useRef(false);
  const pos = (e: PointerEvent) => (axis === 'x' ? e.clientX : e.clientY);

  const end = (e: PointerEvent, cancelled: boolean) => {
    const s = start.current;
    start.current = null;
    if (!s || !active.current) return;
    active.current = false;
    setDragging(false);
    const d = Math.max(0, pos(e) - s.p);
    const speed = d / Math.max(1, e.timeStamp - s.t);
    if (!cancelled && (d > size() * 0.3 || (d > 40 && speed > 0.5))) {
      if (held) return setOffset(0), onDismiss();
      leaving.current = true;
      setOffset(size());
      window.setTimeout(onDismiss, 180);
    } else {
      setOffset(0);
    }
  };

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (leaving.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
      start.current = { p: pos(e), t: e.timeStamp, id: e.pointerId };
      if (captureOnDown) e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const d = Math.max(0, pos(e) - s.p);
      if (!active.current) {
        if (d < 6) return;
        active.current = true;
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
      }
      setOffset(d);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, true),
  };

  const style: CSSProperties = {
    translate: axis === 'x' ? `${offset}px 0` : `0 ${offset}px`,
    transition: dragging ? 'none' : 'translate 0.18s ease-out',
  };
  return { handlers, style };
}
