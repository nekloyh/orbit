/**
 * Nút tròn check-in 44pt của Thói quen. Chưa xong là rãnh lõm (`tich-chua`: lõm = chỗ còn trống, mép trong Bụi sao 75% đủ 3,6:1
 * với nền đất); xong là hình đặc Cực quang đậm có dấu tích trắng (`tich-xong`). D-131 thay vòng rỗng viền Đêm (luật không viền
 * đen). D-129: Thói quen không dùng vàng; xanh `thu` là việc đã xong, cùng màu điểm xong trên vòng ngày.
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
      className={`press flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${done ? 'tich-xong text-giay' : 'tich-chua text-transparent'}`}
    >
      <Icon name="check" size={22} stroke={2.75} />
    </button>
  );
}
