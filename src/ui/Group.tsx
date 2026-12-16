/**
 * D-133: nhóm của trang chồng và bảng trượt. Tên nhóm 13/600 đứng trên thẻ, thẳng hàng với chữ trong thẻ (lề 16); thẻ trắng bo 20
 * trên Nền đất. Nhóm dòng (`Row`, `LinkRow`) nằm sát mép thẻ, tách nhau bằng khoảng trống; nhóm nội dung (`pad`) có lề trong 16.
 * Chỉ trang và bảng tải sau dùng, nên file này không nằm trong gói khởi đầu (src/ui/controls.tsx nằm trong gói đó).
 */
import type { ReactNode } from 'react';
import { SectionTitle } from './controls';

/** Thẻ nhóm dòng: dòng nằm sát mép thẻ, cách mép trên dưới 4. */
export const GROUP = 'card flex flex-col rounded-[20px] py-1';
/** Thẻ nội dung: lề trong 16. */
export const PANEL = 'card flex flex-col rounded-[20px] p-4';

export function Group({
  title,
  action,
  pad,
  className = '',
  testId,
  label,
  children,
}: {
  title?: ReactNode;
  /** Nút chữ đứng bên phải tên nhóm ("+ Nhóm", "Đặt"). */
  action?: ReactNode;
  /** Thẻ nội dung (lề trong 16) thay cho thẻ nhóm dòng. */
  pad?: boolean;
  className?: string;
  testId?: string;
  /** Tên vùng cho trình đọc màn hình khi nhóm không có tên hiện ra. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <section className={`flex flex-col ${className}`} data-testid={testId} aria-label={label}>
      {title !== undefined && (
        <div className="px-4">
          <SectionTitle action={action}>{title}</SectionTitle>
        </div>
      )}
      <div className={pad ? PANEL : GROUP}>{children}</div>
    </section>
  );
}
