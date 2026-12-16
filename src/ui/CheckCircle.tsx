/**
 * Nút tròn check-in 44pt của Thói quen: chưa xong là vòng Mực 2px; xong là nền Cực quang đậm, dấu tích trắng (D-129: Thói quen
 * không dùng vàng; xanh `thu` là việc đã xong, cùng màu vòng nhỏ khi đủ).
 */
import { Icon } from './Icon';

export function CheckCircle({ done, label, onClick, testId }: { done: boolean; label: string; onClick: () => void; testId?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={onClick}
      data-testid={testId}
      className={`press flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${done ? 'bg-thu text-giay' : 'border-2 border-muc text-transparent'}`}
    >
      <Icon name="check" size={22} stroke={2.75} />
    </button>
  );
}
