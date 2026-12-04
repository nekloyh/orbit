/** Dòng vuốt trái để lộ nút, chạm để mở (tab Giao dịch, trang Kiểm tra của Nhập nhanh). */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ROW_RULE } from './List';

export interface SwipeAction {
  label: string;
  tone: 'ink' | 'bad';
  run: () => void;
}

/** Vuốt trái để hiện các nút (Giao dịch: Nhân bản F-42, Xóa F-11; trang Kiểm tra D-81: Xóa); chạm để mở. */
export function SwipeRow({
  id,
  first = true,
  width,
  testId = 'tx-row',
  label,
  openId,
  setOpenId,
  onTap,
  actions,
  children,
}: {
  id: string;
  /** Dòng đầu của ngày: không có kẻ trên. */
  first?: boolean;
  /** Bề rộng phần nút lộ ra khi vuốt. */
  width: number;
  testId?: string;
  label?: string;
  openId: string | null;
  setOpenId: (id: string | null) => void;
  onTap: () => void;
  actions: SwipeAction[];
  children: ReactNode;
}) {
  const open = openId === id;
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; base: number; mode: 'undecided' | 'h' | 'v' } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    if (!open) setDx(0);
  }, [open]);

  return (
    <div className="relative h-full overflow-hidden">
      <div className="absolute inset-y-0 right-0 flex" style={{ width: width }} aria-hidden={!open}>
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={() => {
              setOpenId(null);
              a.run();
            }}
            className={`flex-1 text-[15px] font-semibold text-giay ${a.tone === 'bad' ? 'bg-vuot' : 'bg-muc'}`}
          >
            {a.label}
          </button>
        ))}
      </div>
      <div
        role="button"
        tabIndex={0}
        data-testid={testId}
        aria-label={label}
        onKeyDown={(e) => e.key === 'Enter' && onTap()}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, base: open ? -width : 0, mode: 'undecided' };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const mx = e.clientX - d.x;
          const my = e.clientY - d.y;
          if (d.mode === 'undecided') {
            if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) {
              d.mode = 'h';
              setDragging(true);
              e.currentTarget.setPointerCapture(e.pointerId);
            } else if (Math.abs(my) > 8) d.mode = 'v';
          }
          if (d.mode === 'h') setDx(Math.max(-width, Math.min(0, d.base + mx)));
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          setDragging(false);
          if (d?.mode !== 'h') return;
          suppressClick.current = true;
          const shouldOpen = dx < -width / 3;
          setDx(shouldOpen ? -width : 0);
          setOpenId(shouldOpen ? id : open ? null : openId);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
          setDx(open ? -width : 0);
        }}
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          if (open) setOpenId(null);
          else if (openId) setOpenId(null);
          else onTap();
        }}
        className={`relative flex h-full touch-pan-y items-center gap-3 bg-nen px-5 text-muc active:bg-ranh/50 ${first ? '' : ROW_RULE.glyph}`}
        style={{ transform: `translateX(${open && !dragging ? -width : dx}px)`, transition: dragging ? 'none' : 'transform 180ms ease-out' }}
      >
        {children}
      </div>
    </div>
  );
}
