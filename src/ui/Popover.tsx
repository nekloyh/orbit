/**
 * Thẻ trắng nhỏ mở ngay dưới một nút (loại khoản "Chi ⌄", ngày ở màn Ghi, D-71). Chạm ra ngoài hoặc Esc để đóng.
 * Không che cả màn như bảng trượt: chọn xong là thấy ngay kết quả ở chỗ vừa chạm.
 */
import { type ReactNode, useEffect, useRef } from 'react';
import { useBackClose } from '../app/backStack';
import { Icon } from './Icon';
import { useLayer } from './layer';

export function Popover({
  onClose,
  children,
  label,
  className = '',
  testId,
}: {
  onClose: () => void;
  children: ReactNode;
  /** Tên đọc cho thẻ (role dialog); khác tên nhóm lựa chọn bên trong để không đọc hai lần một tên. */
  label: string;
  className?: string;
  testId?: string;
}) {
  useBackClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Đóng thẻ (chọn xong, chạm ra ngoài, Esc) thì tiêu điểm về lại nút đã mở nó, để VoiceOver không lạc về đầu màn (D-108).
  // Bọc `contents` không tạo hộp: thẻ vẫn neo theo khối cha như trước, nền chạm-ra-ngoài nằm trong lớp nên không bị inert.
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useLayer(root, card);
  return (
    <div ref={root} className="contents">
      <div className="fixed inset-0 z-20" onClick={onClose} aria-hidden="true" />
      <div
        className={`anim-fade-in absolute z-30 mt-1 outline-none min-w-[200px] rounded-[18px] bg-giay p-1.5 shadow-[0_0_0_0.5px_rgba(74,62,30,0.08),0_2px_4px_rgba(74,62,30,0.08),0_16px_32px_-12px_rgba(74,62,30,0.4)] ${className}`}
        data-testid={testId}
        ref={card}
        role="dialog"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}

/** Một dòng trong thẻ: cao 44, chữ 15; `checked` có dấu ✓ bên phải. */
export function PopoverItem({
  children,
  onClick,
  checked,
  disabled,
  role,
  testId,
}: {
  children: ReactNode;
  onClick: () => void;
  checked?: boolean;
  /** Vẫn đọc được với VoiceOver (aria-disabled), chạm không làm gì. */
  disabled?: boolean;
  role?: 'radio';
  testId?: string;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role === 'radio' ? !!checked : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className="press flex h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-[15px] active:bg-muc/[0.05]"
      data-testid={testId}
    >
      <span className={checked ? 'font-semibold' : disabled ? 'text-chu-phu' : ''}>{children}</span>
      {checked && <Icon name="check" size={18} stroke={2.4} className="shrink-0" />}
    </button>
  );
}
