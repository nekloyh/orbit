import { useRef } from 'react';
import type { KeypadKey } from '../domain/money';
import { Icon } from './Icon';

const KEYS: KeypadKey[] = ['1', '2', '3', 'back', '4', '5', '6', 'k', '7', '8', '9', 'tr', ',', '0', '000', 'clear'];

const LABELS: Partial<Record<KeypadKey, string>> = {
  ',': 'Dấu phẩy',
  k: 'Nghìn',
  tr: 'Triệu',
  back: 'Xóa lùi',
  clear: 'Xóa hết',
};

const FUNCTION_KEYS = new Set<KeypadKey>(['back', 'k', 'tr', 'clear']);

/** Bàn phím số vẽ trong app (iOS không tự bật bàn phím hệ thống khi mở app). Giữ ⌫ để xóa hết. */
export function Keypad({ onKey, dense }: { onKey: (k: KeypadKey) => void; dense?: boolean }) {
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
    <div className="no-select grid grid-cols-4 gap-1.5" role="group" aria-label="Bàn phím số">
      {KEYS.map((k) => {
        const fn = FUNCTION_KEYS.has(k);
        return (
          <button
            key={k}
            type="button"
            aria-label={LABELS[k] ?? k}
            onPointerDown={k === 'back' ? startHold : undefined}
            onPointerUp={k === 'back' ? endHold : undefined}
            onPointerLeave={k === 'back' ? endHold : undefined}
            onClick={() => {
              if (k === 'back' && held.current) {
                held.current = false;
                return;
              }
              onKey(k);
            }}
            className={`flex items-center justify-center rounded-xl font-medium active:scale-[0.97] active:bg-primary-soft ${dense ? 'h-12' : 'h-[clamp(44px,6dvh,52px)]'} ${fn ? 'bg-surface-2 text-[17px] text-ink' : 'bg-surface text-[23px] text-ink'}`}
          >
            {k === 'back' ? <Icon name="backspace" size={24} /> : k === 'clear' ? 'C' : k}
          </button>
        );
      })}
    </div>
  );
}
