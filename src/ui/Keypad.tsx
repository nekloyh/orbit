import { useRef } from 'react';
import type { KeypadKey } from '../domain/money';
import { Icon } from './Icon';

const KEYS: KeypadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'];

/**
 * Bàn phím số của thiết kế: 3 cột, phím cao 44 (màn cao từ 900 thì 56, D-137), bo 12, chữ Big Shoulders 20, bậc số phụ của D-61 (D-62).
 * Giữ ⌫ nửa giây để xóa hết. iOS không tự bật bàn phím hệ thống khi mở app nên luôn vẽ trong app.
 */
export function Keypad({ onKey, ground = false }: { onKey: (k: KeypadKey) => void; /** D-69: bàn phím trên nền đất: phím trắng nổi nhẹ. */ ground?: boolean }) {
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);

  const startHold = () => {
    held.current = false;
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      onKey('clear');
    }, 500);
  };
  const endHold = () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  return (
    <div className="no-select grid grid-cols-3 gap-1.5" role="group" aria-label="Bàn phím số">
      {KEYS.map((k) =>
        k === 'back' ? (
          <button
            key={k}
            type="button"
            aria-label="Xóa một số"
            onPointerDown={startHold}
            onPointerUp={endHold}
            onPointerLeave={endHold}
            onClick={() => {
              if (held.current) {
                held.current = false;
                return;
              }
              onKey('back');
            }}
            className={`press flex h-11 man-cao:h-14 items-center justify-center rounded-xl text-muc ${ground ? 'well' : 'bg-ke-nhat'}`}
          >
            <Icon name="backspace" size={22} />
          </button>
        ) : (
          <button
            key={k}
            type="button"
            aria-label={k}
            onClick={() => onKey(k)}
            className={`press h-11 man-cao:h-14 rounded-xl ten-muc text-muc ${ground ? 'bg-giay shadow-[0_0_0_0.5px_rgba(74,62,30,0.07),0_1px_2px_rgba(74,62,30,0.1)]' : 'bg-nen-phim'}`}
          >
            {k}
          </button>
        ),
      )}
    </div>
  );
}
